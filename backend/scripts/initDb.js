const { databasePath, openDatabase, readDatabaseSql, hasTable } = require('./dbUtils');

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
    console.log(`SQLite schema already exists at ${databasePath}.`);
  } else if (missingTables.length < REQUIRED_TABLES.length) {
    console.error(`SQLite database at ${databasePath} is only partially initialized.`);
    console.error(`Missing tables: ${missingTables.join(', ')}.`);
    console.error('Use a new database path or remove the incomplete database file and run db:init again.');
    process.exitCode = 1;
  } else {
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(readDatabaseSql('schema.sql'));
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
