/**
 * @file led_control.h
 * @brief Centralized status indication through green and red LEDs.
 *
 * LED semantics:
 *  - GREEN slow blink: relay output initialized and ready; pump is OFF.
 *  - GREEN steady: device online, unlocked and pump is running.
 *  - RED steady: backend lock / payment required.
 *  - RED fast blink: sensor or critical system fault; pump is OFF.
 *  - No LED: startup or LED initialization failure.
 *
 * Only led_control_update_status() and led_control_tick() should be used by the
 * application. The individual on/off helpers exist for diagnostics and
 * initialization self-tests and must not be used to implement business state.
 */
#pragma once

#include <stdbool.h>

#include "esp_err.h"

typedef enum {
    LED_STATUS_STARTUP = 0,
    LED_STATUS_RELAY_READY,
    LED_STATUS_UNLOCKED,
    LED_STATUS_LOCKED,
    LED_STATUS_FAULT,
} led_system_status_t;

/** @brief Initialize all configured LED GPIOs in the OFF state. */
esp_err_t led_control_init(void);

/* Low-level diagnostic helpers. Application code must prefer
 * led_control_update_status(). */
void led_green_on(void);
void led_green_off(void);
void led_red_on(void);
void led_red_off(void);

/** @brief Set the centralized system status and immediately apply it. */
void led_control_update_status(led_system_status_t status);

/** @brief Advance blink patterns. Call periodically from the main loop. */
void led_control_tick(void);

/** @brief Current centralized status. */
led_system_status_t led_control_get_status(void);
