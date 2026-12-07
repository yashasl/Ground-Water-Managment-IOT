/**
 * @file mqtt_client.c
 * @brief MQTT implementation.
 *
 * Security properties:
 *  - Commands are accepted only on the exact per-device command topic.
 *  - Retained command messages are rejected so a broker cannot replay an old
 *    command after reconnect.
 *  - Commands must be valid JSON, match deviceId, contain a valid commandId and
 *    a boolean authorized flag (false = lock, true = unlock).
 *  - Recently accepted command IDs are remembered to reject duplicates.
 *  - MQTT event callbacks only validate and queue; pump/relay work happens in
 *    main.c.
 */
#include "mqtt_client.h"

#include <ctype.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/queue.h"

#ifndef GW_IDF_MQTT_CLIENT_HEADER
#error "GW_IDF_MQTT_CLIENT_HEADER must be supplied by main/CMakeLists.txt"
#endif
#include GW_IDF_MQTT_CLIENT_HEADER

#include "device_config.h"

static const char *TAG = "mqtt";

#define MQTT_CONNECTED_BIT          BIT0
#define COMMAND_QUEUE_LENGTH        8
#define COMMAND_HISTORY_LENGTH      16
#define MQTT_RX_BUFFER_SIZE         GW_MQTT_RX_BUFFER_SIZE

static esp_mqtt_client_handle_t s_client;
static EventGroupHandle_t s_connection_group;
static QueueHandle_t s_command_queue;
static bool s_initialized;
static bool s_started;
static portMUX_TYPE s_session_mux = portMUX_INITIALIZER_UNLOCKED;
static uint32_t s_session_generation;
static mqtt_connection_cb_t s_connection_callback;
static void *s_connection_callback_ctx;

static char s_uri[GW_MQTT_URI_BUF_LEN];
static char s_client_id[GW_MQTT_CLIENT_ID_BUF_LEN];
static char s_telemetry_topic[GW_TOPIC_BUF_LEN];
static char s_command_topic[GW_TOPIC_BUF_LEN];
static char s_status_topic[GW_TOPIC_BUF_LEN];
static char s_lwt_payload[GW_TOPIC_BUF_LEN];

/* MQTT command reassembly and duplicate history are touched only by the MQTT
 * event task. */
static char s_rx_buffer[MQTT_RX_BUFFER_SIZE + 1];
static size_t s_rx_length;
static size_t s_rx_total;
static bool s_rx_in_progress;
static bool s_rx_discard;
static char s_command_history[COMMAND_HISTORY_LENGTH][GW_COMMAND_ID_MAX_LEN + 1];
static size_t s_command_history_next;
static size_t s_command_history_count;

static uint32_t s_reading_sequence;
static uint64_t s_boot_nonce;

static bool mqtt_identifier_is_safe(const char *value, size_t max_len)
{
    if (value == NULL) {
        return false;
    }
    const size_t len = strlen(value);
    if (len == 0 || len > max_len) {
        return false;
    }
    for (size_t i = 0; i < len; ++i) {
        const unsigned char c = (unsigned char)value[i];
        if (!(isalnum(c) || c == '-' || c == '_' || c == '.')) {
            return false;
        }
    }
    return true;
}

/* Accept either a bare hostname (the documented .env form) or a complete
 * mqtt:// / mqtts:// URI. Malformed values such as "mqtt://://host" must be
 * rejected here; esp-mqtt only logs "Error parse uri" and returns NULL. */
static bool mqtt_broker_is_valid(const char *value)
{
    if (value == NULL) {
        return false;
    }

    const size_t length = strlen(value);
    if (length == 0 || length > 128) {
        return false;
    }

    const char *host = value;
    const char *scheme_end = strstr(value, "://");
    const bool has_scheme = scheme_end != NULL;

    if (has_scheme) {
        const size_t scheme_length = (size_t)(scheme_end - value);
        if (!((scheme_length == 4 && strncmp(value, "mqtt", 4) == 0) ||
              (scheme_length == 5 && strncmp(value, "mqtts", 5) == 0))) {
            return false;
        }
        host = scheme_end + 3;
        if (*host == '\0' || strstr(host, "://") != NULL ||
            strchr(host, '/') != NULL) {
            return false;
        }
    }

    for (const char *p = host; *p != '\0'; ++p) {
        const unsigned char c = (unsigned char)*p;
        const bool port_separator = has_scheme && c == ':';
        if (!(isalnum(c) || c == '-' || c == '.' || port_separator)) {
            return false;
        }
    }
    return true;
}

