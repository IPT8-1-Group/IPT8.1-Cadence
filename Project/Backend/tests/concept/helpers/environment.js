// Gemeinsames Testgerüst: eigene Datenbank je Testdatei, HTTP-Client,
// Fixtures aus Kapitel 4, Fehlerinjektion, Barrieren und steuerbare DB-Zeit.
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const { schemaAnlegen } = require('./schema');

const DB = {
  host: process.env.TEST_DB_HOST || '127.0.0.1',
  port: Number(process.env.TEST_DB_PORT || 3399),
  user: process.env.TEST_DB_USER || 'root',
  password: process.env.TEST_DB_PASSWORD ?? 'test',
};
const N = 999999; // garantiert nicht vorhanden: Fixtures werden vor jedem Test neu gesetzt
const PASSWORT = 'Test1234!';
const GEHEIMNIS = 'nur-fuer-tests-0123456789abcdef0123456789';
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

function umgebungSetzen(dbName) {
  Object.assign(process.env, {
    TZ: 'UTC',
    DB_HOST: DB.host,
    DB_PORT: String(DB.port),
    DB_USER: DB.user,
    DB_PASSWORD: DB.password,
    DB_NAME: dbName,
    JWT_SECRET: GEHEIMNIS,
    LOG_LEVEL: process.env.TEST_LOG_LEVEL || 'silent',
    APP_URL: 'http://frontend.test',
  });
  delete process.env.SMTP_HOST; // in Tests wird nie eine echte E-Mail versendet
}

// ---------------------------------------------------------------- Testfälle

// fall('MOD-012', 'P2', 'I', 'Titel', (v, offen) => { v('Variante', fn); offen('Variante', 'Frage', fn); })
// Jede Variante ist ein eigener Test. offen() führt den Ist-Zustand aus und
// meldet den Fall danach als blockiert (Kennzeichen O im Testkonzept).
function fall(id, prio, art, titel, definieren) {
  describe(`${id} ${titel}`, () => {
    const name = (variante) => `${id} ${prio}/${art} · ${variante}`;
    const v = (variante, fn) => it(name(variante), { timeout: 180000 }, fn);
    const offen = (variante, frage, fn) => it(name(variante), { timeout: 180000 }, async (t) => {
      const ist = await fn(t);
      t.skip(`blockiert – offene Regel: ${frage} | Ist: ${ist}`);
    });
    definieren(v, offen);
  });
}

// -------------------------------------------------------------------- Start

