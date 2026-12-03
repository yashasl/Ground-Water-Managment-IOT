const { Pool } = require('pg');
const { config } = require('./env');
const logger = require('../utils/logger');

const pool = new Pool({
  connectionString: config.databaseUrl,
  max: config.dbPoolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
});

pool.on('error', (error) => {
  logger.error('Unexpected PostgreSQL pool error', { message: error.message });
});

const query = (text, params = []) => pool.query(text, params);

const withTransaction = async (callback) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const testConnection = async () => {
  const result = await pool.query('SELECT NOW() AS connected_at');
  return result.rows[0];
};

const closePool = async () => {
  await pool.end();
};

module.exports = {
  pool,
  query,
  withTransaction,
  testConnection,
  closePool,
};
