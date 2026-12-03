# API Documentation

This document covers the backend foundation implemented in Phase 3. Later modules for water usage, allowances, penalties, devices, pump commands, Razorpay, and MQTT are planned for subsequent phases.

## Base URL

Local development:

```
http://localhost:5000
```

API prefix: `/api`  
Root health: `/health`

## Authentication

Authorization header for protected routes:

```
Authorization: Bearer <access_token>
```

Tokens are signed JWTs issued during registration or login.

## Response Envelope

Successful responses:

```json
{
  "success": true,
  "message": "Request successful.",
  "data": {}
}
```

Error responses:

```json
{
  "success": false,
  "message": "Error message.",
  "code": "ERROR_CODE"
}
```

Validation errors:

```json
{
  "success": false,
  "message": "Request validation failed.",
  "code": "VALIDATION_ERROR",
  "details": [
    {
      "field": "email",
      "message": "Enter a valid email address.",
      "location": "body"
    }
  ]
}
```

## Endpoints

### GET /health

Public health check.

Response:

```json
{
  "success": true,
  "message": "API is running.",
  "data": {
    "status": "ok",
    "timestamp": "2026-12-03T08:51:50.916Z"
  }
}
```

### POST /api/auth/register

Creates a new resident account. Required fields: `name`, `email`, `password`, `role`.

- `name`: 2 to 120 characters.
- `email`: valid email address.
- `password`: 8 to 72 characters, must include uppercase and number.
- `role`: `resident` or `admin`.

Response `201`:

```json
{
  "success": true,
  "message": "User registered successfully.",
  "data": {
    "user": {
      "id": "uuid",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "resident",
      "account_status": "active",
      "created_at": "..."
    },
    "token": "jwt_access_token"
  }
}
```

### POST /api/auth/login

Authenticates a resident or administrator. Required fields: `email`, `password`.

Response `200`:

```json
{
  "success": true,
  "message": "Login successful.",
  "data": {
    "user": {
      "id": "uuid",
      "name": "System Administrator",
      "email": "admin@groundwater.local",
      "role": "admin",
      "account_status": "active"
    },
    "token": "jwt_access_token"
  }
}
```

Error `401`:

```json
{
  "success": false,
  "message": "Invalid email or password.",
  "code": "INVALID_CREDENTIALS"
}
```

### GET /api/auth/me

Returns the current authenticated user. Requires `Authorization: Bearer <token>`.

Response `200`:

```json
{
  "success": true,
  "message": "Authenticated user retrieved.",
  "data": {
    "user": {
      "id": "uuid",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "phone": "+91 90000 00000",
      "address": "Block A, House 4",
      "role": "resident",
      "account_status": "active",
      "created_at": "...",
      "updated_at": "..."
    }
  }
}
```

Error `401` when missing or invalid token:

```json
{
  "success": false,
  "message": "Authentication required.",
  "code": "AUTH_REQUIRED"
}
```

### GET /api/users/profile

Returns the authenticated user's profile. Equivalent to `/api/auth/me` for the current user.

### PUT /api/users/profile

Updates `name`, `phone`, and `address`. Requires `Authorization: Bearer <token>`.

Request:

```json
{
  "name": "Aarav Sharma",
  "phone": "+91 90000 00000",
  "address": "Block A, House 4"
}
```

Response `200`:

```json
{
  "success": true,
  "message": "Profile updated successfully.",
  "data": {
    "user": {
      "id": "uuid",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "phone": "+91 90000 00000",
      "address": "Block A, House 4",
      "role": "resident",
      "account_status": "active",
      "updated_at": "..."
    }
  }
}
```

## Error Codes

| Code | Meaning |
| --- | --- |
| `INVALID_CREDENTIALS` | Email or password is wrong. |
| `AUTH_REQUIRED` | Missing or invalid bearer token. |
| `FORBIDDEN` | Authenticated but not authorized for the route. |
| `VALIDATION_ERROR` | Request body failed schema validation. |
| `USER_NOT_FOUND` | Requested user does not exist. |
| `EMAIL_ALREADY_EXISTS` | Registration email is already registered. |

## Phase 4 Endpoints

### Water usage

| Method | Endpoint | Auth | Purpose |
| ------ | -------- | ---- | ------- |
| GET | `/api/water/summary` | Bearer | Current billing-cycle summary for the resident |
| GET | `/api/water/history` | Bearer | Readings and daily usage history with optional date range |
| GET | `/api/water/readings` | Bearer | Paginated readings for the current user |
| POST | `/api/water/readings` | Bearer | Record a water reading (deduplicated by `event_id`) |

Reading ingestion body:

```json
{
  "device_id": "uuid",
  "event_id": "optional_unique_event_id",
  "sequence_number": 1,
  "delta_litres": 810,
  "cumulative_litres": 810,
  "device_timestamp": "2026-12-03T09:42:00Z"
}
```

