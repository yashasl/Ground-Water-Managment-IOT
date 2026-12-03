const app = require('./app');
const { config } = require('./config/env');
const { testConnection, closePool } = require('./config/db');
const logger = require('./utils/logger');

let server = null;

const start = async () => {
  const connection = await testConnection();
  logger.info('PostgreSQL connection established.', {
    connectedAt: connection.connected_at,
  });

  server = app.listen(config.port, () => {
    logger.info(`API listening on port ${config.port} in ${config.nodeEnv} mode.`);
  });
};

const shutdown = async (signal) => {
  logger.info(`Received ${signal}. Shutting down.`);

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

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { message: error.message, stack: error.stack });
  shutdown('uncaughtException').catch(() => process.exit(1));
});

if (require.main === module) {
  start().catch((error) => {
    logger.error('Failed to start API', { message: error.message, stack: error.stack });
    process.exit(1);
  });
}

module.exports = { start };
