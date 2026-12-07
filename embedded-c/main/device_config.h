/**
 * @file device_config.h
 * @brief Central, compile-time configuration for the Groundwater Management System.
 *
 * All hardware pin assignments, credentials, calibration values and timing
 * parameters are declared here. No other source file should contain a pin
 * number, broker hostname or MQTT topic literal.
 *
 * Credentials and deployment-specific values are supplied through Kconfig
 * (menuconfig > Groundwater Management System). The generated sdkconfig file
 * contains secrets and must never be committed to source control. The
 * repository contains only sdkconfig.defaults (non-secret defaults).
 *
 * HARDWARE SAFETY NOTE
 * --------------------
 * The GPIO numbers below are proposed defaults for a standard ESP32 DevKit.
 * They MUST be verified against the actual board and wiring before power is
 * applied. ESP32 GPIOs are 3.3 V logic. A 5 V flow-sensor output or relay input
 * must not be connected directly to a GPIO without an appropriate level
 * shifter / interface circuit.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "sdkconfig.h"

/* ------------------------------------------------------------------------- */
/* Build-time configuration sanity checks                                    */
/* ------------------------------------------------------------------------- */
#ifndef CONFIG_GW_DEVICE_ID
#error "Kconfig configuration is missing. Ensure main/Kconfig.projbuild is present."
#endif

#if !defined(CONFIG_IDF_TARGET_ESP32)
#error "This firmware targets the original ESP32 only."
#endif

/* ------------------------------------------------------------------------- */
/* Identity, firmware and MQTT topics                                        */
/* ------------------------------------------------------------------------- */
#define GW_FIRMWARE_VERSION             "1.0.0"

#define GW_DEVICE_ID                    CONFIG_GW_DEVICE_ID
#define GW_DEVICE_ID_MAX_LEN            63
#define GW_TOPIC_PREFIX                 CONFIG_GW_TOPIC_PREFIX
#define GW_TOPIC_BUF_LEN                160

/* Topics are built at runtime as:
 *   <prefix>/<deviceId>/telemetry
 *   <prefix>/<deviceId>/command
 *   <prefix>/<deviceId>/status   (supplementary online/fault reporting)
 */
#define GW_TELEMETRY_TOPIC_FMT          "%s/%s/telemetry"
#define GW_COMMAND_TOPIC_FMT            "%s/%s/command"
#define GW_STATUS_TOPIC_FMT             "%s/%s/status"

/* ------------------------------------------------------------------------- */
/* Wi-Fi credentials (Kconfig, never committed)                              */
/* ------------------------------------------------------------------------- */
#define GW_WIFI_SSID                    CONFIG_GW_WIFI_SSID
#define GW_WIFI_PASSWORD                CONFIG_GW_WIFI_PASSWORD
#define GW_WIFI_RECONNECT_INITIAL_MS    1000U
#define GW_WIFI_RECONNECT_MAX_MS        60000U

/* ------------------------------------------------------------------------- */
/* MQTT broker configuration                                                 */
/* ------------------------------------------------------------------------- */
#define GW_MQTT_HOST                    CONFIG_GW_MQTT_HOST
#define GW_MQTT_PORT                    CONFIG_GW_MQTT_PORT

#define GW_MQTT_URI_BUF_LEN             192
#define GW_MQTT_CLIENT_ID_BUF_LEN       96
#define GW_MQTT_RX_BUFFER_SIZE          512
#define GW_MQTT_TX_BUFFER_SIZE          768
#define GW_MQTT_TASK_STACK_SIZE         6144
#define GW_MQTT_TASK_PRIORITY           5
#define GW_MQTT_KEEPALIVE_SECONDS       30
#define GW_MQTT_NETWORK_TIMEOUT_MS      10000
#define GW_MQTT_RECONNECT_TIMEOUT_MS    5000
#define GW_MQTT_QOS                     1

#define GW_COMMAND_ID_MAX_LEN           64
#define GW_READING_ID_MAX_LEN           96
/* An authorization/lock command must be applied soon after reception. Stale
 * queued commands are discarded so a delayed command cannot change the pump. */
#define GW_COMMAND_MAX_AGE_MS           5000

/* ------------------------------------------------------------------------- */
/* GPIO assignments - verify against the actual board before wiring          */
/* ------------------------------------------------------------------------- */
#define GW_FLOW_SENSOR_GPIO             CONFIG_GW_FLOW_SENSOR_GPIO
#ifdef CONFIG_GW_FLOW_SENSOR_PULLUP
#define GW_FLOW_SENSOR_PULLUP_ENABLED   1
#else
#define GW_FLOW_SENSOR_PULLUP_ENABLED   0
#endif

#define GW_RELAY_GPIO                   CONFIG_GW_RELAY_GPIO
/* 1 = relay input is active HIGH, 0 = relay input is active LOW. */
#if defined(CONFIG_GW_RELAY_ACTIVE_HIGH)
#define GW_RELAY_ACTIVE_LEVEL           1
#elif defined(CONFIG_GW_RELAY_ACTIVE_LOW)
#define GW_RELAY_ACTIVE_LEVEL           0
#else
#error "Relay polarity is not configured in Kconfig."
#endif

#define GW_GREEN_LED_GPIO               CONFIG_GW_GREEN_LED_GPIO
#define GW_RED_LED_GPIO                 CONFIG_GW_RED_LED_GPIO
/* LEDs are wired GPIO -> resistor -> LED -> GND (active HIGH) by default. */
#define GW_LED_ACTIVE_LEVEL             1

