# MQTT Topics

The canonical MQTT contract is maintained in
[mqtt-integration.md](./mqtt-integration.md).

Summary:

| Topic | Direction | Purpose |
| --- | --- | --- |
| `groundwater/{deviceIdentifier}/telemetry` | Device → backend | Water reading |
| `groundwater/{deviceIdentifier}/status` | Device → backend | Presence, pump state, diagnostics |
| `groundwater/{deviceIdentifier}/ack` | Device → backend | Pump command acknowledgement |
| `groundwater/{deviceIdentifier}/command` | Backend → device | Pump authorization/revocation |

The backend connects to the configured plain `mqtt://` broker on
`MQTT_HOST`/`MQTT_PORT` and publishes commands with `retain: false`. Firmware
behavior and broker-access requirements are documented in
[hardware-integration.md](./hardware-integration.md).
