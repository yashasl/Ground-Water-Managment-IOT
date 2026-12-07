const mqtt = require('mqtt');
const mqttConfig = require('../config/mqtt');
const logger = require('../utils/logger');
const AppError = require('../utils/AppError');

let client = null;
let connected = false;
let messageHandler = null;
let connectHandler = null;
const subscriptions = new Set();

const topicMatches = (pattern, topic) => {
  const escaped = pattern
    .split('/')
    .map((segment) => {
      if (segment === '+') {
        return '[^/]+';
      }
      if (segment === '#') {
        return '.*';
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return new RegExp(`^${escaped}$`).test(topic);
};

const handleMessage = (topic, buffer, packet) => {
  if (!messageHandler) {
    return;
  }

  let payload;
  try {
    payload = JSON.parse(buffer.toString());
  } catch (error) {
    logger.warn('MQTT message was not valid JSON.', { topic, message: error.message });
    return;
  }

  Promise.resolve(messageHandler(topic, payload, { retain: Boolean(packet?.retain) })).catch((error) => {
    // A payload the backend refuses (bad field, unknown value) is not a crash.
    if (error instanceof AppError && error.statusCode < 500) {
      logger.warn('MQTT message rejected.', { topic, code: error.code, message: error.message });
      return;
    }
    logger.error('MQTT message handler failed.', { topic, message: error.message, stack: error.stack });
  });
};

const connect = () => {
  if (!mqttConfig.brokerUrl) {
    logger.warn('MQTT_HOST is not configured; MQTT client will not connect.');
    return null;
  }

  if (client) {
    return client;
  }

  const options = {
    clientId: mqttConfig.clientId,
    qos: mqttConfig.qos,
    clean: true,
    reconnectPeriod: 5000,
    connectTimeout: 15000,
    protocolVersion: 4,
  };

  client = mqtt.connect(mqttConfig.brokerUrl, options);

  client.on('connect', () => {
    connected = true;
    logger.info('MQTT client connected.', { broker: mqttConfig.brokerUrl });

    const topics = Array.from(subscriptions);
    if (topics.length > 0) {
      client.subscribe(topics, { qos: mqttConfig.qos }, (error) => {
        if (error) {
          logger.error('MQTT subscription failed.', { message: error.message, topics });
        } else {
          logger.info('MQTT subscriptions active.', { topics });
        }
      });
    }

    if (connectHandler) {
      Promise.resolve(connectHandler()).catch((error) => {
        logger.error('MQTT reconnect handler failed.', { message: error.message });
      });
    }
  });

  client.on('reconnect', () => {
    logger.info('MQTT client reconnecting.');
  });

  client.on('offline', () => {
    connected = false;
    logger.warn('MQTT client is offline.');
  });

  client.on('error', (error) => {
    connected = false;
    logger.error('MQTT client error.', { message: error.message });
  });

  client.on('close', () => {
    connected = false;
    logger.info('MQTT client connection closed.');
  });

  client.on('message', handleMessage);

  return client;
};

const publish = (topic, payload, options = {}) => {
  if (!client || !connected) {
    return Promise.reject(new Error('MQTT client is not connected or configured.'));
  }

  return new Promise((resolve, reject) => {
    client.publish(
      topic,
      JSON.stringify(payload),
      {
        qos: options.qos ?? mqttConfig.qos,
        retain: Boolean(options.retain),
      },
      (error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      },
    );
  });
};

const subscribe = (topics, handler) => {
  const list = Array.isArray(topics) ? topics : [topics];
  list.forEach((topic) => subscriptions.add(topic));

  if (handler) {
    messageHandler = handler;
  }

  if (client && connected) {
    client.subscribe(list, { qos: mqttConfig.qos }, (error) => {
      if (error) {
        logger.error('MQTT subscription failed.', { message: error.message, topics: list });
      }
    });
  }

  return client;
};

const onConnect = (handler) => {
  connectHandler = handler;
};

const isConnected = () => connected;

const getClient = () => client;

const end = async () => {
  if (!client) {
    return;
  }

  await new Promise((resolve) => {
    client.end(false, {}, resolve);
  });
  client = null;
  connected = false;
};

module.exports = {
  connect,
  publish,
  subscribe,
  onConnect,
  isConnected,
  getClient,
  end,
  topicMatches,
  config: mqttConfig,
};
