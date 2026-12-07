# Hardware Connections and Bench Testing

This document describes the prototype ESP32 water-monitoring unit implemented in
`embedded-c/`. GPIO assignments and electrical details must be verified against
the actual board before power is applied.

## Default GPIO map

| Function | ESP32 GPIO | Direction / interface |
| --- | --- | --- |
| Flow sensor signal | 27 | 3.3 V input; level-shift 5 V sensor output |
| Relay module IN | 26 | 3.3 V output control signal only |
| Green LED | 2 | Output through resistor (verify boot strapping) |
| Red LED | 19 | Output through resistor |

All pin numbers are configurable in `idf.py menuconfig` under
**Groundwater Management System > GPIO assignments**.

## Power and wiring

- ESP32: regulated 3.3 V logic, powered by a suitable 5 V supply/USB as
  appropriate for the board.
- Relay module: 5 V coil/supply as required by the module. The GPIO drives only
  the input signal; it must not source the coil current.
- Pump: separate 5 V supply rated for the pump current. Pump current must not
  pass through the ESP32 board.
- Relay contacts: pump supply -> COM, pump -> NO. This keeps the pump
  disconnected while the relay is de-energized.
- Common ground is required where the relay input interface references the
  ESP32 ground, unless the module provides full opto-isolation.
- Add fusing, inductive-load suppression and contact protection appropriate to
  the pump and relay ratings.

The firmware supports active-HIGH and active-LOW relay inputs through Kconfig.
Many common modules are active LOW, but that is not universal. Measure or check
the module schematic before selecting it. Also confirm that its input is
compatible with 3.3 V GPIO; use a transistor driver or level shifter if it is
not.

Fit an external pull resistor to keep the relay inactive while the ESP32 is
resetting or unpowered. For an active-HIGH input use a pull-down: ESP32 pins can
be weakly pulled high during reset/boot, so an active-HIGH module could
momentarily energize before firmware sets the safe level. Confirm the relay
input voltage with a meter, with the pump disconnected, during reset and boot.

## Flow sensor signal conditioning

Hall-effect flow sensors are commonly powered from 5 V and produce 5 V pulses.
ESP32 GPIOs are not 5 V tolerant. Use a voltage divider or level shifter and
verify the resulting high level at the GPIO. Do not connect a 5 V signal
directly.

The firmware enables an internal pull-up by default. Disable that Kconfig option
if an external pull-up is present or if the sensor drives a push-pull output.
ESP32 GPIO 34-39 are input-only and have no internal pull-up, so selecting one
of those pins requires an external pull-up and disabling the internal option.

## Suggested bench setup order

1. ESP32 and LEDs only, no relay load and no pump.
2. Relay module with pump disconnected; verify polarity, click/LED behavior and
   the safe OFF state during reset.
3. Flow sensor with a measured container; verify pulses and calibration.
4. Pump with a safe water load, after checking supply, fusing, COM/NO wiring,
   contact rating and suppression.

## Test matrix

| Test | Expected result |
| --- | --- |
| Boot, no saved lock | Pump OFF initially; green slow blink; pump ON automatically after MQTT connects; status `unlocked` |
| Boot, saved lock | Pump OFF; red steady; status `locked` after reconnect |
| Backend lock command | Relay OFF immediately; lock persisted; red steady |
| Lock survives reboot | Pump OFF after reboot; status `locked` on reconnect |
| Backend unlock command | Lock cleared; relay ON if online and healthy; green steady |
| Relay initialization failure | Pump OFF; red fast blink |
| Wi-Fi loss | Relay OFF immediately; lock state unchanged; green slow blink |
| MQTT/broker loss | Relay OFF; lock state unchanged; LWT publishes `offline` |
| Reconnect, no lock | Pump ON automatically; status `unlocked` |
| Reconnect, locked | Pump stays OFF; status `locked` |
| Wrong deviceId / bad JSON | Rejected; no actuator change |
| Duplicate commandId | Rejected |
| Retained command | Rejected |
| Measured volume | Reported litres match within calibration tolerance |
| No pulses while pump ON | Pump OFF after configured timeout; fault reported; latched until `authorized:true` or reboot |
| Gross implausible flow | Pump OFF; fault reported; automatic restart after recovery if unlocked |
| Removed flow signal | Fault after timeout; latched until `authorized:true` or reboot |

For detailed command examples, topic payloads and test steps, see
`embedded-c/README.md` and `docs/mqtt_topics.md`.

## Safety limitations

The firmware cannot guarantee electrical safety. Relay contact welding, loss of
relay power, shorted drivers, incorrect active-level configuration, missing
suppression or wiring errors can keep the pump energized independently of
software. Use a properly rated external contactor/relay, protection and
fail-safe wiring; have the final installation checked by a qualified person.
