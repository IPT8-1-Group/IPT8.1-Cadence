// 6.12 Datenintegrität, Sicherheit und Betrieb
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { mock } = require('node:test');
const mysql = require('mysql2/promise');
const jsonwebtoken = require('jsonwebtoken');
const { fall, start, assert, DB, PASSWORT, GEHEIMNIS, sha256 } = require('./helpers/environment');
const { server, skript, WURZEL } = require('./helpers/process');
const schema = require('./helpers/schema');
const { verifyPassword } = require('../../src/utils/passwords');

const H = start('system');
const { F, EMAIL, req, erwarte, abgelehnt, unveraendert, steuerung, ressourcen, db, eine, sitzung, resetToken } = H;
const routen = require('./helpers/routes')(F);

fall('SYS-001', 'P1', 'S', 'Manipulierte IDs', (v) => {
  const ziele = [
    ['GET', '/api/courses/:', F.C1], ['PUT', '/api/courses/:', F.C1, { title: 'X', desc: 'x' }], ['DELETE', '/api/courses/:', F.C1],
    ['GET', '/api/courses/:/days', F.C1], ['POST', '/api/courses/:/days', F.C1, { date: '2026-12-10' }],
    ['GET', '/api/courses/days/:', F.D1], ['PUT', '/api/courses/days/:', F.D1, { startTime: '09:00:00' }], ['DELETE', '/api/courses/days/:', F.D1],
    ['GET', '/api/grobplanung/:', F.O1], ['PUT', '/api/grobplanung/:', F.O1, { title: 'X' }], ['DELETE', '/api/grobplanung/:', F.O1],
    ['GET', '/api/feinplanung/:', F.F1], ['PUT', '/api/feinplanung/:', F.F1, { topic: 'X' }], ['DELETE', '/api/feinplanung/:', F.F1], ['POST', '/api/feinplanung/:/move', F.F1, { targetDayId: F.D2 }],
    ['GET', '/api/admin/users/:', F.U1], ['PATCH', '/api/admin/users/:', F.U1, { firstName: 'X' }],
    ['POST', '/api/admin/access-requests/:/approve', F.R1], ['POST', '/api/admin/access-requests/:/reject', F.R1],
  ];
  const werte = { abc: () => 'abc', 0: () => '0', '-1': () => '-1', Bruch: (id) => `${id}.5`, 'unsichere Zahl': () => '9007199254740993', 'ID mit Text': (id) => `${id}abc`, SQL: (id) => `${id} OR 1=1` };
  for (const [m, p, id, body] of ziele) for (const [n, w] of Object.entries(werte)) {
    v(`${m} ${p.replace(':', '{id}')} · ${n}`, () => unveraendert(async () => { abgelehnt(await req(m, p.replace(':', encodeURIComponent(w(id))), body), 400, 404); }));
  }
});

fall('SYS-002', 'P1', 'I', 'SQL-Zeichen sind nur Daten', (v) => {
  const boese = "O'Neil\"; DROP TABLE Course; -- `x` \\";
  const tabellen = async () => (await db('SHOW TABLES')).length;
  v('Modul, Kurs, Thema und Feinplanung speichern unverändert', async () => {
    const n = await tabellen();
    const m = erwarte(await req('POST', '/api/modules', { code: "'; --", title: boese, description: boese }), 201).data;
    const c = erwarte(await req('POST', '/api/courses', { title: boese, desc: boese, moduleId: m.id }), 201);
    const o = erwarte(await req('POST', '/api/grobplanung', { title: boese, desc: boese, moduleId: m.id }), 201);
    const f = erwarte(await req('POST', '/api/feinplanung', { topic: boese, desc: boese, dayId: F.D1, duration: 5 }), 201);
    assert.deepEqual([m.title, erwarte(await req('GET', `/api/courses/${c.id}`), 200).title, o.title, f.topic], [boese, boese, boese, boese]);
    assert.equal(await tabellen(), n);
  });
  v('E-Mail beim Login', () => unveraendert(async () => { erwarte(await req('POST', '/api/auth/login', { email: "' OR '1'='1' -- @x.ch", password: PASSWORT }, null), 401, 'INVALID_CREDENTIALS'); }));
  v('Modulsuche', async () => { assert.equal(erwarte(await req('GET', `/api/modules?search=${encodeURIComponent("' OR '1'='1")}`), 200).pagination.total, 0); });
  v('ID in der URL', async () => { assert.deepEqual(erwarte(await req('GET', `/api/courses/${encodeURIComponent("x' OR '1'='1")}`), 400).error.code, 'INVALID_ID'); });
  v('Sortierung nur über Whitelist', async () => { erwarte(await req('GET', '/api/modules?sortBy=m.id;DROP'), 400, 'VALIDATION_ERROR'); });
});

