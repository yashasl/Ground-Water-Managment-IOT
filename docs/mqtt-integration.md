# MQTT Integration

The backend connects to the configured MQTT broker over plain, unauthenticated
`mqtt://` and acts as the trust boundary between physical devices and
SQLite. Devices publish telemetry, status, and acknowledgements. The backend
publishes pump commands and records the resulting device state.

Firmware behavior is documented in
[hardware-integration.md](./hardware-integration.md). Firmware is not in this
repository, so the firmware owner still has to implement that contract.

## 1. Connection

Backend values:

```dotenv
MQTT_HOST=broker.hivemq.com
MQTT_PORT=1883
MQTT_CLIENT_ID=groundwater-backend
MQTT_TOPIC_PREFIX=groundwater
MQTT_QOS=1
```

The backend builds the broker URL as `mqtt://<MQTT_HOST>:<MQTT_PORT>` and uses
`mqtt.js` with:

- MQTT 3.1.1 (`protocolVersion: 4`)
- plain TCP, no TLS
- no MQTT username or password
- clean session
- reconnect every 5 seconds
- 15-second connect timeout
- configurable QoS, clamped to `0..2`

`MQTT_CLIENT_ID` must be unique for every running backend instance. Do not run
two instances with the same client ID.

`broker.hivemq.com` is a public unauthenticated test broker. Anyone who knows the
topic can publish or subscribe, so do not use it for sensitive production data.

MQTT is optional for HTTP startup. If `MQTT_HOST` is missing, the backend logs a
warning and skips MQTT. The REST API continues to run. If MQTT startup fails, the
HTTP API also remains up.

## 2. Topic contract

The default prefix is `groundwater`. All topics are under that prefix.

| Topic | Direction | Purpose | Default QoS | Retain |
| --- | --- | --- | --- | --- |
| `groundwater/{deviceIdentifier}/telemetry` | Device → backend | Water reading | 1 | `false` |
| `groundwater/{deviceIdentifier}/status` | Device → backend | Online/offline, pump state, firmware, errors, optional acknowledgement | 1 | `false` |
| `groundwater/{deviceIdentifier}/ack` | Device → backend | Command acknowledgement | 1 | `false` |
| `groundwater/{deviceIdentifier}/command` | Backend → device | Pump authorization/revocation | 1 | `false` |

`{deviceIdentifier}` must exactly match the `devices.device_identifier` value
registered by an administrator.

The backend subscribes to:

```text
groundwater/+/telemetry
groundwater/+/status
groundwater/+/ack
```

The backend does **not** accept commands from devices. Administrative pump
commands are created only through the backend and are persisted before
publishing.

## 3. Telemetry payload

Required:

- `deltaLitres` (number, non-negative), or `delta_litres`
- `eventId`/`event_id` **or** `sequenceNumber`/`sequence_number`

Optional:

- `deviceId`/`device_id`: if present, it must match the topic device identifier.
- `cumulativeLitres`/`cumulative_litres`/`totalLitres`: non-negative.
- `deviceTimestamp`/`device_timestamp`/`timestamp`: ISO 8601. The backend uses
  server receive time for reporting; the device timestamp is stored for audit.

Example:

```json
{
  "deviceId": "GW-ESP32-001",
  "eventId": "GW-ESP32-001-1042",
  "sequenceNumber": 1042,
  "deltaLitres": 2.45,
  "cumulativeLitres": 84213.2,
  "deviceTimestamp": "2026-12-04T10:15:30.000Z"
}
```

Validation and processing rules:

1. The topic is parsed only when it has exactly three segments under the prefix
   and ends in `telemetry`, `status`, or `ack`.
2. Arrays, non-objects, missing delta, negative numbers, invalid timestamps, and
   mismatched device IDs are rejected.
3. If no event ID is supplied, the backend derives
   `{deviceIdentifier}-{sequenceNumber}`.
4. The device identifier is looked up in SQLite. An unregistered device is
   rejected and logged.
5. The household is resolved from the registered `devices.user_id`. Any user ID
   in the payload is ignored, so a device cannot report water against another
   household.
6. The reading is inserted with a unique `event_id`. A redelivered event is
   deduplicated; the duplicate response does not create a second reading.
7. If the event ID belongs to a different device, the event is rejected as an
   event-ID conflict.
8. The reading insert, device "online/last seen" update, current-month penalty
   recalculation, and the associated database changes run in one SQLite
   transaction.
9. After the transaction, unpaid penalties are checked and the pump is
   restricted if any remain. Penalty and usage records are the source of truth;
   the backend does not trust a device's claim that it is authorized.

A single reading event is represented by the unique `event_id`. Devices should
reuse the same event ID when retrying after a reconnect or uncertain publish.

## 4. Status payload

The topic identifier determines the device. Example:

