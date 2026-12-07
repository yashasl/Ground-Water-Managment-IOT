/**
 * @file flow_sensor.h
 * @brief Water flow sensor pulse acquisition, rate and volume calculation.
 *
 * This module is the ONLY place in the firmware where raw pulses are converted
 * to litres. It owns the calibration constant and provides an ISR-safe pulse
 * counter plus a periodic sampling update.
 *
 * The sensor signal must be conditioned to 3.3 V before it reaches the ESP32.
 * Typical hall-effect flow sensors are powered from 5 V and may output 5 V.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

/**
 * @brief Initialize the flow sensor GPIO, interrupt and internal state.
 *
 * The pump must not be started by this function. It only configures the pulse
 * input. Safe to call more than once; subsequent calls return ESP_OK.
 */
esp_err_t flow_sensor_init(void);

/**
 * @brief Sample the pulse counter and update delta, rate and fault state.
 *
 * Call this periodically (see GW_FLOW_SAMPLE_INTERVAL_MS). The function is
 * short and never blocks on network or logging-heavy work.
 */
esp_err_t flow_sensor_update(void);

/** @brief Absolute pulse count since boot or the last reset (ISR-safe read). */
uint64_t flow_sensor_get_pulse_count(void);

/** @brief Pulse count accumulated during the most recent sample interval. */
uint64_t flow_sensor_get_delta_pulses(void);

/** @brief Litres accumulated during the most recent sample interval. */
double flow_sensor_get_delta_litres(void);

/** @brief Average flow rate over the most recent sample interval, L/min. */
double flow_sensor_get_flow_rate(void);

/** @brief Total litres derived from pulses since boot/reset (diagnostic). */
double flow_sensor_get_total_litres(void);

/**
 * @brief Reset pulse and derived counters to zero.
 *
 * This is an explicit maintenance operation. Normal application code must not
 * reset consumption counters during operation.
 */
esp_err_t flow_sensor_reset(void);

/** @brief True while an implausible flow rate has been detected. */
bool flow_sensor_has_fault(void);

/** @brief Static reason string for the current/last fault, or NULL. */
const char *flow_sensor_get_fault_reason(void);

/** @brief Calibration constant in use, pulses per litre. */
uint32_t flow_sensor_get_pulses_per_litre(void);