fall('SYS-003', 'P2', 'O', 'Suchsonderzeichen', (v, offen) => {
  const treffer = async (s) => `${erwarte(await req('GET', `/api/modules?search=${encodeURIComponent(s)}`), 200).pagination.total} von 3 Modulen gefunden`;
  for (const z of ['%', '_', '\\', 'M164 Datenbanken']) offen(`Suche nach "${z}"`, 'Literale Suche oder Wildcards, Phrase oder Einzelwörter?', () => treffer(z));
});

fall('SYS-004', 'P1', 'S', 'Keine Geheimnisse in Antworten und Logs', (v) => {
  for (const r of routen.geschuetzt) {
    v(`Antwort ${routen.name(r)}`, async () => {
      const reset = await resetToken('U2'); await sitzung('U1');
      const res = await req(r[0], r[1], r[2]);
      for (const g of [sha256(PASSWORT), PASSWORT, reset, 'PRIVATE KEY', 'PUBLIC KEY', 'password_hash', 'reset_token']) assert.ok(!res.text.includes(g), `Antwort enthält ${g.slice(0, 20)}`);
    });
  }
  v('Server-Logs', async () => {
    const s = await server({ LOG_LEVEL: 'debug' });
    try {
      const ruf = (m, p, b, als) => req(m, p, b, als, { port: s.port });
      const l = erwarte(await ruf('POST', '/api/auth/login', { email: EMAIL.U1, password: PASSWORT }, null), 200);
      await ruf('POST', '/api/auth/login', { email: EMAIL.U1, password: { geheim: 'XyGeheim1' } }, null);
      await ruf('POST', '/api/auth/register', { email: 'l@example.com', password: 'RegGeheim1', role: 'x'.repeat(50) }, null);
      const g = erwarte(await ruf('POST', `/api/admin/access-requests/${F.R1}/approve`), 200);
      for (const r of routen.geschuetzt) await ruf(r[0], r[1], r[2]);
      for (const x of [PASSWORT, 'XyGeheim1', 'RegGeheim1', sha256(PASSWORT), sha256('RegGeheim1'), g.setPasswordToken, l.token, 'PRIVATE KEY']) assert.ok(!s.ausgabe.includes(x), `Log enthält ${x.slice(0, 20)}`);
    } finally { await s.stop(); }
  });
  v('Setup-Skript gibt das Passwort nicht aus', async () => {
    await db('DELETE FROM `User`');
    const r = await skript(['src/scripts/setupAdmin.js'], { ADMIN_PASSWORD: 'SetupGeheim1' });
    assert.equal(r.code, 0);
    assert.ok(!r.ausgabe.includes('SetupGeheim1'), 'Passwort steht in der Konsolenausgabe');
  });
});

fall('SYS-005', 'P1', 'O', 'Benutzer- und Institutionstrennung', (v, offen) => {
  for (const r of routen.geschuetzt.filter((x) => /modules|courses|planung/.test(x[1]))) {
    offen(`${routen.name(r)} als U2 (Schule B)`, 'Berechtigungsmatrix festlegen', async () => `HTTP ${(await req(r[0], r[1], r[2], 'U2')).status} – jeder aktive Benutzer hat Zugriff`);
  }
});

