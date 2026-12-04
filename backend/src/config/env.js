const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toBoolean = (value, fallback = false) => {
  if (value === undefined || value === '') {
    return fallback;
  }

  return String(value).toLowerCase() === 'true';
};

const trim = (value) => (typeof value === 'string' ? value.trim() : value);

const toPort = (value, fallback = 1883) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : fallback;
};

const normalizeMqttHost = (value) => {
  const host = trim(value);
  if (!host) {
    return '';
  }

  return host.replace(/^mqtt:\/\//i, '').replace(/\/+$/, '');
};

const mqttHost = normalizeMqttHost(process.env.MQTT_HOST);
const mqttPort = toPort(process.env.MQTT_PORT, 1883);
const nodeEnv = process.env.NODE_ENV || 'development';
const databasePathInput =
  typeof process.env.DATABASE_PATH === 'string' ? process.env.DATABASE_PATH.trim() : '';

const resolveDatabasePath = () => {
  if (!databasePathInput) {
    return nodeEnv === 'test'
      ? ':memory:'
      : path.resolve(__dirname, '../../data/groundwater.sqlite');
  }

  if (databasePathInput === ':memory:') {
    return databasePathInput;
  }

  return path.resolve(__dirname, '../../', databasePathInput);
};

const config = {
  nodeEnv,
  port: toNumber(process.env.PORT, 5000),
  apiPrefix: process.env.API_PREFIX || '/api',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  databasePath: resolveDatabasePath(),
  databaseBusyTimeoutMs: toNumber(process.env.DATABASE_BUSY_TIMEOUT_MS, 5000),
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  bcryptRounds: toNumber(process.env.BCRYPT_ROUNDS, 12),
  logLevel: process.env.LOG_LEVEL || 'info',
  defaultMonthlyAllowanceLitres: toNumber(process.env.DEFAULT_MONTHLY_ALLOWANCE_LITRES, 10000),
  penaltyRatePerLitre: toNumber(process.env.PENALTY_RATE_PER_LITRE, 0.05),
  cronTimezone: process.env.CRON_TIMEZONE || 'Asia/Kolkata',
  pumpCommandTtlSeconds: toNumber(process.env.PUMP_COMMAND_TTL_SECONDS, 7 * 24 * 60 * 60),
  deviceOfflineThresholdSeconds: toNumber(process.env.DEVICE_OFFLINE_THRESHOLD_SECONDS, 300),
  mqtt: {
    host: mqttHost,
    port: mqttPort,
    brokerUrl: mqttHost ? `mqtt://${mqttHost}:${mqttPort}` : '',
    clientId: trim(process.env.MQTT_CLIENT_ID) || 'groundwater-backend',
    topicPrefix: trim(process.env.MQTT_TOPIC_PREFIX) || 'groundwater',
    qos: Math.min(2, Math.max(0, Math.round(toNumber(process.env.MQTT_QOS, 1)))),
  },
  razorpay: {
    keyId: trim(process.env.RAZORPAY_KEY_ID) || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    currency: trim(process.env.RAZORPAY_CURRENCY) || 'INR',
    allowLive: toBoolean(process.env.RAZORPAY_ALLOW_LIVE, false),
  },
};

const requiredVariables = ['jwtSecret'];
const missingVariables = requiredVariables.filter((key) => !config[key]);

if (missingVariables.length > 0 && config.nodeEnv !== 'test') {
  throw new Error(`Missing required environment variables: ${missingVariables.join(', ')}`);
}

const razorpayConfigured = Boolean(config.razorpay.keyId && config.razorpay.keySecret);
const mqttConfigured = Boolean(config.mqtt.host);

if (razorpayConfigured && config.razorpay.keyId.startsWith('rzp_live_') && !config.razorpay.allowLive) {
  throw new Error(
    'Razorpay live keys are configured but RAZORPAY_ALLOW_LIVE is not true. Use test keys until live mode is approved.',
  );
}

if (razorpayConfigured && !config.razorpay.keyId.startsWith('rzp_test_') && !config.razorpay.allowLive) {
  throw new Error(
    'RAZORPAY_KEY_ID must be a test key beginning with rzp_test_ until live mode is explicitly approved.',
  );
}

const integrationStatus = {
  mqtt: {
    configured: mqttConfigured,
    warning: !mqttConfigured
      ? 'MQTT is not configured; set MQTT_HOST (and optionally MQTT_PORT) to enable device telemetry and pump commands.'
      : null,
  },
  razorpay: {
    configured: razorpayConfigured,
    testMode: razorpayConfigured ? config.razorpay.keyId.startsWith('rzp_test_') : null,
    warning: razorpayConfigured
      ? null
      : 'Razorpay is not configured; payment order creation is disabled.',
  },
};

module.exports = { config, integrationStatus };
