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
- `embedded-c/` — firmware placeholders; firmware integration is still to be
  implemented by the hardware owner.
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
- Razorpay: test-mode order creation, Checkout verification, signature
  validation, duplicate prevention, transactionally clearing only the paid
  penalty, and pump re-evaluation are implemented. Payment confirmation is
  synchronous, so no public webhook URL is required. Live mode is blocked by
  `RAZORPAY_ALLOW_LIVE=false`.
- Frontend: live API and error states are wired; demo data is opt-in with
  `VITE_DEMO_MODE=true`.
- Embedded C remains a placeholder-only directory; no firmware implementation
  exists to update. The hardware contract now documents plain `mqtt://` and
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
