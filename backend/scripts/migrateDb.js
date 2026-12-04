const fs = require('fs');
const path = require('path');
const { databasePath, databaseRoot, openDatabase } = require('./dbUtils');

const migrationsDirectory = path.join(databaseRoot, 'migrations');
const migrationFiles = fs
  .readdirSync(migrationsDirectory)
  .filter((filename) => filename.endsWith('.sql'))
  .sort();

const database = openDatabase();

try {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT NOT NULL PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )
  `);

  const applied = new Set(
    database.prepare('SELECT filename FROM schema_migrations').all().map((row) => row.filename),
  );

  let appliedCount = 0;

  for (const filename of migrationFiles) {
    if (applied.has(filename)) {
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDirectory, filename), 'utf8');
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(sql);
      database.prepare('INSERT INTO schema_migrations (filename) VALUES (?)').run(filename);
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw new Error(`Migration ${filename} failed: ${error.message}`, { cause: error });
    }

    appliedCount += 1;
    console.log(`Applied ${filename}`);
  }

  if (appliedCount === 0) {
    console.log(`No pending migrations for ${databasePath}.`);
  } else {
    console.log(`Applied ${appliedCount} migration(s) to ${databasePath}.`);
  }
} finally {
  database.close();
}
