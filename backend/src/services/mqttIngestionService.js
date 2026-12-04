const mqttService = require('./mqttService');
const mqttConfig = require('../config/mqtt');
const telemetryService = require('./telemetryService');
const pumpControlService = require('./pumpControlService');
const logger = require('../utils/logger');

let started = false;

const start = async () => {
  if (started) {
    return mqttService.getClient();
  }

  started = true;

  if (!mqttConfig.brokerUrl) {
    logger.warn('MQTT integration disabled: MQTT_HOST is not configured.');
    return null;
  }

  const client = mqttService.connect();
  if (!client) {
    return null;
  }

  mqttService.subscribe(mqttConfig.subscriptions, telemetryService.handleMessage);
  mqttService.onConnect(async () => {
    const result = await pumpControlService.resendPendingCommands();
    if (result.attempted > 0) {
      logger.info('Resent pending pump commands after MQTT connect.', result);
    }
  });

  return client;
};

const stop = async () => {
  started = false;
  await mqttService.end();
};

module.exports = {
  start,
  stop,
  isConnected: mqttService.isConnected,
  getClient: mqttService.getClient,
  publish: mqttService.publish,
  handleMessage: telemetryService.handleMessage,
};
