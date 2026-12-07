# Groundwater Management System - ESP32 Firmware (ESP-IDF)

Production-oriented prototype firmware for one household water-monitoring unit.
It measures real water flow, reports consumption to the backend over MQTT, and
controls the pump through a 5 V relay. The pump runs by default when the device
is online and healthy; the backend only sends `authorized:false` at the water
limit and `authorized:true` after payment or an allowance reset.

The backend remains the sole authority for allowances, financial penalties,
payment verification and lock/unlock decisions. The ESP32 contains no payment
or penalty logic.

---

## 1. Project layout

| File | Responsibility |
| --- | --- |
| `main/main.c` | Boot sequence, application loop, safety state machine, commands, telemetry and LED decisions |
| `main/device_config.h` | Central compile-time configuration (no scattered GPIO numbers) |
| `main/Kconfig.projbuild` | `menuconfig` entries for credentials, device ID, pins, calibration and limits |
| `main/flow_sensor.c/.h` | GPIO ISR pulse counting and the **only** pulses-to-litres conversion |
| `main/relay_control.c/.h` | GPIO relay driver, safe OFF default, active-HIGH/LOW selection and persistent backend lock in NVS |
| `main/led_control.c/.h` | Centralized green/red status patterns |
| `main/wifi_manager.c/.h` | Station Wi-Fi, disconnect event, automatic backoff reconnection |
| `main/mqtt_client.c/.h` | HiveMQ MQTT, JSON telemetry/status, command validation and queue |
| `main/water_usage.c/.h` | Delta/total accounting and NVS persistence |
| `CMakeLists.txt` | ESP-IDF project definition |
| `main/CMakeLists.txt` | Source and component dependency registration |
| `sdkconfig.defaults` | Non-secret ESP-IDF defaults (target, flash, MQTT) |

The local MQTT module header is intentionally named `mqtt_client.h` as required.
Because that name shadows ESP-IDF's public MQTT header, `main/CMakeLists.txt`
resolves the real IDF header path and exposes it as
`GW_IDF_MQTT_CLIENT_HEADER`.

---

## 2. Hardware assumptions and wiring

**These GPIOs are proposed defaults. Verify them against the actual ESP32 board
and wiring before applying power.**

| Function | Default ESP32 GPIO | Direction | Notes |
| --- | --- | --- | --- |
| Flow sensor signal | GPIO 27 | Input | Must be conditioned to 3.3 V logic |
| Relay module IN | GPIO 26 | Output | Control signal only; never powers pump/coil |
| Green LED | GPIO 2 | Output | GPIO 2 is also a boot-strapping pin; verify board circuit |
| Red LED | GPIO 19 | Output | Through a suitable resistor |

### Flow sensor

- Typical hall-effect sensors are powered at 5 V and may output 5 V pulses.
  **Do not connect a 5 V output directly to an ESP32 GPIO.** Use a suitable
  voltage divider or level shifter. Example divider values depend on the sensor
  output current and are not a universal specification.
- The firmware enables the ESP32 internal pull-up by default. Change
  `GW_FLOW_SENSOR_PULLUP` if the interface already has an external pull-up or
  the sensor drives push-pull. GPIO 34-39 are input-only and have no internal
  pull-up, so those pins require an external pull-up and the internal option
  disabled.
- Route sensor wiring away from relay/pump power wiring. Add hardware filtering
  if the installation is electrically noisy.

### Relay and pump

- The relay module input may be **active HIGH or active LOW**. Select the actual
  type in `menuconfig`. The default is active LOW because that is common, but it
  is not safe to assume. Test with the pump disconnected.
- A "5 V relay module" is not automatically compatible with a 3.3 V GPIO.
  Confirm the input threshold/current from its schematic. If required, use an
  NPN transistor driver or a proper level shifter. Do not drive the coil from a
  GPIO.
- Wire the pump supply through **COM and NO**, so the pump is disconnected when
  the relay is de-energized.
- Use an external 5 V supply rated for the pump. Do not power the pump from the
  ESP32 board. Provide a common ground where required by the relay module and
  interface circuit.
- Use appropriate fusing, suppression for inductive loads, isolation and
  contact ratings. Bare relay coils require a flyback diode; most modules have
  one, but verify.
