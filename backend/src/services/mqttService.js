const mqtt = require('mqtt');
const mqttConfig = require('../config/mqtt');
const logger = require('../utils/logger');

let client = null;

const connect = () => {
  if (!mqttConfig.brokerUrl) {
    logger.warn('MQTT broker URL is not configured; MQTT client will not connect.');
    return null;
  }

  const options = {
    clientId: mqttConfig.clientId,
    qos: mqttConfig.qos,
  };

  if (mqttConfig.username) {
    options.username = mqttConfig.username;
  }

  if (mqttConfig.password) {
    options.password = mqttConfig.password;
  }

  if (mqttConfig.useTls) {
    options.rejectUnauthorized = false;
  }

  client = mqtt.connect(mqttConfig.brokerUrl, options);

  client.on('connect', () => {
    logger.info('MQTT client connected.');
  });

  client.on('error', (error) => {
    logger.error('MQTT client error.', { message: error.message });
  });

  client.on('close', () => {
    logger.info('MQTT client connection closed.');
  });

  return client;
};

const publish = (topic, payload) => {
  if (!client) {
    return Promise.reject(new Error('MQTT client is not connected or configured.'));
  }

  return new Promise((resolve, reject) => {
    client.publish(topic, JSON.stringify(payload), { qos: mqttConfig.qos }, (error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
};

const subscribe = (topics, handler) => {
  if (!client) {
    return null;
  }
  client.subscribe(topics, { qos: mqttConfig.qos });
  client.on('message', (receivedTopic, message) => {
    if (topics.includes(receivedTopic) || topics.some((pattern) => receivedTopic.match(pattern))) {
      try {
        handler(receivedTopic, JSON.parse(message.toString()));
      } catch (error) {
        handler(receivedTopic, message.toString());
      }
    }
  });
  return client;
};

const getClient = () => client;

module.exports = {
  connect,
  publish,
  subscribe,
  getClient,
  config: mqttConfig,
};
