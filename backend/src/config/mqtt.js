const { config } = require('./env');

module.exports = {
  brokerUrl: process.env.MQTT_BROKER_URL,
  username: process.env.MQTT_USERNAME,
  password: process.env.MQTT_PASSWORD,
  clientId: process.env.MQTT_CLIENT_ID || 'groundwater-backend',
  topicPrefix: process.env.MQTT_TOPIC_PREFIX || 'groundwater',
  useTls: process.env.MQTT_USE_TLS === 'true',
  qos: Number(process.env.MQTT_QOS) || 1,
  telemetryTopic: `${process.env.MQTT_TOPIC_PREFIX || 'groundwater'}/telemetry`,
  commandTopic: `${process.env.MQTT_TOPIC_PREFIX || 'groundwater'}/commands`,
};