- Add an external pull resistor at the relay input so the relay remains inactive
  while the ESP32 is resetting or unpowered. For an **active-HIGH** module this
  must be a pull-down: ESP32 pins can be weakly pulled high during reset and
  boot, which could briefly energize an active-HIGH input before firmware runs.
  Verify the safe level with a meter, with the pump disconnected, before relying
  on it.
- Software cannot prevent every failure (welded contacts, lost module power,
  shorted driver, incorrect wiring). Electrical fail-safe design remains
  mandatory.

### LEDs

Wired as GPIO -> resistor -> LED -> GND for the default active-HIGH setting.
`GW_LED_ACTIVE_LEVEL` is defined in `device_config.h`.

---

## 3. Configuration

All deployment values are in Kconfig. Run:

```bash
idf.py menuconfig
```

Open **Groundwater Management System** and set:

- Device ID (default `GW001`) and topic prefix (default `groundwater`)
- Wi-Fi SSID/password
- MQTT broker hostname (hostname only, no `mqtts://`) and port
- GPIO assignments
- Relay active level
- Flow sensor pulses per litre
- Plausible flow limit, no-pulse timeout and sample interval
- Telemetry interval and minimum delta

Required example values:

| Setting | Example |
| --- | --- |
| Device ID | `GW001` |
| MQTT host | `broker.hivemq.com` |
| MQTT port | `1883` |
| Topics | `groundwater/GW001/telemetry`, `.../command`, `.../status` |
| Relay | Active LOW until measured otherwise |

`menuconfig` writes values to `sdkconfig`. That file is excluded by
`.gitignore` because it contains Wi-Fi and MQTT secrets. Never commit it and
never paste credentials into source files.

The repository builds with empty credentials, but at runtime the system reports
a configuration fault, keeps the pump OFF and indicates red. Configure the
device before expecting network operation.

The build target is **ESP-IDF 5.x** (validated with the installed local
toolchain; see section 10).

---

## 4. Build, flash and monitor

On Windows, open the ESP-IDF environment first:

```bat
C:\Users\student\esp\esp-idf\export.bat
```

Then:

```bat
cd "C:\Users\student\OneDrive\Desktop\SIC IOT PROJECT\Ground-Water-Managment-IOT\embedded-c"
idf.py set-target esp32
idf.py menuconfig
idf.py build
idf.py -p COMx flash monitor
```

Replace `COMx` with the actual serial port. Exit the monitor with `Ctrl+]`.

If the project path contains spaces and the toolchain reports path problems,
copy the `embedded-c` directory to a short path (for example
`C:\work\groundwater`) and build there. The firmware source itself does not
depend on the repository location.

---

## 5. MQTT contract

The default build uses plain MQTT (`mqtt://`, port 1883) with anonymous access
to the HiveMQ public broker. This traffic is not encrypted; do not send secrets
and do not use the public broker for production. A production deployment must
add TLS (`mqtts://`, port 8883), credentials and certificate verification in
`main/mqtt_client.c`.

### 5.1 Telemetry - device publishes

Topic: `groundwater/<deviceId>/telemetry`
QoS: 1, retain: false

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

- `deltaLitres` is real flow measured since the previous published reading.
- `totalLitres` is the persisted cumulative meter total.
- `flowRate` is litres per minute from the latest sensor sample.
- `readingId` is unique per boot and reading. The backend must deduplicate.
- `uptimeMs` is device uptime, **not** a calendar timestamp. The backend owns
  the authoritative server timestamp.
- Telemetry is only published when new consumption exists. Device liveness is
  reported separately through the status topic heartbeat.

### 5.2 Pump command - backend publishes

Topic: `groundwater/<deviceId>/command`
QoS: 1, retain: **false** (retained commands are rejected)

The backend normally sends **no command**. The device runs the pump
automatically once it is online, healthy and unlocked.

Unlock after payment or allowance reset:

```json
{
  "deviceId": "GW001",
  "authorized": true,
  "commandId": "unique-unlock-id"
}
```

Lock at the water/payment limit:

```json
{
  "deviceId": "GW001",
  "authorized": false,
  "commandId": "unique-lock-id"
}
```

Validation rules enforced on-device:

