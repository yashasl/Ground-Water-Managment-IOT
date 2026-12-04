# System Architecture

## Components

```text
Resident/Admin browser
        │  HTTPS + JWT
        ▼
React/Vite frontend ──► Express REST API ──► SQLite
                              │
                              ├──► Razorpay test-mode API
                              └──► MQTT broker (mqtt://)
                                        ▲
                                        │ Plain MQTT
                                   ESP32 + flow sensor
```

- **Frontend** renders resident and administrator dashboards, calls the REST
  API through Axios, and opens Razorpay Checkout with the public key ID. It has
  no database access and no MQTT connection settings.
- **Backend** owns authentication, authorization, validation, business rules,
  SQLite transactions, MQTT ingestion/publishing, and Razorpay
  verification.
- **SQLite** is authoritative for users, devices, readings, allowances,
  penalties, payments, pump commands, and audit logs.
- **MQTT broker** is the device transport. The current configuration is plain,
  unauthenticated `mqtt://` on `MQTT_HOST`/`MQTT_PORT`; it provides no TLS or
  topic ACLs and is suitable only for development/testing with
  `broker.hivemq.com` or a private test broker.
- **Razorpay** is used in test mode until live-mode approval. The backend creates
  orders, verifies Checkout signatures, and fetches captured payments.
- **ESP32 firmware** publishes telemetry/status/acknowledgements and applies pump
  commands. See [hardware-integration.md](./hardware-integration.md).

## Main request flows

### Resident usage

1. The browser loads `/api/dashboard/user` or `/api/water/*` with a JWT.
2. The backend queries SQLite for the resident's devices, readings,
   allowance, penalties, payments, and latest commands.
3. The frontend renders live values. With `VITE_DEMO_MODE=false`, failures are
   surfaced instead of being replaced by mocks.

### Telemetry

1. A device publishes a reading to
   `groundwater/{deviceIdentifier}/telemetry`.
2. The backend validates the topic and payload, resolves the registered device
   and household, and rejects unregistered devices.
3. The reading is deduplicated by `event_id` and stored in one transaction with
   the current-month penalty recalculation and device presence update.
4. The backend restricts the pump if an unpaid penalty exists; it does not trust
   a user ID or authorization claim from the payload.

### Penalty payment

1. The backend reads the payable penalty amount from SQLite.
2. A Razorpay test order is created and stored.
3. Razorpay Checkout returns the signature/payment ID to the frontend.
4. The backend verifies the signature, fetches the captured gateway payment, and
   validates order, amount, and currency.
5. The payment and linked penalty are committed transactionally.
6. Remaining unpaid penalties are rechecked and pump access is authorized or
   restricted. Payment confirmation is synchronous through `/verify`.

## Trust boundaries

- The frontend is untrusted for amounts, roles, payment results, and pump state.
- The current MQTT channel is unauthenticated and unencrypted, so it is not a
  security boundary. The backend still validates that a topic/device can only
  affect the matching registered device. Use a protected broker for production.
- Razorpay secrets stay on the backend.
- Live Razorpay mode is blocked by a configuration guard until explicit approval.
- Expired, missing, malformed, or failed pump commands are treated as
  restricted.

## Deployment shape

The backend is a single Node.js process with an HTTP listener and an MQTT
client. It can run locally or be deployed behind a reverse proxy/HTTPS
terminator. SQLite is embedded in the backend process; the MQTT broker is an
external service. No public Razorpay webhook URL is required because payment
confirmation is synchronous. Use one backend MQTT client ID per running
instance.
