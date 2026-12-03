# Payment Flow

This document describes the current payment behavior and the planned Razorpay integration. Phase 2 frontend implements a simulated checkout only; Phase 3 backend implements authentication and profile endpoints. Payment modules are planned for the next backend phase.

## Current Demo Flow

1. Resident logs in or opens a demo resident session.
2. Resident navigates to Payments.
3. The page shows penalties due, with each penalty amount, status, due date, and an action button.
4. Resident selects a penalty and clicks Pay.
5. A checkout modal opens with a simulated Razorpay-style success/failure choice.
6. Selecting Success marks the payment as `paid`, records a local payment entry, clears outstanding penalties, and shows `Demo payment successful`.
7. Selecting Failure marks the payment as `failed`, keeps penalties outstanding, and shows `Demo payment failed`.
8. Resident can return to Payments to see updated status and history.

Demo payments are stored only in `frontend/src/data/mockData.js`. No real gateway, order creation, signature verification, or pump authorization is performed.

## Planned Razorpay Flow

1. Backend creates a Razorpay order for the penalty amount in test mode.
2. Frontend opens Razorpay checkout with the order ID and resident details.
3. Resident completes payment; Razorpay returns `razorpay_payment_id`, `razorpay_order_id`, and `razorpay_signature`.
4. Frontend sends the verification payload to `POST /api/payments/verify` (planned).
5. Backend verifies the Razorpay signature server-side only.
6. On verified success, backend marks the payment `paid`, clears associated penalties, and authorizes pump restoration for the household through MQTT.
7. On failure or unverified signature, backend keeps penalties outstanding and pump unauthorized.

## Data Model References

- `payments`: penalty ID, amount, currency, gateway order ID, gateway payment ID, status (`pending`, `paid`, `failed`), created/updated timestamps.
- `penalties`: user ID, excess litres, amount, status (`unpaid`, `paid`), due date.
- `pump_commands`: household ID, command (`authorize` / `revoke`), reason, status, timestamps.
- `audit_logs`: actor, action, entity, old/new values, timestamp.

## Security Rules

- Razorpay key ID and secret must exist only on the backend.
- Razorpay webhook secret must never be exposed to the frontend.
- Payment verification and pump authorization must happen only on the backend after signature verification.
- Frontend must not mark a payment as paid based on Razorpay's client redirect alone.

## Pending Implementation

- Backend payment creation, verification, and webhook endpoints.
- Razorpay test-mode configuration in `backend/.env`.
- MQTT topic for pump authorization commands.
- Frontend integration with Razorpay SDK and verified payment status.
