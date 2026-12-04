const { databasePath, openDatabase, readDatabaseSql, hasTable } = require('./dbUtils');

const database = openDatabase();

try {
  if (!hasTable(database, 'users')) {
    console.error(`SQLite schema is not initialized at ${databasePath}. Run "npm run db:init" first.`);
    process.exitCode = 1;
  } else {
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(readDatabaseSql('seed.sql'));
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    console.log(`Demo seed data loaded into ${databasePath}.`);
  }
} finally {
  database.close();
}
