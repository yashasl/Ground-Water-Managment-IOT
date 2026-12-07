/**
 * @file main.c
 * @brief Groundwater Management System application coordinator.
 *
 * Responsibilities:
 *  - Initialize the relay (pump OFF first), NVS, LEDs, flow sensor, water
 *    usage, Wi-Fi and MQTT.
 *  - Run the single application task: sample flow, account water, enforce
 *    connection safety, execute validated backend pump commands, publish
 *    telemetry/status and drive the central LED state.
 *
 * Safety model:
 *  - The pump starts OFF and is energized only after Wi-Fi/MQTT connect, the
 *    local hardware is healthy and no persisted backend lock is active.
 *  - The backend normally sends no command. It sends authorized:false at the
 *    water/payment limit to persist a lock, and authorized:true after payment
 *    or a reset to clear it.
 *  - Wi-Fi or MQTT loss immediately de-energizes the pump. Reconnection
 *    restarts it automatically only when no lock is stored and no fault is
 *    active.
 *  - Sensor/meter faults switch the pump OFF. A no-flow fault stays latched
 *    until authorized:true or a reboot, preventing dry-run cycling.
 *  - The backend remains the sole authority for allowance, penalty and payment
 *    decisions. No financial logic exists in this firmware.
 */
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#include "esp_log.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"

#include "device_config.h"
#include "flow_sensor.h"
#include "led_control.h"
#include "mqtt_client.h"
#include "relay_control.h"
#include "water_usage.h"
#include "wifi_manager.h"

static const char *TAG = "gw_main";

/* Subsystem readiness. A fault in any critical subsystem blocks pump operation. */
static bool s_storage_ready;
static bool s_relay_ready;
static bool s_meter_ready;
static bool s_wifi_ready;
static bool s_mqtt_ready;
static bool s_led_ready;
static bool s_lock_state_ready;
static bool s_lock_persist_fault;
static const char *s_configuration_fault;

/* Application state. Only the main task mutates these except where noted. */
static bool s_sensor_fault;
static bool s_no_flow_fault;
static bool s_meter_update_fault;
static bool s_status_dirty = true;

static bool s_last_wifi_connected;
static bool s_last_mqtt_connected;
static int64_t s_last_status_attempt_us;
static int64_t s_last_heartbeat_us;
static int64_t s_last_telemetry_attempt_us;
static int64_t s_last_flow_sample_us;
static int64_t s_last_usage_save_us;
static int64_t s_last_mqtt_start_attempt_us;
static int64_t s_last_mqtt_init_attempt_us;

static double s_pending_delta_litres;
static uint64_t s_last_seen_pulse_count;
static int64_t s_last_pulse_change_us;
static bool s_pump_was_on;

static void app_wifi_event_cb(wifi_manager_event_t event, void *user_ctx)
{
    (void)user_ctx;
    if (event == WIFI_MANAGER_EVENT_DISCONNECTED) {
        /* This callback runs in the Wi-Fi event task. relay_control_off() is
         * short and thread-safe; no network or flash work happens here. */
        (void)relay_control_off();
    }
}

static void app_mqtt_connection_cb(bool connected, void *user_ctx)
{
    (void)user_ctx;
    if (!connected) {
        /* Revoke before the main loop notices the state change. */
        (void)relay_control_off();
    }
}

static esp_err_t app_init_nvs(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_LOGW(TAG, "NVS partition requires erase; erasing and retrying");
        err = nvs_flash_erase();
        if (err == ESP_OK) {
            err = nvs_flash_init();
        }
    }
    return err;
}

static bool app_transport_connected(void)
{
    return wifi_manager_is_connected() && mqtt_client_is_connected();
}

static bool app_has_critical_fault(void)
{
    return !s_storage_ready || !s_relay_ready || !s_meter_ready ||
           !s_wifi_ready || !s_mqtt_ready || !s_lock_state_ready ||
           s_lock_persist_fault || s_configuration_fault != NULL ||
           s_sensor_fault || s_no_flow_fault || s_meter_update_fault;
}

static bool app_can_run_pump(void)
{
    /* A latched no-flow fault is deliberately included: only an explicit
     * authorized:true command (or reboot) clears it. */
    return s_storage_ready && s_relay_ready && s_meter_ready &&
           s_wifi_ready && s_mqtt_ready && s_lock_state_ready &&
           !s_lock_persist_fault && s_configuration_fault == NULL &&
           !s_sensor_fault && !s_meter_update_fault && !s_no_flow_fault &&
           !relay_control_is_locked() && app_transport_connected();
}

