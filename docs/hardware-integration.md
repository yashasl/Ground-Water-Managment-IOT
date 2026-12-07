# Hardware Integration

This document describes the contract the ESP32/device firmware must implement
to work with the backend. Firmware is not kept in this repository (the former
empty `embedded-c/` placeholder folder was removed), so no existing firmware
MQTT implementation was available to modify.

The firmware and backend must agree on the topic names and payload shapes below
before the first hardware test.

When the firmware is implemented, use `WiFiClient` + `PubSubClient` (not
`WiFiClientSecure`), keep the existing Wi-Fi SSID/password configuration, and do
not send an MQTT username/password. The broker is plain `mqtt://` with no TLS.

## 1. Provisioning

Before a device can publish telemetry:

1. The household must have a resident account with a valid user UUID.
2. An administrator registers the device through the admin device page or
   `POST /api/devices`.
3. The registration supplies:
   - household `user_id`;
   - display name;
   - `device_identifier` (for example `GW-ESP32-001`);
   - unique MQTT client ID.
4. The broker host and port are configured on the backend as `MQTT_HOST` and
   `MQTT_PORT`; the same endpoint is configured in the firmware.
5. The firmware stores the broker host, port, device identifier, and Wi-Fi
   configuration locally. It does not store MQTT credentials because the broker
   is unauthenticated.

The `device_identifier` must match `^[A-Za-z0-9_-]{3,64}$`. It is the topic
segment used for every message from that device.

Do not place database credentials, JWT secrets, or Razorpay secrets in firmware.

## 2. Connectivity

Recommended connection settings:

| Setting | Value |
| --- | --- |
| Broker | Host/port configured as `MQTT_HOST` and `MQTT_PORT` |
| Protocol | MQTT 3.1.1 |
| Transport | Plain TCP `mqtt://`, default port `1883` |
| Authentication | None |
| TLS | None |
| QoS | 1 for telemetry, status, ack, and command |
| Retain | `false` for all application messages |
| Clean session | As required by the firmware MQTT client; subscriptions must be restored after reconnect |
| Keepalive | 30-60 seconds |
| Last Will | Publishes an `offline` status on unexpected disconnect |
| Reconnect | Exponential backoff with jitter |

The connection is unauthenticated and unencrypted. Use it only on a trusted
network or with a public test broker. Do not use `setCACert()` or `setInsecure()`
because there is no TLS transport. Use a unique client ID per physical device and
keep the existing Wi-Fi SSID/password handling.

## 3. Topic contract

With the default prefix `groundwater`:

| Topic | Direction | Payload |
| --- | --- | --- |
| `groundwater/{deviceIdentifier}/telemetry` | Device publishes | Water reading |
| `groundwater/{deviceIdentifier}/status` | Device publishes | Presence, pump and diagnostics |
| `groundwater/{deviceIdentifier}/ack` | Device publishes | Command acknowledgement |
| `groundwater/{deviceIdentifier}/command` | Device subscribes | Backend pump command |

Example for `GW-ESP32-001`:

```text
groundwater/GW-ESP32-001/telemetry
groundwater/GW-ESP32-001/status
groundwater/GW-ESP32-001/ack
groundwater/GW-ESP32-001/command
```

The backend does not trust a user ID from the device. The household is resolved
from the registered device record.

## 4. Telemetry contract

Publish one telemetry message per measured water increment:

```json
{
  "deviceId": "GW-ESP32-001",
  "eventId": "GW-ESP32-001-boot7-1042",
  "sequenceNumber": 1042,
  "deltaLitres": 2.45,
  "cumulativeLitres": 84213.2,
  "deviceTimestamp": "2026-12-04T10:15:30.000Z"
}
```

Required:

- `deltaLitres` (or `delta_litres`): non-negative litres for this event.
- `eventId` (or `event_id`) **or** `sequenceNumber` (or `sequence_number`).

Optional:

- `deviceId`/`device_id`: must match the topic identifier if supplied.
- `cumulativeLitres`/`cumulative_litres`/`totalLitres`.
- `deviceTimestamp`/`device_timestamp`/`timestamp`: ISO 8601. Use NTP or a
  battery-backed RTC if the timestamp is meaningful to the installation.

The backend calculates usage from the delta, not from the cumulative value. If
only a cumulative sensor total is available, the firmware must compute a
non-negative delta since the previous successfully delivered total.

### Event ID rules

The backend's `water_readings.event_id` is globally unique. A retry must reuse
the **same** event ID so the backend can deduplicate it. Do not generate a new
ID for a retry of the same reading.

A robust ID is:

```text
{deviceIdentifier}-{bootId}-{monotonicSequence}
```

`bootId` can be a random value persisted for the boot or a device boot counter.
Do not use a sequence that resets to zero on every reboot without a boot ID.

If the device has no event ID, it must send a monotonically increasing
`sequenceNumber`; the backend derives
`{deviceIdentifier}-{sequenceNumber}`. A reset sequence without a new boot
identifier can collide with an old reading and be discarded.