```json
{
  "status": "online",
  "pumpState": "allowed",
  "firmwareVersion": "1.0.0",
  "signal": -61,
  "ip": "192.168.1.42",
  "uptime": 86400,
  "flowRate": 12.4,
  "error": null,
  "commandId": "pump_550e8400-e29b-41d4-a716-446655440000",
  "acknowledgementStatus": "acknowledged",
  "timestamp": "2026-12-04T10:15:30.000Z"
}
```

Recognized fields:

| Field | Values | Effect |
| --- | --- | --- |
| `status` / `connectionStatus` / `connection_status` | `online`, `offline`, `unknown` | Updates connection state; omitted means `online` |
| `pumpState` / `pump_state` / `pump` | `allowed`, `restricted`, `unknown` | Updates stored pump state; common synonyms such as `on`, `off`, `running`, `revoked` are normalized |
| `firmwareVersion` / `firmware_version` / `firmware` | string | Stored on the device |
| `signal`/`rssi`, `ip`, `uptime`, `flowRate` | any JSON value | Stored inside `devices.last_status` for dashboards |
| `error` / `lastError` / `last_error` | string or null | Stored as the device error |
| `commandId` + `acknowledgementStatus` | command ID and valid ack status | Optionally acknowledges a command from the status message |

Every status message refreshes `devices.last_seen`. If a status message contains
a command ID and acknowledgement status, the backend applies the same checks as
the dedicated acknowledgement topic.

## 5. Acknowledgement payload

Example:

```json
{
  "commandId": "pump_550e8400-e29b-41d4-a716-446655440000",
  "status": "acknowledged"
}
```

Valid statuses:

- `acknowledged`: the device applied the command.
- `failed`: the device could not apply the command.
- `expired`: the device received the command after its local expiry.

The command ID is checked against the device that published the acknowledgement.
A device cannot acknowledge another device's command. A failed or expired
acknowledgement marks the device pump state as restricted. A late
acknowledgement for an older command cannot overwrite the state established by a
newer command.

The acknowledgement topic is application-level confirmation. MQTT QoS 1 is a
transport guarantee only; it does not mean the pump physically changed state.

## 6. Pump command payload

When a payment, administrative action, or penalty check changes pump access, the
backend persists a `pump_commands` row and publishes:

```json
{
  "deviceId": "GW-ESP32-001",
  "commandId": "pump_550e8400-e29b-41d4-a716-446655440000",
  "authorized": true,
  "reason": "PAYMENT_CONFIRMED",
  "issuedAt": "2026-12-04T10:15:30.000Z",
  "expiresAt": "2026-12-11T10:15:30.000Z"
}
```

Rules:

- Commands are published with `retain: false`.
- A command is persisted before publishing. A broker outage therefore leaves a
  pending command that can be resent later.
- The default lifetime is seven days (`PUMP_COMMAND_TTL_SECONDS=604800`).
- Expired commands are marked `expired` by the device monitor sweep, which runs
  every 60 seconds.
- On every MQTT reconnect, the backend resends all pending, unexpired commands.
- If the latest command was an authorization that has expired and no unpaid
  penalty exists, the next telemetry event issues a fresh `AUTO_RENEWED`
  authorization. A prior restriction/revocation is never auto-renewed.
- The HTTP API reports whether the command was published and includes a
  `publish_error` when the broker was unavailable. The persisted command remains
  the audit record.

Firmware should treat an expired, missing, malformed, mismatched, or
unauthorized command as restricted. See
[hardware-integration.md](./hardware-integration.md).

## 7. Device presence and state

- Any accepted telemetry or status message updates `connection_status` to
  `online` and refreshes `last_seen`.
- The device monitor marks devices offline after
  `DEVICE_OFFLINE_THRESHOLD_SECONDS` (default 300 seconds) without a heartbeat.
- The sweep also marks expired pump commands.
- Pump state is stored in `devices.pump_state` and the latest command is stored
  in `pump_commands`.
- Dashboard pump access is derived from the latest command and its expiry. An
  expired command is treated as restricted, not authorized.

## 8. Broker exposure and topic isolation

The configured `mqtt://` broker has no MQTT authentication, TLS encryption, or
topic ACLs. Anyone who can reach the broker can publish or subscribe to the
application topics. Treat this setup as a test/development channel and never
expose the broker port directly to the internet.

The backend still validates that a topic has the expected three-segment shape,
that the device is registered, and that acknowledgements belong to the matching
device. Those checks prevent accidental cross-device writes in the application,
but they are not a substitute for broker-level security.

For a production deployment, use a private broker with TLS, authentication, and
ACLs so that each device can only:

- publish to its own `groundwater/{deviceIdentifier}/telemetry`,
  `.../status`, and `.../ack` topics;