static const char *app_fault_code(void)
{
    if (s_configuration_fault != NULL) {
        return s_configuration_fault;
    }
    if (!s_storage_ready) {
        return "nvs_unavailable";
    }
    if (!s_lock_state_ready) {
        return "lock_state_unavailable";
    }
    if (s_lock_persist_fault) {
        return "lock_persist_failure";
    }
    if (!s_relay_ready) {
        return "relay_init_failure";
    }
    if (!s_meter_ready) {
        return "meter_init_failure";
    }
    if (!s_wifi_ready) {
        return "wifi_init_failure";
    }
    if (!s_mqtt_ready) {
        return "mqtt_init_failure";
    }
    if (s_sensor_fault) {
        const char *reason = flow_sensor_get_fault_reason();
        return (reason != NULL) ? reason : "flow_sensor_fault";
    }
    if (s_meter_update_fault) {
        return "flow_update_failure";
    }
    if (s_no_flow_fault) {
        return "no_flow_while_pump_on";
    }
    return NULL;
}

static const char *app_status_string(void)
{
    if (app_has_critical_fault()) {
        return "fault";
    }
    if (relay_control_is_locked()) {
        return "locked";
    }
    if (app_transport_connected()) {
        return "unlocked";
    }
    return "offline";
}

static led_system_status_t app_compute_led_status(void)
{
    if (app_has_critical_fault()) {
        return LED_STATUS_FAULT;
    }
    if (relay_control_is_locked()) {
        return LED_STATUS_LOCKED;
    }
    if (relay_control_get_state()) {
        return LED_STATUS_UNLOCKED;
    }
    if (s_relay_ready) {
        return LED_STATUS_RELAY_READY;
    }
    return LED_STATUS_FAULT;
}

static void app_refresh_led(void)
{
    if (s_led_ready) {
        led_control_update_status(app_compute_led_status());
    }
}

/** Publish status only when connected, at most once every two seconds. */
static void app_publish_status_if_due(int64_t now_us, bool force)
{
    if (!mqtt_client_is_connected()) {
        return;
    }
    if (!force && !s_status_dirty) {
        return;
    }
    if (!force && (now_us - s_last_status_attempt_us) < 2000000LL) {
        return;
    }

    s_last_status_attempt_us = now_us;
    const char *status = app_status_string();
    const char *fault = app_fault_code();
    esp_err_t err = mqtt_client_publish_status(status, fault,
                                               relay_control_get_state(), true);
    if (err == ESP_OK) {
        s_status_dirty = false;
        s_last_heartbeat_us = now_us;
        ESP_LOGI(TAG, "Status published: %s%s%s", status,
                 (fault != NULL) ? ", fault=" : "",
                 (fault != NULL) ? fault : "");
    } else {
        ESP_LOGW(TAG, "Status publish deferred: %s", esp_err_to_name(err));
    }
}

static void app_enforce_transport_safety(void)
{
    /* Check the physical relay state, not only the lock metadata, so an
     * energized relay is de-energized even if the two ever disagree. */
    if (!app_transport_connected() && relay_control_get_state()) {
        ESP_LOGW(TAG, "Transport unavailable; switching pump OFF");
        (void)relay_control_off();
        s_status_dirty = true;
    }
}

/**
 * Energize the pump when the device is online, healthy and not locked.
 *
 * This is the normal startup path: the backend does not need to send a command
 * to start water flow. It is also the reconnect path when no lock is stored.
 */
static void app_start_pump_if_allowed(void)
{
    if (relay_control_get_state()) {
        return;
    }
    if (!app_can_run_pump()) {
        return;
    }

    esp_err_t err = relay_control_on();
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "Relay ON refused: %s", esp_err_to_name(err));
        return;
    }

    s_last_seen_pulse_count = flow_sensor_get_pulse_count();
    s_last_pulse_change_us = esp_timer_get_time();
    s_status_dirty = true;
    ESP_LOGI(TAG, "Pump ON: device online, healthy and unlocked");
    app_refresh_led();
}

