# ESP-IDF project entry point.
# ESP-IDF 5.x requires CMake 3.16 or newer.
cmake_minimum_required(VERSION 3.16)

# Load user-provided values from embedded-c/.env and convert them into an
# ESP-IDF sdkconfig defaults file. This keeps secrets out of source files while
# letting you configure everything from one place.
set(GW_ENV_FILE "${CMAKE_CURRENT_LIST_DIR}/.env")
set(GW_ENV_DEFAULTS "${CMAKE_CURRENT_LIST_DIR}/sdkconfig.defaults.env")
if(EXISTS "${GW_ENV_FILE}")
    file(STRINGS "${GW_ENV_FILE}" GW_ENV_LINES)
    set(GW_ENV_CONFIG_LINES "# Generated from .env - do not edit manually.\n")
    foreach(GW_ENV_LINE IN LISTS GW_ENV_LINES)
        string(STRIP "${GW_ENV_LINE}" GW_ENV_LINE)
        if(GW_ENV_LINE STREQUAL "" OR GW_ENV_LINE MATCHES "^#")
            continue()
        endif()
        if(GW_ENV_LINE MATCHES "^([A-Za-z0-9_]+)=(.*)$")
            set(GW_ENV_KEY "${CMAKE_MATCH_1}")
            set(GW_ENV_VALUE "${CMAKE_MATCH_2}")
            string(STRIP "${GW_ENV_VALUE}" GW_ENV_VALUE)
            # Strip optional surrounding quotes from .env values.
            if(GW_ENV_VALUE MATCHES "^\"(.*)\"$" OR GW_ENV_VALUE MATCHES "^'(.*)'$")
                set(GW_ENV_VALUE "${CMAKE_MATCH_1}")
            endif()
            # Map plain keys to Kconfig CONFIG_ keys; allow explicit CONFIG_ keys too.
            if(GW_ENV_KEY MATCHES "^CONFIG_")
                set(GW_CONFIG_KEY "${GW_ENV_KEY}")
            else()
                set(GW_CONFIG_KEY "CONFIG_${GW_ENV_KEY}")
            endif()
            if(GW_ENV_VALUE MATCHES "^(y|n)$" OR GW_ENV_VALUE MATCHES "^-?[0-9]+$")
                string(APPEND GW_ENV_CONFIG_LINES "${GW_CONFIG_KEY}=${GW_ENV_VALUE}\n")
            else()
                # Escape backslashes and quotes for sdkconfig format.
                string(REPLACE "\\" "\\\\" GW_ENV_VALUE_ESC "${GW_ENV_VALUE}")
                string(REPLACE "\"" "\\\"" GW_ENV_VALUE_ESC "${GW_ENV_VALUE_ESC}")
                string(APPEND GW_ENV_CONFIG_LINES "${GW_CONFIG_KEY}=\"${GW_ENV_VALUE_ESC}\"\n")
            endif()
        endif()
    endforeach()
    file(WRITE "${GW_ENV_DEFAULTS}" "${GW_ENV_CONFIG_LINES}")
    set(SDKCONFIG_DEFAULTS "sdkconfig.defaults;sdkconfig.defaults.env")
endif()

include($ENV{IDF_PATH}/tools/cmake/project.cmake)

project(groundwater_management_system)
