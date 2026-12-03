# Database Design

PostgreSQL is the authoritative store for identities, devices, telemetry, allowances, penalties, payments, pump commands, and audit history.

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

`schema.sql` contains the complete schema for a fresh database. The migration files are the incremental setup path.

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
    uuid id PK
    varchar name
    varchar email UK
    text password_hash
    varchar phone
    text address
    varchar role
    varchar account_status
    timestamptz created_at
    timestamptz updated_at
  }

  DEVICES {
    uuid id PK
    uuid user_id FK
    varchar device_name
    varchar device_identifier UK
    varchar mqtt_client_id UK
    varchar connection_status
    timestamptz last_seen
    timestamptz created_at
    timestamptz updated_at
  }

  WATER_ALLOWANCES {
    uuid id PK
    uuid user_id FK
    numeric monthly_allowance_litres
    numeric penalty_rate_per_litre
    numeric warning_threshold_percent
    smallint effective_month
    smallint effective_year
    timestamptz created_at
    timestamptz updated_at
  }

  WATER_READINGS {
    uuid id PK
    uuid device_id FK
    uuid user_id FK
    varchar event_id UK
    bigint sequence_number
    numeric delta_litres
    numeric cumulative_litres
    timestamptz device_timestamp
    timestamptz received_at
  }

  PENALTIES {
    uuid id PK
    uuid user_id FK
    uuid allowance_id FK
    smallint billing_month
    smallint billing_year
    numeric allowed_litres
    numeric consumed_litres
    numeric excess_litres
    numeric penalty_rate
    numeric penalty_amount
    varchar payment_status
    timestamptz created_at
    timestamptz updated_at
  }

  PAYMENTS {
    uuid id PK
    uuid user_id FK
    uuid penalty_id FK
    varchar razorpay_order_id UK
    varchar razorpay_payment_id UK
    numeric amount
    char currency
    varchar payment_status
    boolean signature_verified
    timestamptz paid_at
    timestamptz created_at
    timestamptz updated_at
  }

  PUMP_COMMANDS {
    uuid id PK
    uuid device_id FK
    varchar command_id UK
    boolean authorized
    varchar reason
    timestamptz issued_at
    timestamptz expires_at
    timestamptz acknowledged_at
    varchar acknowledgement_status
  }

  AUDIT_LOGS {
    uuid id PK
    uuid user_id FK
    varchar action
    varchar entity_type
    uuid entity_id
    jsonb details
    timestamptz created_at
  }
```

## Table Notes

### `users`

- UUID primary key generated with `gen_random_uuid()`.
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
- Monetary values use `NUMERIC(12, 2)`, never floating point.

### `pump_commands`

- Stores backend-issued authorization decisions.
- `command_id` is unique and is sent to the device.
- Commands expire; `expires_at` must be later than `issued_at`.
- Acknowledgement state supports `pending`, `acknowledged`, `expired`, and `failed`.
- Acknowledged state is device-reported and is not inferred from MQTT publish success.

### `audit_logs`

- Nullable `user_id` supports system-generated events.
- User deletion sets `user_id` to null while preserving the audit record.
- `details` is JSONB for flexible event context.
- Indexed by user, entity, and creation time.

## Index Summary

- Users: role, account status, created time.
- Devices: owner, connection status, last seen.
- Allowances: owner plus effective year/month.
- Readings: device/time, user/time, device/sequence.
- Penalties: user/status, billing period.
- Payments: user/time, penalty, status.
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

```powershell
$env:PGPASSWORD = "your-password"
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d groundwater_db -f database/schema.sql
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d groundwater_db -f database/seed.sql
```

Alternatively, apply the migration files in order. The seed is idempotent for the supplied records.
