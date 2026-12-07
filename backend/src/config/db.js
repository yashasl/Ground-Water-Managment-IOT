const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { config } = require('./env');
const logger = require('../utils/logger');

const isMemoryDatabase = config.databasePath === ':memory:';

if (!isMemoryDatabase) {
  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
}

const createConnection = () => {
  const connection = new DatabaseSync(config.databasePath);
  connection.exec('PRAGMA foreign_keys = ON');
  connection.exec(`PRAGMA busy_timeout = ${config.databaseBusyTimeoutMs}`);
  connection.exec('PRAGMA synchronous = NORMAL');
  if (!isMemoryDatabase) {
    connection.exec('PRAGMA journal_mode = WAL');
  }
  return connection;
};

const database = createConnection();

// The adapter uses columns() and isOpen, which require Node.js 22.16.0+.
// Keep this runtime check and the package.json engines field in sync so older
// 22.x releases fail clearly.
const probe = database.prepare('SELECT 1 AS value');
if (typeof probe.columns !== 'function') {
  database.close();
  throw new Error(
    'Node.js 22.16.0+ (or 23.11.0+) is required: node:sqlite StatementSync.columns() is unavailable.',
  );
}

const CONSTRAINT_CODES = {
  1555: 'SQLITE_CONSTRAINT_UNIQUE',
  2067: 'SQLITE_CONSTRAINT_UNIQUE',
  787: 'SQLITE_CONSTRAINT_FOREIGNKEY',
  275: 'SQLITE_CONSTRAINT_CHECK',
  1299: 'SQLITE_CONSTRAINT_NOTNULL',
  19: 'SQLITE_CONSTRAINT',
};

const normalizeError = (error) => {
  if (!error || error.code !== 'ERR_SQLITE_ERROR') {
    return error;
  }

  const normalizedCode = CONSTRAINT_CODES[error.errcode];
  if (normalizedCode) {
    error.sqliteCode = error.code;
    error.code = normalizedCode;
  }

  return error;
};

const isUniqueConstraintError = (error) => error?.code === 'SQLITE_CONSTRAINT_UNIQUE';

const BOOLEAN_COLUMNS = new Set(['authorized', 'signature_verified']);
const JSON_COLUMNS = new Set(['last_status', 'details']);

const normalizeParameter = (value) => {
  if (value === undefined) {
    return null;
  }

  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value && typeof value === 'object' && !Buffer.isBuffer(value)) {
    return JSON.stringify(value);
  }

  return value;
};

const normalizeRow = (row) => {
  const normalized = { ...row };

  Object.keys(normalized).forEach((key) => {
    const value = normalized[key];
    if (value === null || value === undefined) {
      return;
    }

    if (BOOLEAN_COLUMNS.has(key)) {
      normalized[key] = Boolean(value);
      return;
    }

    if (JSON_COLUMNS.has(key) && typeof value === 'string') {
      try {
        normalized[key] = JSON.parse(value);
      } catch {
        // Keep non-JSON values as-is so legacy/manual rows remain readable.
      }
    }
  });

  return normalized;
};

const execute = (connection, text, params = []) => {
  const statement = connection.prepare(text);
  const values = params.map(normalizeParameter);
  const columns = statement.columns();

  if (columns.length > 0) {
    const rows = statement.all(...values);
    return {
      rows: rows.map(normalizeRow),
      rowCount: rows.length,
    };
  }

  const result = statement.run(...values);
  return {
    rows: [],
    rowCount: Number(result.changes),
  };
};

const runQuery = (connection, text, params = []) => {
  try {
    return execute(connection, text, params);
  } catch (error) {
    throw normalizeError(error);
  }
};

const createClient = (connection) => ({
  query: async (text, params = []) => runQuery(connection, text, params),
  release: () => {},
});

const query = async (text, params = []) => runQuery(database, text, params);

const withTransaction = async (callback) => {
  // A file-backed database can use a dedicated connection so unrelated reads
  // and writes are not accidentally captured by the open transaction.
  const connection = isMemoryDatabase ? database : createConnection();
  const client = createClient(connection);

  try {
    connection.exec('BEGIN IMMEDIATE');
    const result = await callback(client);
    connection.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      connection.exec('ROLLBACK');
    } catch (rollbackError) {
      logger.warn('SQLite rollback failed.', { message: rollbackError.message });
    }
    throw normalizeError(error);
  } finally {
    if (!isMemoryDatabase) {
      connection.close();
    }
  }
};

const testConnection = async () => {
  const result = await query(
    `SELECT sqlite_version() AS sqlite_version,
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS connected_at`,
  );

  const schema = await query(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users' LIMIT 1`,
  );

  if (schema.rows.length === 0) {
    const error = new Error(
      `SQLite database is not initialized at ${config.databasePath}. Run "npm run db:init" from the backend directory.`,
    );
    error.code = 'DATABASE_NOT_INITIALIZED';
    throw error;
  }

  return {
    ...result.rows[0],
    database_path: config.databasePath,
  };
};

// Runs a multi-statement SQL script on the shared connection. Used by the
// in-memory integration tests to load schema.sql; not used by request paths.
const executeScript = (sql) => {
  database.exec(sql);
};

const closePool = async () => {
  if (database.isOpen) {
    database.close();
  }
};

module.exports = {
  query,
  withTransaction,
  testConnection,
  closePool,
  executeScript,
  isUniqueConstraintError,
};
