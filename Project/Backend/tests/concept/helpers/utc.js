// Wird Kindprozessen vorgeladen: DB-Sitzungen laufen wie in den übrigen Tests in UTC.
// Ohne gleiche Zeitzone von Node und Datenbank wären RSA-Sitzungen falsch befristet.
const mysql = require('mysql2/promise');

const createPool = mysql.createPool;
mysql.createPool = (...a) => {
  const pool = createPool(...a);
  pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  return pool;
};
