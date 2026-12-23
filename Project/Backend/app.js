const path = require('node:path');
const fs = require('node:fs');

const envPath = path.join(__dirname, '.env');

if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

require('./src/server.js');