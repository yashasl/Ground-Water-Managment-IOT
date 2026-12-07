/**
 * @file relay_control.h
 * @brief Centralized relay control with a persistent backend lock.
 *
 * The relay coils/contacts must be powered from an external 5 V supply rated
 * for the module and pump. The ESP32 GPIO only drives the relay input signal.
 * Relay COM/NO wiring keeps the pump disconnected while the relay is
 * de-energized.
 *
 * Safety properties:
 *  - The GPIO is initialized to the inactive level before it becomes an output.
 *  - The relay starts OFF and is energized only by relay_control_on().
 *  - Energizing is refused until the persisted lock state has been loaded and
 *    no backend lock is active.
 *  - A backend lock is stored in NVS, so a reboot cannot bypass it.
 *
 * The relay input polarity is selected in Kconfig (active HIGH or active LOW).
 * Verify the actual module before use; many 5 V modules are active LOW, but not
 * all, and some are not directly compatible with 3.3 V GPIO drive. Software
 * cannot guarantee electrical safety during every power or hardware failure.
 */
#pragma once

#include <stdbool.h>

#include "esp_err.h"

/** @brief Initialize the relay GPIO with the pump de-energized. */
esp_err_t relay_control_init(void);

/**
 * @brief Load the persisted backend lock from NVS.
 *
 * Must be called after NVS has been initialized by the application. A missing
 * namespace/key means no lock is stored and the device starts unlocked.
 */
esp_err_t relay_control_load_lock_state(void);

/** @brief True after relay_control_load_lock_state() completed successfully. */
bool relay_control_is_lock_state_loaded(void);

/** @brief True while a backend lock (authorized:false) is active. */
bool relay_control_is_locked(void);

/**
 * @brief Persist and apply the backend lock state.
 *
 * Locking de-energizes the relay immediately and writes the lock to NVS.
 * Unlocking only clears the persisted lock; the application must call
 * relay_control_on() after its health/transport checks pass.
 *
 * If NVS persistence fails, the relay remains OFF and the function returns an
 * error. The application must report a fault and must not treat the pump as
 * safely unlocked.
 */
esp_err_t relay_control_set_locked(bool locked);

/**
 * @brief Energize the relay if the lock state is loaded and no lock is active.
 *
 * The caller is responsible for checking hardware health and MQTT/Wi-Fi
 * connectivity before calling this function.
 */
esp_err_t relay_control_on(void);

/**
 * @brief De-energize the relay without changing the persisted lock state.
 *
 * Used for Wi-Fi/MQTT loss, local faults and other temporary safety shutdowns.
 */
esp_err_t relay_control_off(void);

/** @brief Current physical relay state: true only when the pump is energized. */
bool relay_control_get_state(void);