static bool mqtt_command_id_is_valid(const char *value)
{
    if (value == NULL) {
        return false;
    }
    const size_t len = strlen(value);
    if (len == 0 || len > GW_COMMAND_ID_MAX_LEN) {
        return false;
    }
    for (size_t i = 0; i < len; ++i) {
        const unsigned char c = (unsigned char)value[i];
        if (!(isalnum(c) || c == '-' || c == '_' || c == '.' || c == ':')) {
            return false;
        }
    }
    return true;
}

static bool mqtt_command_was_seen(const char *command_id)
{
    for (size_t i = 0; i < s_command_history_count; ++i) {
        if (strcmp(s_command_history[i], command_id) == 0) {
            return true;
        }
    }
    return false;
}

static void mqtt_remember_command(const char *command_id)
{
    snprintf(s_command_history[s_command_history_next],
             sizeof(s_command_history[s_command_history_next]),
             "%s", command_id);
    s_command_history_next =
        (s_command_history_next + 1) % COMMAND_HISTORY_LENGTH;
    if (s_command_history_count < COMMAND_HISTORY_LENGTH) {
        s_command_history_count++;
    }
}

static void mqtt_notify_connection(bool connected)
{
    mqtt_connection_cb_t callback = s_connection_callback;
    if (callback != NULL) {
        callback(connected, s_connection_callback_ctx);
    }
}

static bool mqtt_is_connected(void)
{
    if (s_connection_group == NULL) {
        return false;
    }
    return (xEventGroupGetBits(s_connection_group) & MQTT_CONNECTED_BIT) != 0;
}

static uint32_t mqtt_session_generation(void)
{
    portENTER_CRITICAL(&s_session_mux);
    const uint32_t generation = s_session_generation;
    portEXIT_CRITICAL(&s_session_mux);
    return generation;
}

/** Invalidate every command captured from an earlier connection. */
static void mqtt_begin_new_session(void)
{
    portENTER_CRITICAL(&s_session_mux);
    s_session_generation++;
    portEXIT_CRITICAL(&s_session_mux);
}

static void mqtt_reset_rx(void)
{
    s_rx_length = 0;
    s_rx_total = 0;
    s_rx_in_progress = false;
    s_rx_discard = false;
}

/**
 * A command that was queued before a connection loss must never be applied
 * after reconnection. A new MQTT session must not replay a lock or unlock that
 * was received during the previous session.
 */
static void mqtt_discard_pending_commands(const char *reason)
{
    if (s_command_queue == NULL) {
        return;
    }

    /* Drain with xQueueReceive() rather than xQueueReset() so the operation is
     * synchronized with the main task receiving from the same queue. */
    mqtt_pump_command_t discarded;
    UBaseType_t count = 0;
    while (xQueueReceive(s_command_queue, &discarded, 0) == pdTRUE) {
        count++;
    }

    if (count > 0) {
        ESP_LOGW(TAG, "Discarded %u queued command(s): %s",
                 (unsigned)count, reason);
    }
}

static void mqtt_handle_command_payload(const char *payload, size_t length)
{
    if (payload == NULL || length == 0) {
        ESP_LOGW(TAG, "Rejected empty command payload");
        return;
    }

    cJSON *root = cJSON_ParseWithOpts(payload, NULL, 1);
    if (root == NULL || !cJSON_IsObject(root)) {
        ESP_LOGW(TAG, "Rejected command: malformed JSON object");
        cJSON_Delete(root);
        return;
    }

    const cJSON *device_item =
        cJSON_GetObjectItemCaseSensitive(root, "deviceId");
    const cJSON *command_item =
        cJSON_GetObjectItemCaseSensitive(root, "commandId");
    const cJSON *authorized_item =
        cJSON_GetObjectItemCaseSensitive(root, "authorized");

    if (!cJSON_IsString(device_item) || device_item->valuestring == NULL ||
        strcmp(device_item->valuestring, GW_DEVICE_ID) != 0) {
        ESP_LOGW(TAG, "Rejected command: deviceId mismatch or missing");
        cJSON_Delete(root);
        return;
    }

    if (!cJSON_IsString(command_item) || command_item->valuestring == NULL ||
        !mqtt_command_id_is_valid(command_item->valuestring)) {
        ESP_LOGW(TAG, "Rejected command: missing/invalid commandId");
        cJSON_Delete(root);
        return;
    }

    if (!cJSON_IsBool(authorized_item)) {
        ESP_LOGW(TAG, "Rejected command: authorized must be a JSON boolean");
        cJSON_Delete(root);
        return;
    }

    const bool authorized = cJSON_IsTrue(authorized_item);

    /* expiresInSeconds from the previous firmware contract is obsolete and is
     * ignored if present. Lock/unlock is persistent, not time-bounded. */

    const char *command_id = command_item->valuestring;

    if (mqtt_command_was_seen(command_id)) {
        ESP_LOGW(TAG, "Rejected duplicate commandId=%s", command_id);
        cJSON_Delete(root);
        return;
    }

    mqtt_pump_command_t command = {
        .authorized = authorized,
        .received_at_us = esp_timer_get_time(),
        .session_generation = mqtt_session_generation(),
    };
    snprintf(command.command_id, sizeof(command.command_id), "%s", command_id);

    if (xQueueSend(s_command_queue, &command, 0) != pdTRUE) {
        ESP_LOGE(TAG, "Command queue full; commandId=%s was not delivered",
                 command_id);
        cJSON_Delete(root);
        return;
    }

    mqtt_remember_command(command_id);
    ESP_LOGI(TAG, "Validated lock/unlock command queued: id=%s authorized=%s",
             command_id, authorized ? "true (unlock)" : "false (lock)");
    cJSON_Delete(root);
}

