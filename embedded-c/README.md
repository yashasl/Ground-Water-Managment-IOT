# Embedded C

Integration placeholder for the ESP32 firmware.

## Purpose

The Embedded C firmware is developed and maintained separately by another team member. This directory reserves the integration location for that work.

## Scope

The firmware is expected to:

- Read household water flow sensor pulses.
- Control the water pump through the 5V relay module.
- Drive green, yellow and red status LEDs.
- Publish water readings and device status to HiveMQ Cloud MQTT.
- Subscribe to pump authorization commands from the backend.
- Restore or suspend water supply based on backend authorization.

## Status

No firmware source code is included in this repository. Firmware will be integrated later.
