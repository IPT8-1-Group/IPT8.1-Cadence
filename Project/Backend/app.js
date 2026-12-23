const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    if (!process.env.JWT_SECRET?.trim()) delete process.env.JWT_SECRET;
    process.loadEnvFile(envPath);
  }

  // Finish migrations before loading Express, authentication or the shared pool.
  const { runMigrations } = require('./src/scripts/migrate');
  await runMigrations();
  require('./src/server.js');
})().catch((error) => {
  console.error('[Start]', error.code
    ? `Datenbank-/Verbindungsfehler: ${error.code}`
    : error.message);
  process.exitCode = 1;
});
