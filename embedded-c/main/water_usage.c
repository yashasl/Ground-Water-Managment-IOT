/**
 * @file water_usage.c
 * @brief Delta/total water accounting and NVS persistence.
 *
 * The flow sensor converts pulses to litres exactly once. This module only adds
 * the resulting delta to a persistent total. That separation avoids two
 * independent calibration implementations.
 */
#include "water_usage.h"

#include <math.h>
#include <string.h>

#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

#include "device_config.h"
#include "flow_sensor.h"
#include "nvs.h"

static const char *TAG = "water_usage";

static SemaphoreHandle_t s_mutex;
static bool s_initialized;
static bool s_persistence_available;
static nvs_handle_t s_nvs_handle;
static double s_total_litres;
static double s_delta_litres;
static double s_flow_rate_lpm;
static double s_last_saved_litres;

static esp_err_t water_usage_open_nvs(void)
{
    esp_err_t err = nvs_open(GW_WATER_USAGE_NVS_NAMESPACE, NVS_READWRITE, &s_nvs_handle);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "NVS namespace unavailable (%s); total will not survive reboot",
                 esp_err_to_name(err));
        return err;
    }
    s_persistence_available = true;
    return ESP_OK;
}

static void water_usage_load_total(void)
{
    if (!s_persistence_available) {
        return;
    }

    double stored = 0.0;
    size_t length = sizeof(stored);
    esp_err_t err = nvs_get_blob(s_nvs_handle, GW_WATER_USAGE_NVS_KEY_TOTAL,
                                 &stored, &length);
    if (err == ESP_OK && length == sizeof(stored) && isfinite(stored) && stored >= 0.0) {
        s_total_litres = stored;
        s_last_saved_litres = stored;
        ESP_LOGI(TAG, "Restored total consumption: %.3f L", stored);
    } else if (err == ESP_ERR_NVS_NOT_FOUND) {
        ESP_LOGI(TAG, "No stored water total; starting from 0 L");
    } else if (err != ESP_OK) {
        ESP_LOGW(TAG, "Could not read stored water total: %s", esp_err_to_name(err));
    } else {
        ESP_LOGW(TAG, "Stored water total is invalid; starting from 0 L");
    }
}

esp_err_t water_usage_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    s_mutex = xSemaphoreCreateMutex();
    if (s_mutex == NULL) {
        ESP_LOGE(TAG, "Failed to allocate water usage mutex");
        return ESP_ERR_NO_MEM;
    }

    esp_err_t err = water_usage_open_nvs();
    if (err != ESP_OK) {
        /* Continue in RAM. This is a degradation, not a reason to stop the
         * metering firmware. */
        ESP_LOGW(TAG, "Running with non-persistent water totals");
    }
    water_usage_load_total();

    /* Establish the flow-sensor sampling baseline. Any pulses before this
     * point are not billable because the measurement chain was not fully up. */
    err = flow_sensor_update();
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Initial flow sample failed: %s", esp_err_to_name(err));
        vSemaphoreDelete(s_mutex);
        s_mutex = NULL;
        return err;
    }

    s_initialized = true;
    ESP_LOGI(TAG, "Water usage initialized: %.3f L restored", s_total_litres);
    return ESP_OK;
}

esp_err_t water_usage_update(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    /* flow_sensor_update() computes the one authoritative litre conversion. */
    esp_err_t err = flow_sensor_update();
    if (err != ESP_OK) {
        return err;
    }

    /* A sample that trips the plausibility limit is sensor noise or a gross
     * calibration/installation error. Do not add it to the persistent meter
     * total; otherwise one glitch could permanently corrupt the household
     * total even though telemetry remains advisory to the backend. */
    const bool plausible = !flow_sensor_has_fault();
    const double delta = plausible ? flow_sensor_get_delta_litres() : 0.0;
    const double rate = flow_sensor_get_flow_rate();

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    if (isfinite(delta) && delta > 0.0) {
        s_total_litres += delta;
    }
    s_delta_litres = (isfinite(delta) && delta > 0.0) ? delta : 0.0;
    s_flow_rate_lpm = (isfinite(rate) && rate >= 0.0) ? rate : 0.0;
    xSemaphoreGive(s_mutex);

    return ESP_OK;
}

double water_usage_get_total_litres(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return 0.0;
    }
    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return 0.0;
    }
    const double value = s_total_litres;
    xSemaphoreGive(s_mutex);
    return value;
}

double water_usage_get_delta_litres(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return 0.0;
    }
    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return 0.0;
    }
    const double value = s_delta_litres;
    xSemaphoreGive(s_mutex);
    return value;
}

double water_usage_get_flow_rate(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return 0.0;
    }
    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return 0.0;
    }
    const double value = s_flow_rate_lpm;
    xSemaphoreGive(s_mutex);
    return value;
}

esp_err_t water_usage_save(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    if (!s_persistence_available) {
        return ESP_ERR_INVALID_STATE;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    const double total = s_total_litres;
    const double last_saved = s_last_saved_litres;
    xSemaphoreGive(s_mutex);

    /* Avoid flash wear when nothing meaningful has changed. */
    if (fabs(total - last_saved) < 0.0005) {
        return ESP_OK;
    }

    esp_err_t err = nvs_set_blob(s_nvs_handle, GW_WATER_USAGE_NVS_KEY_TOTAL,
                                 &total, sizeof(total));
    if (err == ESP_OK) {
        err = nvs_commit(s_nvs_handle);
    }
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "Failed to persist water total: %s", esp_err_to_name(err));
        return err;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    s_last_saved_litres = total;
    xSemaphoreGive(s_mutex);

    return ESP_OK;
}

esp_err_t water_usage_reset(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    esp_err_t err = flow_sensor_reset();
    if (err != ESP_OK) {
        return err;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    s_total_litres = 0.0;
    s_delta_litres = 0.0;
    s_flow_rate_lpm = 0.0;
    s_last_saved_litres = 0.0;
    xSemaphoreGive(s_mutex);

    if (s_persistence_available) {
        const double zero = 0.0;
        err = nvs_set_blob(s_nvs_handle, GW_WATER_USAGE_NVS_KEY_TOTAL,
                           &zero, sizeof(zero));
        if (err == ESP_OK) {
            err = nvs_commit(s_nvs_handle);
        }
        if (err != ESP_OK) {
            ESP_LOGW(TAG, "Failed to persist zero total: %s", esp_err_to_name(err));
            return err;
        }
    }

    ESP_LOGI(TAG, "Water usage counters were explicitly reset");
    return ESP_OK;
}