fall('SYS-006', 'P1', 'I', 'Transaktionsressourcen', (v) => {
  const ops = {
    Layout: ['PUT', `/api/grobplanung/module/${F.M2}/layout`, { positions: [{ outlineId: F.O3, dayIndex: 1, position: 0 }] }],
    Placement: ['PUT', `/api/grobplanung/course/${F.C1}/placements`, { outlineId: F.O1, fromDayId: null, targetDayId: F.D1, orderedIds: [F.O1] }],
    Lernziele: ['PUT', `/api/modules/${F.M1}/learning-objectives`, { learningObjectives: ['A'] }],
    Modulpatch: ['PATCH', `/api/modules/${F.M1}`, { title: 'X' }],
    'Feinplanung anlegen': ['POST', '/api/feinplanung', { topic: 'X', dayId: F.D1 }],
    Reorder: ['PUT', '/api/feinplanung/reorder', { dayId: F.D1, orderedIds: [F.F3, F.F2, F.F1] }],
  };
  // Die Transaktion wird real beendet, danach meldet der Haken den Fehler.
  const stoerung = (stelle) => steuerung.haken(async (sql, p, weiter) => {
    const bruch = () => { throw Object.assign(new Error('GEHEIM'), { code: 'ER_TEST' }); };
    if (stelle === 'ROLLBACK' && /^(UPDATE|INSERT|DELETE)/.test(sql.trim())) bruch();
    if (sql === stelle) { if (stelle === 'ROLLBACK') await weiter(); bruch(); }
    return weiter();
  });
  for (const [n, r] of Object.entries(ops)) for (const stelle of ['GETCONNECTION', 'BEGIN', 'COMMIT', 'ROLLBACK']) {
    v(`${n} · Fehler bei ${stelle}`, async () => {
      await unveraendert(async () => {
        stoerung(stelle);
        for (let i = 0; i < 11; i += 1) erwarte(await req(...r), 500); // mehr Fehlversuche als Poolplätze (10)
        steuerung.aus();
        assert.equal(ressourcen.geholt, ressourcen.freigegeben);
      });
      assert.ok((await req(...r)).status < 300, 'Folgeaufruf muss funktionieren');
    });
  }
});

