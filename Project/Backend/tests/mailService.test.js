const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');

const MAIL_SERVICE = require.resolve('../src/services/mailService');
const SMTP_VARS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_TLS_SERVERNAME', 'MAIL_FROM', 'APP_URL'];

function ladeMailService(t, env = {}, { sendFehler = null } = {}) {
  const gespeichert = Object.fromEntries(SMTP_VARS.map((k) => [k, process.env[k]]));
  for (const k of SMTP_VARS) delete process.env[k];
  Object.assign(process.env, env);
  t.after(() => {
    for (const k of SMTP_VARS) {
      if (gespeichert[k] === undefined) delete process.env[k];
      else process.env[k] = gespeichert[k];
    }
  });

  const mails = [];
  let optionen = null;
  const original = nodemailer.createTransport;
  nodemailer.createTransport = (opts) => {
    optionen = opts;
    return {
      verify: async () => true,
      sendMail: async (mail) => {
        if (sendFehler) throw sendFehler;
        mails.push(mail);
        return { accepted: [mail.to] };
      },
    };
  };

  const warn = console.warn;
  const log = console.log;
  console.warn = () => { };
  console.log = () => { };
  try {
    delete require.cache[MAIL_SERVICE];
    const service = require(MAIL_SERVICE);
    return { service, optionen, mails };
  } finally {
    nodemailer.createTransport = original;
    console.warn = warn;
    console.log = log;
  }
}

const PLESK = {
  SMTP_HOST: 'mail.cadence.example.ch',
  SMTP_PORT: '587',
  SMTP_USER: 'noreply@cadence.example.ch',
  SMTP_PASS: 'geheim',
  MAIL_FROM: 'Cadence <noreply@cadence.example.ch>',
  APP_URL: 'https://cadence.example.ch',
};

test('buildSetPasswordLink baut absolute URL aus APP_URL', (t) => {
  const { service } = ladeMailService(t, { APP_URL: 'https://cadence.example.ch/' });
  assert.equal(service.buildSetPasswordLink('abc123'), 'https://cadence.example.ch/set-password?token=abc123');
});

test('buildSetPasswordLink kodiert Sonderzeichen im Token', (t) => {
  const { service } = ladeMailService(t, { APP_URL: 'https://cadence.example.ch' });
  assert.equal(service.buildSetPasswordLink('a b&c'), 'https://cadence.example.ch/set-password?token=a%20b%26c');
});

test('Freigabe-Mail geht an die Adresse der Anfrage und enthaelt den Link', async (t) => {
  const { service, mails } = ladeMailService(t, PLESK);
  const link = await service.sendAccessApprovedMail({
    email: 'anna@example.com', firstName: 'Anna', lastName: 'Muster', token: 'tok123',
  });

  assert.equal(link, 'https://cadence.example.ch/set-password?token=tok123');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'anna@example.com');
  assert.equal(mails[0].from, PLESK.MAIL_FROM);
  assert.equal(mails[0].subject, 'Ihr Zugang zu Cadence wurde freigegeben');
  assert.ok(mails[0].text.includes(link), 'Link fehlt im Text-Teil');
  assert.ok(mails[0].html.includes(`href="${link}"`), 'Link fehlt im HTML-Teil');
  assert.ok(mails[0].text.startsWith('Guten Tag Anna Muster'));
});

test('ohne MAIL_FROM wird SMTP_USER als Absender verwendet', async (t) => {
  const { service, mails } = ladeMailService(t, { ...PLESK, MAIL_FROM: '' });
  await service.sendAccessApprovedMail({ email: 'a@example.com', token: 't' });
  assert.equal(mails[0].from, PLESK.SMTP_USER);
});

test('HTML in Namen wird maskiert', async (t) => {
  const { service, mails } = ladeMailService(t, PLESK);
  await service.sendAccessApprovedMail({ email: 'a@example.com', firstName: '<script>', token: 't' });
  assert.ok(!mails[0].html.includes('<script>'));
  assert.ok(mails[0].html.includes('&lt;script&gt;'));
});

test('Fehler beim Versand wird an den Aufrufer weitergegeben', async (t) => {
  const { service } = ladeMailService(t, PLESK, { sendFehler: new Error('SMTP weg') });
  await assert.rejects(service.sendAccessApprovedMail({ email: 'a@example.com', token: 't' }), /SMTP weg/);
});

test('Transport: Port 587 mit STARTTLS und Postfach-Login', (t) => {
  const { optionen } = ladeMailService(t, PLESK);
  assert.equal(optionen.host, PLESK.SMTP_HOST);
  assert.equal(optionen.port, 587);
  assert.equal(optionen.secure, false);
  assert.deepEqual(optionen.auth, { user: PLESK.SMTP_USER, pass: PLESK.SMTP_PASS });
  assert.equal(optionen.tls, undefined);
});

test('Transport: Port 465 verwendet SSL', (t) => {
  const { optionen } = ladeMailService(t, { ...PLESK, SMTP_PORT: '465' });
  assert.equal(optionen.secure, true);
});

test('Transport: ohne SMTP_USER kein Login (lokaler Testserver)', (t) => {
  const { optionen } = ladeMailService(t, { SMTP_HOST: 'mailpit', SMTP_PORT: '1025' });
  assert.equal(optionen.auth, undefined);
});

test('Transport: SMTP_TLS_SERVERNAME prueft Zertifikat gegen diesen Namen', (t) => {
  const { optionen } = ladeMailService(t, { ...PLESK, SMTP_TLS_SERVERNAME: 'bbzwinf.ch' });
  assert.deepEqual(optionen.tls, { servername: 'bbzwinf.ch' });
  assert.equal(optionen.tls.rejectUnauthorized, undefined, 'Zertifikatspruefung darf nicht abgeschaltet werden');
});
