/**
 * @file flow_sensor.c
 * @brief ISR-safe pulse counting and the single authoritative pulse-to-litre
 *        conversion in the firmware.
 *
 * Design notes
 * ------------
 * - The GPIO ISR does nothing except increment a 64-bit pulse counter under a
 *   portMUX critical section. No floating-point math, logging or allocation is
 *   performed in the ISR.
 * - A periodic task (the main application loop) calls flow_sensor_update(),
 *   which snapshots the counter and converts the pulse delta into litres.
 * - The calibration constant is configurable through Kconfig because no
 *   universal pulses-per-litre value exists.
 * - A sustained rate above GW_FLOW_MAX_PLAUSIBLE_LPM latches a fault. The fault
 *   clears only after the rate has remained plausible for the configured time.
 *   This detects gross sensor noise/calibration errors; it cannot detect a
 *   sensor that under-counts or a sensor that is completely stuck at zero.
 */
#include "flow_sensor.h"

#include <math.h>
#include <string.h>

#include "driver/gpio.h"
#include "esp_attr.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#include "device_config.h"

static const char *TAG = "flow_sensor";

typedef struct {
    uint64_t delta_pulses;
    double delta_litres;
    double flow_rate_lpm;
    bool has_fault;
    const char *fault_reason;
    int64_t fault_recovered_since_us;
} flow_sensor_state_t;

static portMUX_TYPE s_pulse_mux = portMUX_INITIALIZER_UNLOCKED;
static SemaphoreHandle_t s_state_mutex;
static uint64_t s_pulse_count; /* Written by ISR, read under s_pulse_mux. */
static flow_sensor_state_t s_state;
static int64_t s_last_sample_us;
static uint64_t s_last_sample_pulses;
static bool s_sample_initialized;
static bool s_initialized;
static bool s_isr_service_owned;

static uint64_t flow_sensor_read_pulses(void)
{
    uint64_t pulses;
    portENTER_CRITICAL(&s_pulse_mux);
    pulses = s_pulse_count;
    portEXIT_CRITICAL(&s_pulse_mux);
    return pulses;
}

/** @brief Minimal GPIO ISR. Must remain in IRAM and must not log. */
static void IRAM_ATTR flow_sensor_gpio_isr(void *arg)
{
    (void)arg;
    portENTER_CRITICAL_ISR(&s_pulse_mux);
    s_pulse_count++;
    portEXIT_CRITICAL_ISR(&s_pulse_mux);
}

static bool flow_sensor_take_state(flow_sensor_state_t *out)
{
    if (s_state_mutex == NULL) {
        return false;
    }
    if (xSemaphoreTake(s_state_mutex, portMAX_DELAY) != pdTRUE) {
        return false;
    }
    *out = s_state;
    xSemaphoreGive(s_state_mutex);
    return true;
}

esp_err_t flow_sensor_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    s_state_mutex = xSemaphoreCreateMutex();
    if (s_state_mutex == NULL) {
        ESP_LOGE(TAG, "Failed to allocate flow sensor state mutex");
        return ESP_ERR_NO_MEM;
    }

    memset(&s_state, 0, sizeof(s_state));

    gpio_config_t io_conf = {
        .pin_bit_mask = 1ULL << GW_FLOW_SENSOR_GPIO,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GW_FLOW_SENSOR_PULLUP_ENABLED ? GPIO_PULLUP_ENABLE
                                                    : GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_POSEDGE,
    };

    esp_err_t err = gpio_config(&io_conf);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "gpio_config(GPIO%d) failed: %s",
                 GW_FLOW_SENSOR_GPIO, esp_err_to_name(err));
        vSemaphoreDelete(s_state_mutex);
        s_state_mutex = NULL;
        return err;
    }

    /* The ISR service may already exist if another component installed it. */
    err = gpio_install_isr_service(0);
    if (err == ESP_OK) {
        s_isr_service_owned = true;
    } else if (err == ESP_ERR_INVALID_STATE) {
        s_isr_service_owned = false;
    } else {
        ESP_LOGE(TAG, "gpio_install_isr_service failed: %s", esp_err_to_name(err));
        vSemaphoreDelete(s_state_mutex);
        s_state_mutex = NULL;
        return err;
    }

    err = gpio_isr_handler_add(GW_FLOW_SENSOR_GPIO, flow_sensor_gpio_isr, NULL);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "gpio_isr_handler_add(GPIO%d) failed: %s",
                 GW_FLOW_SENSOR_GPIO, esp_err_to_name(err));
        if (s_isr_service_owned) {
            gpio_uninstall_isr_service();
            s_isr_service_owned = false;
        }
        vSemaphoreDelete(s_state_mutex);
        s_state_mutex = NULL;
        return err;
    }

    portENTER_CRITICAL(&s_pulse_mux);
    s_pulse_count = 0;
    portEXIT_CRITICAL(&s_pulse_mux);

    s_last_sample_pulses = 0;
    s_last_sample_us = esp_timer_get_time();
    s_sample_initialized = true;
    s_initialized = true;

    ESP_LOGI(TAG, "Flow sensor initialized: GPIO=%d, calibration=%.0f pulses/L, "
                  "plausible max=%.1f L/min",
             GW_FLOW_SENSOR_GPIO, GW_FLOW_PULSES_PER_LITRE,
             GW_FLOW_MAX_PLAUSIBLE_LPM);
    return ESP_OK;
}