1. Exact command topic and valid JSON object.
2. `deviceId` must equal this device's configured ID.
3. `commandId` must be a non-empty identifier (letters, digits, `-`, `_`, `.`,
   `:`), maximum 64 characters.
4. `authorized` must be a JSON boolean. `false` locks the device; `true`
   unlocks it.
5. `expiresInSeconds` from the previous contract is obsolete and ignored.
6. Retained messages are rejected.
7. Command IDs already accepted recently are rejected as duplicates.
8. A command that waits more than 5 seconds before being applied is discarded as
   stale.
9. The command must arrive over the active MQTT session.
10. The command must still belong to the active MQTT session when applied. Each
    command is tagged with its session, and the tag is re-checked immediately
    before and after the relay changes.

Any command still queued when MQTT disconnects is discarded, and the queue is
flushed again when a new MQTT session is established. The session tag also
rejects a command that was already dequeued by the application when the
connection changed. A command received before a reconnect can therefore never
change the pump afterwards.

A lock (`authorized:false`) de-energizes the relay immediately and persists the
lock in NVS, so a reboot or power loss cannot bypass it. An unlock
(`authorized:true`) clears the persisted lock; the pump starts immediately if the
device is online and healthy, otherwise it starts automatically after reconnect.
There is no authorization expiry. Do not use retained command messages.

### 5.3 Status - supplementary device telemetry

Topic: `groundwater/<deviceId>/status`
QoS: 1, retain: true
Last Will: `{"deviceId":"GW001","status":"offline"}`

```json
{
  "deviceId": "GW001",
  "status": "unlocked",
  "pumpOn": true,
  "uptimeMs": 45000
}
```

With a fault:

```json
{
  "deviceId": "GW001",
  "status": "fault",
  "fault": "no_flow_while_pump_on",
  "pumpOn": false,
  "uptimeMs": 65000
}
```

Status values used:

| Status | Meaning | Pump |
| --- | --- | --- |
| `unlocked` | Online, healthy and no backend lock is stored | Normally ON |
| `locked` | `authorized:false` has been persisted in NVS | OFF |
| `fault` | Local critical fault; includes a `fault` code | OFF |
| `offline` | Retained Last Will after MQTT/power loss | OFF |

A 60-second status heartbeat proves liveness without fake water readings. The
status topic is supplementary; the core billing flow still uses telemetry plus
commands. The backend should subscribe to it to maintain device state and decide
when to send a lock or unlock command.

---

## 6. Application workflow

1. The relay initializes OFF first. NVS then loads the persisted backend lock; a
   missing record means "unlocked".
2. LEDs, flow sensor and water accounting initialize. The pump stays OFF
   throughout.
3. Wi-Fi connects; MQTT connects and subscribes to the command topic.
4. When the device is online, healthy and not locked, the pump starts
   automatically and status becomes `unlocked`.
5. The ISR counts flow pulses. Every sample interval the firmware computes
   delta litres, flow rate and total litres.
6. New consumption is batched and published as telemetry.
7. Backend compares usage with its allowance (outside the ESP32).
8. At the limit the backend sends `authorized:false`; the relay turns OFF
   immediately, the lock is persisted and the LED turns red.
9. After verified payment or an allowance reset the backend sends
   `authorized:true`; the lock is cleared and the pump restarts if the device is
   online and healthy.
10. Wi-Fi/MQTT loss turns the pump OFF. On reconnect it restarts automatically
    unless a lock is stored or a fault is active.

The device does **not** enforce a monthly allowance or calculate penalties. It
cannot know the backend's allowance state, so no local LED indicates an
approaching limit. The backend must send the lock command at its threshold.

---

## 7. Failure handling

