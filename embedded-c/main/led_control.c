/**
 * @file led_control.c
 * @brief Single source of truth for the green and red status LEDs.
 *
 * No other module writes the LED GPIOs directly. Status changes are applied
 * immediately; led_control_tick() advances the blink phases without requiring a
 * dedicated FreeRTOS task.
 */
#include "led_control.h"

#include <stdint.h>

#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

#include "device_config.h"

static const char *TAG = "led";

static SemaphoreHandle_t s_mutex;
static bool s_initialized;
static led_system_status_t s_status;
static int64_t s_status_since_us;
static bool s_last_green;
static bool s_last_red;
static bool s_last_values_valid;

static inline int led_on_level(void)
{
    return GW_LED_ACTIVE_LEVEL ? 1 : 0;
}

static inline int led_off_level(void)
{
    return GW_LED_ACTIVE_LEVEL ? 0 : 1;
}

static void led_apply(bool green, bool red)
{
    if (s_last_values_valid && green == s_last_green &&
        red == s_last_red) {
        return;
    }

    gpio_set_level(GW_GREEN_LED_GPIO, green ? led_on_level() : led_off_level());
    gpio_set_level(GW_RED_LED_GPIO, red ? led_on_level() : led_off_level());

    s_last_green = green;
    s_last_red = red;
    s_last_values_valid = true;
}

static bool blink_phase_on(int64_t now_us, int64_t period_ms, int64_t on_ms)
{
    const int64_t elapsed_ms = (now_us - s_status_since_us) / 1000LL;
    const int64_t phase = (elapsed_ms < 0) ? 0 : (elapsed_ms % period_ms);
    return phase < on_ms;
}

esp_err_t led_control_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    s_mutex = xSemaphoreCreateMutex();
    if (s_mutex == NULL) {
        ESP_LOGE(TAG, "Failed to allocate LED mutex");
        return ESP_ERR_NO_MEM;
    }

    const gpio_num_t pins[] = {
        (gpio_num_t)GW_GREEN_LED_GPIO,
        (gpio_num_t)GW_RED_LED_GPIO,
    };

    for (size_t i = 0; i < sizeof(pins) / sizeof(pins[0]); ++i) {
        /* Set the output register to OFF before enabling the driver. */
        gpio_reset_pin(pins[i]);
        gpio_set_level(pins[i], led_off_level());
        esp_err_t err = gpio_set_direction(pins[i], GPIO_MODE_OUTPUT);
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "gpio_set_direction(GPIO%d) failed: %s",
                     (int)pins[i], esp_err_to_name(err));
            vSemaphoreDelete(s_mutex);
            s_mutex = NULL;
            return err;
        }
        gpio_set_drive_capability(pins[i], GPIO_DRIVE_CAP_1);
    }

    s_status = LED_STATUS_STARTUP;
    s_status_since_us = esp_timer_get_time();
    s_last_values_valid = false;
    led_apply(false, false);
    s_initialized = true;

    ESP_LOGI(TAG, "LEDs initialized: green=GPIO%d red=GPIO%d",
             GW_GREEN_LED_GPIO, GW_RED_LED_GPIO);
    return ESP_OK;
}

void led_green_on(void)
{
    if (s_initialized) {
        gpio_set_level(GW_GREEN_LED_GPIO, led_on_level());
        s_last_values_valid = false;
    }
}

void led_green_off(void)
{
    if (s_initialized) {
        gpio_set_level(GW_GREEN_LED_GPIO, led_off_level());
        s_last_values_valid = false;
    }
}

void led_red_on(void)
{
    if (s_initialized) {
        gpio_set_level(GW_RED_LED_GPIO, led_on_level());
        s_last_values_valid = false;
    }
}

void led_red_off(void)
{
    if (s_initialized) {
        gpio_set_level(GW_RED_LED_GPIO, led_off_level());
        s_last_values_valid = false;
    }
}

void led_control_update_status(led_system_status_t status)
{
    if (!s_initialized || s_mutex == NULL) {
        return;
    }

    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return;
    }

    if (status != s_status) {
        ESP_LOGI(TAG, "Status indication changed to %d", (int)status);
        s_status = status;
        s_status_since_us = esp_timer_get_time();
        /* Force the next apply to write the new pattern. */
        s_last_values_valid = false;
    }
    xSemaphoreGive(s_mutex);

    led_control_tick();
}

void led_control_tick(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return;
    }
    if (xSemaphoreTake(s_mutex, pdMS_TO_TICKS(20)) != pdTRUE) {
        return;
    }

    bool green = false;
    bool red = false;
    const int64_t now_us = esp_timer_get_time();

    switch (s_status) {
    case LED_STATUS_STARTUP:
        break;
    case LED_STATUS_RELAY_READY:
        /* Relay output path is initialized; pump is still OFF. */
        green = blink_phase_on(now_us, 1000, 500);
        break;
    case LED_STATUS_UNLOCKED:
        green = true;
        break;
    case LED_STATUS_LOCKED:
        red = true;
        break;
    case LED_STATUS_FAULT:
        red = blink_phase_on(now_us, 300, 150);
        break;
    default:
        red = true;
        break;
    }

    led_apply(green, red);
    xSemaphoreGive(s_mutex);
}

led_system_status_t led_control_get_status(void)
{
    if (!s_initialized || s_mutex == NULL) {
        return LED_STATUS_STARTUP;
    }
    if (xSemaphoreTake(s_mutex, portMAX_DELAY) != pdTRUE) {
        return LED_STATUS_STARTUP;
    }
    const led_system_status_t status = s_status;
    xSemaphoreGive(s_mutex);
    return status;
}