### Local buffering

Store unsent readings in non-volatile memory if possible. On reconnect, republish
them with their original event IDs. The backend will accept the first copy and
ignore duplicates.

## 5. Status and heartbeat contract

Publish a heartbeat every 30-60 seconds and immediately after a state change:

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
  "timestamp": "2026-12-04T10:15:30.000Z"
}
```

| Field | Allowed values | Meaning |
| --- | --- | --- |
| `status` | `online`, `offline`, `unknown` | Connection state; omitted is treated as `online` |
| `pumpState` | `allowed`, `restricted`, `unknown` | Locally observed relay/pump state |
| `firmwareVersion` | string | Stored on the device record |
| `signal` | number, e.g. RSSI | Stored in `last_status` for the dashboard |
| `ip` | string | Stored in `last_status` |
| `uptime` | number/string | Stored in `last_status` |
| `flowRate` | number | Stored in `last_status` |
| `error` | string or null | Latest device error |

A status message refreshes `last_seen`. The backend marks a device offline after
`DEVICE_OFFLINE_THRESHOLD_SECONDS` without a status or telemetry message.

## 6. Pump command contract

Subscribe to:

```text
groundwater/{deviceIdentifier}/command
```

The backend publishes messages such as:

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

Firmware processing rules:

1. Parse the JSON. Reject objects with missing or mismatched `deviceId`.
2. Reject a missing `commandId` or unsupported payload.
3. Check `expiresAt` against a trustworthy local clock. An expired command must
   be treated as restricted.
4. Apply `authorized: true` only if the household policy and command are valid.
   Apply `authorized: false` by turning the pump off/relay de-energized.
5. Track the most recent `commandId`. Ignore an older command if a newer one has
   already been applied.
6. Publish an acknowledgement only after the relay state or failure is known.
7. Do not treat command receipt as an acknowledgement by itself.

### Acknowledgement payload

Publish to `groundwater/{deviceIdentifier}/ack`:

```json
{
  "commandId": "pump_550e8400-e29b-41d4-a716-446655440000",
  "status": "acknowledged"
}
```

Valid statuses:

- `acknowledged`: the physical pump/relay is in the requested state.
- `failed`: the relay could not be controlled or the physical check failed.
- `expired`: the command arrived after its local expiry.

The backend also accepts an acknowledgement embedded in a status message:

```json
{
  "status": "online",
  "commandId": "pump_550e8400-e29b-41d4-a716-446655440000",
  "acknowledgementStatus": "acknowledged"
}
```

### Fail-safe behavior

The recommended default is fail-closed:

- On boot, do not energize the pump until a valid unexpired backend
  authorization is received.
- If the command expiry passes, turn the pump off locally even if the network is
  unavailable.
- On malformed, mismatched, unauthenticated (broker), or failed commands, turn
  the pump off and report the failure.
- Do not provide a hidden local bypass that ignores backend restrictions.

This behavior should be confirmed with the project owner because it can stop
water supply during a network outage.

## 7. Pump and relay safety

- Use an appropriately rated relay/contactor and isolation for the pump load.
- Keep mains-voltage wiring physically separated from the ESP32 and sensor
  wiring.
- Use a certified installer/electrician for mains connections.
- Provide a physical emergency stop or breaker independent of the ESP32.
- Make the relay de-energized state the safe/restricted state.
- Do not drive a pump directly from a GPIO pin.
- Include flyback/transient protection appropriate to the relay or contactor.
- Test pump behavior with a lamp or safe load before connecting a real pump.

These are integration requirements, not a complete electrical design. Follow
local electrical codes and the pump manufacturer's requirements.

## 8. Flow sensor and calibration

- Count flow-sensor pulses and convert them to litres using the calibrated
  pulses-per-litre value.
- Recalibrate after changing the sensor or plumbing.
- Publish the delta since the previous reported total, not the raw pulse count.
- If a reading is queued for retry, keep its original delta and event ID.
- Avoid publishing a zero delta unless the hardware genuinely observed no flow;
  zero readings are accepted by the backend but do not advance usage.
- Keep the latest successfully acknowledged cumulative total if the device uses
  cumulative sensor readings.

## 9. Broker access and topic isolation

The configured `mqtt://` broker does not authenticate clients or enforce topic
ACLs. Any client that can reach it can publish or subscribe to the application
topics. Keep the broker on a trusted/private network and never expose it directly
to the internet.

When a protected broker is introduced, each device should be allowed to:

- publish only to its own `.../telemetry`, `.../status`, and `.../ack` topics;
- subscribe only to its own `.../command` topic.

The backend may subscribe to device wildcards and publish commands. Never issue a
device credential with wildcard publish permission: a compromised device could
otherwise inject readings or acknowledgements for other households.

The backend validates the topic/device relationship, but it cannot protect
against a broker that lets one device publish to another device's topic.

