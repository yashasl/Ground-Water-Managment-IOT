# Database Design

SQLite is the authoritative local store for identities, devices, telemetry, allowances, penalties, payments, pump commands, and audit history. The backend uses Node's built-in `node:sqlite` driver and requires no database server or connection URL.

## Migration Order

| File | Table |
| --- | --- |
| `001_create_users.sql` | `users` |
| `002_create_devices.sql` | `devices` |
| `003_create_water_allowances.sql` | `water_allowances` |
| `004_create_water_readings.sql` | `water_readings` |
| `005_create_penalties.sql` | `penalties` |
| `006_create_payments.sql` | `payments` |
| `007_create_pump_commands.sql` | `pump_commands` |
| `008_create_audit_logs.sql` | `audit_logs` |
| `009_mqtt_razorpay_integration.sql` | Device status fields + historical `webhook_events` table |
| `010_payment_idempotency.sql` | One active payment per penalty |
| `011_remove_webhook_events.sql` | Removes the legacy `webhook_events` table |

`schema.sql` contains the complete schema for a fresh database. The migration
files are the incremental setup path. Use either `npm run db:init` or
`npm run db:migrate`, not both, against the same SQLite file.

## Entity Relationship Diagram

```mermaid
erDiagram
  USERS ||--o{ DEVICES : owns
  USERS ||--o{ WATER_ALLOWANCES : receives
  USERS ||--o{ WATER_READINGS : consumes
  USERS ||--o{ PENALTIES : incurs
  USERS ||--o{ PAYMENTS : makes
  USERS ||--o{ AUDIT_LOGS : performs
  DEVICES ||--o{ WATER_READINGS : reports
  DEVICES ||--o{ PUMP_COMMANDS : receives
  WATER_ALLOWANCES ||--o{ PENALTIES : produces
  PENALTIES ||--o{ PAYMENTS : settled_by

  USERS {
    text id PK
    text name
    text email UK
    text password_hash
    text phone
    text address
    text role
    text account_status
    text created_at
    text updated_at
  }

  DEVICES {
    text id PK
    text user_id FK
    text device_name
    text device_identifier UK
    text mqtt_client_id UK
    text connection_status
    text pump_state
    text firmware_version
    text last_error
    text last_status
    text last_seen
    text created_at
    text updated_at
  }

  WATER_ALLOWANCES {
    text id PK
    text user_id FK
    numeric monthly_allowance_litres
    numeric penalty_rate_per_litre
    numeric warning_threshold_percent
    integer effective_month
    integer effective_year
    text created_at
    text updated_at
  }

  WATER_READINGS {
    text id PK
    text device_id FK
    text user_id FK
    text event_id UK
    integer sequence_number
    numeric delta_litres
    numeric cumulative_litres
    text device_timestamp
    text received_at
  }

  PENALTIES {
    text id PK
    text user_id FK
    text allowance_id FK
    integer billing_month
    integer billing_year
    numeric allowed_litres
    numeric consumed_litres
    numeric excess_litres
    numeric penalty_rate
    numeric penalty_amount
    text payment_status
    text created_at
    text updated_at
  }

  PAYMENTS {
    text id PK
    text user_id FK
    text penalty_id FK
    text razorpay_order_id UK
    text razorpay_payment_id UK
    numeric amount
    text currency
    text payment_status
    integer signature_verified
    text paid_at
    text created_at
    text updated_at
  }

  PUMP_COMMANDS {
    text id PK
    text device_id FK
    text command_id UK
    integer authorized
    text reason
    text issued_at
    text expires_at
    text acknowledged_at
    text acknowledgement_status
  }

  AUDIT_LOGS {
    text id PK
    text user_id FK
    text action
    text entity_type
    text entity_id
    text details
    text created_at
  }
```

## Table Notes

### `users`

- UUID primary key generated in SQLite with `randomblob()` expressions and stored as lowercase text.
- Email is unique, lowercase-only, and format-checked.
- Passwords are stored as bcrypt hashes in `password_hash`.
- Roles are limited to `admin` and `user`.
- Account status supports `active`, `inactive`, and `suspended`.
- Indexed by role, status, and creation time.

### `devices`

- Each device belongs to exactly one household/user.
- `device_identifier` and `mqtt_client_id` are unique.
- Connection state is `online`, `offline`, or `unknown`.
- `last_seen` is indexed for stale-device monitoring.
- Deleting a user is restricted while devices exist to preserve telemetry history.

### `water_allowances`

- Allowance rows are period-specific using `effective_year` and `effective_month`.
- A household can have only one allowance per month.
- Historical periods are immutable in intent: assign a new row for a new month.
- `penalty_rate_per_litre` and `warning_threshold_percent` snapshot the applicable policy.
- Monthly allowance must be positive.

