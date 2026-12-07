idf_component_register(
    SRCS
        "main.c"
        "flow_sensor.c"
        "relay_control.c"
        "led_control.c"
        "mqtt_client.c"
        "wifi_manager.c"
        "water_usage.c"
    INCLUDE_DIRS
        "."
    REQUIRES
        driver
        esp_event
        esp_netif
        esp_timer
        esp_wifi
        freertos
        json
        mbedtls
        mqtt
        nvs_flash
)

# This project intentionally keeps the required local header name
# "mqtt_client.h". That name shadows ESP-IDF's own public MQTT header, so the
# exact IDF header path is resolved here and passed under a unique macro.
idf_component_get_property(gw_mqtt_component_dir mqtt COMPONENT_DIR)
if(EXISTS "${gw_mqtt_component_dir}/esp-mqtt/include/mqtt_client.h")
    set(gw_idf_mqtt_header "${gw_mqtt_component_dir}/esp-mqtt/include/mqtt_client.h")
elseif(EXISTS "${gw_mqtt_component_dir}/include/mqtt_client.h")
    set(gw_idf_mqtt_header "${gw_mqtt_component_dir}/include/mqtt_client.h")
else()
    message(FATAL_ERROR "Unable to locate the ESP-IDF MQTT client header")
endif()
target_compile_definitions(${COMPONENT_LIB} PRIVATE
    GW_IDF_MQTT_CLIENT_HEADER="${gw_idf_mqtt_header}"
)