static void app_handle_pump_command(const mqtt_pump_command_t *command)
{
    if (command == NULL) {
        return;
    }

    if (!mqtt_client_command_is_current(command->session_generation)) {
        ESP_LOGW(TAG, "Discarding command id=%s from an inactive MQTT session",
                 command->command_id);
        return;
    }

    if (!command->authorized) {
        esp_err_t err = relay_control_set_locked(true);
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "Backend lock command id=%s could not be persisted: %s",
                     command->command_id, esp_err_to_name(err));
            s_lock_persist_fault = true;
        }
        s_status_dirty = true;
        ESP_LOGW(TAG, "Backend LOCK command id=%s; pump OFF until authorized:true",
                 command->command_id);
        app_refresh_led();
        return;
    }

    /* authorized:true is the payment/reset unlock. Persist the cleared lock
     * before considering whether the pump may run. This also retries a lock
     * state that previously failed to persist. */
    esp_err_t err = relay_control_set_locked(false);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to clear persisted lock for command id=%s: %s",
                 command->command_id, esp_err_to_name(err));
        s_lock_persist_fault = true;
        (void)relay_control_off();
        s_status_dirty = true;
        app_refresh_led();
        return;
    }
    if (s_lock_persist_fault) {
        ESP_LOGI(TAG, "Lock persistence recovered");
        s_lock_persist_fault = false;
    }

    /* An explicit unlock is the accepted recovery path for a latched no-flow
     * fault, so a failed pump is not retried automatically. */
    if (s_no_flow_fault) {
        ESP_LOGI(TAG, "Clearing latched no-flow fault for authorized:true");
        s_no_flow_fault = false;
    }

    s_status_dirty = true;

    if (!app_transport_connected() ||
        !mqtt_client_command_is_current(command->session_generation)) {
        ESP_LOGW(TAG, "Transport/session changed during unlock; pump remains OFF");
        (void)relay_control_off();
        app_refresh_led();
        return;
    }

    if (!app_can_run_pump()) {
        ESP_LOGW(TAG, "Pump remains OFF after unlock: preconditions not met%s%s",
                 (app_fault_code() != NULL) ? ", fault=" : "",
                 (app_fault_code() != NULL) ? app_fault_code() : "");
        app_refresh_led();
        return;
    }

    const bool was_energized = relay_control_get_state();
    err = relay_control_on();
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to energize pump after unlock: %s",
                 esp_err_to_name(err));
        s_status_dirty = true;
        app_refresh_led();
        return;
    }

    if (!was_energized) {
        s_last_pulse_change_us = esp_timer_get_time();
        s_last_seen_pulse_count = flow_sensor_get_pulse_count();
    }
    s_status_dirty = true;
    ESP_LOGI(TAG, "Pump activated by unlock command id=%s", command->command_id);
    app_refresh_led();
}

static void app_process_commands(void)
{
    mqtt_pump_command_t command;
    const int64_t now_us = esp_timer_get_time();
    /* Bound the drain per loop so telemetry and safety checks cannot starve. */
    for (int i = 0; i < 8; ++i) {
        if (mqtt_client_receive_command(&command, 0) != ESP_OK) {
            break;
        }
        if (!mqtt_client_command_is_current(command.session_generation)) {
            ESP_LOGW(TAG, "Discarding command id=%s from an inactive MQTT session",
                     command.command_id);
            continue;
        }
        if (command.received_at_us <= 0 || now_us < command.received_at_us ||
            (now_us - command.received_at_us) >
                (GW_COMMAND_MAX_AGE_MS * 1000LL)) {
            ESP_LOGW(TAG, "Discarding stale command id=%s; age exceeds %d ms",
                     command.command_id, GW_COMMAND_MAX_AGE_MS);
            continue;
        }
        app_handle_pump_command(&command);
    }
}

