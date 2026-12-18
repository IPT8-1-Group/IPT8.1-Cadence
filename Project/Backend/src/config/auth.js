const JWT_SECRET = process.env.JWT_SECRET;
if (typeof JWT_SECRET !== 'string' || !JWT_SECRET.trim()) {
  throw new Error('JWT_SECRET muss gesetzt sein.');
}
module.exports = { JWT_SECRET };