static void mqtt_handle_data_event(const esp_mqtt_event_handle_t event)
{
    if (event->current_data_offset == 0) {
        /* ESP-IDF guarantees topic/total length on the first fragment only. */
        if (event->topic == NULL || event->topic_len <= 0) {
            return;
        }

        const size_t command_topic_len = strlen(s_command_topic);
        if ((size_t)event->topic_len != command_topic_len ||
            strncmp(event->topic, s_command_topic, command_topic_len) != 0) {
            ESP_LOGW(TAG, "Ignoring message on unexpected topic (len=%d)",
                     event->topic_len);
            return;
        }

        if (event->retain) {
            ESP_LOGW(TAG, "Rejected retained pump command");
            return;
        }

        mqtt_reset_rx();
        s_rx_in_progress = true;
        s_rx_total = (event->total_data_len > 0)
                         ? (size_t)event->total_data_len
                         : (size_t)event->data_len;
        if (s_rx_total == 0 || s_rx_total > MQTT_RX_BUFFER_SIZE) {
            ESP_LOGW(TAG, "Rejected command: payload size %u exceeds limit",
                     (unsigned)s_rx_total);
            s_rx_discard = true;
        }
    } else if (!s_rx_in_progress) {
        return;
    }

    if (!s_rx_in_progress || s_rx_discard) {
        if (event->current_data_offset + event->data_len >= event->total_data_len) {
            mqtt_reset_rx();
        }
        return;
    }

    if (event->data == NULL || event->data_len <= 0 ||
        event->current_data_offset < 0 ||
        (size_t)event->current_data_offset != s_rx_length ||
        s_rx_length + (size_t)event->data_len > s_rx_total) {
        ESP_LOGW(TAG, "Rejected command: invalid fragmented payload");
        mqtt_reset_rx();
        return;
    }

    memcpy(s_rx_buffer + s_rx_length, event->data, (size_t)event->data_len);
    s_rx_length += (size_t)event->data_len;

    if (s_rx_length >= s_rx_total) {
        s_rx_buffer[s_rx_total] = '\0';
        mqtt_handle_command_payload(s_rx_buffer, s_rx_total);
        mqtt_reset_rx();
    }
}