static void app_sample_water(int64_t now_us)
{
    if (!s_meter_ready) {
        return;
    }

    esp_err_t err = water_usage_update();
    if (err != ESP_OK) {
        if (!s_meter_update_fault) {
            ESP_LOGE(TAG, "Flow sampling failed: %s", esp_err_to_name(err));
            s_meter_update_fault = true;
            s_status_dirty = true;
            (void)relay_control_off();
        }
        app_refresh_led();
        return;
    }

    if (s_meter_update_fault) {
        ESP_LOGI(TAG, "Flow sampling recovered; pump may restart when conditions allow");
        s_meter_update_fault = false;
        s_status_dirty = true;
    }

    const double delta = water_usage_get_delta_litres();
    if (isfinite(delta) && delta > 0.0) {
        s_pending_delta_litres += delta;
    }

    const uint64_t pulses = flow_sensor_get_pulse_count();
    if (pulses != s_last_seen_pulse_count) {
        s_last_seen_pulse_count = pulses;
        s_last_pulse_change_us = now_us;
    }

    const bool sensor_fault = flow_sensor_has_fault();
    if (sensor_fault && !s_sensor_fault) {
        ESP_LOGE(TAG, "Flow sensor plausibility fault: %s",
                 flow_sensor_get_fault_reason() != NULL
                     ? flow_sensor_get_fault_reason()
                     : "unknown");
        s_sensor_fault = true;
        s_status_dirty = true;
        (void)relay_control_off();
    } else if (!sensor_fault && s_sensor_fault) {
        ESP_LOGI(TAG, "Flow sensor fault cleared; pump may restart when "
                      "conditions allow");
        s_sensor_fault = false;
        s_status_dirty = true;
    }

    const bool pump_on = relay_control_get_state();
    if (pump_on && !s_pump_was_on) {
        /* Pump was just energized; restart the no-pulse observation window. */
        s_last_seen_pulse_count = pulses;
        s_last_pulse_change_us = now_us;
    }

    if (pump_on && !s_sensor_fault && !s_no_flow_fault &&
        (now_us - s_last_pulse_change_us) >=
            (GW_FLOW_NO_PULSE_TIMEOUT_MS * 1000LL)) {
        ESP_LOGE(TAG, "No flow pulses for %lld ms while pump is ON; "
                      "switching pump OFF and reporting fault",
                 (long long)GW_FLOW_NO_PULSE_TIMEOUT_MS);
        s_no_flow_fault = true;
        s_status_dirty = true;
        (void)relay_control_off();
        ESP_LOGW(TAG, "No-flow fault is latched until authorized:true or reboot");
    }

    app_refresh_led();
}

static void app_publish_telemetry_if_due(int64_t now_us)
{
    if (!mqtt_client_is_connected()) {
        return;
    }
    if ((now_us - s_last_telemetry_attempt_us) <
        (GW_TELEMETRY_INTERVAL_MS * 1000LL)) {
        return;
    }

    s_last_telemetry_attempt_us = now_us;

    /* Never republish unchanged telemetry. Status heartbeats are separate. */
    if (s_pending_delta_litres < GW_TELEMETRY_MIN_DELTA_LITRES) {
        return;
    }

    const double total = water_usage_get_total_litres();
    const double rate = water_usage_get_flow_rate();
    const uint64_t uptime_ms = (uint64_t)(esp_timer_get_time() / 1000);
    const double delta_to_publish = s_pending_delta_litres;

    esp_err_t err = mqtt_client_publish_telemetry(delta_to_publish, total,
                                                  rate, uptime_ms);
    if (err == ESP_OK) {
        s_pending_delta_litres -= delta_to_publish;
        if (s_pending_delta_litres < 0.0) {
            s_pending_delta_litres = 0.0;
        }
        ESP_LOGI(TAG, "Telemetry queued: delta=%.3f L total=%.3f L rate=%.2f L/min",
                 delta_to_publish, total, rate);
    } else {
        ESP_LOGW(TAG, "Telemetry deferred: %s", esp_err_to_name(err));
    }
}

static void app_maybe_start_mqtt(int64_t now_us)
{
    if (!s_mqtt_ready || mqtt_client_is_connected()) {
        return;
    }
    if (!wifi_manager_is_connected()) {
        return;
    }
    if ((now_us - s_last_mqtt_start_attempt_us) < 30000000LL) {
        return;
    }

    s_last_mqtt_start_attempt_us = now_us;
    esp_err_t err = mqtt_client_start();
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "MQTT start failed; will retry: %s", esp_err_to_name(err));
    }
}

static void app_update_connection_state(int64_t now_us)
{
    const bool wifi_connected = wifi_manager_is_connected();
    const bool mqtt_connected = mqtt_client_is_connected();

    if (wifi_connected != s_last_wifi_connected) {
        ESP_LOGI(TAG, "Wi-Fi %s", wifi_connected ? "connected" : "disconnected");
        if (!wifi_connected) {
            (void)relay_control_off();
        }
        s_status_dirty = true;
        s_last_wifi_connected = wifi_connected;
    }

    if (mqtt_connected != s_last_mqtt_connected) {
        ESP_LOGI(TAG, "MQTT %s", mqtt_connected ? "connected" : "disconnected");
        if (!mqtt_connected) {
            (void)relay_control_off();
        } else {
            /* Give the backend a current state and allow immediate telemetry. */
            s_status_dirty = true;
            s_last_telemetry_attempt_us =
                now_us - (GW_TELEMETRY_INTERVAL_MS * 1000LL);
        }
        s_last_mqtt_connected = mqtt_connected;
    }

    app_enforce_transport_safety();
}

