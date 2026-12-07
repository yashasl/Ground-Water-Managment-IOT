/**
 * @file wifi_manager.h
 * @brief ESP32 station-mode Wi-Fi lifecycle and automatic reconnection.
 *
 * Credentials come exclusively from Kconfig (device_config.h). They are never
 * logged. The manager does not grant pump authorization; main.c registers an
 * event callback and revokes pump authorization immediately on disconnect.
 */
#pragma once

#include <stdbool.h>

#include "esp_err.h"

typedef enum {
    WIFI_MANAGER_EVENT_CONNECTED = 0,
    WIFI_MANAGER_EVENT_DISCONNECTED,
} wifi_manager_event_t;

/**
 * @brief Event callback.
 *
 * Invoked from the ESP-IDF Wi-Fi event task. The callback must be short and
 * must not block, perform network I/O or log secrets. main.c uses it to remove
 * pump authorization immediately.
 */
typedef void (*wifi_manager_event_cb_t)(wifi_manager_event_t event, void *user_ctx);

/**
 * @brief Initialize netif, the default event loop, Wi-Fi station mode and the
 *        reconnect timer. This does not connect; call wifi_manager_connect().
 */
esp_err_t wifi_manager_init(void);

/** @brief Register a short, non-blocking connection-state callback. */
esp_err_t wifi_manager_register_event_callback(wifi_manager_event_cb_t callback,
                                               void *user_ctx);

/** @brief Start or retry a station connection using Kconfig credentials. */
esp_err_t wifi_manager_connect(void);

/** @brief True only after an IP address has been obtained. */
bool wifi_manager_is_connected(void);