static void mqtt_event_handler(void *arg, esp_event_base_t event_base,
                               int32_t event_id, void *event_data)
{
    (void)arg;
    (void)event_base;
    esp_mqtt_event_handle_t event = (esp_mqtt_event_handle_t)event_data;

    switch ((esp_mqtt_event_id_t)event_id) {
    case MQTT_EVENT_ANY:
        break;
    case MQTT_EVENT_CONNECTED: {
        /* Invalidate and flush old state before exposing the connected bit to
         * the main task. */
        mqtt_reset_rx();
        mqtt_begin_new_session();
        mqtt_discard_pending_commands("new MQTT session");
        if (s_connection_group != NULL) {
            xEventGroupSetBits(s_connection_group, MQTT_CONNECTED_BIT);
        }

        const int msg_id = esp_mqtt_client_subscribe(
            s_client, s_command_topic, GW_MQTT_QOS);
        if (msg_id < 0) {
            ESP_LOGE(TAG, "Failed to subscribe to command topic");
        } else {
            ESP_LOGI(TAG, "MQTT connected; subscribed to command topic (msg_id=%d)",
                     msg_id);
        }
        mqtt_notify_connection(true);
        break;
    }

    case MQTT_EVENT_DISCONNECTED:
        if (s_connection_group != NULL) {
            xEventGroupClearBits(s_connection_group, MQTT_CONNECTED_BIT);
        }
        mqtt_reset_rx();
        mqtt_begin_new_session();
        mqtt_discard_pending_commands("MQTT disconnected");
        ESP_LOGW(TAG, "MQTT disconnected; pump must stop");
        mqtt_notify_connection(false);
        break;

    case MQTT_EVENT_DATA:
        mqtt_handle_data_event(event);
        break;

    case MQTT_EVENT_ERROR:
        ESP_LOGE(TAG, "MQTT transport/connection error");
        if (event != NULL && event->error_handle != NULL) {
            ESP_LOGE(TAG, "MQTT error type=%d connect_return_code=%d",
                     (int)event->error_handle->error_type,
                     (int)event->error_handle->connect_return_code);
        }
        break;

    case MQTT_EVENT_SUBSCRIBED:
        ESP_LOGI(TAG, "Command subscription acknowledged (msg_id=%d)",
                 event->msg_id);
        break;

    default:
        break;
    }
}

esp_err_t mqtt_client_register_connection_callback(mqtt_connection_cb_t callback,
                                                   void *user_ctx)
{
    s_connection_callback = callback;
    s_connection_callback_ctx = user_ctx;
    return ESP_OK;
}

