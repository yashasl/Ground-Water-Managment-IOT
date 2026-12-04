const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { DatabaseSync } = require('node:sqlite');

dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const databaseRoot = path.resolve(__dirname, '../../database');

const resolveDatabasePath = () => {
  const configured = typeof process.env.DATABASE_PATH === 'string' ? process.env.DATABASE_PATH.trim() : '';

  if (!configured) {
    return path.resolve(__dirname, '../data/groundwater.sqlite');
  }

  if (configured === ':memory:') {
    return configured;
  }

  return path.resolve(__dirname, '..', configured);
};

const databasePath = resolveDatabasePath();

const openDatabase = () => {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA foreign_keys = ON');
  database.exec('PRAGMA busy_timeout = 5000');
  if (databasePath !== ':memory:') {
    database.exec('PRAGMA journal_mode = WAL');
  }
  return database;
};

const readDatabaseSql = (filename) =>
  fs.readFileSync(path.join(databaseRoot, filename), 'utf8');

const hasTable = (database, tableName) =>
  Boolean(
    database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(tableName),
  );

module.exports = {
  databasePath,
  databaseRoot,
  openDatabase,
  readDatabaseSql,
  hasTable,
};
