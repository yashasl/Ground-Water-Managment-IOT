# Environment Setup

This project has two runtime environments:

- `backend/`: Express API, SQLite, MQTT worker, Razorpay server-side integration.
- `frontend/`: React/Vite application. It talks only to the backend REST API.

Never place a database secret, JWT secret, or Razorpay key secret in the
frontend or in a `VITE_*` variable.

## 1. Prerequisites

- Node.js `22.16+` or `23.11+` and npm. The backend uses Node's built-in
  `node:sqlite` module, including `StatementSync.columns()`, so no separate
  database server, Docker container, or database URL is required.
- An MQTT broker reachable over plain TCP (`mqtt://`) on the configured host and
  port. The committed example uses `broker.hivemq.com:1883`, a public
  unauthenticated test broker; use a private broker outside development.
- A Razorpay account in test mode.
- Optional: a registered ESP32/device that implements the contract in
  [hardware-integration.md](./hardware-integration.md).

## 2. Environment files

The committed examples define the configuration contract:

| File | Purpose | Commit? |
| --- | --- | --- |
| `backend/.env.example` | Backend configuration reference | Yes |
| `backend/.env` | Real backend values | No, ignored |
| `frontend/.env.example` | Frontend configuration reference | Yes |
| `frontend/.env` | Real frontend values | No, ignored |

The repository `.gitignore` files exclude real `.env` files and keep
`.env.example` files tracked.

Create the local files:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Then fill in the values below. Do not commit the resulting `.env` files.

## 3. Backend variables

### Required for startup

The backend throws a clear startup error when `JWT_SECRET` is missing outside
`NODE_ENV=test`. The SQLite database file is created under `backend/data/` by
default; initialize it with `npm run db:setup` before starting the backend.

| Variable | Example | Notes |
| --- | --- | --- |
| `JWT_SECRET` | a long random string | Sign JWT access tokens; use at least 32 random bytes |

Generate a JWT secret in PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

or in a POSIX shell:

```bash
openssl rand -hex 48
```

### Application

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | Use `production` in deployment |
| `PORT` | `5000` | Backend HTTP port |
| `API_PREFIX` | `/api` | REST API prefix |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `LOG_LEVEL` | `info` | Logger threshold |

### SQLite and authentication

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_PATH` | `./data/groundwater.sqlite` | SQLite file path, resolved from the backend directory; `:memory:` is available for tests |
| `DATABASE_BUSY_TIMEOUT_MS` | `5000` | How long SQLite waits for a locked database |
| `JWT_EXPIRES_IN` | `1d` | JWT lifetime |
| `BCRYPT_ROUNDS` | `12` | Password hash cost; tests override this |

The backend enables foreign keys, WAL journaling, and a busy timeout when it
opens the database. WAL sidecar files (`-wal` and `-shm`) may appear next to the
SQLite database file while the backend is running; they are ignored by Git.

### Razorpay

| Variable | Required | Notes |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | For payments | Must begin with `rzp_test_` until live mode is approved |
| `RAZORPAY_KEY_SECRET` | For payments | Backend only |
| `RAZORPAY_CURRENCY` | No, default `INR` | Must match the currency used by the account |
| `RAZORPAY_ALLOW_LIVE` | No, default `false` | Keep `false` until explicit production approval |

If both key values are absent, the HTTP API still starts and payment endpoints
return `503 RAZORPAY_NOT_CONFIGURED`. The backend logs a warning. Payment
confirmation uses `POST /api/payments/verify`; no webhook secret or public URL
is required.

Live keys (`rzp_live_*`) are rejected at startup unless
`RAZORPAY_ALLOW_LIVE=true`. Do not enable this without explicit approval.

### MQTT broker

| Variable | Default | Notes |
| --- | --- | --- |
| `MQTT_HOST` | `broker.hivemq.com` in the example | Broker hostname or IP address; empty disables MQTT |
| `MQTT_PORT` | `1883` | Plain MQTT TCP port |
| `MQTT_CLIENT_ID` | `groundwater-backend` | Must be unique per running backend instance |
| `MQTT_TOPIC_PREFIX` | `groundwater` | Application topic namespace |
| `MQTT_QOS` | `1` | Clamped to `0..2` by the backend |

The backend builds the broker URL as `mqtt://<MQTT_HOST>:<MQTT_PORT>`. It does
not send an MQTT username or password and does not use TLS. `broker.hivemq.com`
is a public test broker, so use it only for development or isolated testing.

MQTT is optional for HTTP startup. If `MQTT_HOST` is missing, the backend logs a
warning and skips MQTT. The API and database features remain available.

### Application defaults and monitoring

| Variable | Default | Notes |
| --- | --- | --- |
| `DEFAULT_MONTHLY_ALLOWANCE_LITRES` | `10000` | Fallback policy default; allowances are stored per household/period |
| `PENALTY_RATE_PER_LITRE` | `0.05` | Confirm the policy rate before production |
| `CRON_TIMEZONE` | `Asia/Kolkata` | Reporting/period configuration |
| `PUMP_COMMAND_TTL_SECONDS` | `604800` | Seven-day default command lifetime |
| `DEVICE_OFFLINE_THRESHOLD_SECONDS` | `300` | Offline sweep threshold |

### Hardware test opt-in

```
HARDWARE_DEVICE_IDENTIFIER=
```

Set this only when running the opt-in hardware test. It must match a device
already registered in `devices`.

## 4. Frontend variables