esp_err_t mqtt_client_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    if (!mqtt_identifier_is_safe(GW_DEVICE_ID, GW_DEVICE_ID_MAX_LEN)) {
        ESP_LOGE(TAG, "Invalid device ID; use 1-%d alphanumeric/-/_/. characters",
                 GW_DEVICE_ID_MAX_LEN);
        return ESP_ERR_INVALID_ARG;
    }
    if (!mqtt_identifier_is_safe(GW_TOPIC_PREFIX, 63)) {
        ESP_LOGE(TAG, "Invalid MQTT topic prefix");
        return ESP_ERR_INVALID_ARG;
    }
    if (!mqtt_broker_is_valid(GW_MQTT_HOST)) {
        ESP_LOGE(TAG, "Invalid MQTT broker host '%s': use a hostname such as "
                      "broker.hivemq.com (or a full mqtt:// URL); no path",
                 GW_MQTT_HOST);
        return ESP_ERR_INVALID_STATE;
    }
    /* MQTT credentials are not configured; broker access is anonymous. */

    int written;
    if (strstr(GW_MQTT_HOST, "://") != NULL) {
        written = snprintf(s_uri, sizeof(s_uri), "%s", GW_MQTT_HOST);
    } else {
        written = snprintf(s_uri, sizeof(s_uri), "mqtt://%s:%d",
                           GW_MQTT_HOST, GW_MQTT_PORT);
    }
    if (written < 0 || (size_t)written >= sizeof(s_uri)) {
        ESP_LOGE(TAG, "MQTT URI buffer overflow");
        return ESP_ERR_INVALID_SIZE;
    }

    written = snprintf(s_telemetry_topic, sizeof(s_telemetry_topic),
                       GW_TELEMETRY_TOPIC_FMT, GW_TOPIC_PREFIX, GW_DEVICE_ID);
    if (written < 0 || (size_t)written >= sizeof(s_telemetry_topic)) {
        return ESP_ERR_INVALID_SIZE;
    }
    written = snprintf(s_command_topic, sizeof(s_command_topic),
                       GW_COMMAND_TOPIC_FMT, GW_TOPIC_PREFIX, GW_DEVICE_ID);
    if (written < 0 || (size_t)written >= sizeof(s_command_topic)) {
        return ESP_ERR_INVALID_SIZE;
    }
    written = snprintf(s_status_topic, sizeof(s_status_topic),
                       GW_STATUS_TOPIC_FMT, GW_TOPIC_PREFIX, GW_DEVICE_ID);
    if (written < 0 || (size_t)written >= sizeof(s_status_topic)) {
        return ESP_ERR_INVALID_SIZE;
    }

    written = snprintf(s_client_id, sizeof(s_client_id), "%s-esp32", GW_DEVICE_ID);
    if (written < 0 || (size_t)written >= sizeof(s_client_id)) {
        return ESP_ERR_INVALID_SIZE;
    }

    written = snprintf(s_lwt_payload, sizeof(s_lwt_payload),
                       "{\"deviceId\":\"%s\",\"status\":\"offline\"}",
                       GW_DEVICE_ID);
    if (written < 0 || (size_t)written >= sizeof(s_lwt_payload)) {
        return ESP_ERR_INVALID_SIZE;
    }

    s_connection_group = xEventGroupCreate();
    if (s_connection_group == NULL) {
        ESP_LOGE(TAG, "Failed to create MQTT connection event group");
        return ESP_ERR_NO_MEM;
    }

    s_command_queue = xQueueCreate(COMMAND_QUEUE_LENGTH,
                                   sizeof(mqtt_pump_command_t));
    if (s_command_queue == NULL) {
        ESP_LOGE(TAG, "Failed to create command queue");
        vEventGroupDelete(s_connection_group);
        s_connection_group = NULL;
        return ESP_ERR_NO_MEM;
    }

    s_boot_nonce = ((uint64_t)esp_random() << 32) | (uint64_t)esp_random();
    s_reading_sequence = 0;
    s_command_history_next = 0;
    s_command_history_count = 0;
    mqtt_reset_rx();

    esp_mqtt_client_config_t config = {
        .broker.address.uri = s_uri,
        .credentials.client_id = s_client_id,
        .session.protocol_ver = MQTT_PROTOCOL_V_3_1_1,
        .session.keepalive = GW_MQTT_KEEPALIVE_SECONDS,
        .session.last_will = {
            .topic = s_status_topic,
            .msg = s_lwt_payload,
            .msg_len = (int)strlen(s_lwt_payload),
            .qos = GW_MQTT_QOS,
            .retain = 1,
        },
        .network.reconnect_timeout_ms = GW_MQTT_RECONNECT_TIMEOUT_MS,
        .network.timeout_ms = GW_MQTT_NETWORK_TIMEOUT_MS,
        .task.stack_size = GW_MQTT_TASK_STACK_SIZE,
        .task.priority = GW_MQTT_TASK_PRIORITY,
        .buffer.size = GW_MQTT_RX_BUFFER_SIZE,
        .buffer.out_size = GW_MQTT_TX_BUFFER_SIZE,
    };



    s_client = esp_mqtt_client_init(&config);
    if (s_client == NULL) {
        ESP_LOGE(TAG, "esp_mqtt_client_init failed");
        vQueueDelete(s_command_queue);
        s_command_queue = NULL;
        vEventGroupDelete(s_connection_group);
        s_connection_group = NULL;
        return ESP_ERR_NO_MEM;
    }

    esp_err_t err = esp_mqtt_client_register_event(
        s_client, MQTT_EVENT_ANY, mqtt_event_handler, NULL);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to register MQTT event handler: %s",
                 esp_err_to_name(err));
        esp_mqtt_client_destroy(s_client);
        s_client = NULL;
        vQueueDelete(s_command_queue);
        s_command_queue = NULL;
        vEventGroupDelete(s_connection_group);
        s_connection_group = NULL;
        return err;
    }

    s_initialized = true;
    ESP_LOGI(TAG, "MQTT configured: host=%s port=%d device=%s topics=%s | %s",
             GW_MQTT_HOST, GW_MQTT_PORT, GW_DEVICE_ID,
             s_command_topic, s_telemetry_topic);
    return ESP_OK;
}

esp_err_t mqtt_client_start(void)
{
    if (!s_initialized || s_client == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    if (s_started) {
        return ESP_OK;
    }

    esp_err_t err = esp_mqtt_client_start(s_client);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "esp_mqtt_client_start failed: %s", esp_err_to_name(err));
        return err;
    }
    s_started = true;
    ESP_LOGI(TAG, "MQTT client started");
    return ESP_OK;
}

bool mqtt_client_is_connected(void)
{
    return s_initialized && mqtt_is_connected();
}

bool mqtt_client_command_is_current(uint32_t session_generation)
{
    return s_initialized && mqtt_is_connected() &&
           session_generation == mqtt_session_generation();
}

esp_err_t mqtt_client_receive_command(mqtt_pump_command_t *command,
                                      uint32_t timeout_ms)
{
    if (!s_initialized || s_command_queue == NULL || command == NULL) {
        return ESP_ERR_INVALID_ARG;
    }

    if (xQueueReceive(s_command_queue, command,
                      pdMS_TO_TICKS(timeout_ms)) != pdTRUE) {
        return ESP_ERR_TIMEOUT;
    }
    return ESP_OK;
}

