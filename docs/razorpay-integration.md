# Razorpay Integration

The backend integrates Razorpay in **test mode only** until live mode is
explicitly approved. The browser uses Razorpay Checkout with the public key ID;
the backend creates the order, verifies the signature, fetches the captured
payment from Razorpay, and commits the payment/penalty changes in SQLite.

The frontend never sends a trusted amount or payment status. Both are ignored or
recomputed by the backend.

Payment confirmation has two independent, idempotent paths:

1. **Synchronous Checkout verify** (`POST /api/payments/verify` for penalties,
   `POST /api/water-purchases/verify` for additional water). Works on
   `localhost` with no public URL.
2. **Signed webhook** (`POST /api/payments/webhook`), added for CLAUDE.md
   section 7. It is optional: it needs `RAZORPAY_WEBHOOK_SECRET` and a public
   HTTPS URL (or tunnel). With a blank secret the endpoint rejects every event.
   It confirms a payment when the browser never reaches the verify call.

Both paths go through the same transactional credit function, so a payment is
applied exactly once whichever arrives first (see section 10).

## 1. Configuration

Backend-only values in `backend/.env`:

```dotenv
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
RAZORPAY_CURRENCY=INR
RAZORPAY_ALLOW_LIVE=false
```

Frontend public value in `frontend/.env`:

```dotenv
VITE_RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
```

Rules:

- `RAZORPAY_KEY_ID` must begin with `rzp_test_` while live mode is unapproved.
  A live or non-test key causes a startup error unless
  `RAZORPAY_ALLOW_LIVE=true`.
- `RAZORPAY_KEY_SECRET` must never be exposed to Vite or the browser.
- The public key in `VITE_RAZORPAY_KEY_ID` must match the backend key. The
  payment page checks this before opening Checkout.
- If key ID/secret are absent, the API still starts and payment endpoints return
  `503 RAZORPAY_NOT_CONFIGURED`.

## 2. Payment lifecycle

1. The resident opens the payment page.
2. The frontend calls `POST /api/payments/create-order` with a penalty ID.
3. The backend loads the penalty from SQLite, verifies that it belongs to
   the authenticated user and is still unpaid, and computes the amount from
   `penalties.penalty_amount`. Amounts from the request are ignored.
4. The backend creates a Razorpay order in paise with the configured currency.
5. The Razorpay order is stored in `payments` with status `created`.
6. The frontend opens Checkout using the returned order ID and public key.
7. On Checkout success, the frontend calls `POST /api/payments/verify`.
8. The backend:
   - verifies the Razorpay signature over `order_id|payment_id`;
   - fetches the payment from Razorpay;
   - confirms the gateway order ID, captured status, amount, and currency;
   - updates the payment and linked penalty in one SQLite transaction;
   - marks the payment paid and clears only the linked penalty;
   - evaluates all remaining unpaid penalties and re-issues pump access or a
     restriction command.

A successful verification response includes the payment, formatted penalty,
pump status, and `alreadyProcessed` flag. If verification fails after Checkout
has captured money, do not ask the user to pay again blindly. Check the Razorpay
dashboard and the local `payments` records first.

### Limitations without a webhook

If `RAZORPAY_WEBHOOK_SECRET` is blank (the local default):

- If the browser closes before `/api/payments/verify`, the payment may remain
  `pending` in SQLite even though Razorpay captured it.
- Failed-payment updates and refunds do not sync automatically.
- These cases require manual reconciliation from the Razorpay dashboard and the
  payment/penalty administration flow.

## 3. API endpoints

All payment routes require:

```http
Authorization: Bearer <jwt>
Content-Type: application/json
```

### GET `/api/payments/config`

Returns public configuration to authenticated users:

```json
{
  "success": true,
  "data": {
    "configured": true,
    "testMode": true,
    "keyId": "rzp_test_xxxxxxxxxxxxx",
    "currency": "INR"
  }
}
```

Only the public key ID is returned. The secret is never serialized.

### GET `/api/payments/outstanding`

Returns the oldest unpaid penalty, or `null`:

```json
{
  "success": true,
  "data": {
    "penalty": {
      "id": "11111111-1111-4111-8111-111111111111",
      "period": "2026-12",
      "allowance": 10000,
      "consumed": 11400,
      "excess": 1400,
      "rate": 0.05,
      "amount": 70,
      "status": "unpaid",
      "dueDate": "31 Dec 2026"
    }
  }
}
```

