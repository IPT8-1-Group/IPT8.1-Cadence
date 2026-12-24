const { db: pool, transaction, serialized } = require('../utils/transaction');

async function findUserByEmail(email) {
  const [users] = await pool.query('SELECT * FROM `User` WHERE email = ?', [email]);
  if (!users[0]) return null;
  const user = users[0];
  user.jobTitle = user.job_title;
  user.funktion = user.job_title;
  return user;
}

async function findUserById(id) {
  const [users] = await pool.query(
    'SELECT id, first_name AS firstName, last_name AS lastName, email, institution, job_title AS jobTitle, role, active, created_at AS createdAt FROM `User` WHERE id = ?',
    [id]
  );
  if (!users[0]) return null;
  const user = users[0];
  user.funktion = user.jobTitle;
  return user;
}

async function createUser(email, passwordHash, role = 'user', firstName = '', lastName = '', institution = '', jobTitle = '') {
  const [result] = await pool.query(
    'INSERT INTO `User` (email, password_hash, role, first_name, last_name, institution, job_title, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
    [email, passwordHash, role, firstName, lastName, institution, jobTitle]
  );
  return result.insertId;
}

async function getAllUsers() {
  const [rows] = await pool.query(
    'SELECT id, first_name AS firstName, last_name AS lastName, email, institution, job_title AS jobTitle, role, active, created_at AS createdAt FROM `User` ORDER BY id ASC'
  );
  return rows.map((u) => ({
    ...u,
    funktion: u.jobTitle,
  }));
}

async function updateUser(id, fields) {
  const updates = [];
  const params = [];

  if (fields.role !== undefined) {
    updates.push('role = ?');
    params.push(fields.role);
  }
  if (fields.active !== undefined) {
    updates.push('active = ?');
    params.push(fields.active ? 1 : 0);
  }
  if (fields.firstName !== undefined) {
    updates.push('first_name = ?');
    params.push(fields.firstName);
  }
  if (fields.lastName !== undefined) {
    updates.push('last_name = ?');
    params.push(fields.lastName);
  }
  if (fields.institution !== undefined) {
    updates.push('institution = ?');
    params.push(fields.institution);
  }

  const jobTitleValue = fields.jobTitle !== undefined ? fields.jobTitle : (fields.funktion !== undefined ? fields.funktion : fields.function);
  if (jobTitleValue !== undefined) {
    updates.push('job_title = ?');
    params.push(jobTitleValue);
  }

  if (updates.length > 0) {
    params.push(id);
    await pool.query(`UPDATE \`User\` SET ${updates.join(', ')} WHERE id = ?`, params);
  }

  return findUserById(id);
}

async function updateUserPassword(id, passwordHash) {
  await pool.query('UPDATE `User` SET password_hash = ?, password_changed_at = CURRENT_TIMESTAMP WHERE id = ?', [passwordHash, id]);
}

async function setResetToken(id, token, expiresAt) {
  await pool.query(
    'UPDATE `User` SET reset_token = ?, reset_token_expires = ? WHERE id = ?',
    [token, expiresAt, id]
  );
}

async function findUserByResetToken(token) {
  const [users] = await pool.query(
    'SELECT * FROM `User` WHERE reset_token = ? AND reset_token_expires > NOW()',
    [token]
  );
  return users[0];
}

async function clearResetToken(id, newPasswordHash, token) {
  const [result] = await pool.query(
    'UPDATE `User` SET password_hash = ?, password_changed_at = CURRENT_TIMESTAMP, reset_token = NULL, reset_token_expires = NULL WHERE id = ? AND reset_token = ? AND reset_token_expires > NOW()',
    [newPasswordHash, id, token]
  );
  return result.affectedRows === 1;
}

async function deleteTokensForUser(userId) {
  await pool.query('DELETE FROM `Token` WHERE fk_user_id = ?', [userId]);
}

async function getActiveTokens(email) {
  const [tokens] = await pool.query(
    'SELECT t.* FROM `User` u JOIN `Token` t ON u.id = t.fk_user_id WHERE u.email = ? AND t.expires_at > NOW()',
    [email]
  );
  return tokens;
}

async function createToken(userId, publicKey, expiresAt) {
  const [result] = await pool.query('INSERT INTO `Token` (fk_user_id, public_key, expires_at) VALUES (?, ?, ?)', [userId, publicKey, expiresAt]);
  return result.insertId;
}

async function updateTokenExpiry(tokenId, expiresAt) {
  await pool.query('UPDATE `Token` SET expires_at = ? WHERE id = ?', [expiresAt, tokenId]);
}

async function deleteToken(tokenId) {
  await pool.query('DELETE FROM `Token` WHERE id = ?', [tokenId]);
}

async function deleteTokenForUser(tokenId, userId) {
  const [result] = await pool.query('DELETE FROM `Token` WHERE id = ? AND fk_user_id = ?', [tokenId, userId]);
  return result.affectedRows === 1;
}

// Access Requests
async function createAccessRequest({ firstName, lastName, email, institution, jobTitle, additionalInfo }) {
  const [result] = await pool.query(
    'INSERT INTO AccessRequest (first_name, last_name, email, institution, job_title, additional_info, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [firstName, lastName, email, institution, jobTitle || '', additionalInfo || '', 'pending']
  );
  return result.insertId;
}

async function findPendingAccessRequestByEmail(email) {
  const [rows] = await pool.query(
    'SELECT * FROM AccessRequest WHERE email = ? AND status = "pending"',
    [email]
  );
  return rows[0];
}

async function reopenExpiredAccessRequests() {
  await pool.query(
    `UPDATE AccessRequest ar
     JOIN \`User\` u ON u.email = ar.email
     SET ar.status = 'pending'
     WHERE ar.status = 'approved'
       AND u.reset_token IS NOT NULL
       AND u.reset_token_expires < NOW()`
  );
}

async function getAllAccessRequests() {
  await reopenExpiredAccessRequests();
  const [rows] = await pool.query(
    `SELECT ar.id, ar.first_name AS firstName, ar.last_name AS lastName, ar.email,
            ar.institution, ar.job_title AS jobTitle, ar.additional_info AS additionalInformation,
            ar.status, ar.created_at AS createdAt,
            (u.reset_token IS NOT NULL AND u.reset_token_expires < NOW()) AS linkExpired
     FROM AccessRequest ar
     LEFT JOIN \`User\` u ON u.email = ar.email
     ORDER BY ar.created_at DESC`
  );
  return rows.map((r) => ({
    ...r,
    funktion: r.jobTitle,
    linkExpired: Boolean(r.linkExpired),
  }));
}

async function getAccessRequestById(id) {
  await reopenExpiredAccessRequests();
  const [rows] = await pool.query('SELECT * FROM AccessRequest WHERE id = ?', [id]);
  if (!rows[0]) return null;
  const req = rows[0];
  req.jobTitle = req.job_title;
  req.funktion = req.job_title;
  return req;
}

async function updateAccessRequestStatus(id, status) {
  await pool.query('UPDATE AccessRequest SET status = ? WHERE id = ?', [status, id]);
}

module.exports = {
  transaction, serialized,
  findUserByEmail,
  findUserById,
  createUser,
  getAllUsers,
  updateUser,
  updateUserPassword,
  setResetToken,
  findUserByResetToken,
  clearResetToken,
  deleteTokensForUser,
  getActiveTokens,
  createToken,
  updateTokenExpiry,
  deleteToken,
  deleteTokenForUser,
  createAccessRequest,
  findPendingAccessRequestByEmail,
  getAllAccessRequests,
  getAccessRequestById,
  updateAccessRequestStatus,
};