function start(bereich) {
  const dbName = `cadence_test_${bereich}`;
  umgebungSetzen(dbName);

  // E-Mail-Versand abfangen, bevor die App geladen wird.
  const mails = [];
  const mailSteuerung = { fehler: null };
  const nodemailer = require('nodemailer');
  nodemailer.createTransport = () => ({
    verify: async () => true,
    sendMail: async (mail) => {
      if (mailSteuerung.fehler) throw mailSteuerung.fehler;
      mails.push(mail);
      return { accepted: [mail.to] };
    },
  });
  const warnung = console.warn;
  console.warn = () => {};
  const app = require('../../../src/app');
  console.warn = warnung;
  const pool = require('../../../src/confing/database');

  // Rate-Limits gelten je IP. Ohne x-test-ip erhält jeder Request eine eigene
  // IP, damit sich Tests nicht gegenseitig sperren.
  Object.defineProperty(app.request, 'ip', {
    configurable: true,
    get() { return this.headers['x-test-ip']; },
  });

  // Alle Abfragen laufen über diesen Haken (für Fehlerinjektion usw.).
  let abfang = null;
  const ressourcen = { geholt: 0, freigegeben: 0 };
  const protokoll = [];
  const echt = { query: pool.query.bind(pool), getConnection: pool.getConnection.bind(pool) };
  const lauf = (sql, params, weiter) => {
    protokoll.push(sql);
    return abfang ? abfang(sql, params, weiter) : weiter();
  };
  pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  pool.query = async (sql, p) => lauf(sql, p, () => echt.query(sql, p));
  pool.getConnection = () => lauf('GETCONNECTION', [], async () => {
    const c = await echt.getConnection();
    ressourcen.geholt += 1;
    const original = {};
    for (const [methode, marke] of [['query'], ['beginTransaction', 'BEGIN'], ['commit', 'COMMIT'], ['rollback', 'ROLLBACK']]) {
      original[methode] = c[methode].bind(c);
      c[methode] = async (sql, p) => lauf(marke || sql, p, () => original[methode](sql, p));
    }
    const freigeben = c.release.bind(c);
    c.release = () => { ressourcen.freigegeben += 1; freigeben(); };
    return c;
  });

  let server;
  let port;
  let verwaltung;
  before(async () => {
    try {
      verwaltung = await mysql.createConnection({ ...DB, timezone: 'Z' });
    } catch (fehler) {
      throw new Error(`Testdatenbank ${DB.host}:${DB.port} nicht erreichbar (${fehler.code}). Siehe tests/concept/README.md.`, { cause: fehler });
    }
    await schemaAnlegen(verwaltung, dbName);
    await verwaltung.query("SET time_zone = '+00:00'");
    await new Promise((ok) => { server = app.listen(0, '127.0.0.1', ok); });
    port = server.address().port;
  });
  after(async () => {
    server?.close();
    server?.closeAllConnections();
    await pool.end();
    if (verwaltung) {
      if (!process.env.TEST_DB_BEHALTEN) await verwaltung.query(`DROP DATABASE IF EXISTS ${dbName}`);
      await verwaltung.end();
    }
  });
  beforeEach(async () => {
    abfang = null;
    mails.length = 0;
    protokoll.length = 0;
    mailSteuerung.fehler = null;
    if (verwaltung) await fixtures();
  });
  afterEach(() => { abfang = null; });

  const db = async (sql, params) => (await verwaltung.query(sql, params))[0];
  const eine = async (sql, params) => (await db(sql, params))[0];

  // ------------------------------------------------------------- Fixtures
  const TABELLEN = ['DetailedPlanning', 'OutlinePlanningDay', 'OutlinePlanning', 'ModuleLearningObjective',
    'Course_day', 'Course', 'Module', 'Token', 'AccessRequest', 'User'];

  // IDs je Tabelle in eigenem Zahlenbereich, damit Verwechslungen auffallen.
  const F = {
    A: 101, U1: 102, U2: 103, U0: 104,
    M1: 11, M2: 12, M0: 10,
    C1: 21, C2: 22, C3: 23,
    D1: 31, D2: 32, D3: 33, D4: 34, D5: 35, // D1/D2 = C1, D4/D5 = C2, D3 = C3
    O1: 41, O2: 42, O3: 43,                 // O1/O2 = M1, O3 = M2
    F1: 51, F2: 52, F3: 53,                 // 15/30/45 Minuten an D1
    R1: 61, R2: 62, R3: 63,
  };
  const EMAIL = {
    A: 'admin.test@example.com', U1: 'u1@example.com', U2: 'u2@example.com', U0: 'u0@example.com',
    R1: 'r1@example.com', R2: 'r2@example.com', R3: 'r3@example.com',
  };

  async function leeren() {
    await verwaltung.query('START TRANSACTION');
    for (const tabelle of TABELLEN) await verwaltung.query(`DELETE FROM \`${tabelle}\``);
    await verwaltung.query('COMMIT');
  }

  async function fixtures() {
    const h = sha256(PASSWORT);
    const tag = (d) => Date.parse(`${d}T00:00:00Z`) / 1000;
    await verwaltung.query('START TRANSACTION');
    for (const tabelle of TABELLEN) await verwaltung.query(`DELETE FROM \`${tabelle}\``);
    await verwaltung.query('INSERT INTO `User` (id,email,password_hash,role,first_name,last_name,institution,job_title,active) VALUES ?', [[
      [F.A, EMAIL.A, h, 'admin', 'Ada', 'Admin', 'Schule A', 'Leitung', 1],
      [F.U1, EMAIL.U1, h, 'user', 'Uwe', 'Eins', 'Schule A', 'Lehrperson', 1],
      [F.U2, EMAIL.U2, h, 'user', 'Ute', 'Zwei', 'Schule B', 'Dozentin', 1],
      [F.U0, EMAIL.U0, h, 'user', 'Udo', 'Null', 'Schule A', 'Lehrperson', 0],
    ]]);
    await verwaltung.query('INSERT INTO Module (id,code,title,`desc`) VALUES ?', [[
      [F.M0, 'M000', 'Leeres Modul', 'leer'], [F.M1, 'M164', 'Datenbanken', 'DB'], [F.M2, 'M133', 'Web', 'WWW']]]);
    await verwaltung.query('INSERT INTO Course (id,title,`desc`,fk_module_id) VALUES ?', [[
      [F.C1, 'Klasse 1', 'c1', F.M1], [F.C2, 'Klasse 2', 'c2', F.M1], [F.C3, 'Klasse 3', 'c3', F.M2]]]);
    await verwaltung.query('INSERT INTO Course_day (id,date,start_time,end_time,fk_course_id) VALUES ?', [[
      [F.D1, tag('2026-11-02'), '08:15:00', '11:45:00', F.C1],
      [F.D2, tag('2026-11-09'), '08:15:00', '11:45:00', F.C1],
      [F.D3, tag('2026-11-02'), '13:15:00', '16:45:00', F.C3],
      [F.D4, tag('2026-11-03'), '08:15:00', '11:45:00', F.C2],
      [F.D5, tag('2026-11-10'), '08:15:00', '11:45:00', F.C2]]]);
    await verwaltung.query('INSERT INTO OutlinePlanning (id,title,`desc`,fk_module,day_index,position) VALUES ?', [[
      [F.O1, 'Modellierung', 'ER', F.M1, null, 0], [F.O2, 'SQL', 'DDL', F.M1, null, 1], [F.O3, 'Frontend', 'Vue', F.M2, null, 0]]]);
    await verwaltung.query('INSERT INTO DetailedPlanning (id,topic,dur_min,position,fk_course_day) VALUES ?', [[
      [F.F1, 'Einstieg', 15, 1, F.D1], [F.F2, 'Theorie', 30, 2, F.D1], [F.F3, 'Übung', 45, 3, F.D1]]]);
    await verwaltung.query('INSERT INTO AccessRequest (id,first_name,last_name,email,institution,job_title,additional_info,status,created_at) VALUES ?', [[
      [F.R1, 'Rita', 'Offen', EMAIL.R1, 'Schule R', 'Lehrerin', 'Info', 'pending', '2026-01-02 10:00:00'],
      [F.R2, 'Rolf', 'Ok', EMAIL.R2, 'Schule R', 'Lehrer', '', 'approved', '2026-01-03 10:00:00'],
      [F.R3, 'Rea', 'Nein', EMAIL.R3, 'Schule R', 'Lehrerin', '', 'rejected', '2026-01-01 10:00:00']]]);
    await verwaltung.query('COMMIT');
  }

  // ---------------------------------------------------------- HTTP-Client
  let ipZaehler = 0;
  // als: 'A' | 'U1' | ... | null (anonym). opt: { headers, raw, type, ip }
  function req(methode, pfad, body, als = 'A', opt = {}) {
    const kopf = { 'x-test-ip': opt.ip || `10.0.${(ipZaehler >> 8) & 255}.${ipZaehler++ & 255}-${ipZaehler}` };
    if (als) kopf.authorization = `Bearer ${jwt(als)}`;
    let inhalt = opt.raw;
    if (inhalt === undefined && body !== undefined) inhalt = JSON.stringify(body);
    if (inhalt !== undefined) {
      if (opt.type !== null) kopf['content-type'] = opt.type || 'application/json';
      kopf['content-length'] = Buffer.byteLength(inhalt);
    }
    Object.assign(kopf, opt.headers);
    return new Promise((ok, fehler) => {
      const r = http.request({ host: '127.0.0.1', port: opt.port || port, method: methode, path: pfad, headers: kopf }, (res) => {
        const teile = [];
        res.on('data', (t) => teile.push(t));
        res.on('end', () => {
          const text = Buffer.concat(teile).toString();
          let json;
          try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
          ok({ status: res.statusCode, headers: res.headers, text, body: json });
        });
      });
      r.on('error', fehler);
      if (inhalt !== undefined) r.write(inhalt);
      r.end();
    });
  }

  function jwt(wer, opt = {}) {
    const { secret = GEHEIMNIS, alter = 0, ...rest } = opt; // alter: vor so vielen Sekunden ausgestellt
    return require('jsonwebtoken').sign(
      { id: F[wer], email: EMAIL[wer], role: wer === 'A' ? 'admin' : 'user', iat: Math.floor(Date.now() / 1000) - alter },
      secret, { expiresIn: '1h', ...rest });
  }

  // Legt eine RSA-Sitzung direkt in der Token-Tabelle an.
  async function sitzung(wer, sekunden = 300) {
    const paar = schluesselpaar();
    const r = await db('INSERT INTO Token (fk_user_id, public_key, expires_at) VALUES (?, ?, NOW() + INTERVAL ? SECOND)',
      [F[wer], paar.publicKey, sekunden]);
    return { id: r.insertId, email: EMAIL[wer], private_key: paar.privateKey };
  }

  async function resetToken(wer, sekunden = 3600) {
    const token = crypto.randomBytes(32).toString('hex');
    await db('UPDATE `User` SET reset_token = ?, reset_token_expires = NOW() + INTERVAL ? SECOND WHERE id = ?', [token, sekunden, F[wer]]);
    return token;
  }

  // ----------------------------------------------------------- Prüfungen
  function erwarte(res, status, code) {
    assert.equal(res.status, status, `HTTP-Status: erwartet ${status}, erhalten ${res.status} ${res.text.slice(0, 200)}`);
    if (code) {
      assert.equal(res.body?.error?.code, code);
      assert.equal(typeof res.body.error.message, 'string');
    }
    if (status === 204) assert.equal(res.text, '', 'Body muss bei 204 leer sein');
    else if (res.body !== undefined) assert.match(res.headers['content-type'] || '', /application\/json/);
    return res.body;
  }
  // Kontrollierte Ablehnung: irgendein 4xx (oder die genannten Status)
  function abgelehnt(res, ...status) {
    const ok = status.length ? status.includes(res.status) : res.status >= 400 && res.status < 500;
    assert.ok(ok, `erwartet ${status.length ? status.join('/') : '4xx'}, erhalten ${res.status} ${res.text.slice(0, 200)}`);
    return res.body;
  }
  async function schnappschuss() {
    const stand = {};
    for (const tabelle of TABELLEN) stand[tabelle] = await db(`SELECT * FROM \`${tabelle}\``);
    for (const tabelle of TABELLEN) stand[tabelle].sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
    return stand;
  }
  // Führt fn aus und prüft, dass sich keine Tabelle verändert hat.
  async function unveraendert(fn) {
    const vorher = await schnappschuss();
    const ergebnis = await fn();
    assert.deepEqual(await schnappschuss(), vorher, 'Datenbank darf sich nicht verändern');
    return ergebnis;
  }

  // ------------------------------------------------- Steuerung der Abfragen
  const steuerung = {
    // Lässt die n-te Abfrage, die zum Muster passt, (und bei immer=true alle weiteren) scheitern.
    fehler(muster, { nr = 1, immer = false, code = 'ER_TEST' } = {}) {
      let zaehler = 0;
      const status = { ausgeloest: 0 };
      abfang = async (sql, p, weiter) => {
        if (muster.test(sql)) {
          zaehler += 1;
          if (zaehler === nr || (immer && zaehler > nr)) {
            status.ausgeloest += 1;
            throw Object.assign(new Error('GEHEIM injizierter DB-Fehler'), { code, sql });
          }
        }
        return weiter();
      };
      return status;
    },
    // Hält passende Abfragen an, bis n davon gleichzeitig warten (deterministisches Überlappen).
    // Serialisiert der Code die Aufrufe bereits vorher, gibt ein Notausgang nach 2 s frei.
    barriere(muster, n = 2) {
      const wartend = [];
      let offen = false;
      const status = { getroffen: 0 };
      const freigeben = () => { offen = true; wartend.splice(0).forEach((f) => f()); };
      abfang = async (sql, p, weiter) => {
        if (!offen && muster.test(sql)) {
          status.getroffen += 1;
          if (status.getroffen >= n) freigeben();
          else await new Promise((ok) => { wartend.push(ok); setTimeout(freigeben, 2000).unref(); });
        }
        return weiter();
      };
      return status;
    },
    // Führt pool.query() mit fest eingestellter Datenbankzeit aus (NOW() = sekunden).
    dbZeit(sekunden) {
      abfang = async (sql, p) => {
        const c = await echt.getConnection();
        try {
          await c.query('SET timestamp = ?', [sekunden]);
          return await c.query(sql, p);
        } finally {
          await c.query('SET timestamp = DEFAULT');
          c.release();
        }
      };
    },
    haken(fn) { abfang = fn; },
    aus() { abfang = null; },
  };

  return {
    app, pool, F, N, EMAIL, mails, mailSteuerung, ressourcen, protokoll, dbName,
    db, eine, leeren, req, jwt, sitzung, resetToken,
    erwarte, abgelehnt, schnappschuss, unveraendert, steuerung,
    port: () => port,
  };
}

let paarNr = 0;
const paare = [];
// Kleiner Vorrat echter RSA-Paare; jeder Aufruf liefert das nächste.
function schluesselpaar() {
  if (paare.length < 4) {
    paare.push(crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    }));
    return paare.at(-1);
  }
  return paare[paarNr++ % 4];
}

const zeichen = (n, z = 'x') => z.repeat(n);

module.exports = { fall, start, N, PASSWORT, GEHEIMNIS, DB, sha256, schluesselpaar, zeichen, umgebungSetzen, assert };