| Variable | Example | Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:5000/api` | Backend REST URL |
| `VITE_RAZORPAY_KEY_ID` | `rzp_test_...` | Public Razorpay key ID only |
| `VITE_APP_NAME` | `Groundwater Management System` | Display name |
| `VITE_DEMO_MODE` | `false` | Keep false for live integration |

`VITE_RAZORPAY_KEY_ID` must match the backend's `RAZORPAY_KEY_ID`. The payment
page checks for a mismatch before opening Checkout. The key **secret** must
never be exposed through Vite.

When `VITE_DEMO_MODE=false`, backend failures are shown as errors rather than
being silently replaced with mock data. When it is `true`, the frontend uses
the built-in demo data and the demo login buttons. Demo mode does not create
real Razorpay orders or send real pump commands.

## 5. Database setup

SQLite stores the database in a local file. The default is
`backend/data/groundwater.sqlite`, configured by `DATABASE_PATH`. The directory
and file are created automatically when the database is initialized or opened.

### Fresh database

From the backend directory:

```powershell
cd backend
npm run db:init
npm run db:seed
```

`db:init` applies the complete `database/schema.sql` if the database is empty.
`db:seed` is optional but adds the demo administrator and household accounts
listed in [database_design.md](./database_design.md). The seed is idempotent for
the supplied records, and `db:init` is a no-op when the required tables already
exist. `npm run db:setup` runs both commands and can be rerun safely.

### Migration path

Use the ordered migration files instead of `schema.sql` when you want to verify
the incremental setup path or create a database from an earlier migration
baseline. Do not run both paths against the same database file.

```powershell
cd backend
$env:DATABASE_PATH = './data/groundwater-migrations.sqlite'
npm run db:migrate
npm run db:seed
```

The migration runner records applied filenames in `schema_migrations`. It is
safe to rerun; already-applied files are skipped. Migrations `009` and `010`
contain the device-status and payment-idempotency changes, and migration `011`
removes the legacy `webhook_events` table.

To inspect the local SQLite database without a separate database server, use
Node's built-in SQLite module:

```powershell
cd backend
node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync('./data/groundwater.sqlite'); console.log(db.prepare('SELECT name FROM sqlite_master ORDER BY name').all()); db.close();"
```

Keep the SQLite file and its `-wal`/`-shm` sidecars together when backing up or
moving a running database. For a simple offline backup, stop the backend first,
then copy the `.sqlite` file and any sidecars.

## 6. Install and run

From the repository root:

```powershell
cd backend
npm ci
npm run dev
```

In another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Production-style commands:

```powershell
cd backend
npm start
```

```powershell
cd frontend
npm run build
npm run preview
```

The backend opens and validates the SQLite database before it starts listening.
Run `npm run db:setup` first if the database file or schema does not exist yet.
It logs Razorpay/MQTT warnings for optional integrations without crashing.

Default local URLs:

- API: `http://localhost:5000/api`
- Health: `http://localhost:5000/health` (also `/api/health`)
- Frontend: `http://localhost:5173`

If you change the frontend port, update `FRONTEND_URL`; if you change the API
port, update `VITE_API_BASE_URL`.

## 7. Verification checklist

1. `GET http://localhost:5000/health` returns `success: true`.
2. Register/login against the live backend. A successful login stores the JWT
   in `gw_session` in the browser.
3. Open the resident dashboard and confirm it shows a live API response, not
   mock data. With `VITE_DEMO_MODE=false`, an API error must be visible.
4. Open the admin dashboard with an administrator account.
5. Check the backend log for the Razorpay and MQTT configuration warnings.
6. After `MQTT_HOST`/`MQTT_PORT` are configured and a device is registered,
   publish a telemetry message and verify it appears in `water_readings`.

## 8. Tests

Normal unit tests use `backend/tests/setupEnv.js` and do not require real
credentials or a database:

```powershell
cd backend
npm test -- --runInBand
```

Razorpay credential and MQTT connectivity checks are opt-in:

```powershell
$env:RUN_CREDENTIAL_INTEGRATION_TESTS = 'true'
npm run test:integration
```

Hardware checks are also opt-in and additionally require
`HARDWARE_DEVICE_IDENTIFIER` and a registered device:

```powershell
$env:RUN_HARDWARE_INTEGRATION_TESTS = 'true'
npm run test:hardware
```

The normal test run skips these suites unless the opt-in variables are set.

## 9. Troubleshooting

| Symptom | Check |
| --- | --- |
| `Missing required environment variables` | Set `JWT_SECRET` in `backend/.env` |
| `SQLite database is not initialized` | Run `npm run db:setup` from `backend/`, or check `DATABASE_PATH` |
| Backend starts but payments return `503` | Set backend Razorpay key ID/secret |
| Payment page reports a key mismatch | Make `VITE_RAZORPAY_KEY_ID` equal the backend test key ID, then restart Vite |
| MQTT is disabled | Set `MQTT_HOST` and `MQTT_PORT`; the backend uses plain `mqtt://` without credentials or TLS |
| Telemetry is rejected as unregistered | Register the device identifier through the admin device flow |
| Frontend shows a connection error | Confirm `VITE_API_BASE_URL`, backend health, and CORS `FRONTEND_URL` |
| `401` on every page | Sign in again; the stored JWT may be expired or the backend secret changed |

## 10. Before production

- Replace all empty JWT and Razorpay placeholders with real values and rotate any
  exposed secrets.
- Back up and restore-test the SQLite database file before deployment. Include
  the `-wal` and `-shm` sidecars when the database is running.
- Replace the public unauthenticated MQTT broker with a private/protected broker
  before handling production device data. The current plain `mqtt://` channel has
  no transport encryption or broker-level access control.
- No Razorpay webhook is used. Define a manual reconciliation procedure for
  browser-close, failed-payment, and refund cases before production.
- Keep `RAZORPAY_ALLOW_LIVE=false` until test-mode acceptance and explicit
  approval are complete.
- Confirm penalty, refund, and manual-settlement policies with the project owner.
