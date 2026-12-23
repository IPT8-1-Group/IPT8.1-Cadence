const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const hashPassword = password => bcrypt.hashSync(password, 12);
function verifyPassword(password, hash) {
  if (typeof password !== 'string' || typeof hash !== 'string') return false;
  if (/^\$2[aby]\$/.test(hash)) return bcrypt.compareSync(password, hash);
  if (!/^[a-f0-9]{64}$/i.test(hash)) return false;
  const candidate = crypto.createHash('sha256').update(password).digest();
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}
module.exports = { hashPassword, verifyPassword };
