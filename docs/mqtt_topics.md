# MQTT Topics and Device Contract

This document defines the MQTT interface used by the ESP32 firmware in
`embedded-c/`. The backend is the authority for allowances, penalties, payment
verification and pump lock/unlock; the device only reports measured flow and
executes validated commands.

## Broker and security

- Development broker: HiveMQ public broker at `broker.hivemq.com`, port `1883`
  (`mqtt://`, plain TCP, anonymous access).
- The public broker is not encrypted or authenticated. Do not send secrets, and
  do not use it for production. Moving to HiveMQ Cloud requires TLS
  (`mqtts://`, port `8883`), credentials and certificate verification in
  `main/mqtt_client.c`.
- Broker credentials live in ESP-IDF Kconfig / local `sdkconfig`, never in Git.
- Device ID and topic prefix are configurable; examples use `GW001` and
  `groundwater`.

## Topic map

| Direction | Topic | QoS | Retain |
| --- | --- | --- | --- |
| Device to backend | `groundwater/GW001/telemetry` | 1 | No |
| Backend to device | `groundwater/GW001/command` | 1 | **No** |
| Device to backend | `groundwater/GW001/status` | 1 | Yes (LWT/online/fault) |

The firmware subscribes only to the exact per-device command topic. It does not
use wildcard subscriptions.

## Telemetry

```json
{
  "deviceId": "GW001",
  "readingId": "GW001-1a2b3c4d5e6f7a8b-0000002a",
  "deltaLitres": 2.5,
  "totalLitres": 120.5,
  "flowRate": 1.2,
  "uptimeMs": 120000
}
```

| Field | Meaning |
| --- | --- |
| `deviceId` | Configured device identifier |
| `readingId` | Unique per boot/reading; backend deduplication key |
| `deltaLitres` | Actual measured consumption since previous published reading |
| `totalLitres` | Persisted cumulative meter total |
| `flowRate` | Litres per minute from the latest sample |
| `uptimeMs` | Monotonic device uptime, not a wall-clock timestamp |

Telemetry is published only when new consumption exists. A separate status
heartbeat provides liveness, so identical water readings are not republished.

The backend records the authoritative server timestamp and checks the household
allowance.

## Pump command

The backend normally sends **no command**. The device runs the pump
automatically when it is online, healthy and not locked.

Unlock after payment or allowance reset:

```json
{
  "deviceId": "GW001",
  "authorized": true,
  "commandId": "3f55d1a4-..."
}
```

Lock at the water/payment limit:

```json
{
  "deviceId": "GW001",
  "authorized": false,
  "commandId": "0a7e2c10-..."
}
```

Firmware validation:

- Valid JSON object on the exact command topic.
- `deviceId` equals the configured device.
- `commandId` is a non-empty identifier up to 64 characters.
- `authorized` is a JSON boolean; `false` locks, `true` unlocks.
- `expiresInSeconds` from the previous contract is obsolete and ignored.
- Retained commands are rejected.
- Recently seen command IDs are rejected as duplicates.
- Commands that wait more than 5 seconds before being applied are discarded as
  stale.
- Commands are accepted only while the MQTT session that delivered them is
  still current.
- Each command is tagged with its MQTT session. The tag is checked again
  immediately before and after relay changes, so a command from an old session
  is rejected even if it was already dequeued when the connection changed.

The pending command queue is flushed on MQTT disconnect and at the start of
every new MQTT session, so a command received before a reconnect cannot change
the pump after it.

`authorized:false` turns the relay OFF immediately and persists the lock in NVS.
The lock survives reboot/power loss. `authorized:true` clears the persisted lock;
the pump starts immediately when the device is online and healthy, otherwise it
starts automatically after reconnect. There is no authorization expiry.

Wi-Fi/MQTT loss turns the relay OFF. On reconnect the pump restarts
automatically if no lock is stored and no fault is active. Local critical faults
also turn the pump OFF; a no-flow fault stays latched until `authorized:true` or
a reboot.

Do not publish commands with the MQTT retain flag. A retained command can be
replayed on reconnect, and the firmware rejects it.

## Status (supplementary)

```json
{
  "deviceId": "GW001",
  "status": "unlocked",
  "pumpOn": true,
  "uptimeMs": 45000
}
```

Fault example:

```json
{
  "deviceId": "GW001",
  "status": "fault",
  "fault": "no_flow_while_pump_on",
  "pumpOn": false,
  "uptimeMs": 65000
}
```

Status values:

| Status | Meaning | Pump |
| --- | --- | --- |
| `unlocked` | Online, healthy and no backend lock is stored | Normally ON |
| `locked` | `authorized:false` has been persisted | OFF |
| `fault` | Local critical fault; includes a `fault` code | OFF |
| `offline` | Retained Last Will after MQTT loss/power loss | OFF |

The retained Last Will is:

```json
{"deviceId":"GW001","status":"offline"}
```

The backend should subscribe to status to maintain an accurate device view and
to decide when to send a lock or unlock command.

## Backend responsibilities

1. Deduplicate telemetry by `readingId`.
2. Assign the authoritative timestamp.
3. Compare usage with the monthly allowance and calculate penalties.
4. Verify Razorpay payment on the server; the frontend result alone is not
   proof of payment.
5. Publish `authorized:false` when the household reaches its limit.
6. Publish `authorized:true` after verified payment or an allowance reset.
7. Do not send routine authorizations or expiry refreshes; the pump runs by
   default while the device is online, healthy and unlocked.
8. Handle QoS 1 duplicates and command/message retries.
9. Never rely on the ESP32 to compute allowances or money.
