const app = require('./app');
const { config, integrationStatus } = require('./config/env');
const { testConnection, closePool } = require('./config/db');
const mqttIngestionService = require('./services/mqttIngestionService');
const deviceMonitorService = require('./services/deviceMonitorService');
const logger = require('./utils/logger');

let server = null;

const logIntegrationWarnings = () => {
  if (integrationStatus.mqtt.warning) {
    logger.warn(integrationStatus.mqtt.warning);
  }
  if (integrationStatus.razorpay.warning) {
    logger.warn(integrationStatus.razorpay.warning);
  }
  if (integrationStatus.razorpay.configured && integrationStatus.razorpay.testMode) {
    logger.info('Razorpay is running in TEST mode.');
  }
  if (!integrationStatus.razorpay.webhookConfigured) {
    logger.warn('RAZORPAY_WEBHOOK_SECRET is blank; POST /api/payments/webhook will reject every event.');
  }
  if (integrationStatus.waterPurchases.warning) {
    logger.warn(integrationStatus.waterPurchases.warning);
  }
  logger.info('Water entitlement policy loaded.', {
    enforcement: config.entitlement.enforcementEnabled,
    freeAllowanceLitres: config.entitlement.freeAllowanceLitres,
    period: config.entitlement.period,
    timezone: config.entitlement.timezone,
    pricePerLitrePaise: config.entitlement.waterPurchase.pricePerLitrePaise,
    purchaseLitres: `${config.entitlement.waterPurchase.minLitres}-${config.entitlement.waterPurchase.maxLitres} (step ${config.entitlement.waterPurchase.litreStep})`,
  });
};

const start = async () => {
  const connection = await testConnection();
  logger.info('SQLite database connection established.', {
    connectedAt: connection.connected_at,
    sqliteVersion: connection.sqlite_version,
    databasePath: connection.database_path,
  });

  logIntegrationWarnings();

  server = app.listen(config.port, () => {
    logger.info(`API listening on port ${config.port} in ${config.nodeEnv} mode.`);
  });

  deviceMonitorService.start();

  try {
    await mqttIngestionService.start();
  } catch (error) {
    logger.error('MQTT startup failed; the HTTP API will continue running.', {
      message: error.message,
    });
  }
};

const shutdown = async (signal) => {
  logger.info(`Received ${signal}. Shutting down.`);

  try {
    await mqttIngestionService.stop();
  } catch (error) {
    logger.warn('MQTT shutdown failed.', { message: error.message });
  }

  deviceMonitorService.stop();
  require('./services/realtimeService').closeAll();

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  await closePool();
  process.exit(0);
};

process.on('SIGINT', () => {
  shutdown('SIGINT').catch((error) => {
    logger.error('Graceful shutdown failed', { message: error.message });
    process.exit(1);
  });
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM').catch((error) => {
    logger.error('Graceful shutdown failed', { message: error.message });
    process.exit(1);
  });
});

process.on('unhandledRejection', (error) => {
  logger.error('Unhandled promise rejection.', {
    message: error?.message || String(error),
    stack: error?.stack,
  });
});

start().catch((error) => {
  logger.error('Server failed to start', { message: error.message, stack: error.stack });
  process.exit(1);
});