- subscribe to its own `groundwater/{deviceIdentifier}/command` topic.

The backend needs to subscribe to the three device wildcard topics and publish
to the command topics. Do not give a device a wildcard publish permission.

The frontend never connects directly to MQTT.

## 9. Operational checks

Unit tests (no broker required):

```powershell
cd backend
npm test -- --runInBand tests/mqtt.test.js
```

Connectivity check against the configured broker (requires a reachable broker,
but no MQTT credentials):

```powershell
$env:RUN_CREDENTIAL_INTEGRATION_TESTS = 'true'
npm run test:integration
```

Hardware check (requires a registered device and the opt-in variable):

```powershell
$env:RUN_HARDWARE_INTEGRATION_TESTS = 'true'
$env:HARDWARE_DEVICE_IDENTIFIER = 'GW-ESP32-001'
npm run test:hardware
```

The hardware suite is intentionally skipped in normal CI. It verifies broker
connectivity and can observe a command; the full physical pump acknowledgement
must be verified with the real device or simulator.

## 9a. CLAUDE.md contract compatibility

The backend accepts the field names proposed in CLAUDE.md section 5 as well as
the existing ones. Nothing was renamed: confirm the final names with the
firmware owner.

- Telemetry: `sequence` (alias of `sequenceNumber`), `totalLitres` (cumulative),
  `uptimeMs` (ignored). `deltaLitres` is preferred. If only `totalLitres` is
  sent, the backend adds the difference from the previous total; a lower total
  is treated as a counter reset, and the first total is a baseline that adds 0.
- A single reading above `MAX_READING_DELTA_LITRES` (default 1000) is rejected
  as implausible.
- Status: `lastCommandId` + `acknowledged: true|false` is recorded as an
  acknowledgement (`acknowledged`/`failed`). A status with `status: "online"`
  makes the backend evaluate pump access. This is how a new device that boots
  with the pump OFF receives its first authorization.
- Current ESP32 firmware fields are also accepted:
  - telemetry `readingId` is used as the unique event ID (deduplication);
    `flowRate` and `uptimeMs` are ignored;
  - status `"status": "locked"` / `"unlocked"` means the device is online with
    the pump restricted / allowed;
  - status `"pumpOn": true|false` sets the observed pump state and takes
    precedence over the lock word.
- Presence (online/offline): the device publishes `{"deviceId":"GW001","status":"online"}`
  with **retain=true** after connecting and sets an MQTT **Last Will** of
  `{"deviceId":"GW001","status":"offline"}` (QoS 1, retain=true) on the same
  status topic. The broker publishes the Last Will when the connection drops
  (about 1.5 x keep-alive). Retained status messages are applied for presence
  only (pump state, acknowledgements and errors in them are ignored), so the
  latest presence survives a backend restart. `DEVICE_OFFLINE_THRESHOLD_SECONDS`
  (default 300, 0 = off) is a fallback for firmware without a Last Will; status
  heartbeats count as activity, so an idle device is not marked offline.
- Pump-off reasons: `FREE_ALLOWANCE_EXHAUSTED` (never bought water) and
  `TOTAL_WATER_BALANCE_EXHAUSTED` (free + purchased used up; earlier name
  `PAID_ENTITLEMENT_EXHAUSTED`). Firmware must treat every `authorized:false`
  command as relay OFF, whatever the reason.
- Pump commands carry `reason` values `WITHIN_FREE_ALLOWANCE`,
  `PAID_ENTITLEMENT_AVAILABLE`, `WATER_PURCHASE_CONFIRMED`,
  `FREE_ALLOWANCE_EXHAUSTED`, `PAID_ENTITLEMENT_EXHAUSTED`, plus the existing
  penalty/admin reasons.

**Open contract items for the firmware owner (not decided by the backend):**

- Cumulative-only telemetry delivered out of order (e.g. total 100.5 then 100)
  is indistinguishable from a counter reset without a reliable sequence/boot
  counter, and would be booked as a large reading. Prefer `deltaLitres`, or
  agree a boot counter field before relying on `totalLitres` alone.
- `acknowledged: false` is recorded as a **failed** command (pump shown as
  restricted). Confirm this matches the firmware meaning.
- Pumps are re-authorized at the daily allowance reset by a backend sweep
  every 60 seconds, so this does not depend on device heartbeats. A device
  that boots must still publish `status: "online"` to receive its first
  command.

## 10. Pending integration items

The following must still be confirmed with the firmware owner:

- A production broker and transport (TLS/authentication/ACL) if the plain
  unauthenticated test broker will not be used.
- Topic isolation for the chosen broker.
- The production `MQTT_TOPIC_PREFIX` and device identifier convention.
- The physical pump acknowledgement semantics and timeout.
- The hardware's retry/offline storage behavior.
