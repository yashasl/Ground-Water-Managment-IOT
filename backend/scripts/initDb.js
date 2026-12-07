const fs = require('fs');
const path = require('path');
const { databasePath, databaseRoot, openDatabase, readDatabaseSql, hasTable } = require('./dbUtils');

// schema.sql already contains every migration, so a fresh database records
// them all as applied. `npm run db:migrate` then only runs newer files.
const recordAllMigrations = (database) => {
  const files = fs
    .readdirSync(path.join(databaseRoot, 'migrations'))
    .filter((filename) => filename.endsWith('.sql'))
    .sort();
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT NOT NULL PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )
  `);
  const insert = database.prepare('INSERT OR IGNORE INTO schema_migrations (filename) VALUES (?)');
  files.forEach((filename) => insert.run(filename));
};

const REQUIRED_TABLES = [
  'users',
  'devices',
  'water_allowances',
  'water_readings',
  'penalties',
  'payments',
  'pump_commands',
  'audit_logs',
];

const database = openDatabase();

try {
  const missingTables = REQUIRED_TABLES.filter((table) => !hasTable(database, table));

  if (missingTables.length === 0) {
    console.log(`SQLite schema already exists at ${databasePath}. Run "npm run db:migrate" to apply newer migrations.`);
  } else if (missingTables.length < REQUIRED_TABLES.length) {
    console.error(`SQLite database at ${databasePath} is only partially initialized.`);
    console.error(`Missing tables: ${missingTables.join(', ')}.`);
    console.error('Use a new database path or remove the incomplete database file and run db:init again.');
    process.exitCode = 1;
  } else {
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(readDatabaseSql('schema.sql'));
      recordAllMigrations(database);
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    console.log(`SQLite schema created at ${databasePath}.`);
  }
} finally {
  database.close();
}
