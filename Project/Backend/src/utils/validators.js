function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length <= 50 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(trimmed);
}

function isValidPassword(password) {
  if (!password || typeof password !== 'string') return false;
  return (
    password.length >= 8 && Buffer.byteLength(password) <= 72 &&
    /[a-zA-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^a-zA-Z0-9]/.test(password)
  );
}

module.exports = {
  isValidEmail,
  isValidPassword,
};