esp_err_t flow_sensor_update(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    const int64_t now_us = esp_timer_get_time();
    const uint64_t pulses = flow_sensor_read_pulses();

    if (xSemaphoreTake(s_state_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }

    uint64_t delta_pulses = 0;
    double delta_litres = 0.0;
    double flow_rate_lpm = 0.0;

    if (s_sample_initialized) {
        const int64_t elapsed_us = now_us - s_last_sample_us;
        if (pulses >= s_last_sample_pulses) {
            delta_pulses = pulses - s_last_sample_pulses;
        } else {
            /* Counter reset or 64-bit wrap; both are exceptional. */
            delta_pulses = pulses;
        }

        delta_litres = (double)delta_pulses / GW_FLOW_PULSES_PER_LITRE;
        if (elapsed_us > 0) {
            flow_rate_lpm = delta_litres * 60000000.0 / (double)elapsed_us;
        }
    }

    bool fault_became_active = false;
    bool fault_cleared = false;

    s_state.delta_pulses = delta_pulses;
    s_state.delta_litres = delta_litres;
    s_state.flow_rate_lpm = flow_rate_lpm;

    if (flow_rate_lpm > GW_FLOW_MAX_PLAUSIBLE_LPM) {
        s_state.fault_recovered_since_us = 0;
        if (!s_state.has_fault) {
            s_state.has_fault = true;
            s_state.fault_reason = "flow_rate_above_plausible_maximum";
            fault_became_active = true;
        }
    } else if (s_state.has_fault) {
        if (s_state.fault_recovered_since_us == 0) {
            s_state.fault_recovered_since_us = now_us;
        } else if ((now_us - s_state.fault_recovered_since_us) >=
                   (GW_FLOW_FAULT_CLEAR_MS * 1000LL)) {
            s_state.has_fault = false;
            s_state.fault_reason = NULL;
            s_state.fault_recovered_since_us = 0;
            fault_cleared = true;
        }
    }

    s_last_sample_us = now_us;
    s_last_sample_pulses = pulses;
    s_sample_initialized = true;

    xSemaphoreGive(s_state_mutex);

    if (fault_became_active) {
        ESP_LOGW(TAG, "Implausible flow detected: %.2f L/min > %.2f L/min",
                 flow_rate_lpm, GW_FLOW_MAX_PLAUSIBLE_LPM);
    }
    if (fault_cleared) {
        ESP_LOGI(TAG, "Flow rate has returned to the plausible range; "
                      "fault cleared (new pump authorization still required)");
    }

    return ESP_OK;
}

uint64_t flow_sensor_get_pulse_count(void)
{
    if (!s_initialized) {
        return 0;
    }
    return flow_sensor_read_pulses();
}

uint64_t flow_sensor_get_delta_pulses(void)
{
    flow_sensor_state_t state;
    return flow_sensor_take_state(&state) ? state.delta_pulses : 0;
}

double flow_sensor_get_delta_litres(void)
{
    flow_sensor_state_t state;
    return flow_sensor_take_state(&state) ? state.delta_litres : 0.0;
}

double flow_sensor_get_flow_rate(void)
{
    flow_sensor_state_t state;
    return flow_sensor_take_state(&state) ? state.flow_rate_lpm : 0.0;
}

double flow_sensor_get_total_litres(void)
{
    if (!s_initialized) {
        return 0.0;
    }
    return (double)flow_sensor_read_pulses() / GW_FLOW_PULSES_PER_LITRE;
}

esp_err_t flow_sensor_reset(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    /* Prevent the ISR from changing the counter while it is cleared. */
    portENTER_CRITICAL(&s_pulse_mux);
    s_pulse_count = 0;
    portEXIT_CRITICAL(&s_pulse_mux);

    if (xSemaphoreTake(s_state_mutex, portMAX_DELAY) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    memset(&s_state, 0, sizeof(s_state));
    s_last_sample_pulses = 0;
    s_last_sample_us = esp_timer_get_time();
    s_sample_initialized = true;
    xSemaphoreGive(s_state_mutex);

    ESP_LOGI(TAG, "Flow sensor counters reset");
    return ESP_OK;
}

bool flow_sensor_has_fault(void)
{
    flow_sensor_state_t state;
    return flow_sensor_take_state(&state) ? state.has_fault : false;
}

const char *flow_sensor_get_fault_reason(void)
{
    flow_sensor_state_t state;
    return flow_sensor_take_state(&state) ? state.fault_reason : NULL;
}

uint32_t flow_sensor_get_pulses_per_litre(void)
{
    return (uint32_t)CONFIG_GW_FLOW_PULSES_PER_LITRE;
}
