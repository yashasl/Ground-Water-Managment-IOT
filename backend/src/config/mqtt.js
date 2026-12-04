const { config } = require('./env');

const prefix = config.mqtt.topicPrefix.replace(/\/+$/, '');

const telemetryTopic = `${prefix}/+/telemetry`;
const statusTopic = `${prefix}/+/status`;
const ackTopic = `${prefix}/+/ack`;

const commandTopic = (deviceIdentifier) => `${prefix}/${deviceIdentifier}/command`;
const deviceTopic = (deviceIdentifier, suffix) => `${prefix}/${deviceIdentifier}/${suffix}`;

module.exports = {
  ...config.mqtt,
  prefix,
  telemetryTopic,
  statusTopic,
  ackTopic,
  commandTopic,
  deviceTopic,
  subscriptions: [telemetryTopic, statusTopic, ackTopic],
};
