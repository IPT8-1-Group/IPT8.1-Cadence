const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const authModel = require('../models/authModel');
const { verifyKeyPair } = require('../utils/crypto');
const { JWT_SECRET } = require('../config/auth');

const { hashPassword, verifyPassword } = require('../utils/passwords');

async function registerUser({ email, password, role = 'user', firstName = '', lastName = '', institution = '', jobTitle = '', func = '' }) {
  const hash = hashPassword(password);
  const title = jobTitle || func;
  return authModel.createUser(email, hash, role, firstName, lastName, institution, title);
}

async function loginUser(email, password) {
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  email = email.trim();
  const user = await authModel.findUserByEmail(email);
  if (!user || !user.active) {
    return null;
  }

  if (!verifyPassword(password, user.password_hash)) {
    return null;
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const sessionId = await authModel.createToken(user.id, publicKey, expiresAt);

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, sid: sessionId },
    JWT_SECRET,
    { expiresIn: '8h' }
  );

  return {
    token,
    privateKey,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.first_name,
      lastName: user.last_name,
      institution: user.institution,
      jobTitle: user.job_title,
      funktion: user.job_title,
      active: !!user.active,
    },
  };
}

async function verifyToken(email, privateKey) {
  if (typeof email !== 'string' || typeof privateKey !== 'string') return null;
  const tokens = await authModel.getActiveTokens(email);
  return tokens.find((t) => verifyKeyPair(t.public_key, privateKey));
}

async function refreshToken(email, privateKey) {
  if (typeof email !== 'string' || typeof privateKey !== 'string') return false;
  const tokens = await authModel.getActiveTokens(email);
  const token = tokens.find((t) => verifyKeyPair(t.public_key, privateKey));
  if (!token) return false;

  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await authModel.updateTokenExpiry(token.id, expiresAt);
  return true;
}

async function logoutUser(email, privateKey) {
  if (typeof email !== 'string' || typeof privateKey !== 'string') return false;
  const tokens = await authModel.getActiveTokens(email);
  const token = tokens.find((t) => verifyKeyPair(t.public_key, privateKey));
  if (!token) return false;

  await authModel.deleteToken(token.id);
  return true;
}

// JWT identifies the exact server session, including after a browser reload.
async function logoutSession(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken) return false;
  let decoded;
  try {
    decoded = jwt.verify(accessToken, JWT_SECRET);
  } catch (error) {
    if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) return false;
    throw error;
  }
  if (!decoded || typeof decoded !== 'object' ||
      !Number.isSafeInteger(decoded.id) || decoded.id < 1 ||
      !Number.isSafeInteger(decoded.sid) || decoded.sid < 1) return false;

  return authModel.deleteTokenForUser(decoded.sid, decoded.id);
}

async function createPasswordResetToken(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 Stunden gueltig
  await authModel.setResetToken(userId, token, expiresAt);
  return token;
}

async function setPasswordWithToken(token, newPassword) {
  const user = await authModel.findUserByResetToken(token);
  if (!user) return false;

  const hash = hashPassword(newPassword);
  return authModel.transaction(async () => {
    const consumed = await authModel.clearResetToken(user.id, hash, token);
    if (!consumed) return false;
    await authModel.deleteTokensForUser(user.id);
    return true;
  });
}

async function changePassword(userId, oldPassword, newPassword) {
  const user = await authModel.findUserById(userId);
  if (!user) return { success: false, error: 'Benutzer nicht gefunden' };

  // Password-Hash ermitteln
  const [rows] = await require('../config/database').query('SELECT password_hash FROM `User` WHERE id = ?', [userId]);
  if (!rows.length) return { success: false, error: 'Benutzer nicht gefunden' };

  const currentHash = rows[0].password_hash;
  if (!verifyPassword(oldPassword, currentHash)) {
    return { success: false, error: 'Altes Passwort stimmt nicht' };
  }

  const newHash = hashPassword(newPassword);
  await authModel.transaction(async () => {
    await authModel.updateUserPassword(userId, newHash);
    await authModel.deleteTokensForUser(userId);
  });
  return { success: true };
}

module.exports = {
  hashPassword,
  registerUser,
  loginUser,
  verifyToken,
  refreshToken,
  logoutUser,
  logoutSession,
  createPasswordResetToken,
  setPasswordWithToken,
  changePassword,
};