### `water_readings`

- `event_id` is globally unique to reject duplicate MQTT telemetry.
- `delta_litres` is the trusted incremental usage for the reading.
- `cumulative_litres` preserves a device-supplied cumulative value separately.
- `device_timestamp` preserves device time; `received_at` is the trusted backend ingestion time.
- Indexed by device/user plus received time and by device sequence.

### `penalties`

- A unique `(user_id, billing_year, billing_month)` constraint prevents duplicate monthly penalties.
- `allowed_litres`, `consumed_litres`, `penalty_rate`, and `penalty_amount` are snapshots.
- Penalty formula: `excess_litres × penalty_rate`, rounded to two decimal places.
- Payment status is restricted to `unpaid`, `paid`, or `waived`.

### `payments`

- Every payment belongs to a penalty and a user.
- Razorpay order and payment IDs are unique for idempotency.
- Failed attempts are retained.
- `signature_verified` must be true before a payment can be treated as successful by application logic.
- `paid_at` is mandatory when status is `paid`.
- Monetary values are stored with SQLite `NUMERIC` affinity and rounded to two decimal places by application code before display.
- A partial unique index allows only one active (`created` or `pending`) order per penalty. Migration `010` closes duplicate active orders before creating the index.

### Device additions from migration 009

- `pump_state` is restricted to `allowed`, `restricted`, or `unknown`.
- `firmware_version`, `last_error`, and `last_status` preserve device diagnostics.
- `last_status` is JSON stored as text and is parsed by the database layer before the device dashboards use it.

### `pump_commands`

- Stores backend-issued authorization decisions.
- `command_id` is unique and is sent to the device.
- Commands expire; `expires_at` must be later than `issued_at`.
- Acknowledgement state supports `pending`, `acknowledged`, `expired`, and `failed`.
- Acknowledged state is device-reported and is not inferred from MQTT publish success.

### `audit_logs`

- Nullable `user_id` supports system-generated events.
- User deletion sets `user_id` to null while preserving the audit record.
- `details` is JSON stored as text for flexible event context; the database layer returns it as an object.
- Indexed by user, entity, and creation time.

## Index Summary

- Users: role, account status, created time.
- Devices: owner, connection status, last seen.
- Allowances: owner plus effective year/month.
- Readings: device/time, user/time, device/sequence.
- Penalties: user/status, billing period.
- Payments: user/time, penalty, status, one active order per penalty.
- Pump commands: device/time, acknowledgement status.
- Audit logs: user/time, entity, creation time.

## Development Seed Accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@groundwater.local` | `Admin@123` |
| User | `aarav@example.com` | `User@123` |
| User | `meera@example.com` | `User@123` |

These are development-only credentials. Generate a new bcrypt hash with:

```powershell
node backend/scripts/generatePasswordHash.js "YourPassword"
```

## Applying the Database

From the backend directory:

```powershell
cd backend
npm run db:init
npm run db:seed
```

`npm run db:setup` runs both steps and can be rerun safely; seed inserts are
idempotent. To use the incremental migration path on a separate SQLite file
instead:

```powershell
cd backend
$env:DATABASE_PATH = './data/groundwater-migrations.sqlite'
npm run db:migrate
npm run db:seed
```

The seed is idempotent for the supplied records. Do not apply `schema.sql` and
the migration files to the same database file.

## Moving Existing PostgreSQL Data

The application no longer connects to PostgreSQL. Existing PostgreSQL rows are
not imported automatically. If historical data must be retained, export each
table in dependency order and convert:

- booleans to `0`/`1`;
- `JSONB` values to JSON text;
- timestamps to the canonical UTC text format
  `YYYY-MM-DDTHH:MM:SS.sssZ`;
- UUID strings without changing their values.

Load the converted rows into the SQLite schema, then verify row counts, unique
keys, and foreign-key relationships before retiring the old database.


## Migration 012: prepaid water

- `water_purchases`: one row per Razorpay order for additional water
  (`pack_id = 'per_litre'`; migration 013 adds `price_per_litre_paise`, the
  price applied to that order).
  Integer `amount_paise`; unique `razorpay_order_id` / `razorpay_payment_id`;
  `status` created → paid | failed; `credit_source` checkout | webhook.
- `razorpay_webhook_events`: unique `event_id` for webhook idempotency.
- The entitlement is computed from `water_readings` + paid `water_purchases`;
  no balance column is stored, so it cannot drift from the readings.
- `npm run db:migrate` on a database created by `db:init` before migration
  tracking existed records 001–011 as applied, then runs 012.
