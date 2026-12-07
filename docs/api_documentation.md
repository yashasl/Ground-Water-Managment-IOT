# API Documentation

The Express API exposes the water-monitoring, allowance, penalty, payment,
device, dashboard, and administration flows.

- Base URL: `http://localhost:5000`
- API prefix: `/api`
- Public health: `/health` and `/api/health`
- Authentication: `Authorization: Bearer <jwt>`
- Content type: `application/json`

Integration-specific details are in
[mqtt-integration.md](./mqtt-integration.md) and
[razorpay-integration.md](./razorpay-integration.md).

## Response envelope

Successful responses:

```json
{
  "success": true,
  "message": "Request successful.",
  "data": {}
}
```

Errors:

```json
{
  "success": false,
  "message": "Error message.",
  "code": "ERROR_CODE"
}
```

Validation errors include `details` entries with the field, message, and
location. Common HTTP statuses are `400` (invalid input), `401` (missing/expired
JWT), `403` (administrator required), `404`, `409` (state conflict such as an
already-paid penalty or restricted pump), `429` (rate limited), and `503`
(integration not configured).

## Authentication

### POST `/api/auth/register`

Creates a resident account. Public and rate limited.

```json
{
  "name": "Asha Rao",
  "email": "asha@example.com",
  "password": "a-strong-password",
  "phone": "+91 9876543210",
  "address": "12 Lake Road"
}
```

Returns the user and a JWT.

### POST `/api/auth/login`

```json
{
  "email": "asha@example.com",
  "password": "a-strong-password"
}
```

Returns the user and a JWT.

### GET `/api/auth/me`

Returns the authenticated user.

### GET `/api/users/profile`

Returns the current profile.

### PUT `/api/users/profile`

Updates name, phone, and/or address. Email and role changes are not accepted
through this route.

## Water usage

All routes require a resident JWT. Administrators can use dashboard/admin
routes instead of impersonating a resident.

### GET `/api/water/summary`

Optional query: `month`, `year`.

Returns current-cycle consumed, allowance, remaining, percentage, excess,
average daily use, projection, reading count, and period labels.

### GET `/api/water/history`

Query: `start_date`, `end_date` (ISO 8601), `limit`, `offset`.

Returns readings, daily aggregates, weekly aggregates, monthly aggregates, and
the current usage summary.

### GET `/api/water/readings`

Query: `device_id` (optional), date range, limit, offset.

Returns raw readings for the authenticated household. A device ID must belong to
that household.

### POST `/api/water/readings`

Records a reading from a signed-in resident's own device. The normal device path
is MQTT; this endpoint is useful for simulators and local integration tests.

```json
{
  "device_id": "11111111-1111-4111-8111-111111111111",
  "event_id": "GW-ESP32-001-1042",
  "sequence_number": 1042,
  "delta_litres": 2.45,
  "cumulative_litres": 84213.2,
  "device_timestamp": "2026-12-04T10:15:30.000Z"
}
```

A unique event ID is deduplicated. The household is verified from the device
ownership; a request cannot record against another household.

## Allowances and penalties

### GET `/api/allowances` (administrator)

Lists allowances. Optional `user_id`, `limit`, `offset`.

### GET `/api/allowances/current` (administrator)

Requires `user_id` query; optional `month`, `year`. Returns the applicable
allowance for that household and period.

### PUT `/api/allowances/:userId` (administrator)

```json
{
  "monthly_allowance_litres": 12000,
  "penalty_rate_per_litre": 0.05,
  "warning_threshold_percent": 90,
  "effective_month": 12,
  "effective_year": 2026
}
```

Updates the allowance, recalculates the current-period penalty, and re-evaluates
pump access.

### GET `/api/penalties`

Resident's penalty records. Optional `status`, `limit`, `offset`.

### GET `/api/penalties/:id`

A resident can view only their own penalty; administrators can view any.

### POST `/api/penalties/generate` (administrator)

```json
{
  "user_id": "22222222-2222-4222-8222-222222222222",
  "billing_month": 12,
  "billing_year": 2026
}
```

Recalculates/generates a penalty for a period. Returns `400 NO_PENALTY_DUE` when
usage is within the allowance.

### PUT `/api/penalties/:id/pay` (administrator)

Marks an unpaid penalty paid as a manual settlement. This does not create a
Razorpay payment record. The backend re-checks remaining penalties before
authorizing any pump.

### PUT `/api/penalties/:id/waive` (administrator)

Waives an unpaid penalty and re-checks pump access.

## Payments

See [razorpay-integration.md](./razorpay-integration.md) for the full flow.

