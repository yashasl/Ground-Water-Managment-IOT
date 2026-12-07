/**
 * @file relay_control.c
 * @brief Safe relay actuation with a persistent backend lock.
 *
 * Safety properties implemented here:
 *  - GPIO is initialized to the inactive level before it is enabled as output.
 *  - The relay starts OFF and cannot be switched on without relay_control_on().
 *  - relay_control_on() refuses if the lock state was not loaded or a backend
 *    lock is active.
 *  - A backend lock is persisted in NVS, so a reboot cannot bypass it.
 *  - relay_control_off() always de-energizes the relay but does not clear the
 *    persisted lock.
 *
 * The firmware cannot protect against relay contact welding, loss of relay
 * module power, incorrect wiring, or a shorted transistor. External fail-safe
 * wiring and a suitably rated contactor are the installer's responsibility.
 */
#include "relay_control.h"

#include <stdint.h>

#include "driver/gpio.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "nvs.h"

#include "device_config.h"

static const char *TAG = "relay";

static SemaphoreHandle_t s_mutex;
static bool s_initialized;
static bool s_lock_state_loaded;
static bool s_locked;
static bool s_energized;

static inline int relay_on_level(void)
{
    return GW_RELAY_ACTIVE_LEVEL ? 1 : 0;
}

static inline int relay_off_level(void)
{
    return GW_RELAY_ACTIVE_LEVEL ? 0 : 1;
}

/** Must be called with s_mutex held (or during single-threaded init). */
static void relay_drive_locked(bool energized)
{
    gpio_set_level(GW_RELAY_GPIO, energized ? relay_on_level() : relay_off_level());
    s_energized = energized;
}

static esp_err_t relay_lock_state_persist(bool locked)
{
    nvs_handle_t handle;
    esp_err_t err = nvs_open(GW_LOCK_NVS_NAMESPACE, NVS_READWRITE, &handle);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to open lock NVS namespace: %s",
                 esp_err_to_name(err));
        return err;
    }

    const uint8_t value = locked ? 1U : 0U;
    err = nvs_set_u8(handle, GW_LOCK_NVS_KEY_LOCKED, value);
    if (err == ESP_OK) {
        err = nvs_commit(handle);
    }
    nvs_close(handle);

    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to persist backend lock: %s",
                 esp_err_to_name(err));
    }
    return err;
}

esp_err_t relay_control_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    s_mutex = xSemaphoreCreateMutex();
    if (s_mutex == NULL) {
        ESP_LOGE(TAG, "Failed to allocate relay mutex");
        return ESP_ERR_NO_MEM;
    }

    /* Prepare the inactive level before enabling the output driver. An
     * external pull resistor at the relay input is still recommended so the
     * relay is inactive while the ESP32 is reset or unpowered. */
    gpio_reset_pin(GW_RELAY_GPIO);
    gpio_set_level(GW_RELAY_GPIO, relay_off_level());
    esp_err_t err = gpio_set_direction(GW_RELAY_GPIO, GPIO_MODE_OUTPUT);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "gpio_set_direction(GPIO%d) failed: %s",
                 GW_RELAY_GPIO, esp_err_to_name(err));
        vSemaphoreDelete(s_mutex);
        s_mutex = NULL;
        return err;
    }
    gpio_set_drive_capability(GW_RELAY_GPIO, GPIO_DRIVE_CAP_2);

    s_lock_state_loaded = false;
    s_locked = false;
    s_energized = false;
    s_initialized = true;

    ESP_LOGI(TAG, "Relay initialized OFF: GPIO=%d, active level=%s",
             GW_RELAY_GPIO, GW_RELAY_ACTIVE_LEVEL ? "HIGH" : "LOW");
    return ESP_OK;
}

esp_err_t relay_control_load_lock_state(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    nvs_handle_t handle;
    esp_err_t err = nvs_open(GW_LOCK_NVS_NAMESPACE, NVS_READONLY, &handle);
    if (err == ESP_ERR_NVS_NOT_FOUND) {
        /* No namespace means no lock has ever been stored. */
        if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
            return ESP_ERR_TIMEOUT;
        }
        s_locked = false;
        s_lock_state_loaded = true;
        relay_drive_locked(false);
        xSemaphoreGive(s_mutex);

        ESP_LOGI(TAG, "No stored backend lock; default state is unlocked");
        return ESP_OK;
    }
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to open lock NVS namespace: %s",
                 esp_err_to_name(err));
        return err;
    }

    uint8_t value = 0;
    err = nvs_get_u8(handle, GW_LOCK_NVS_KEY_LOCKED, &value);
    nvs_close(handle);
    if (err == ESP_ERR_NVS_NOT_FOUND) {
        /* Namespace exists but no lock key: treat as unlocked. */
        value = 0;
        err = ESP_OK;
    }
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to read backend lock: %s", esp_err_to_name(err));
        return err;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    s_locked = (value != 0);
    s_lock_state_loaded = true;
    relay_drive_locked(false);
    xSemaphoreGive(s_mutex);

    ESP_LOGI(TAG, "Restored backend lock state: %s",
             s_locked ? "LOCKED" : "unlocked");
    return ESP_OK;
}

bool relay_control_is_lock_state_loaded(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return false;
    }
    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return false;
    }
    const bool loaded = s_lock_state_loaded;
    xSemaphoreGive(s_mutex);
    return loaded;
}

bool relay_control_is_locked(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return true;
    }
    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return true;
    }
    const bool locked = s_locked;
    xSemaphoreGive(s_mutex);
    return locked;
}

esp_err_t relay_control_set_locked(bool locked)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }
    if (!relay_control_is_lock_state_loaded()) {
        return ESP_ERR_INVALID_STATE;
    }

    if (locked) {
        /* Safety first: de-energize before doing any flash operation. */
        if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
            return ESP_ERR_TIMEOUT;
        }
        relay_drive_locked(false);
        s_locked = true;
        xSemaphoreGive(s_mutex);

        esp_err_t err = relay_lock_state_persist(true);
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "Backend lock is active in RAM but was not persisted; "
                          "relay remains OFF");
            return err;
        }

        ESP_LOGW(TAG, "Backend lock active; relay OFF and lock persisted");
        return ESP_OK;
    }

    /* Unlock: only clear the in-RAM lock after NVS confirms the new state. */
    esp_err_t err = relay_lock_state_persist(false);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to clear backend lock; relay remains locked OFF");
        return err;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    s_locked = false;
    xSemaphoreGive(s_mutex);

    ESP_LOGI(TAG, "Backend lock cleared; relay may energize when conditions allow");
    return ESP_OK;
}

esp_err_t relay_control_on(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }

    esp_err_t result = ESP_OK;
    if (!s_lock_state_loaded || s_locked) {
        result = ESP_ERR_INVALID_STATE;
    } else {
        relay_drive_locked(true);
    }

    xSemaphoreGive(s_mutex);

    if (result != ESP_OK) {
        ESP_LOGW(TAG, "Refusing relay ON: lock state not loaded or backend lock active");
    }
    return result;
}

esp_err_t relay_control_off(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }

    const bool was_active = s_energized;
    relay_drive_locked(false);
    xSemaphoreGive(s_mutex);

    if (was_active) {
        ESP_LOGW(TAG, "Relay switched OFF; persisted backend lock unchanged");
    }
    return ESP_OK;
}

bool relay_control_get_state(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return false;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return false;
    }
    const bool state = s_energized;
    xSemaphoreGive(s_mutex);
    return state;
}