### POST `/api/payments/create-order`

Request:

```json
{
  "penalty_id": "11111111-1111-4111-8111-111111111111",
  "currency": "INR"
}
```

`amount` is accepted but deliberately ignored. The payable amount is always
read from SQLite.

Successful response (`201`):

```json
{
  "success": true,
  "data": {
    "order": {
      "id": "order_xxxxxxxxxxxxx",
      "amount": 7000,
      "amountPaise": 7000,
      "currency": "INR",
      "status": "created"
    },
    "orderId": "order_xxxxxxxxxxxxx",
    "keyId": "rzp_test_xxxxxxxxxxxxx",
    "amount": 70,
    "currency": "INR",
    "mode": "test",
    "penalty": {
      "id": "11111111-1111-4111-8111-111111111111",
      "amount": 70,
      "status": "unpaid"
    }
  }
}
```

`order.amount` is in paise. Razorpay Checkout must use that value. A partial
unique index (`idx_payments_one_active_per_penalty`) prevents more than one
active (`created`/`pending`) Razorpay order for the same penalty. An active
order is reused only when its stored amount and currency still match the
current SQLite penalty; a recalculated penalty retires the stale order and
creates a fresh one for the current amount.

### POST `/api/payments/verify`

Request:

```json
{
  "order_id": "order_xxxxxxxxxxxxx",
  "payment_id": "pay_xxxxxxxxxxxxx",
  "signature": "checkout_signature_from_razorpay"
}
```

The backend verifies the signature and gateway payment; it does not trust the
request's amount, status, or penalty. Successful processing returns the payment,
penalty, and pump status. Repeated verification of the same paid order is
idempotent, but the signature is still validated and the payment ID cannot be
changed to a different successful payment.

### GET `/api/payments/history`, `/summary`, `/`

Return payment history/summary for the authenticated household. The legacy
`POST /api/payments` route is an alias for order creation and still calculates
the amount from the database.

## 4. Penalty and pump rules

- Paying a penalty clears **only that penalty**.
- The backend then counts all remaining unpaid penalties.
- If any unpaid penalty remains, every household device receives an
  `OUTSTANDING_PENALTY` restriction command.
- If none remain, the backend authorizes the household devices with
  `PAYMENT_CONFIRMED`.
- A manually marked-paid penalty does not create a Razorpay payment record. It is
  a separate administrative settlement. It still triggers the same pump
  re-evaluation.
- An administrator cannot manually authorize a pump while an unpaid penalty
  exists; the API returns `409 PUMP_RESTRICTED`.
- Expired pump commands are treated as restricted, not authorized.

Payment and penalty updates are committed in one SQLite transaction. The
pump command is issued after that commit and remains recorded even if MQTT is
offline; pending commands are resent after reconnect.

## 5. Idempotency and duplicate prevention

- `payments.razorpay_order_id` is unique.
- `payments.razorpay_payment_id` is unique.
- A partial unique index allows only one active (`created`/`pending`) payment per
  penalty.
- A paid order with a different payment ID is rejected with
  `409 PAYMENT_ID_MISMATCH`.
- A refunded payment cannot be captured again.
- The checkout signature is always verified, including idempotent retries.
- The gateway amount and currency must match the stored payment.
- Penalty payment state is re-checked inside the same SQLite transaction before
  it is cleared.

## 6. Refunds and manual settlement

Refunds are not processed automatically because there is no webhook. Use the
Razorpay dashboard for the refund itself, then reconcile the local records with
the approved administrative procedure. Before production, decide:

- whether partial refunds are allowed;
- whether a refund should reopen the whole penalty, a pro-rata amount, or
  require administrator review;
- whether a refund should automatically revoke pump access;
- how manually settled penalties interact with a later refund of a Razorpay
  payment for the same penalty.

An administrator may mark a penalty paid while a Razorpay order for the same
penalty is still open. The penalty then has no Razorpay payment record. If the
resident later completes the open Checkout payment, the backend records the
captured payment and does not clear a second penalty (the linked penalty is
already paid), but the household has made a duplicate payment for the same
penalty. Review the gateway dashboard and refund manually until an automated
collision/refund policy is approved. Avoid marking a penalty paid while an active
order is open.

## 7. Razorpay dashboard setup

