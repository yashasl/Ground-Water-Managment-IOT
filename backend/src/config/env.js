const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toNumber(process.env.PORT, 5000),
  apiPrefix: process.env.API_PREFIX || '/api',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL === 'true',
  dbPoolMax: toNumber(process.env.DB_POOL_MAX, 10),
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  bcryptRounds: toNumber(process.env.BCRYPT_ROUNDS, 12),
  logLevel: process.env.LOG_LEVEL || 'info',
};

const requiredVariables = ['databaseUrl', 'jwtSecret'];
const missingVariables = requiredVariables.filter((key) => !config[key]);

if (missingVariables.length > 0 && config.nodeEnv !== 'test') {
  throw new Error(`Missing required environment variables: ${missingVariables.join(', ')}`);
}

module.exports = { config };