/* ------------------------------------------------------------------------- */
/* Flow sensor calibration and plausibility limits                           */
/* ------------------------------------------------------------------------- */
/* The sole pulses-to-litres calibration constant in the firmware.
 * Typical YF-S201 starts around 450 pulses/litre, but every sensor and
 * installation must be calibrated. See embedded-c/README.md. */
#define GW_FLOW_PULSES_PER_LITRE        ((double)CONFIG_GW_FLOW_PULSES_PER_LITRE)

/* Flow rates above this value are treated as implausible (noise, sensor fault
 * or wrong calibration). This is a plausibility bound, not a billing limit. */
#define GW_FLOW_MAX_PLAUSIBLE_LPM       ((double)CONFIG_GW_FLOW_MAX_PLAUSIBLE_LPM)
#define GW_FLOW_FAULT_CLEAR_MS          ((int64_t)CONFIG_GW_FLOW_FAULT_CLEAR_MS)

/* If the pump is running but no pulse is seen for this long, the firmware
 * treats it as a no-flow / sensor fault and de-energizes the pump. */
#define GW_FLOW_NO_PULSE_TIMEOUT_MS     ((int64_t)CONFIG_GW_FLOW_NO_PULSE_TIMEOUT_MS)

#define GW_FLOW_SAMPLE_INTERVAL_MS      ((int64_t)CONFIG_GW_FLOW_SAMPLE_INTERVAL_MS)

/* ------------------------------------------------------------------------- */
/* Water-usage accounting                                                    */
/* ------------------------------------------------------------------------- */
#define GW_WATER_USAGE_SAVE_INTERVAL_MS ((int64_t)60000)
#define GW_WATER_USAGE_NVS_NAMESPACE    "gw_usage"
#define GW_WATER_USAGE_NVS_KEY_TOTAL    "total_l"

/* ------------------------------------------------------------------------- */
/* Telemetry / application timing                                            */
/* ------------------------------------------------------------------------- */
#define GW_APP_LOOP_INTERVAL_MS         ((int64_t)100)
#define GW_TELEMETRY_INTERVAL_MS        ((int64_t)CONFIG_GW_TELEMETRY_INTERVAL_MS)
#define GW_TELEMETRY_MIN_DELTA_LITRES   (((double)CONFIG_GW_TELEMETRY_MIN_DELTA_ML) / 1000.0)
#define GW_STATUS_HEARTBEAT_INTERVAL_MS ((int64_t)60000)

/* ------------------------------------------------------------------------- */
/* Persistent backend lock                                                   */
/* ------------------------------------------------------------------------- */
#define GW_LOCK_NVS_NAMESPACE           "gw_lock"
#define GW_LOCK_NVS_KEY_LOCKED          "locked"

/* ------------------------------------------------------------------------- */
/* Compile-time checks                                                       */
/* ------------------------------------------------------------------------- */
_Static_assert(CONFIG_GW_FLOW_PULSES_PER_LITRE > 0,
               "Flow sensor calibration must be greater than zero");
_Static_assert(CONFIG_GW_FLOW_MAX_PLAUSIBLE_LPM > 0,
               "Maximum plausible flow rate must be greater than zero");
_Static_assert(CONFIG_GW_TELEMETRY_INTERVAL_MS >= 1000,
               "Telemetry interval must be at least one second");
_Static_assert(CONFIG_GW_FLOW_SAMPLE_INTERVAL_MS >= 100,
               "Flow sample interval must be at least 100 ms");

/* GPIO 6-11 are wired to the integrated SPI flash on common ESP32 modules.
 * GPIO 20 and 24 are not available on the ESP32. Never route application
 * signals to these pins. */
#define GW_GPIO_IS_RESERVED(gpio) \
    ((gpio) == 6 || (gpio) == 7 || (gpio) == 8 || (gpio) == 9 || \
     (gpio) == 10 || (gpio) == 11 || (gpio) == 20 || (gpio) == 24)

_Static_assert(!GW_GPIO_IS_RESERVED(GW_FLOW_SENSOR_GPIO) &&
               !GW_GPIO_IS_RESERVED(GW_RELAY_GPIO) &&
               !GW_GPIO_IS_RESERVED(GW_GREEN_LED_GPIO) &&
               !GW_GPIO_IS_RESERVED(GW_RED_LED_GPIO),
               "GPIO 6-11 (SPI flash) and GPIO 20/24 are reserved on ESP32");

_Static_assert(GW_FLOW_SENSOR_GPIO != GW_RELAY_GPIO &&
               GW_FLOW_SENSOR_GPIO != GW_GREEN_LED_GPIO &&
               GW_FLOW_SENSOR_GPIO != GW_RED_LED_GPIO &&
               GW_RELAY_GPIO != GW_GREEN_LED_GPIO &&
               GW_RELAY_GPIO != GW_RED_LED_GPIO &&
               GW_GREEN_LED_GPIO != GW_RED_LED_GPIO,
               "Every hardware function must use a distinct GPIO");

_Static_assert(GW_RELAY_GPIO <= 33 && GW_GREEN_LED_GPIO <= 33 &&
               GW_RED_LED_GPIO <= 33,
               "Relay and LED GPIOs must be output-capable on ESP32 (GPIO 0-33)");
_Static_assert(GW_FLOW_SENSOR_GPIO <= 39,
               "Flow sensor GPIO must be a valid ESP32 GPIO");
_Static_assert(!GW_FLOW_SENSOR_PULLUP_ENABLED || GW_FLOW_SENSOR_GPIO < 34,
               "ESP32 GPIO 34-39 are input-only and have no internal pull-up; "
               "disable the internal pull-up and fit an external one");
