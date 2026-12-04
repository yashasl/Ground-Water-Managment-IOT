# Groundwater Management System

IoT-based household groundwater monitoring and management platform.

## Overview

The system monitors household water consumption through an ESP32 and water flow sensor, displays usage to residents and administrators, enforces a predefined water allowance, calculates penalties for excess usage, and processes penalty payments through Razorpay. Once a payment is verified on the backend, the system authorizes the ESP32 to restore the household water supply. Device communication is handled through HiveMQ Cloud MQTT.

## Current Status

- Phase 1 repository structure and dependency setup: complete.
- Database schema, migrations, seed data, and design documentation: complete and validated.
- Phase 2 React/Vite frontend interface: complete with responsive resident and administrator workspaces.
- Phase 3 backend foundation: complete with Express bootstrap, PostgreSQL access, JWT authentication, validation, error handling, rate limiting, and profile endpoints.
- Database schema, migrations, seed data, and design documentation: complete and validated.
- Phase 2 React/Vite frontend interface: complete with responsive resident and administrator workspaces.
- Phase 3 backend foundation: complete with Express bootstrap, PostgreSQL access, JWT authentication, validation, error handling, rate limiting, and profile endpoints.
- Phase 4 backend modules: implemented for water readings, allowances, penalties, payments, devices, pump commands, administrator reports, Razorpay order creation/signature verification, webhook handling, MQTT configuration, and billing jobs. Backend unit tests pass.
- Frontend service layer: ready to consume the implemented backend endpoints; mock-data fallback remains for endpoints not yet connected or when the backend is unavailable.
- Razorpay live credentials, MQTT broker connection, water telemetry ingestion, and firmware integration: pending later configuration.

## Technology Stack

| Layer      | Technology                              |
| ---------- | --------------------------------------- |
| Frontend   | React.js, Vite, JavaScript, CSS         |
| Backend    | Node.js, Express.js, REST APIs          |
| Database   | PostgreSQL                              |
| Payments   | Razorpay (Test Mode, pending)           |
| IoT        | HiveMQ Cloud MQTT (pending)             |
| Hardware   | ESP32, water flow sensor, relay, pump   |

## Implemented Features

### Frontend

- Blue and white responsive design system with sidebar, top bar, cards, charts, tables, modals, and mobile navigation.
- Login and registration with validation, password visibility controls, and demo-account shortcuts.
- Resident dashboard with usage summary, daily/weekly/monthly charts, pump status, penalty summary, and recent readings.
- Water usage history with daily, weekly, and monthly views, date-range filters, and CSV export.
- Payments page with penalty breakdown, simulated success/failure checkout, and local payment history.
- Device status page with meter details, connectivity, pump authorization, and activity timeline.
- Profile editing with demo-session persistence.
- Administrator overview with network statistics, device health, at-risk households, and recent payments.
- Administrator pages for households, devices, allowances, penalties, payments, and reports.
- Mock data is isolated in `frontend/src/data/mockData.js`; UI components do not embed data.
- Axios service modules live in `frontend/src/services/` and fall back to mock data when a backend endpoint is not implemented.

### Backend Foundation

- Express 5 application bootstrap with Helmet, CORS, JSON limits, and rate limiting.
- PostgreSQL pool, query helper, transactions, connection check, and graceful shutdown.
- JWT authentication with issuer validation and Bearer tokens.
- bcrypt password hashing with configurable rounds.
- Registration, login, current-user, and profile endpoints.
- Request validation with express-validator and centralized error responses.
- Authentication and administrator authorization middleware ready for later modules.

### Database

- Eight tables: users, devices, water allowances, water readings, penalties, payments, pump commands, and audit logs.
- Foreign keys, unique event IDs, indexes, check constraints, and `updated_at` triggers.
- Idempotent seed data with three demo accounts, two devices, allowances, readings, penalties, payments, pump commands, and audit logs.
- Incremental migrations `001` through `008`.

## Repository Layout

```text
groundwater-management-system/
  frontend/      React + Vite resident and administrator interface
  backend/       Express REST API foundation
  database/      PostgreSQL schema, seeds, and migrations
  embedded-c/    Firmware integration placeholder (separate team)
  docs/          Architecture, database, API, MQTT, hardware, and payment documentation
```

## Prerequisites

- Node.js 22.12 or newer
- npm
- PostgreSQL 18 or another compatible PostgreSQL version

## Setup

### 1. Database

Create the database and apply the schema and seed data:

```bash
createdb -U postgres groundwater_management
psql -U postgres -d groundwater_management -f database/schema.sql
psql -U postgres -d groundwater_management -f database/seed.sql
```

Alternatively apply the incremental migrations in order:

```bash
psql -U postgres -d groundwater_management -f database/migrations/001_create_users.sql
psql -U postgres -d groundwater_management -f database/migrations/002_create_devices.sql
psql -U postgres -d groundwater_management -f database/migrations/003_create_water_allowances.sql
psql -U postgres -d groundwater_management -f database/migrations/004_create_water_readings.sql
psql -U postgres -d groundwater_management -f database/migrations/005_create_penalties.sql
psql -U postgres -d groundwater_management -f database/migrations/006_create_payments.sql
psql -U postgres -d groundwater_management -f database/migrations/007_create_pump_commands.sql
psql -U postgres -d groundwater_management -f database/migrations/008_create_audit_logs.sql
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
```

