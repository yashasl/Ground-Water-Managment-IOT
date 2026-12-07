/**
 * @file mqtt_client.h
 * @brief MQTT transport, telemetry publishing and validated pump-command
 *        delivery to the application.
 *
 * Topics (device ID comes from Kconfig):
 *   <prefix>/<deviceId>/telemetry
 *   <prefix>/<deviceId>/command
 *   <prefix>/<deviceId>/status
 *
 * The default build uses the anonymous public HiveMQ broker over plain MQTT.
 * If the deployment moves to TLS, server-certificate verification must remain
 * enabled; never disable it.
 *
 * MQTT callbacks do not control the pump directly. They validate messages and
 * place accepted commands on a FreeRTOS queue consumed by main.c.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

typedef struct {
    bool authorized;
    int64_t received_at_us;
    /* MQTT session in which this command arrived. The application must reject
     * the command if this no longer matches the active session, so a command
     * dequeued just before a reconnect can never be applied afterwards. */
    uint32_t session_generation;
    char command_id[65];
} mqtt_pump_command_t;

/** Called from the MQTT task; must return quickly. */
typedef void (*mqtt_connection_cb_t)(bool connected, void *user_ctx);

/**
 * @brief Validate configuration, build topics and create the MQTT client.
 *
 * No network connection is made until mqtt_client_start(). Returns
 * ESP_ERR_INVALID_STATE when required Kconfig credentials are missing.
 */
esp_err_t mqtt_client_init(void);

/** @brief Start the MQTT client. Auto-reconnect remains enabled. */
esp_err_t mqtt_client_start(void);

/** @brief True while the MQTT session is connected to the broker. */
bool mqtt_client_is_connected(void);

/**
 * @brief True only if the command's session is the current connected session.
 *
 * main.c re-checks this immediately before and after energizing the relay. This
 * closes the race where a command is dequeued before a disconnect/reconnect and
 * would otherwise be applied during the new session.
 */
bool mqtt_client_command_is_current(uint32_t session_generation);

/** @brief Register a short connection-state safety callback. */
esp_err_t mqtt_client_register_connection_callback(mqtt_connection_cb_t callback,
                                                   void *user_ctx);

/**
 * @brief Wait for a validated pump command.
 *
 * @param command     Destination for the accepted command.
 * @param timeout_ms  Maximum wait in milliseconds.
 * @return ESP_OK, ESP_ERR_TIMEOUT, or an argument error.
 */
esp_err_t mqtt_client_receive_command(mqtt_pump_command_t *command,
                                      uint32_t timeout_ms);

/**
 * @brief Publish one telemetry reading.
 *
 * A unique reading ID is generated for backend deduplication. The backend owns
 * the authoritative timestamp; only device uptime is reported.
 */
esp_err_t mqtt_client_publish_telemetry(double delta_litres,
                                        double total_litres,
                                        double flow_rate_lpm,
                                        uint64_t uptime_ms);

/**
 * @brief Publish a supplementary device status message.
 *
 * @param status  "unlocked", "locked" or "fault"; "offline" is the Last Will.
 * @param fault   Short fault code/reason, or NULL.
 * @param pump_on Current physical pump state.
 * @param retain  Retain the message on the broker (normally true for status).
 */
esp_err_t mqtt_client_publish_status(const char *status,
                                     const char *fault,
                                     bool pump_on,
                                     bool retain);