## 10. Integration test procedure

1. Register the device with an administrator account. Confirm the household UUID
   is correct.
2. Connect a simulator or the device to the configured `MQTT_HOST`/`MQTT_PORT`.
3. Publish a telemetry event and verify a row in `water_readings` with the same
   event ID.
4. Publish the same event again. Confirm it is deduplicated and no second
   reading is created.
5. Publish a status message. Confirm device connectivity, `last_seen`, firmware,
   pump state, and diagnostics in the dashboard.
6. Trigger a pump command through the backend (admin action or a penalty
   payment flow). Confirm the device receives `.../command`.
7. Confirm the firmware applies the command and publishes `acknowledged` or
   `failed`.
8. Confirm the backend records the acknowledgement and updates pump state.
9. Disconnect the device and wait for the offline sweep.
10. Reconnect and confirm pending commands are resent and new readings appear.

Opt-in hardware test:

```powershell
cd backend
$env:RUN_HARDWARE_INTEGRATION_TESTS = 'true'
$env:HARDWARE_DEVICE_IDENTIFIER = 'GW-ESP32-001'
npm run test:hardware
```

The normal test run skips this suite. It requires a real database, a reachable
MQTT broker, and a registered device. The test can publish telemetry and observe
a command, but physical relay movement and acknowledgement must be verified on
the actual device or simulator.

Broker connectivity check without a device (no MQTT credentials are required):

```powershell
$env:RUN_CREDENTIAL_INTEGRATION_TESTS = 'true'
npm run test:integration
```

## 11. Firmware work still required

Firmware is not in this repository. The firmware owner must implement and
confirm:

- Wi-Fi provisioning and secure storage of the existing Wi-Fi credentials.
- A `WiFiClient`/`PubSubClient` MQTT client using the configured host and port.
- Removal of MQTT username/password and TLS usage (`WiFiClientSecure`,
  `setCACert()`, and `setInsecure()` must not be used).
- MQTT subscriptions, publishing, callbacks, and reconnect/backoff behavior.
- Non-volatile event-ID and unsent-reading buffering.
- Flow-sensor calibration and delta calculation.
- Heartbeat/status publishing.
- Pump command parsing, local expiry enforcement, relay control, and fail-safe.
- Command acknowledgements (`acknowledged`, `failed`, `expired`).
- Last Will offline status.
- Topic isolation appropriate to the chosen broker.
- A physical pump/relay safety review.

The exact broker endpoint, topic prefix, payload field names, heartbeat interval,
command-expiry policy, and fail-safe behavior must be confirmed with the backend
owner before flashing production devices.


## Prepaid water entitlement (backend behaviour the firmware relies on)

- Publish `groundwater/{deviceId}/status` with `"status": "online"` after every
  boot/reconnect. The backend answers with a time-limited command on
  `groundwater/{deviceId}/command` (never retained).
- When the household's 2 L free daily allowance and any purchased water are
  used up, the backend publishes `authorized: false` with reason
  `FREE_ALLOWANCE_EXHAUSTED` or `TOTAL_WATER_BALANCE_EXHAUSTED`. The relay must
  switch to the safe OFF state and the red LED should show.
- Access is restored by a new `authorized: true` command (reasons
  `WITHIN_FREE_ALLOWANCE` after the daily reset, or `WATER_PURCHASE_CONFIRMED`
  after a verified payment). Acknowledge it with `lastCommandId` +
  `acknowledged: true` on the status topic, or on the ack topic.
- The backend is not the safety layer: pump OFF on command expiry, MQTT loss,
  sensor fault or invalid command must be enforced in firmware.


## Online/offline (MQTT Last Will) - firmware checklist

The dashboard shows a green "Device Online" / red "Device Offline" from MQTT
presence, not from water readings (the device may be idle with no flow).

1. Connect options: Last Will topic `groundwater/{deviceId}/status`, message
   `{"deviceId":"GW001","status":"offline"}`, QoS 1, **retain = true**.
   Keep-alive 15-30 s (the broker detects a lost device after ~1.5 x keep-alive).
2. Right after connecting: publish `{"deviceId":"GW001","status":"online","pumpOn":false}`
   with **retain = true**, then subscribe to `groundwater/{deviceId}/command`.
3. On a planned shutdown: publish the `offline` message (retained) before
   disconnecting.
4. Use `status` only for presence (`online`/`offline`); report the relay with
   `pumpOn` (true/false). `locked`/`unlocked` are still accepted during the
   transition.
5. After obeying a command, publish (retain = false)
   `{"deviceId":"GW001","status":"online","pumpOn":true,"lastCommandId":"<commandId>","acknowledged":true}`.
6. Safety: relay OFF on boot, on MQTT loss, when `expiresAt` has passed, or on a
   sensor fault. Treat any `authorized:false` as OFF.
7. Use a unique MQTT client ID; a duplicate ID on the public broker disconnects
   the device and triggers a false "offline".