Set at least `DATABASE_URL` and `JWT_SECRET` in `backend/.env`. Then start the API:

```bash
npm run dev
```

The API listens on `http://localhost:5000` by default.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5173` by default. Set `VITE_API_BASE_URL` if the API is hosted elsewhere.

## Demo Accounts

| Role     | Email                     | Password  |
| -------- | ------------------------- | --------- |
| Admin    | admin@groundwater.local   | Admin@123 |
| Resident | aarav@example.com         | User@123  |
| Resident | meera@example.com         | User@123  |

The login page also provides one-click demo workspace buttons.

## API Foundation

| Method | Endpoint             | Auth     | Purpose                         |
| ------ | -------------------- | -------- | ------------------------------- |
| GET    | `/health`            | Public   | Service health check            |
| POST   | `/api/auth/register` | Public   | Create a resident account       |
| POST   | `/api/auth/login`    | Public   | Sign in and receive a JWT       |
| GET    | `/api/auth/me`       | Bearer   | Retrieve the current user       |
| GET    | `/api/users/profile` | Bearer   | Retrieve the current profile    |
| PUT    | `/api/users/profile` | Bearer   | Update name, phone, and address |

Success responses use:

```json
{
  "success": true,
  "message": "Request successful.",
  "data": {}
}
```

Errors use:

```json
{
  "success": false,
  "message": "Error message.",
  "code": "ERROR_CODE"
}
```

See `docs/api_documentation.md` for details.

## Demo Behavior

- When the backend is unavailable, the login page can open a demo resident or administrator session.
- Resident and administrator pages use mock data when later-phase API endpoints are not implemented.
- Payment checkout is simulated locally and never contacts Razorpay.
- No real pump command, MQTT message, or water reading is produced by the frontend.
- The backend remains authoritative for authentication and all future allowance, payment, and pump decisions.

## Architecture Rules

- The frontend communicates with the backend only through REST APIs.
- The frontend never connects directly to PostgreSQL.
- The backend owns all database operations.
- The backend communicates with the ESP32 through HiveMQ Cloud MQTT.
- Razorpay payment verification happens only on the backend.
- Pump authorization is granted only after backend-verified payment.
- Embedded C firmware is developed and integrated separately.
- Secrets never belong in the frontend or the repository.

## Next Phases

1. Implement allowance, water usage, penalty, payment, device, and administrator API modules.
2. Add Razorpay test-mode order creation, signature verification, and webhook handling.
3. Integrate MQTT ingestion, duplicate event handling, and pump command authorization.
4. Connect the frontend service layer to the completed backend endpoints.
5. Add automated backend and frontend tests, CI checks, and deployment configuration.
6. Integrate the separately developed ESP32 firmware.

## Development Notes

- Run the backend and frontend in separate terminals during local development.
- Keep `backend/.env` and other secret files out of version control.
- Apply database migrations in order before starting the backend.
- Use the demo accounts above to explore the resident and administrator workspaces.
- Restart the backend after changing environment variables so the new values are loaded.
- Clear browser local storage if a stale demo session prevents you from switching accounts.
- Check the browser console and the backend terminal together when debugging API requests.
- Prefer small, focused commits so each change is easy to review and revert.

## Environment Variables

The backend reads its configuration from `backend/.env`. The most important values are:

| Variable            | Purpose                                              |
| ------------------- | ---------------------------------------------------- |
| `DATABASE_URL`      | PostgreSQL connection string                         |
| `JWT_SECRET`        | Secret used to sign and verify access tokens         |
| `PORT`              | Port the Express API listens on (default `5000`)     |
| `RAZORPAY_KEY_ID`   | Razorpay key identifier (test mode)                  |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret (test mode)                    |
| `MQTT_BROKER_URL`   | HiveMQ Cloud broker URL                              |
| `MQTT_USERNAME`     | MQTT broker username                                 |
| `MQTT_PASSWORD`     | MQTT broker password                                 |

The frontend reads `VITE_API_BASE_URL` from `frontend/.env` to locate the API.

## Troubleshooting

- **Database connection refused:** confirm PostgreSQL is running and `DATABASE_URL` matches your local instance.
- **Migrations fail:** apply them in numeric order and check that the target database is empty or already up to date.
- **Login returns 401:** verify the seeded demo accounts exist and that `JWT_SECRET` is set.
- **Frontend shows mock data:** the backend may be offline, or `VITE_API_BASE_URL` may point to the wrong host.
- **CORS errors:** ensure the frontend origin is allowed by the backend configuration.
- **Port already in use:** stop the conflicting process or change `PORT` / the Vite port.

## Testing

- Backend unit tests live under `backend/tests/` and can be run from the `backend` directory.
- Frontend checks can be run from the `frontend` directory with the scripts defined in `package.json`.
- Run the relevant checks before opening a pull request.

## Project Goals

- Give residents clear, real-time visibility into their household water usage.
- Enforce allowances fairly and transparently.
- Automate penalty calculation and payment verification.
- Restore supply only after a payment has been verified by the backend.
- Provide administrators with the reports needed to manage the network.

## Contributing

1. Create a feature branch from `main`.
2. Make focused changes with clear commit messages.
3. Verify the backend and frontend still start cleanly.
4. Open a pull request describing the change and any setup steps.

## License

This project is developed for academic purposes. Add a license file before distributing or reusing the code outside the project.