esp_err_t mqtt_client_publish_telemetry(double delta_litres,
                                        double total_litres,
                                        double flow_rate_lpm,
                                        uint64_t uptime_ms)
{
    if (!s_initialized || s_client == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    if (!mqtt_is_connected()) {
        return ESP_ERR_INVALID_STATE;
    }
    if (!isfinite(delta_litres) || delta_litres < 0.0 ||
        !isfinite(total_litres) || total_litres < 0.0 ||
        !isfinite(flow_rate_lpm) || flow_rate_lpm < 0.0) {
        return ESP_ERR_INVALID_ARG;
    }

    char reading_id[GW_READING_ID_MAX_LEN];
    const uint32_t sequence = ++s_reading_sequence;
    int written = snprintf(reading_id, sizeof(reading_id),
                           "%s-%08x%08x-%08u", GW_DEVICE_ID,
                           (unsigned)(s_boot_nonce >> 32),
                           (unsigned)(s_boot_nonce & 0xffffffffULL),
                           (unsigned)sequence);
    if (written < 0 || (size_t)written >= sizeof(reading_id)) {
        return ESP_ERR_INVALID_SIZE;
    }

    cJSON *root = cJSON_CreateObject();
    if (root == NULL) {
        return ESP_ERR_NO_MEM;
    }

    bool ok = cJSON_AddStringToObject(root, "deviceId", GW_DEVICE_ID) != NULL;
    ok = ok && cJSON_AddStringToObject(root, "readingId", reading_id) != NULL;
    ok = ok && cJSON_AddNumberToObject(root, "deltaLitres", delta_litres) != NULL;
    ok = ok && cJSON_AddNumberToObject(root, "totalLitres", total_litres) != NULL;
    ok = ok && cJSON_AddNumberToObject(root, "flowRate", flow_rate_lpm) != NULL;
    ok = ok && cJSON_AddNumberToObject(root, "uptimeMs", (double)uptime_ms) != NULL;

    char *payload = ok ? cJSON_PrintUnformatted(root) : NULL;
    cJSON_Delete(root);
    if (payload == NULL) {
        return ESP_ERR_NO_MEM;
    }

    const int msg_id = esp_mqtt_client_publish(s_client, s_telemetry_topic,
                                               payload, 0, GW_MQTT_QOS, 0);
    free(payload);

    if (msg_id < 0) {
        ESP_LOGW(TAG, "Telemetry publish failed");
        return ESP_FAIL;
    }

    ESP_LOGD(TAG, "Telemetry queued: id=%s delta=%.3f total=%.3f rate=%.2f",
             reading_id, delta_litres, total_litres, flow_rate_lpm);
    return ESP_OK;
}

esp_err_t mqtt_client_publish_status(const char *status,
                                     const char *fault,
                                     bool pump_on,
                                     bool retain)
{
    if (!s_initialized || s_client == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    if (!mqtt_is_connected()) {
        return ESP_ERR_INVALID_STATE;
    }
    if (status == NULL || status[0] == '\0') {
        return ESP_ERR_INVALID_ARG;
    }

    cJSON *root = cJSON_CreateObject();
    if (root == NULL) {
        return ESP_ERR_NO_MEM;
    }

    bool ok = cJSON_AddStringToObject(root, "deviceId", GW_DEVICE_ID) != NULL;
    ok = ok && cJSON_AddStringToObject(root, "status", status) != NULL;
    if (fault != NULL && fault[0] != '\0') {
        ok = ok && cJSON_AddStringToObject(root, "fault", fault) != NULL;
    }
    ok = ok && cJSON_AddBoolToObject(root, "pumpOn", pump_on) != NULL;
    ok = ok && cJSON_AddNumberToObject(root, "uptimeMs",
                                       (double)(esp_timer_get_time() / 1000)) != NULL;

    char *payload = ok ? cJSON_PrintUnformatted(root) : NULL;
    cJSON_Delete(root);
    if (payload == NULL) {
        return ESP_ERR_NO_MEM;
    }

    const int msg_id = esp_mqtt_client_publish(s_client, s_status_topic,
                                               payload, 0, GW_MQTT_QOS,
                                               retain ? 1 : 0);
    free(payload);

    if (msg_id < 0) {
        ESP_LOGW(TAG, "Status publish failed");
        return ESP_FAIL;
    }
    return ESP_OK;
}