| Condition | Behaviour |
| --- | --- |
| Boot / reboot | Pump OFF; locked state restored from NVS; green slow blink if unlocked |
| MQTT connected, healthy, no lock | Pump ON automatically; status `unlocked` |
| Backend `authorized:false` | Pump OFF immediately; NVS lock persisted; status `locked` |
| Backend `authorized:true` | Lock cleared; pump ON if online and healthy; status `unlocked` |
| Reboot/power loss while locked | Pump stays OFF and locked on reconnect |
| Wi-Fi disconnect | Pump OFF immediately; lock state unchanged; auto retry with backoff |
| MQTT disconnect | Pump OFF immediately; lock state unchanged; LWT publishes `offline` |
| Wi-Fi/MQTT reconnect, no lock | Pump ON automatically; status `unlocked` |
| Wi-Fi/MQTT reconnect, locked | Pump stays OFF; status `locked` |
| Invalid/malformed JSON | Rejected, logged, no actuator change |
| Wrong deviceId | Rejected |
| Missing/invalid commandId | Rejected |
| Duplicate commandId | Rejected |
| Retained command | Rejected |
| Stale queued command (>5 s old) | Discarded without actuator change |
| Queued command at MQTT disconnect | Discarded; never applied after reconnect |
| Command queue full | Not applied; error logged |
| Lock persistence failure | Pump OFF; `fault` with `lock_persist_failure` |
| Flow rate above configured plausibility limit | Pump OFF, red fault indication, fault status published; restarts after recovery if unlocked |
| No pulses while pump is running | Pump OFF after timeout, fault status; latched until `authorized:true` or reboot |
| NVS initialization failure | Pump held OFF; `fault` with `nvs_unavailable` |
| Missing local credentials/configuration | Pump held OFF, red fault indication |
| Unsolicited message on another topic | Ignored |

Sensor-fault detection limitations: the firmware detects only gross
implausible high flow and absence of pulses while the pump is commanded on. It
cannot detect a sensor that under-counts, a sensor stuck at a plausible reading,
incorrect calibration, or intermittent wiring that still produces plausible
pulses. Proper installation, shielded wiring and periodic calibration are
required.

---

## 8. LED meanings

| Pattern | Meaning | Pump |
| --- | --- | --- |
| Green slow blink | Relay output initialized and ready; waiting for connection/auto-start | OFF |
| Green steady | Online, unlocked and pump running | ON |
| Red steady | Backend lock / payment required | OFF |
| Red fast blink | Sensor, metering, storage or initialization fault | OFF |
| All LEDs off | Startup or LED initialization failure | OFF |

The LED manager is the only module that writes the LED GPIOs.

---

## 9. Flow sensor calibration

The default `450 pulses/litre` is only a starting point and must not be trusted
without calibration.

1. Install the sensor in the actual pipeline with adequate straight pipe and no
   air pockets.
2. Set an approximate `GW_FLOW_PULSES_PER_LITRE` in `menuconfig` and flash.
3. Record the reported cumulative total via telemetry or serial log
   (`Telemetry queued: ...`).
4. Run a measured volume (for example 10.0 L) through the sensor into a
   container. Keep flow steady and avoid air.
5. Record the new cumulative total and calculate the reported volume:
   `reported = total_after - total_before`.
6. Compute the improved calibration:
   `new_pulses_per_litre = old_pulses_per_litre * reported / actual_litres`.
7. Apply the new value in `menuconfig`, rebuild, flash and repeat until the
   error is acceptable for the meter class required by the project.
8. Verify at low and high flow rates; record accuracy in the project test log.

The conversion exists in exactly one place: `flow_sensor.c`. `water_usage.c`
only accumulates converted deltas, preventing two different calibrations. A
sample that trips the configured plausibility limit is reported as a fault and
is **not** added to the persistent total; this prevents a noise spike from
permanently corrupting the household meter total.

The cumulative total is saved to NVS at most once per minute. A sudden reset can
lose up to the most recent minute of total accounting, but telemetry already
published before the reset remains valid in the backend.

---

## 10. Build verification

Verified in this repository on 2026-12-07 with **ESP-IDF v5.3.1**, target
`esp32`, using the local installed toolchain:

```bat
call C:\Users\student\esp\esp-idf\export.bat
idf.py set-target esp32
idf.py build
```

Result: **`Project build complete.`** with no compiler warnings or errors in the
application sources.

- Application image: `build/groundwater_management_system.bin`, 964,016 bytes
  (`0xeb5b0`).
- Smallest application partition: 1,536,000 bytes (`0x177000`), 37% still free.
- The build used the empty credential defaults from `sdkconfig.defaults`; this
  verifies compilation and linking only. It does not prove Wi-Fi, MQTT or
  electrical operation. Runtime behavior must be validated with Test 1 onward
  and on the actual hardware.
- `sdkconfig` and `build/` are local and excluded from Git; the build did not
  copy credentials into any tracked file.

