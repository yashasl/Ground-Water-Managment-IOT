/**
 * @file wifi_manager.c
 * @brief Station Wi-Fi setup, IP tracking and exponential-backoff reconnection.
 */
#include "wifi_manager.h"

#include <string.h>

#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"

#include "device_config.h"

static const char *TAG = "wifi";

#define WIFI_CONNECTED_BIT BIT0

static EventGroupHandle_t s_event_group;
static esp_timer_handle_t s_reconnect_timer;
static esp_event_handler_instance_t s_wifi_handler;
static esp_event_handler_instance_t s_ip_handler;
static bool s_initialized;
static bool s_station_started;
static bool s_connect_requested;
static uint32_t s_retry_delay_ms = GW_WIFI_RECONNECT_INITIAL_MS;
static wifi_manager_event_cb_t s_event_callback;
static void *s_event_callback_ctx;

static void wifi_notify(wifi_manager_event_t event)
{
    wifi_manager_event_cb_t callback = s_event_callback;
    if (callback != NULL) {
        callback(event, s_event_callback_ctx);
    }
}

static void wifi_schedule_reconnect(void)
{
    if (!s_initialized || s_reconnect_timer == NULL) {
        return;
    }

    (void)esp_timer_stop(s_reconnect_timer);

    const uint32_t delay_ms = s_retry_delay_ms;
    esp_err_t err = esp_timer_start_once(s_reconnect_timer,
                                         (uint64_t)delay_ms * 1000ULL);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "Could not schedule Wi-Fi retry: %s", esp_err_to_name(err));
    }

    uint32_t next = s_retry_delay_ms * 2U;
    if (next > GW_WIFI_RECONNECT_MAX_MS || next < s_retry_delay_ms) {
        next = GW_WIFI_RECONNECT_MAX_MS;
    }
    s_retry_delay_ms = next;

    ESP_LOGI(TAG, "Wi-Fi reconnect attempt scheduled in %u ms", (unsigned)delay_ms);
}

static void wifi_reconnect_timer_cb(void *arg)
{
    (void)arg;
    if (!s_initialized || !s_station_started) {
        return;
    }
    if (wifi_manager_is_connected()) {
        return;
    }

    esp_err_t err = esp_wifi_connect();
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "esp_wifi_connect() retry failed: %s", esp_err_to_name(err));
        wifi_schedule_reconnect();
    }
}

static void wifi_event_handler(void *arg, esp_event_base_t event_base,
                               int32_t event_id, void *event_data)
{
    (void)arg;
    (void)event_base;

    if (event_id == WIFI_EVENT_STA_START) {
        s_station_started = true;
        ESP_LOGI(TAG, "Wi-Fi station started");
        if (s_connect_requested) {
            esp_err_t err = esp_wifi_connect();
            if (err != ESP_OK) {
                ESP_LOGW(TAG, "Initial esp_wifi_connect() failed: %s",
                         esp_err_to_name(err));
                wifi_schedule_reconnect();
            }
        }
        return;
    }

    if (event_id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *disc =
            (const wifi_event_sta_disconnected_t *)event_data;

        if (s_event_group != NULL) {
            xEventGroupClearBits(s_event_group, WIFI_CONNECTED_BIT);
        }

        ESP_LOGW(TAG, "Wi-Fi disconnected (reason=%d)",
                 (disc != NULL) ? disc->reason : -1);

        /* Notify the application before waiting for the retry. main.c
         * immediately de-energizes the pump here. */
        wifi_notify(WIFI_MANAGER_EVENT_DISCONNECTED);

        wifi_schedule_reconnect();
    }
}

static void ip_event_handler(void *arg, esp_event_base_t event_base,
                             int32_t event_id, void *event_data)
{
    (void)arg;
    (void)event_base;
    (void)event_id;

    const ip_event_got_ip_t *ip_event = (const ip_event_got_ip_t *)event_data;
    if (ip_event != NULL) {
        ESP_LOGI(TAG, "Wi-Fi connected, IP=" IPSTR, IP2STR(&ip_event->ip_info.ip));
    } else {
        ESP_LOGI(TAG, "Wi-Fi connected, IP obtained");
    }

    if (s_event_group != NULL) {
        xEventGroupSetBits(s_event_group, WIFI_CONNECTED_BIT);
    }
    s_retry_delay_ms = GW_WIFI_RECONNECT_INITIAL_MS;
    (void)esp_timer_stop(s_reconnect_timer);

    wifi_notify(WIFI_MANAGER_EVENT_CONNECTED);
}

esp_err_t wifi_manager_register_event_callback(wifi_manager_event_cb_t callback,
                                               void *user_ctx)
{
    s_event_callback = callback;
    s_event_callback_ctx = user_ctx;
    return ESP_OK;
}