### Allowances (administrator)

| Method | Endpoint | Auth | Purpose |
| ------ | -------- | ---- | ------- |
| GET | `/api/allowances` | Bearer + admin | List allowances with optional `user_id` |
| GET | `/api/allowances/current` | Bearer | Current allowance for the signed-in resident |
| PUT | `/api/allowances/:userId` | Bearer + admin | Create or update a household allowance for a period |

Allowance body:

```json
{
  "monthly_allowance_litres": 10000,
  "penalty_rate_per_litre": 0.05,
  "warning_threshold_percent": 80,
  "effective_month": 12,
  "effective_year": 2026
}
```

### Penalties

| Method | Endpoint | Auth | Purpose |
| ------ | -------- | ---- | ------- |
| GET | `/api/penalties` | Bearer | Resident penalties, optional `status` filter |
| GET | `/api/penalties/:id` | Bearer | Penalty detail |
| POST | `/api/penalties/generate` | Bearer + admin | Generate a penalty for a user and billing period |
| PUT | `/api/penalties/:id/pay` | Bearer + admin | Mark a penalty paid |
| PUT | `/api/penalties/:id/waive` | Bearer + admin | Waive a penalty |

Generate body:

```json
{
  "user_id": "uuid",
  "allowance_id": "uuid",
  "billing_month": 12,
  "billing_year": 2026
}
```

### Payments

| Method | Endpoint | Auth | Purpose |
| ------ | -------- | ---- | ------- |
| POST | `/api/payments` | Bearer | Create a Razorpay order for a penalty |
| POST | `/api/payments/demo-order` | Bearer | Create a demo payment order without Razorpay |
| POST | `/api/payments/verify` | Bearer | Verify Razorpay signature and mark payment paid |
| GET | `/api/payments` | Bearer | Resident payment history |
| GET | `/api/payments/:id` | Bearer | Payment detail |
| GET | `/api/payments/outstanding` | Bearer | Current outstanding unpaid penalty |
| GET | `/api/payments/history` | Bearer | Resident payment history |
| GET | `/api/payments/summary` | Bearer | Resident payment totals |
| POST | `/api/webhooks/razorpay` | Public | Razorpay webhook (backend signature verification only) |

Create payment body:

```json
{
  "penalty_id": "uuid",
  "amount": 70,
  "currency": "INR"
}
```

Verify body:

```json
{
  "order_id": "order_...",
  "payment_id": "pay_...",
  "signature": "razorpay_signature"
}
```

### Devices and pump commands

| Method | Endpoint | Auth | Purpose |
| ------ | -------- | ---- | ------- |
| GET | `/api/devices` | Bearer | Resident devices or all devices for administrators |
| POST | `/api/devices` | Bearer + admin | Register a device |
| GET | `/api/devices/:id` | Bearer | Device detail |
| PUT | `/api/devices/:id/status` | Bearer + admin | Update device connection status |
| POST | `/api/devices/:id/pump/authorize` | Bearer + admin | Authorize pump for a device |
| POST | `/api/devices/:id/pump/revoke` | Bearer + admin | Revoke pump authorization |
| GET | `/api/devices/:id/commands` | Bearer | Pump command history |
| PUT | `/api/devices/commands/:commandId/acknowledge` | Bearer | Acknowledge a pump command |

### Administrator

| Method | Endpoint | Auth | Purpose |
| ------ | -------- | ---- | ------- |
| GET | `/api/admin/dashboard` | Bearer + admin | System statistics |
| GET | `/api/admin/users` | Bearer + admin | List users with search/role/status filters |
| PUT | `/api/admin/users/:userId/status` | Bearer + admin | Set account status |
| GET | `/api/admin/devices` | Bearer + admin | List all devices |
| GET | `/api/admin/penalties` | Bearer + admin | List all penalties |
| GET | `/api/admin/payments` | Bearer + admin | List all payments |
| GET | `/api/admin/reports` | Bearer + admin | Monthly consumption, penalty, and payment report |

## Demo Credentials

| Role | Email | Password |
| --- | --- | --- |
| Administrator | admin@groundwater.local | Admin@123 |
| Resident | aarav@example.com | User@123 |
| Resident | meera@example.com | User@123 |

## Planned Modules

- Water readings and daily/weekly/monthly aggregation
- Water allowances and allowance enforcement
- Penalties for excess usage
- Device registration and status
- Pump authorization after payment verification
- Razorpay orders, signature verification, and webhooks
- MQTT telemetry ingestion and command publishing
- Administrator reporting exports

## Security Notes

- JWT secret must be configured in `backend/.env` and never committed.
- Razorpay and MQTT credentials must remain backend-only.
- Passwords are hashed with bcrypt before storage.
- Protected endpoints reject missing or invalid bearer tokens with `401`.