1. Switch the account to **Test Mode**.
2. Copy the test key ID and key secret into the backend.
3. Copy only the test key ID into `frontend/.env` as
   `VITE_RAZORPAY_KEY_ID`.
4. Use Razorpay test cards/UPI credentials in Checkout.
5. Confirm that Checkout is configured to capture payments automatically. The
   backend only accepts a gateway status of `captured`; it does not perform
   manual capture.
6. Optional webhook (needs a public HTTPS URL or tunnel): create one pointing
   at `https://<public-host>/api/payments/webhook` with the events
   `payment.captured`, `order.paid` and `payment.failed`, and put its secret in
   `RAZORPAY_WEBHOOK_SECRET` in `backend/.env` only.

## 8. Tests

Normal unit/signature tests:

```powershell
cd backend
npm test -- --runInBand
```

Credential-backed test-mode order creation (does not require a browser):

```powershell
$env:RUN_CREDENTIAL_INTEGRATION_TESTS = 'true'
npm run test:integration
```

The credential test asserts a `rzp_test_` key, creates a test Razorpay order,
and checks the order ID/amount. Live keys are rejected by the test assertion and
by backend startup while `RAZORPAY_ALLOW_LIVE=false`.

## 9. Live-mode approval checklist

Do not set `RAZORPAY_ALLOW_LIVE=true` or use live keys until all of these are
complete:

- Test-mode Checkout and verification accepted by the project owner.
- Database migrations applied and backed up.
- Refund policy, manual-settlement collision policy, and the manual
  reconciliation procedure approved.
- Razorpay dashboard capture settings and key rotation reviewed.
- Frontend/backend key IDs match and secrets remain server-side.
- Production monitoring and an incident/refund procedure are in place.

## 10. Additional-water purchases (prepaid entitlement)

Added to implement CLAUDE.md sections 1, 6 and 7. The penalty flow above is
unchanged and still applies independently.

### Rules

- Each household gets `FREE_ALLOWANCE_LITRES` (default **2**) free litres per
  `ALLOWANCE_PERIOD` (confirmed: **daily**, day boundary in
  `ALLOWANCE_TIMEZONE`, default Asia/Kolkata).
- When free litres and purchased litres are both used up, the backend revokes
  pump access: `FREE_ALLOWANCE_EXHAUSTED` when the household has never bought
  water, otherwise `TOTAL_WATER_BALANCE_EXHAUSTED` (earlier name
  `PAID_ENTITLEMENT_EXHAUSTED`, still recognised).
- Purchases are **any quantity at INR 2 per litre** (owner decision
  2026-12-07): `WATER_PRICE_PER_LITRE_PAISE=200`, `WATER_PURCHASE_MIN_LITRES=1`,
  `WATER_PURCHASE_MAX_LITRES=500`, `WATER_PURCHASE_LITRE_STEP=1` (whole litres).
  Amount = litres x price, computed in integer paise on the backend; the price
  used is stored on each order (`water_purchases.price_per_litre_paise`).
  Rejected: empty, 0, negative, letters, exponent notation, above the maximum,
  finer than the step.
- Purchased litres are a balance that does not expire. Usage above the free
  allowance in any period is deducted from it. Consumption is never reset by
  a payment.
- A verified purchase re-authorizes only devices that were revoked because water
  ran out (or never commanded). It never lifts an unpaid-penalty restriction or
  an administrator's revoke.

### Endpoints (authenticated)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/water/entitlement` | Free/purchased/consumed/remaining litres |
| GET | `/api/water-purchases/options` | `pricing` (price per litre, min/max litres, step) + entitlement |
| POST | `/api/water-purchases/orders` | `{ "litres": 7 }` → Razorpay order for 1400 paise. Any client amount is ignored |
| POST | `/api/water-purchases/verify` | Checkout signature + gateway fetch → credit once |
| GET | `/api/water-purchases` | Purchase history |
| POST | `/api/payments/webhook` | Unauthenticated; HMAC of raw body with `RAZORPAY_WEBHOOK_SECRET` |

### Idempotency

- `water_purchases.razorpay_order_id` and `razorpay_payment_id` are unique;
  crediting is a conditional `status <> 'paid'` update inside a transaction.
- `razorpay_webhook_events.event_id` (from `X-Razorpay-Event-Id`) is unique; a
  replay returns `duplicate: true` without reprocessing.
- Amount and currency are compared in integer paise against the stored order.