static void app_update_led_and_tick(void)
{
    app_refresh_led();
    if (s_led_ready) {
        led_control_tick();
    }
}

void app_main(void)
{
    ESP_LOGI(TAG, "Groundwater Management System firmware %s booting",
             GW_FIRMWARE_VERSION);
    ESP_LOGI(TAG, "Device=%s, relay GPIO=%d (%s), flow GPIO=%d, "
                  "calibration=%.0f pulses/L",
             GW_DEVICE_ID, GW_RELAY_GPIO,
             GW_RELAY_ACTIVE_LEVEL ? "active HIGH" : "active LOW",
             GW_FLOW_SENSOR_GPIO, GW_FLOW_PULSES_PER_LITRE);
    ESP_LOGI(TAG, "Pump default state: OFF; relay starts automatically after "
                  "MQTT connects unless a backend lock is stored.");

    /* 1. Relay first so the pump is de-energized as early as possible, even
     *    before NVS initialization (which may erase and retry). */
    esp_err_t err = relay_control_init();
    if (err == ESP_OK) {
        s_relay_ready = true;
    } else {
        ESP_LOGE(TAG, "Relay initialization failed: %s; pump must remain OFF",
                 esp_err_to_name(err));
    }

    /* 2. NVS, then restore the persisted backend lock before anything can
     *    energize the relay. Missing history means "unlocked". */
    err = app_init_nvs();
    if (err == ESP_OK) {
        s_storage_ready = true;
    } else {
        ESP_LOGE(TAG, "NVS initialization failed: %s; pump must remain OFF",
                 esp_err_to_name(err));
    }

    if (s_storage_ready) {
        err = relay_control_load_lock_state();
        if (err == ESP_OK) {
            s_lock_state_ready = true;
            ESP_LOGI(TAG, "Persisted backend lock: %s",
                     relay_control_is_locked() ? "LOCKED" : "unlocked");
        } else {
            ESP_LOGE(TAG, "Failed to load persisted lock: %s; pump must remain OFF",
                     esp_err_to_name(err));
        }
    }

    /* 3. Status LEDs. */
    err = led_control_init();
    if (err == ESP_OK) {
        s_led_ready = true;
        /* Give an immediate local indication without waiting for Wi-Fi/MQTT. */
        led_system_status_t boot_led = LED_STATUS_FAULT;
        if (s_relay_ready && s_lock_state_ready) {
            boot_led = relay_control_is_locked() ? LED_STATUS_LOCKED
                                                 : LED_STATUS_RELAY_READY;
        }
        led_control_update_status(boot_led);
    } else {
        ESP_LOGE(TAG, "LED initialization failed: %s", esp_err_to_name(err));
    }

    /* 4. Flow sensor and persistent water accounting. */
    err = flow_sensor_init();
    if (err == ESP_OK) {
        s_meter_ready = true;
    } else {
        ESP_LOGE(TAG, "Flow sensor initialization failed: %s", esp_err_to_name(err));
    }

    if (s_meter_ready) {
        err = water_usage_init();
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "Water usage initialization failed: %s",
                     esp_err_to_name(err));
            s_meter_ready = false;
        }
    }

    if (s_meter_ready) {
        s_last_seen_pulse_count = flow_sensor_get_pulse_count();
        s_last_pulse_change_us = esp_timer_get_time();
    }

    /* 5. Wi-Fi. Register the immediate safety callback first. */
    (void)wifi_manager_register_event_callback(app_wifi_event_cb, NULL);
    if (strlen(GW_WIFI_SSID) == 0) {
        s_configuration_fault = "wifi_credentials_missing";
        ESP_LOGE(TAG, "Wi-Fi SSID is not configured; configure it with menuconfig");
    }
    err = wifi_manager_init();
    if (err == ESP_OK) {
        s_wifi_ready = true;
        err = wifi_manager_connect();
        if (err != ESP_OK) {
            ESP_LOGW(TAG, "Initial Wi-Fi connection request failed: %s",
                     esp_err_to_name(err));
        }
    } else {
        ESP_LOGE(TAG, "Wi-Fi manager initialization failed: %s",
                 esp_err_to_name(err));
    }

    /* 6. MQTT. Init can fail for missing credentials; the safe application
     *    continues, keeps the pump OFF and reports the fault locally. */
    (void)mqtt_client_register_connection_callback(app_mqtt_connection_cb, NULL);
    err = mqtt_client_init();
    if (err == ESP_OK) {
        s_mqtt_ready = true;
    } else {
        ESP_LOGE(TAG, "MQTT initialization failed: %s; pump must remain OFF",
                 esp_err_to_name(err));
        if (err == ESP_ERR_INVALID_STATE || err == ESP_ERR_INVALID_ARG) {
            s_configuration_fault = "mqtt_configuration_invalid";
        }
    }

    led_system_status_t initial_led = app_compute_led_status();
    if (s_led_ready) {
        led_control_update_status(initial_led);
    }

    if (!s_relay_ready || !s_meter_ready || !s_storage_ready ||
        !s_lock_state_ready) {
        ESP_LOGE(TAG, "Critical local subsystem unavailable; pump is held OFF");
    }

    const int64_t now_start = esp_timer_get_time();
    s_last_flow_sample_us = now_start;
    s_last_usage_save_us = now_start;
    s_last_status_attempt_us = now_start;
    s_last_heartbeat_us = now_start;
    s_last_telemetry_attempt_us =
        now_start - (GW_TELEMETRY_INTERVAL_MS * 1000LL);
    s_last_mqtt_start_attempt_us = now_start - 30000000LL;
    s_last_mqtt_init_attempt_us = now_start;
    s_last_wifi_connected = wifi_manager_is_connected();
    s_last_mqtt_connected = mqtt_client_is_connected();

    ESP_LOGI(TAG, "Application loop started");

    for (;;) {
        const int64_t now_us = esp_timer_get_time();

        /* Allow a transient MQTT allocation failure to be retried. Missing
         * credentials are configuration errors and are not retried. */
        if (!s_mqtt_ready && s_configuration_fault == NULL &&
            (now_us - s_last_mqtt_init_attempt_us) >= 60000000LL) {
            s_last_mqtt_init_attempt_us = now_us;
            if (mqtt_client_init() == ESP_OK) {
                ESP_LOGI(TAG, "MQTT initialization recovered");
                s_mqtt_ready = true;
                s_status_dirty = true;
            }
        }

        app_maybe_start_mqtt(now_us);

        app_enforce_transport_safety();
        app_process_commands();
        app_update_connection_state(now_us);
        app_start_pump_if_allowed();
        app_enforce_transport_safety();

        if ((now_us - s_last_flow_sample_us) >=
            (GW_FLOW_SAMPLE_INTERVAL_MS * 1000LL)) {
            s_last_flow_sample_us = now_us;
            app_sample_water(now_us);
        }

        /* Detect a pump transition as a status change. Reconnection and
         * automatic restart are handled above. */
        const bool pump_on_now = relay_control_get_state();
        if (s_pump_was_on && !pump_on_now) {
            s_status_dirty = true;
            ESP_LOGW(TAG, "Pump is OFF");
        }
        s_pump_was_on = pump_on_now;

        app_publish_status_if_due(now_us, false);
        if ((now_us - s_last_heartbeat_us) >=
            (GW_STATUS_HEARTBEAT_INTERVAL_MS * 1000LL)) {
            app_publish_status_if_due(now_us, true);
        }

        app_publish_telemetry_if_due(now_us);

        if ((now_us - s_last_usage_save_us) >=
            (GW_WATER_USAGE_SAVE_INTERVAL_MS * 1000LL)) {
            s_last_usage_save_us = now_us;
            if (s_meter_ready) {
                esp_err_t save_err = water_usage_save();
                if (save_err != ESP_OK && save_err != ESP_ERR_INVALID_STATE) {
                    ESP_LOGW(TAG, "Water total save failed: %s",
                             esp_err_to_name(save_err));
                }
            }
        }

        app_update_led_and_tick();

        vTaskDelay(pdMS_TO_TICKS(GW_APP_LOOP_INTERVAL_MS));
    }
}