esp_err_t wifi_manager_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    const size_t ssid_len = strlen(GW_WIFI_SSID);
    const size_t password_len = strlen(GW_WIFI_PASSWORD);
    if (ssid_len > 32 || password_len > 64) {
        ESP_LOGE(TAG, "Wi-Fi credentials exceed 802.11 length limits");
        return ESP_ERR_INVALID_ARG;
    }

    s_event_group = xEventGroupCreate();
    if (s_event_group == NULL) {
        ESP_LOGE(TAG, "Failed to create Wi-Fi event group");
        return ESP_ERR_NO_MEM;
    }

    const esp_timer_create_args_t timer_args = {
        .callback = wifi_reconnect_timer_cb,
        .arg = NULL,
        .name = "wifi_reconnect",
    };
    esp_err_t err = esp_timer_create(&timer_args, &s_reconnect_timer);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to create Wi-Fi reconnect timer: %s",
                 esp_err_to_name(err));
        vEventGroupDelete(s_event_group);
        s_event_group = NULL;
        return err;
    }

    err = esp_netif_init();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        ESP_LOGE(TAG, "esp_netif_init failed: %s", esp_err_to_name(err));
        goto fail_timer;
    }

    err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        ESP_LOGE(TAG, "esp_event_loop_create_default failed: %s",
                 esp_err_to_name(err));
        goto fail_timer;
    }

    if (esp_netif_create_default_wifi_sta() == NULL) {
        ESP_LOGE(TAG, "Failed to create default Wi-Fi station netif");
        err = ESP_FAIL;
        goto fail_timer;
    }

    wifi_init_config_t init_config = WIFI_INIT_CONFIG_DEFAULT();
    err = esp_wifi_init(&init_config);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "esp_wifi_init failed: %s", esp_err_to_name(err));
        goto fail_timer;
    }

    err = esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID,
                                              wifi_event_handler, NULL,
                                              &s_wifi_handler);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to register Wi-Fi event handler: %s",
                 esp_err_to_name(err));
        goto fail_wifi;
    }

    err = esp_event_handler_instance_register(IP_EVENT, IP_EVENT_STA_GOT_IP,
                                              ip_event_handler, NULL,
                                              &s_ip_handler);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to register IP event handler: %s",
                 esp_err_to_name(err));
        goto fail_wifi_handler;
    }

    err = esp_wifi_set_mode(WIFI_MODE_STA);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "esp_wifi_set_mode failed: %s", esp_err_to_name(err));
        goto fail_ip_handler;
    }

    wifi_config_t wifi_config = {0};
    memcpy(wifi_config.sta.ssid, GW_WIFI_SSID, ssid_len);
    memcpy(wifi_config.sta.password, GW_WIFI_PASSWORD, password_len);
    wifi_config.sta.threshold.authmode = WIFI_AUTH_WPA2_PSK;

    err = esp_wifi_set_storage(WIFI_STORAGE_RAM);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "esp_wifi_set_storage failed: %s", esp_err_to_name(err));
    }

    err = esp_wifi_set_config(WIFI_IF_STA, &wifi_config);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "esp_wifi_set_config failed: %s", esp_err_to_name(err));
        goto fail_ip_handler;
    }

    err = esp_wifi_set_ps(WIFI_PS_NONE);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "Could not disable Wi-Fi power save: %s", esp_err_to_name(err));
    }

    err = esp_wifi_start();
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "esp_wifi_start failed: %s", esp_err_to_name(err));
        goto fail_ip_handler;
    }

    s_initialized = true;
    ESP_LOGI(TAG, "Wi-Fi manager initialized (credentials configured: %s)",
             (ssid_len > 0) ? "yes" : "no");
    return ESP_OK;

fail_ip_handler:
    (void)esp_event_handler_instance_unregister(IP_EVENT, IP_EVENT_STA_GOT_IP,
                                                s_ip_handler);
fail_wifi_handler:
    (void)esp_event_handler_instance_unregister(WIFI_EVENT, ESP_EVENT_ANY_ID,
                                                s_wifi_handler);
fail_wifi:
    (void)esp_wifi_deinit();
fail_timer:
    esp_timer_delete(s_reconnect_timer);
    s_reconnect_timer = NULL;
    vEventGroupDelete(s_event_group);
    s_event_group = NULL;
    return err;
}

esp_err_t wifi_manager_connect(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }
    if (strlen(GW_WIFI_SSID) == 0) {
        ESP_LOGE(TAG, "Wi-Fi SSID is empty; configure it with 'idf.py menuconfig'");
        return ESP_ERR_INVALID_STATE;
    }
    if (wifi_manager_is_connected()) {
        return ESP_OK;
    }

    s_connect_requested = true;
    if (!s_station_started) {
        /* The STA_START event will issue the actual connection attempt. */
        return ESP_OK;
    }

    (void)esp_timer_stop(s_reconnect_timer);
    esp_err_t err = esp_wifi_connect();
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "esp_wifi_connect failed: %s", esp_err_to_name(err));
        wifi_schedule_reconnect();
    }
    return err;
}

bool wifi_manager_is_connected(void)
{
    if (!s_initialized || s_event_group == NULL) {
        return false;
    }
    const EventBits_t bits = xEventGroupGetBits(s_event_group);
    return (bits & WIFI_CONNECTED_BIT) != 0;
}
