const { hashPassword } = require('../utils/passwords');
const pool = require('../config/database');
async function setupAdmin() {
  let connection;
  let locked = false;
  try {
    connection = await pool.getConnection();
    const [[{ acquired }]] = await connection.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':setup-admin'), 30) AS acquired");
    if (acquired !== 1) throw new Error('Admin-Setup ist bereits aktiv.');
    locked = true;
    const [admins] = await connection.query('SELECT id, email FROM `User` WHERE role = ?', ['admin']);
    if (admins.length) { console.log('Administrator existiert bereits.'); return; }
    const email = process.env.ADMIN_EMAIL || 'admin@cadence.local';
    const password = process.env.ADMIN_PASSWORD;
    if (!password) throw new Error('ADMIN_PASSWORD muss für das erste Konto gesetzt werden.');
    const passwordHash = hashPassword(password);
    await connection.query(
      'INSERT INTO `User` (email, password_hash, role, first_name, last_name, institution, job_title, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
      [email, passwordHash, 'admin', 'System', 'Admin', 'Schule', 'Leitung']);
    console.log('Erster Administrator erfolgreich angelegt:', email);
  } catch (error) {
    console.error('Fehler beim Anlegen des Administrators:', error.code || 'SETUP_FAILED');
    process.exitCode = 1;
  } finally {
    if (connection) {
      if (locked) await connection.query("DO RELEASE_LOCK(CONCAT(DATABASE(), ':setup-admin'))");
      connection.release();
    }
    await pool.end();
  }
}
setupAdmin();
