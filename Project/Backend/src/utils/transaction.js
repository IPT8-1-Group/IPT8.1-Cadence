const { AsyncLocalStorage } = require('node:async_hooks');
const pool = require('../config/database');
const context = new AsyncLocalStorage();
const db = { query: (...args) => (context.getStore() || pool).query(...args) };
async function transaction(run, { lock } = {}) {
  if (context.getStore()) {
    if (lock) throw new Error('Verschachtelte benannte Sperren sind nicht erlaubt.');
    return run(context.getStore());
  }
  const connection = await pool.getConnection();
  let locked = false;
  let begun = false;
  try {
    if (lock) {
      const [[{ acquired }]] = await connection.query('SELECT GET_LOCK(?, 15) AS acquired', [lock]);
      if (acquired !== 1) throw new Error('Sperre konnte nicht erworben werden.');
      locked = true;
    }
    await connection.beginTransaction();
    begun = true;
    const result = await context.run(connection, () => run(connection));
    await connection.commit();
    return result;
  } catch (error) {
    if (begun) await connection.rollback();
    throw error;
  } finally {
    try { if (locked) await connection.query('DO RELEASE_LOCK(?)', [lock]); }
    finally { connection.release(); }
  }
}
// Hold the lock through commit, including when no row exists yet.
const serialized = (name, run) => transaction(run, { lock: name });
module.exports = { db, transaction, serialized };