All routes below require a resident/administrator JWT.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/payments/config` | Public Razorpay config for authenticated UI |
| POST | `/api/payments/create-order` | Create/reuse a Razorpay order from a penalty |
| POST | `/api/payments/verify` | Verify Checkout signature and captured payment |
| GET | `/api/payments/outstanding` | Oldest unpaid penalty |
| GET | `/api/payments/history` | Payment history |
| GET | `/api/payments/summary` | Paid/outstanding totals |
| GET | `/api/payments` | Payment list |
| POST | `/api/payments` | Legacy order-creation alias |
| GET | `/api/payments/:id` | Payment detail |

`POST /api/payments/create-order` accepts `penalty_id`; `amount` is ignored.
`POST /api/payments/verify` accepts `order_id`, `payment_id`, and `signature`.
The backend never trusts a client-supplied success status or amount.

## Devices and pump commands

### GET `/api/devices`

Returns devices for the resident, or a paginated device list for an administrator.

### GET `/api/devices/status`

Resident device status. Includes linked state, pump state, connectivity,
last-seen time, diagnostics, recent activity, and readings today.

### POST `/api/devices` (administrator)

```json
{
  "user_id": "22222222-2222-4222-8222-222222222222",
  "device_name": "Kitchen meter",
  "device_identifier": "GW-ESP32-001",
  "mqtt_client_id": "gw-esp32-001"
}
```

`user_id` must refer to a real resident account. Device identifiers must be
unique and match `^[A-Za-z0-9_-]{3,64}$`.

### GET `/api/devices/:id`

Resident-owned device or any device for an administrator.

### PUT `/api/devices/:id/status` (administrator)

Updates connection status, last seen, pump state, firmware, last error, or
stored last-status JSON. Intended for diagnostics/simulators.

### POST `/api/devices/:id/pump/authorize` (administrator)

Request body: `reason` and optional `expires_at`. Returns `409 PUMP_RESTRICTED`
while any unpaid penalty remains for the household.

### POST `/api/devices/:id/pump/revoke` (administrator)

Persists and publishes a restriction command.

### GET `/api/devices/:id/commands`

Lists pump command history for a device the user owns (administrators can view
any device).

### PUT `/api/devices/commands/:commandId/acknowledge` (administrator)

```json
{
  "status": "acknowledged"
}
```

Valid values: `acknowledged`, `failed`, `expired`. Device MQTT acknowledgement
is the normal production path.

## Dashboard and reports

### GET `/api/dashboard/user`

Resident dashboard data: current usage, daily/weekly/monthly usage, recent
readings, outstanding penalty, payment summary, device state, and alerts.

### GET `/api/admin/dashboard` (administrator)

Network stats, usage charts, households, devices, alerts, and recent payments.

### GET `/api/admin/reports` (administrator)

Optional `month`, `year`. Returns summary, monthly trend, top consumers, status
distribution, and collection figures.

## Administration

All routes require an administrator JWT.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/households` | Household list with usage/penalty context |
| GET | `/api/admin/users` | Paginated user list |
| PUT | `/api/admin/users/:userId/status` | Set `active`/`inactive` account status |
| GET | `/api/admin/devices` | Paginated device register |
| GET | `/api/admin/allowances` | Allowance list |
| PUT | `/api/admin/allowances/:userId` | Update allowance and recalculate |
| GET | `/api/admin/penalties` | Penalty register |
| GET | `/api/admin/payments` | Payment register |
| GET | `/api/admin/dashboard` | Admin dashboard |
| GET | `/api/admin/reports` | Reports |

## Health and errors

### GET `/health`, GET `/api/health`

Public health check; returns status and timestamp.

### GET unknown path

Returns the standard `404` error envelope.

## Security notes

- JWTs are signed by the backend and must be sent in the `Authorization` header.
- Administrators are authorized by the backend role check, not by the frontend.
- Razorpay secrets and MQTT connection settings are never returned by the API.
- MQTT is not exposed through the frontend.
- Pump authorization is checked against stored penalties at action time.
- Checkout payments are verified from the Razorpay signature and a fresh
  gateway payment lookup; no webhook endpoint is exposed.


## Water entitlement and additional-water purchases

All require `Authorization: Bearer <token>` except the webhook.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/water/entitlement` | `{ entitlement: { freeAllowanceLitres, consumedLitres, remainingFreeLitres, purchasedLitres, paidUsedLitres, remainingPaidLitres, overdrawnLitres, totalAvailableLitres, exhausted, reason, period, resetsAt } }` |
| GET | `/api/water-purchases/options` | `pricing` { pricePerLitrePaise, pricePerLitre, minLitres, maxLitres, litreStep }, Razorpay state, current entitlement |
| POST | `/api/water-purchases/orders` | Body `{ "litres": 7 }`. Amount = litres x `WATER_PRICE_PER_LITRE_PAISE`, computed on the server; 400 `INVALID_LITRES` for bad input; 503 `WATER_PURCHASE_NOT_CONFIGURED` when the price is 0 |
| POST | `/api/events/ticket` | Returns a 60-second, single-use ticket for the live stream |
| GET | `/api/events?ticket=...` | Server-Sent Events stream for the ticket's household only. Events: `ready`, `update` `{ types: ["reading"\|"device"\|"pump"\|"payment"], at }`; the client re-loads via the normal APIs |
| POST | `/api/water-purchases/verify` | Body `{ order_id, payment_id, signature }`. Verifies signature, fetches the captured payment, credits once |
| GET | `/api/water-purchases` | Purchase history |
| POST | `/api/payments/webhook` | Razorpay webhook. Raw body, `X-Razorpay-Signature` HMAC with `RAZORPAY_WEBHOOK_SECRET`; 503 when the secret is blank |

`GET /api/dashboard/user` now also returns `entitlement`.