// Eigene Datenbank, damit Seeds und Migrationsreihenfolge geprüft werden können.
async function mitDatenbank(name, fn) {
  const c = await mysql.createConnection({ ...DB });
  try {
    await c.query(`DROP DATABASE IF EXISTS ${name}`);
    await c.query(`CREATE DATABASE ${name} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await c.query(`USE ${name}`);
    const datei = (x) => path.join(schema.schemaOrdner(), x);
    await fn({ c, datei, lade: (x) => schema.skriptAusfuehren(c, x) });
  } finally {
    await c.query(`DROP DATABASE IF EXISTS ${name}`);
    await c.end();
  }
}

fall('SYS-007', 'P1', 'O', 'Schema und Constraints (DDL liegt vor)', (v) => {
  const spalten = {
    User: ['id', 'email', 'password_hash', 'role', 'active', 'created_at', 'first_name', 'last_name', 'institution', 'job_title', 'reset_token', 'reset_token_expires'],
    Token: ['id', 'public_key', 'expires_at', 'fk_user_id'], AccessRequest: ['id', 'first_name', 'last_name', 'email', 'institution', 'job_title', 'additional_info', 'status', 'created_at'],
    Module: ['id', 'code', 'title', 'desc'], ModuleLearningObjective: ['id', 'fk_module', 'objective', 'position'], Course: ['id', 'title', 'desc', 'fk_module_id'],
    Course_day: ['id', 'date', 'start_time', 'end_time', 'fk_course_id'], OutlinePlanning: ['id', 'title', 'desc', 'fk_course', 'fk_module', 'day_index', 'position'],
    OutlinePlanningDay: ['fk_outline', 'fk_day', 'position'], DetailedPlanning: ['id', 'topic', 'desc', 'method', 'medium', 'comment', 'dur_min', 'position', 'fk_course_day', 'fk_outline_planning'],
  };
  for (const [t, s] of Object.entries(spalten)) v(`Tabelle ${t} mit allen verwendeten Spalten`, async () => {
    const da = (await db('SELECT COLUMN_NAME n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [H.dbName, t])).map((x) => x.n);
    assert.deepEqual(s.filter((x) => !da.includes(x)), []);
  });
  const fks = { 'Token.fk_user_id': 'CASCADE', 'Course.fk_module_id': 'CASCADE', 'Course_day.fk_course_id': 'CASCADE', 'ModuleLearningObjective.fk_module': 'CASCADE', 'OutlinePlanning.fk_module': 'RESTRICT', 'OutlinePlanningDay.fk_outline': 'CASCADE', 'OutlinePlanningDay.fk_day': 'CASCADE', 'DetailedPlanning.fk_course_day': 'CASCADE', 'DetailedPlanning.fk_outline_planning': 'SET NULL' };
  for (const [fk, regel] of Object.entries(fks)) v(`${fk} ON DELETE ${regel}`, async () => {
    const [t, s] = fk.split('.');
    const z = await eine('SELECT r.DELETE_RULE d FROM information_schema.REFERENTIAL_CONSTRAINTS r JOIN information_schema.KEY_COLUMN_USAGE k ON k.CONSTRAINT_SCHEMA=r.CONSTRAINT_SCHEMA AND k.CONSTRAINT_NAME=r.CONSTRAINT_NAME AND k.TABLE_NAME=r.TABLE_NAME WHERE r.CONSTRAINT_SCHEMA=? AND k.TABLE_NAME=? AND k.COLUMN_NAME=?', [H.dbName, t, s]);
    assert.equal(z?.d, regel);
  });
  for (const x of ['User.email', 'Module.code']) v(`${x} ist eindeutig`, async () => {
    const [t, s] = x.split('.');
    assert.ok(await eine('SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=? AND NON_UNIQUE=0', [H.dbName, t, s]));
  });
  v('Migration 010 übernimmt alte Themen aus den Seeds', () => mitDatenbank('cadence_test_migration', async ({ c, datei, lade }) => {
    const m = schema.migrationen();
    await lade(datei('create.sql'));
    for (const d of m.slice(0, -1)) await lade(d);
    await lade(datei('seeds/seed.sql'));
    await lade(m.at(-1));
    const [z] = await c.query('SELECT id, fk_module, fk_course, day_index FROM OutlinePlanning ORDER BY id');
    assert.deepEqual(z.map((x) => [x.id, x.fk_module, x.fk_course, x.day_index]), [[1, 1, null, 0], [2, 1, null, 1], [3, 2, null, 0], [4, 2, null, 1], [5, 3, null, 0]]);
  }));
  v('seed.sql lässt sich nach allen Migrationen laden', () => mitDatenbank('cadence_test_seed', async ({ datei, lade }) => {
    await lade(datei('create.sql'));
    for (const d of schema.migrationen()) await lade(d);
    await lade(datei('seeds/seed.sql'));
  }));
});

fall('SYS-008', 'P1', 'I', 'Persistenz über Neustart', (v) => {
  v('alle Bereiche bleiben erhalten, Rate-Limit nicht', async () => {
    let s = await server({});
    const ruf = (m, p, b, als) => req(m, p, b, als, { port: s.port });
    try {
      for (let i = 0; i < 11; i += 1) await ruf('POST', '/api/auth/login', {}, null);
      erwarte(await ruf('POST', '/api/auth/login', {}, null), 429);
      erwarte(await ruf('PUT', `/api/modules/${F.M1}/learning-objectives`, { learningObjectives: ['Z'] }), 200);
      erwarte(await ruf('PUT', `/api/grobplanung/course/${F.C1}/placements`, { outlineId: F.O1, fromDayId: null, targetDayId: F.D1, orderedIds: [F.O1] }), 200);
      const pfade = ['/api/admin/users', '/api/modules', `/api/modules/${F.M1}`, '/api/courses', `/api/courses/${F.C1}/days`, '/api/grobplanung', `/api/grobplanung/course/${F.C1}/placements`, `/api/feinplanung?dayId=${F.D1}`];
      const lies = async () => { const l = []; for (const p of pfade) l.push(erwarte(await ruf('GET', p), 200)); return l; };
      const vorher = await lies();
      await s.stop();
      s = await server({});
      assert.deepEqual(await lies(), vorher);
      erwarte(await ruf('POST', '/api/auth/login', {}, null), 401);
    } finally { await s.stop(); }
  });
});

fall('SYS-009', 'P2', 'S', 'Datenbank kurz getrennt', (v) => {
  v('500 während, 200 nach dem Unterbruch', async () => {
    const offen = new Set(); let getrennt = false;
    const proxy = net.createServer((a) => {
      if (getrennt) return a.destroy();
      const b = net.connect(DB.port, DB.host);
      for (const x of [a, b]) { offen.add(x); x.on('error', () => {}); x.on('close', () => { offen.delete(x); a.destroy(); b.destroy(); }); }
      return a.pipe(b).pipe(a);
    });
    await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
    const s = await server({ DB_HOST: '127.0.0.1', DB_PORT: String(proxy.address().port) });
    try {
      const ruf = (m, p, b) => req(m, p, b, 'A', { port: s.port });
      erwarte(await ruf('GET', '/api/modules'), 200);
      await unveraendert(async () => {
        getrennt = true; offen.forEach((x) => x.destroy());
        erwarte(await ruf('POST', '/api/modules', { code: 'X', title: 'X', description: '' }), 500, 'INTERNAL_ERROR');
        assert.equal(s.code, null, 'Serverprozess darf nicht abstürzen');
      });
      getrennt = false;
      erwarte(await ruf('POST', '/api/modules', { code: 'X', title: 'X', description: '' }), 201);
    } finally { await s.stop(); offen.forEach((x) => x.destroy()); proxy.close(); }
  });
});

fall('SYS-010', 'P3', 'O', 'Laufzeit und Last', (v, offen) => {
  offen('500 Module, 100 Feinplanungen, 40 parallele Lesezugriffe', 'Budget für Antwortzeit, Fehlerquote und Datenmenge festlegen', async () => {
    await db('INSERT INTO Module (code,title) VALUES ?', [Array.from({ length: 500 }, (_, i) => [`L${i}`, `Last ${i}`])]);
    await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ?', [Array.from({ length: 100 }, (_, i) => [`L${i}`, 1, i + 4, F.D1])]);
    const pfade = ['/api/modules?pageSize=100', `/api/modules/${F.M1}`, `/api/feinplanung?dayId=${F.D1}`, `/api/grobplanung/course/${F.C1}/placements`];
    const zeiten = await Promise.all(Array.from({ length: 40 }, async (_, i) => { const t = performance.now(); erwarte(await req('GET', pfade[i % 4]), 200); return performance.now() - t; }));
    return `0 Fehler, langsamste Antwort ${Math.round(Math.max(...zeiten))} ms auf diesem Rechner`;
  });
});

fall('SYS-011', 'P2', 'I', 'Start über server.js', (v) => {
  v('Login liefert JWT mit konfiguriertem Secret, keine Warnungen', async () => {
    const s = await server({});
    try {
      const b = erwarte(await req('POST', '/api/auth/login', { email: EMAIL.U1, password: PASSWORT }, null, { port: s.port }), 200);
      assert.equal(jsonwebtoken.verify(b.token, GEHEIMNIS).id, F.U1);
      assert.doesNotMatch(s.ausgabe, /circular dependency/);
    } finally { await s.stop(); }
  });
});

const setup = (env, vorab = []) => skript([...vorab, 'src/scripts/setupAdmin.js'], env);
const admins = () => db('SELECT * FROM `User` WHERE role = "admin"');

fall('SYS-012', 'P2', 'I', 'Admin-Setup', (v) => {
  v('ohne Admin: genau ein Konto, ENV-Werte', async () => {
    await db('DELETE FROM `User`');
    assert.equal((await setup({ ADMIN_EMAIL: 'chef@example.com', ADMIN_PASSWORD: 'ChefPass1' })).code, 0);
    const a = await admins();
    assert.deepEqual(a.map((x) => [x.email, x.active]), [['chef@example.com', 1]]);
    assert.equal(verifyPassword('ChefPass1', a[0].password_hash), true);
    erwarte(await req('POST', '/api/auth/login', { email: 'chef@example.com', password: 'ChefPass1' }, null), 200);
  });
  v('mit Admin: kein zweites Konto', () => unveraendert(async () => { assert.equal((await setup({ ADMIN_EMAIL: 'zwei@example.com' })).code, 0); }));
  v('DB-Fehler: Exit 1', async () => { assert.equal((await setup({ DB_PORT: '1' })).code, 1); });
});

fall('SYS-013', 'P2', 'S', 'Admin-Setup parallel', (v) => {
  for (const [n, mails] of Object.entries({ 'gleiche ADMIN_EMAIL': ['a@example.com', 'a@example.com'], 'verschiedene ADMIN_EMAIL': ['a@example.com', 'b@example.com'] })) v(n, async () => {
    await db('DELETE FROM `User`');
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-setup-'));
    try {
      // Beide Prozesse warten vor dem INSERT aufeinander.
      const vorab = path.join(ordner, 'barriere.js');
      fs.writeFileSync(vorab, `const fs=require('fs'),path=require('path');const pool=require(${JSON.stringify(path.join(WURZEL, 'src/config/database.js'))});const q=pool.query.bind(pool);
pool.query=async(s,p)=>{if(/^INSERT/.test(s)){fs.writeFileSync(path.join(__dirname,process.pid+'.da'),'');const t=Date.now();while(fs.readdirSync(__dirname).filter(f=>f.endsWith('.da')).length<2&&Date.now()-t<5000)await new Promise(r=>setTimeout(r,10));}return q(s,p);};`);
      await Promise.all(mails.map((m) => setup({ ADMIN_EMAIL: m, ADMIN_PASSWORD: 'SetupTest123!' }, ['-r', vorab])));
      assert.equal((await admins()).length, 1);
    } finally { fs.rmSync(ordner, { recursive: true, force: true }); }
  });
});

fall('SYS-014', 'P2', 'O', 'Proxy und Rate-Limit', (v, offen) => {
  offen('wechselndes X-Forwarded-For', 'trust proxy für das Deployment festlegen', async () => {
    const s = await server({});
    try {
      let letzter;
      for (let i = 0; i < 11; i += 1) letzter = await req('POST', '/api/auth/login', {}, null, { port: s.port, headers: { 'x-forwarded-for': `9.9.9.${i}` } });
      erwarte(letzter, 429, 'RATE_LIMITED');
      return 'Header umgeht das Limit nicht; hinter einem Proxy teilen sich dafür alle Benutzer einen Zähler';
    } finally { await s.stop(); }
  });
});

fall('SYS-015', 'P2', 'S', 'Speicher des Rate-Limiters', (v) => {
  v('1000 IPs über 10 Fenster', () => {
    const datei = require.resolve('../../src/middlewares/rateLimiter');
    const [original, modul] = [global.Map, require.cache[datei]];
    const maps = [];
    let loginLimiter;
    try {
      global.Map = class extends original { constructor(...a) { super(...a); maps.push(this); } };
      delete require.cache[datei];
      ({ loginLimiter } = require(datei));
    } finally { global.Map = original; require.cache[datei] = modul; }
    mock.timers.enable({ apis: ['Date'], now: 1_900_000_000_000 });
    try {
      for (let i = 0; i < 1000; i += 1) { if (i % 100 === 0) mock.timers.setTime(1_900_000_000_000 + (i / 100) * 120000); loginLimiter({ ip: `ip${i}` }, {}, () => {}); }
    } finally { mock.timers.reset(); }
    const groesse = maps.reduce((s, m) => s + m.size, 0);
    assert.ok(groesse > 0 && groesse <= 200, `${groesse} Einträge im Speicher, obwohl nur 100 IPs im aktuellen Fenster liegen`);
  });
});
