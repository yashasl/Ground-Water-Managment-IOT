# Groundwater Management System

IoT-based household groundwater monitoring and management platform. ESP32 flow
sensors publish telemetry through the configured MQTT broker. The
Express/SQLite backend validates readings, calculates usage and penalties,
and controls pump authorization. The React/Vite frontend provides resident and
administrator workspaces, including Razorpay test-mode penalty payments.

## Architecture

- `frontend/` — React 19 + Vite dashboard, REST client, Razorpay Checkout.
- `backend/` — Express 5 API, JWT auth, SQLite access, MQTT worker, Razorpay
  order/verification integration.
- `database/` — complete schema (`schema.sql`), seed data, and ordered migrations.
- Firmware is not in this repository. The ESP32 firmware is owned and kept
  by the hardware teammate; it must follow
  [hardware-integration.md](docs/hardware-integration.md).
- `docs/` — API, architecture, integration, environment, and hardware contracts.

The frontend talks only to the backend REST API. It does not connect directly to
SQLite or MQTT.

## Current integration status

- SQLite schema and migrations: implemented with Node's built-in `node:sqlite`
  driver. Migrations `009` and `010` contain the MQTT/device fields and
  payment-order idempotency additions; migration `011` removes the legacy
  webhook event table. Existing PostgreSQL rows are not imported automatically;
  see [database_design.md](docs/database_design.md) for conversion notes.
- MQTT: backend implementation complete, including a plain unauthenticated
  `mqtt://` connection using `MQTT_HOST`/`MQTT_PORT`, topic parsing, payload
  validation, device/household resolution, deduplication, transactional
  ingestion, command persistence, expiry, acknowledgements, and reconnect
  resend. **Live broker connectivity and firmware are still required.**
- Prepaid water entitlement (CLAUDE.md): 2 free litres per household per day
  (`FREE_ALLOWANCE_LITRES`, `ALLOWANCE_PERIOD=daily`). When free and purchased
  water are used up (total balance 0 L) the backend revokes the pump. Users buy
  any quantity of water at **INR 2 per litre** (`WATER_PRICE_PER_LITRE_PAISE=200`,
  1-500 whole litres by default); the backend computes the amount, credits the
  litres after server-side verification and re-authorizes the pump. The monthly
  penalty system still applies independently.
- Live dashboard: the React pages update automatically over Server-Sent Events
  (`GET /api/events`, one private stream per household); no manual refresh.
- Device presence: online/offline comes from MQTT status messages, including the
  ESP32's Last Will "offline"; a 300 s silence timeout remains as a fallback. See [razorpay-integration.md](docs/razorpay-integration.md#10-additional-water-purchases-prepaid-entitlement).
- Razorpay: test-mode order creation, Checkout verification, signature
  validation, duplicate prevention, transactionally clearing only the paid
  penalty, and pump re-evaluation are implemented. An optional signed webhook
  (`POST /api/payments/webhook`, `RAZORPAY_WEBHOOK_SECRET`) confirms penalty
  payments and water purchases exactly once. Live mode is blocked by
  `RAZORPAY_ALLOW_LIVE=false`.
- Frontend: live API and error states are wired; demo data is opt-in with
  `VITE_DEMO_MODE=true`.
- Firmware: not in this repository (the empty `embedded-c/` placeholder
  folder was removed); the hardware teammate maintains it. The hardware contract now documents plain `mqtt://` and
  `WiFiClient`/`PubSubClient` requirements.

## Quick start

Prerequisites: Node.js `22.16+` or `23.11+` (for the built-in SQLite module and
the `StatementSync.columns()` API used by the database layer), an optional
MQTT broker reachable at `MQTT_HOST`/`MQTT_PORT`, and optional Razorpay test
credentials. No database server or database URL is required.

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Fill in `JWT_SECRET` in `backend/.env` (keep the local `DATABASE_PATH` value or
choose another SQLite file). Follow [environment-setup.md](docs/environment-setup.md)
for database initialization, optional integration credentials, and verification.

Initialize the local database, then run the backend:

```powershell
cd backend
npm ci
npm run db:setup
npm run dev
```

Run the frontend in another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

- API: `http://localhost:5000/api`
- Health: `http://localhost:5000/health`
- Frontend: `http://localhost:5173`

## Testing

Normal tests use deterministic test configuration and require no real
credentials or database:

```powershell
cd backend
npm test -- --runInBand
```

Razorpay credential and MQTT connectivity checks are opt-in:

```powershell
$env:RUN_CREDENTIAL_INTEGRATION_TESTS = 'true'
npm run test:integration
```

Hardware checks are opt-in and require a registered device:

```powershell
$env:RUN_HARDWARE_INTEGRATION_TESTS = 'true'
$env:HARDWARE_DEVICE_IDENTIFIER = 'GW-ESP32-001'
npm run test:hardware
```

Live connectivity check: real broker, real Razorpay test API, and the real
backend on an isolated temporary database copy with a random MQTT topic
prefix. An MQTT client simulates the ESP32:

```powershell
cd backend
npm run check:live
```

Existing databases created before migration tracking: run `npm run db:migrate`.
It records migrations 001–011 as already applied and adds `012`.

Build the frontend:

```powershell
cd frontend
npm run build
```

## Documentation

- [Environment setup](docs/environment-setup.md)
- [API reference](docs/api_documentation.md)
- [MQTT integration](docs/mqtt-integration.md)
- [Razorpay integration](docs/razorpay-integration.md)
- [Hardware/firmware contract](docs/hardware-integration.md)
- [System architecture](docs/system_architecture.md)
- [Database design](docs/database_design.md)

## Security and policy notes

- Real `.env` files are ignored by Git; `.env.example` files are committed.
- Database and JWT secrets must never be placed in the frontend or a `VITE_*`
  variable.
- MQTT uses plain `mqtt://` without credentials or TLS. `broker.hivemq.com` is a
  public test broker; use an isolated/private broker outside development. The
  broker host and port stay in backend configuration.
- Razorpay is test mode only until live keys and
  `RAZORPAY_ALLOW_LIVE=true` are explicitly approved.
- Any unpaid penalty restricts pump authorization. Paying one penalty clears
  only that penalty; the backend re-checks all remaining restrictions.
- An administrator cannot authorise a pump while an unpaid penalty exists.
- Pump commands are published with `retain: false`; expired commands are
  treated as restricted.
- Manual penalty settlement is separate from Razorpay payments.
- The final refund and manual-settlement collision policies require approval
  before production.
