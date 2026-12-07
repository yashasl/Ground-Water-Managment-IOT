/**
 * @file water_usage.h
 * @brief Water consumption accounting layered on top of flow_sensor.c.
 *
 * Ownership rule: flow_sensor.c owns the single pulses-to-litres conversion.
 * This module consumes already-converted sample deltas and maintains the
 * persistent household total. It does not apply any financial allowance or
 * penalty logic; those decisions belong exclusively to the backend.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

/**
 * @brief Initialize accounting and restore the accumulated total from NVS.
 *
 * NVS must already be initialized by main.c. If NVS is unavailable, accounting
 * continues in RAM and a warning is logged.
 */
esp_err_t water_usage_init(void);

/**
 * @brief Take one flow-sensor sample and add its delta to the total.
 *
 * Call at GW_FLOW_SAMPLE_INTERVAL_MS. Getter values are updated atomically.
 */
esp_err_t water_usage_update(void);

/** @brief Persistent total consumption in litres. */
double water_usage_get_total_litres(void);

/** @brief Litres measured during the most recent update interval. */
double water_usage_get_delta_litres(void);

/** @brief Flow rate from the most recent sample, litres per minute. */
double water_usage_get_flow_rate(void);

/**
 * @brief Persist the current total to NVS.
 *
 * Called periodically by main.c to reduce flash wear. Returns ESP_OK when the
 * total is unchanged or saved successfully.
 */
esp_err_t water_usage_save(void);

/**
 * @brief Explicit maintenance reset of flow counters and stored total.
 *
 * Not called by the normal application workflow. Backend allowance resets do
 * NOT require erasing the device's cumulative water meter.
 */
esp_err_t water_usage_reset(void);
