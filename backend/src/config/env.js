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

const ALLOWANCE_PERIODS = ['daily', 'monthly', 'lifetime'];

const parseAllowancePeriod = (value) => {
  const period = trim(value || '').toLowerCase() || 'daily';
  if (!ALLOWANCE_PERIODS.includes(period)) {
    throw new Error(`ALLOWANCE_PERIOD must be one of: ${ALLOWANCE_PERIODS.join(', ')}.`);
  }
  return period;
};

const parseNonNegative = (name, value, fallback) => {
  if (value === undefined || String(value).trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative number.`);
  }
  return parsed;
};

const parseTrackingStart = (value) => {
  const raw = trim(value || '');
  if (!raw) {
    return null;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('ENTITLEMENT_TRACKING_START must be an ISO 8601 date or blank.');
  }
  return parsed.toISOString();
};

// Additional-water pricing (owner decision 2026-12-07: INR 2 per litre, any
// quantity). The browser sends litres only; the backend computes the amount.
const parsePositiveInteger = (name, value, fallback) => {
  if (value === undefined || String(value).trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative whole number.`);
  }
  return parsed;
};

const parseWaterPurchase = (env) => {
  const pricePerLitrePaise = parsePositiveInteger('WATER_PRICE_PER_LITRE_PAISE', env.WATER_PRICE_PER_LITRE_PAISE, 200);
  const minLitres = parseNonNegative('WATER_PURCHASE_MIN_LITRES', env.WATER_PURCHASE_MIN_LITRES, 1);
  const maxLitres = parseNonNegative('WATER_PURCHASE_MAX_LITRES', env.WATER_PURCHASE_MAX_LITRES, 500);
  const litreStep = parseNonNegative('WATER_PURCHASE_LITRE_STEP', env.WATER_PURCHASE_LITRE_STEP, 1);

  if (litreStep <= 0) {
    throw new Error('WATER_PURCHASE_LITRE_STEP must be greater than 0 (for example 1 or 0.5).');
  }
  if (minLitres <= 0 || maxLitres < minLitres) {
    throw new Error('WATER_PURCHASE_MIN_LITRES must be > 0 and not above WATER_PURCHASE_MAX_LITRES.');
  }
  // Razorpay's minimum order is 100 paise (INR 1).
  if (pricePerLitrePaise > 0 && Math.round(minLitres * pricePerLitrePaise) < 100) {
    throw new Error('WATER_PURCHASE_MIN_LITRES x WATER_PRICE_PER_LITRE_PAISE must be at least 100 paise (Razorpay minimum).');
  }
  if (trim(env.WATER_PACKS || '')) {
    // eslint-disable-next-line no-console
    console.warn('WATER_PACKS is no longer used; purchases are priced per litre (WATER_PRICE_PER_LITRE_PAISE).');
  }

  return { pricePerLitrePaise, minLitres, maxLitres, litreStep };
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
  // Prepaid water entitlement (CLAUDE.md sections 1 and 6).
  entitlement: {
    enforcementEnabled: toBoolean(process.env.ENTITLEMENT_ENFORCEMENT, true),
    freeAllowanceLitres: parseNonNegative('FREE_ALLOWANCE_LITRES', process.env.FREE_ALLOWANCE_LITRES, 2),
    period: parseAllowancePeriod(process.env.ALLOWANCE_PERIOD),
    timezone: trim(process.env.ALLOWANCE_TIMEZONE) || trim(process.env.CRON_TIMEZONE) || 'Asia/Kolkata',
    trackingStart: parseTrackingStart(process.env.ENTITLEMENT_TRACKING_START),
    waterPurchase: parseWaterPurchase(process.env),
    // 0 disables the guard. Readings above this volume are rejected as implausible.
    maxReadingDeltaLitres: parseNonNegative('MAX_READING_DELTA_LITRES', process.env.MAX_READING_DELTA_LITRES, 1000),
  },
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
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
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
    webhookConfigured: Boolean(config.razorpay.webhookSecret),
  },
  waterPurchases: {
    configured: config.entitlement.waterPurchase.pricePerLitrePaise > 0,
    warning:
      config.entitlement.waterPurchase.pricePerLitrePaise > 0
        ? null
        : 'WATER_PRICE_PER_LITRE_PAISE is 0; additional-water purchases are disabled.',
  },
};

module.exports = { config, integrationStatus };