---

## 11. Bench and hardware tests

Perform tests in this order, starting with the **pump disconnected**.

### Test 1 - Safe boot

1. Disconnect the pump and relay load.
2. Flash and open the monitor.
3. Confirm the relay is inactive/does not click ON.
4. Confirm the green LED slow-blinks once the relay output is initialized.
5. Confirm the firmware logs the configured device, pins, active level and
   "Pump default state: OFF".

### Test 2 - Connectivity

1. Configure the Wi-Fi credentials and MQTT broker hostname/port.
2. Confirm Wi-Fi obtains an IP and MQTT connects to the broker.
3. Confirm logs do not contain the Wi-Fi password.
4. Check the subscriber side of the status topic and telemetry topic.

### Test 3 - Lock/unlock command validation (pump still disconnected)

Using `mosquitto_pub` against the public broker
(`-h broker.hivemq.com -p 1883`, no credentials):

```bash
# Lock (persisted)
mosquitto_pub ... -t groundwater/GW001/command -q 1 -m \
  '{"deviceId":"GW001","authorized":false,"commandId":"test-lock-1"}'

# Unlock after payment/allowance reset
mosquitto_pub ... -t groundwater/GW001/command -q 1 -m \
  '{"deviceId":"GW001","authorized":true,"commandId":"test-unlock-1"}'
```

Also verify rejection of:

- Malformed JSON
- Wrong `deviceId`
- Missing/empty `commandId`
- Duplicate `commandId`
- `authorized` as a string/number
- A retained command (`mosquitto_pub ... -r`)
- A command on another topic

A lock must switch the relay OFF immediately, persist across reboot and keep the
pump OFF until an unlock. An unlock must clear the persisted lock and allow the
pump to restart when the device is online and healthy.

### Test 4 - Connection failure

1. Confirm the pump is running and status is `unlocked`.
2. Disable Wi-Fi or stop the broker.
3. Confirm the relay turns OFF immediately and the lock state is unchanged.
4. Restore connectivity. If the device is unlocked, the pump must restart
   automatically. If it was locked, it must stay OFF and report `locked`.

### Test 5 - Flow measurement

1. Run a measured volume through the sensor.
2. Compare `deltaLitres`/`totalLitres` with the measured volume.
3. Verify flow rate responds to real flow and returns to zero.
4. Recalibrate if required.

### Test 6 - Fault behavior

1. With the pump running unlocked, remove the flow sensor signal.
2. After `GW_FLOW_NO_PULSE_TIMEOUT_MS`, the pump must switch OFF and the red
   fast-blink / `fault` status must appear.
3. With water flowing, simulate/observe a gross excessive pulse rate; the pump
   must switch OFF above the configured plausibility limit.
4. Verify that the no-flow fault stays latched until `authorized:true` or a
   reboot. A plausibility fault may clear automatically after recovery.

### Test 7 - Reboot

1. With no lock stored and the pump running, reset the ESP32.
2. Confirm the pump starts OFF and then restarts automatically after MQTT
   connects; status returns to `unlocked`.
3. Send a lock, reset the ESP32, and confirm the pump stays OFF and reports
   `locked` after reconnect.
4. Confirm the cumulative total is restored from NVS.

### Test 8 - Full pump test

Only after relay polarity, contact ratings, pump supply, fusing and suppression
have been checked, connect the pump through COM/NO and repeat the lock, unlock,
reboot, no-flow and disconnect tests with a safe water load.

---

## 12. Operational notes

- Keep MQTT command messages non-retained. The firmware rejects all retained
  commands to avoid replaying a stale lock or unlock after reconnect.
- Use unique command IDs for every new command, including repeated locks and
  unlocks.
- QoS 1 means at-least-once delivery. The backend must deduplicate telemetry
  using `readingId`; the device rejects recently repeated command IDs.
- There is no authorization expiry. The backend sends `authorized:false` at the
  allowance limit and `authorized:true` after verified payment or a reset.
- The ESP32 persists the lock in NVS, so the backend should also persist the
  household limit/payment state rather than assuming a reboot clears the lock.
- The ESP32 never uses uptime as a calendar timestamp.
- Do not put secrets in `sdkconfig.defaults`, source files, documentation or
  logs. `sdkconfig` is local and gitignored.
