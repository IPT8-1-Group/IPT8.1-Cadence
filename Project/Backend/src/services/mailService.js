const nodemailer = require('nodemailer');

const SMTP_PORT = Number(process.env.SMTP_PORT || 587);

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_PORT === 465, // 465 = SSL, 587 = STARTTLS
  tls: process.env.SMTP_TLS_SERVERNAME
    ? { servername: process.env.SMTP_TLS_SERVERNAME }
    : undefined,
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    : undefined,
});

// Beim Start pruefen, ob die SMTP-Verbindung funktioniert (nur Log, kein Absturz)
if (process.env.SMTP_HOST) {
  transporter
    .verify()
    .then(() => console.log('SMTP-Verbindung OK'))
    .catch((err) => console.error('SMTP-Verbindung fehlgeschlagen:', err.message));
} else {
  console.warn('SMTP_HOST ist nicht gesetzt - es werden keine E-Mails versendet.');
}

function buildSetPasswordLink(token) {
  // Basis-URL immer aus der Konfiguration, nie aus dem Host-Header der Anfrage
  const base = (process.env.APP_URL || '').replace(/\/+$/, '');
  return `${base}/set-password?token=${encodeURIComponent(token)}`;
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function sendAccessApprovedMail({ email, firstName, lastName, token }) {
  const link = buildSetPasswordLink(token);
  const name = [firstName, lastName].filter(Boolean).join(' ').trim();
  const greeting = name ? `Guten Tag ${name}` : 'Guten Tag';

  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'Ihr Zugang zu Cadence wurde freigegeben',
    text:
      `${greeting}\n\n` +
      'Ihre Zugangsanfrage für Cadence wurde genehmigt.\n\n' +
      'Bitte legen Sie über den folgenden Link Ihr Passwort fest:\n' +
      `${link}\n\n` +
      'Der Link ist 24 Stunden gültig und kann nur einmal verwendet werden.\n\n' +
      'Freundliche Grüsse\nIhr Cadence-Team',
    html:
      `<p>${escapeHtml(greeting)}</p>` +
      '<p>Ihre Zugangsanfrage für Cadence wurde genehmigt.</p>' +
      `<p><a href="${escapeHtml(link)}">Passwort jetzt festlegen</a></p>` +
      '<p>Der Link ist 24 Stunden gültig und kann nur einmal verwendet werden.</p>' +
      '<p>Freundliche Grüsse<br>Ihr Cadence-Team</p>',
  });

  return link;
}

module.exports = {
  sendAccessApprovedMail,
  buildSetPasswordLink,
};
