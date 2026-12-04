# Embedded C

Integration placeholder for the ESP32 firmware.

## Purpose

The Embedded C firmware is developed and maintained separately by another team member. This directory reserves the integration location for that work.

## Scope

The firmware is expected to:

- Read household water flow sensor pulses.
- Control the water pump through the 5V relay module.
- Drive green, yellow and red status LEDs.
- Publish water readings and device status to the configured MQTT broker over
  plain `mqtt://`.
- Subscribe to pump authorization commands from the backend.
- Restore or suspend water supply based on backend authorization.

When implemented, the MQTT client must use `WiFiClient` with `PubSubClient`
(not `WiFiClientSecure`), keep the existing Wi-Fi SSID/password configuration,
and use no MQTT username/password or TLS. The broker host and port come from the
project configuration (`MQTT_HOST` and `MQTT_PORT` on the backend).

## Status

This directory contains the agreed ESP-IDF project layout as empty placeholders only. No firmware implementation has been written. Firmware will be developed and integrated separately.
