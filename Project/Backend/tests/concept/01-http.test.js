// 6.1 HTTP, Routing und gemeinsame Fehlerbehandlung
const fs = require('fs');
const os = require('os');
const path = require('path');
const { mock } = require('node:test');
const { fall, start, assert, N, PASSWORT } = require('./helpers/environment');
const { server, WURZEL } = require('./helpers/process');

const H = start('http');
const { F, EMAIL, req, erwarte, abgelehnt, unveraendert, steuerung, db, eine, sitzung, resetToken } = H;
const routen = require('./helpers/routes')(F);
const sendError = require('../../src/utils/apiError');
const errorHandler = require('../../src/middlewares/errohandling.middeleware');

function antwort(headersSent = false) {
  return {
    headersSent, aufrufe: 0, statusCode: null, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.aufrufe += 1; this.body = b; return this; },
  };
}

// Die acht Auth-Routen mit frischen Daten; liefert die zu vergleichende Fachantwort.
const AUTH = {
  login: async (p) => { const r = await req('POST', `${p}/login`, { email: EMAIL.U1, password: PASSWORT }, null); return [erwarte(r, 200).user.id]; },
  register: async (p) => { const r = await req('POST', `${p}/register`, { email: 'neu@example.com', password: PASSWORT }, null); return [erwarte(r, 201).message]; },
  verify: async (p) => { const s = await sitzung('U1'); return [erwarte(await req('POST', `${p}/verify`, s, null), 200)]; },
  refresh: async (p) => { const s = await sitzung('U1'); return [erwarte(await req('POST', `${p}/refresh`, s, null), 200)]; },
  logout: async (p) => { const s = await sitzung('U1'); return [erwarte(await req('POST', `${p}/logout`, s, null), 200)]; },
  'set-password': async (p) => { const token = await resetToken('U1'); return [erwarte(await req('POST', `${p}/set-password`, { token, password: 'Neues1234' }, null), 200)]; },
  me: async (p) => {
    erwarte(await req('GET', `${p}/me`, undefined, null), 401, 'AUTHENTICATION_REQUIRED');
    return [erwarte(await req('GET', `${p}/me`, undefined, 'U1'), 200)];
  },
  'change-password': async (p) => {
    const b = { oldPassword: PASSWORT, newPassword: 'Neues1234' };
    erwarte(await req('POST', `${p}/change-password`, b, null), 401, 'AUTHENTICATION_REQUIRED');
    return [erwarte(await req('POST', `${p}/change-password`, b, 'U1'), 200)];
  },
};

fall('HTTP-001', 'P1', 'I', 'Jede Route erreicht ihren Handler', (v) => {
  for (const name of ['login', 'register', 'verify', 'refresh', 'logout', 'set-password']) {
    v(`POST /api/auth/${name}`, () => AUTH[name]('/api/auth'));
  }
  v('POST /api/access-requests', async () => {
    erwarte(await req('POST', '/api/access-requests', { firstName: 'A', lastName: 'B', email: 'n@example.com', institution: 'I', jobTitle: 'J' }, null), 201);
  });
  for (const r of routen.geschuetzt) {
    v(routen.name(r), async () => {
      const res = await req(r[0], r[1], r[2]);
      assert.notEqual(res.body?.error?.code, 'ROUTE_NOT_FOUND');
      erwarte(res, r[3]);
    });
  }
});

fall('HTTP-002', 'P1', 'I', 'Auth-Aliase', (v) => {
  for (const [name, aufruf] of Object.entries(AUTH)) {
    for (const prefix of ['/api', '']) {
      v(`${prefix}/${name} entspricht /api/auth/${name}`, async () => {
        const alias = await aufruf(prefix);
        assert.ok(alias[0]);
        if (name === 'me') assert.equal(alias[0].user.id, F.U1);
      });
    }
  }
});

fall('HTTP-003', 'P2', 'I', 'Unbekannte Route', (v) => {
  for (const m of ['GET', 'POST']) {
    v(`${m} /api/unbekannt`, async () => { erwarte(await req(m, '/api/unbekannt', m === 'POST' ? {} : undefined), 404, 'ROUTE_NOT_FOUND'); });
  }
});

fall('HTTP-004', 'P2', 'I', 'Nicht unterstützte Methode', (v) => {
  for (const [m, p] of [['PUT', `/api/modules/${F.M1}`], ['PATCH', `/api/courses/${F.C1}`], ['DELETE', '/api/modules'], ['PATCH', `/api/feinplanung/${F.F1}`]]) {
    v(`${m} ${p.replace(/\d+/, ':id')}`, () => unveraendert(async () => { erwarte(await req(m, p, { title: 'X' }), 404, 'ROUTE_NOT_FOUND'); }));
  }
});

fall('HTTP-005', 'P1', 'I', 'Defektes JSON', (v) => {
  v('POST /api/modules mit abgeschnittenem JSON', () => unveraendert(async () => {
    erwarte(await req('POST', '/api/modules', undefined, 'A', { raw: '{"code": "X",' }), 400, 'INVALID_JSON');
    erwarte(await req('GET', '/api/modules'), 200);
  }));
  v('POST /api/auth/login mit defektem JSON', async () => {
    erwarte(await req('POST', '/api/auth/login', undefined, null, { raw: '{oops' }), 400, 'INVALID_JSON');
  });
});

fall('HTTP-006', 'P2', 'S', 'Ungültige Bodies an Schreibendpunkten', (v) => {
  const anmeldung = ['verify', 'refresh', 'logout', 'login'].map((n) => ['POST', `/api/auth/${n}`]);
  const schreibend = [
    ...anmeldung,
    ['POST', '/api/auth/register'], ['POST', '/api/auth/set-password'], ['POST', '/api/access-requests'],
    ...routen.geschuetzt.filter(([m, p, b]) => m !== 'GET' && b !== undefined && !/grobplanung\/\d+\/move/.test(p)),
  ];
  const varianten = {
    'fehlender Body': {}, null: { raw: 'null' }, Array: { raw: '[]' }, String: { raw: '"text"' }, Zahl: { raw: '5' },
    'falscher Content-Type': { raw: '{"title":"X"}', type: 'text/plain' },
  };
  for (const r of schreibend) {
    for (const [name, opt] of Object.entries(varianten)) {
      v(`${routen.name(r)} · ${name}`, () => unveraendert(async () => {
        const res = await req(r[0], r[1], undefined, 'A', opt);
        // Anmelderouten dürfen fehlende Zugangsdaten laut AUTH-002/014 mit 401 ablehnen.
        abgelehnt(res, 400, 415, ...(anmeldung.some((a) => a[1] === r[1]) ? [401] : []));
      }));
    }
  }
});

fall('HTTP-007', 'P2', 'I', 'Unerwarteter Modellfehler', (v) => {
  v('GET /api/admin/users/:id mit DB-Fehler', async () => {
    steuerung.fehler(/first_name AS firstName, last_name AS lastName, email/);
    const res = await req('GET', `/api/admin/users/${F.U1}`);
    erwarte(res, 500, 'INTERNAL_ERROR');
    assert.doesNotMatch(res.text, /GEHEIM|SELECT|\.js:/);
    steuerung.aus();
    erwarte(await req('GET', `/api/admin/users/${F.U1}`), 200);
  });
});

fall('HTTP-008', 'P2', 'I', 'Fehlerformat von sendError', (v) => {
  v('mit Code und Details', () => {
    const r = antwort(); sendError(r, 400, 'X', 'm', { a: 1 });
    assert.deepEqual([r.statusCode, r.body], [400, { error: { code: 'X', message: 'm', details: { a: 1 } } }]);
  });
  v('ohne Details', () => { const r = antwort(); sendError(r, 400, 'X', 'm'); assert.deepEqual(r.body, { error: { code: 'X', message: 'm' } }); });
  for (const [s, c] of [[400, 'VALIDATION_ERROR'], [401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [409, 'CONFLICT'], [429, 'RATE_LIMITED'], [500, 'INTERNAL_ERROR'], [501, 'NOT_IMPLEMENTED'], [418, 'INTERNAL_ERROR']]) {
    v(`Standardcode für ${s}`, () => { const r = antwort(); sendError(r, s, undefined, 'm'); assert.equal(r.body.error.code, c); });
  }
});

fall('HTTP-009', 'P2', 'S', 'Einheitliches Fehlerobjekt', (v) => {
  const faelle = {
    '400 Validierung': [() => req('POST', '/api/modules', {}), 400],
    '401 ohne Anmeldung': [() => req('GET', '/api/modules', undefined, null), 401],
    '403 als user': [() => req('GET', '/api/admin/users', undefined, 'U1'), 403],
    '404 Kurs': [() => req('GET', `/api/courses/${N}`), 404],
    '409 Modul nicht leer': [() => req('DELETE', `/api/modules/${F.M1}`), 409],
    '500 Kurse': [() => { steuerung.fehler(/FROM Course/); return req('GET', '/api/courses'); }, 500],
    '404 Kurstag lesen': [() => req('GET', `/api/courses/days/${N}`), 404],
    '404 Kurstag ändern': [() => req('PUT', `/api/courses/days/${N}`, {}), 404],
    '404 Kurstag anlegen, Kurs fehlt': [() => req('POST', `/api/courses/${N}/days`, {}), 404],
    '500 Kurstage': [() => { steuerung.fehler(/FROM Course_day/); return req('GET', `/api/courses/${F.C1}/days`); }, 500],
  };
  for (const [name, [aufruf, status]] of Object.entries(faelle)) {
    v(name, async () => {
      const b = erwarte(await aufruf(), status);
      assert.equal(typeof b.error, 'object', `error ist ${JSON.stringify(b.error)} statt {code,message}`);
      assert.equal(typeof b.error.code, 'string');
      assert.equal(typeof b.error.message, 'string');
    });
  }
});

fall('HTTP-010', 'P2', 'I', 'CORS-Preflight', (v) => {
  v('OPTIONS mit Origin', async () => {
    const r = await req('OPTIONS', '/api/modules', undefined, null, { headers: { origin: 'http://localhost:5173', 'access-control-request-headers': 'authorization' } });
    assert.equal(r.status, 204);
    assert.equal(r.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.equal(r.headers['access-control-allow-credentials'], 'true');
    for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) assert.match(r.headers['access-control-allow-methods'], new RegExp(m));
    for (const h of ['Content-Type', 'Authorization', 'x-auth-token', 'x-user-email', 'x-private-key']) assert.match(r.headers['access-control-allow-headers'], new RegExp(h));
  });
});

fall('HTTP-011', 'P2', 'I', 'CORS ohne Origin', (v) => {
  v('GET ohne Origin', async () => {
    const r = await req('GET', '/api/modules');
    assert.equal(r.headers['access-control-allow-origin'], '*');
    assert.equal(r.headers['access-control-allow-credentials'], undefined);
  });
});

fall('HTTP-012', 'P1', 'S', 'CORS fremde Origin', (v) => {
  for (const origin of ['https://boese.example', 'null']) {
    v(`Origin ${origin}`, async () => {
      const r = await req('GET', '/api/modules', undefined, 'A', { headers: { origin } });
      const freigabe = r.headers['access-control-allow-origin'] === origin && r.headers['access-control-allow-credentials'] === 'true';
      assert.equal(freigabe, false, 'fremde Origin wird mit Credentials gespiegelt');
    });
  }
});

fall('HTTP-013', 'P3', 'I', 'Statisches Frontend', (v) => {
  async function mitKopie(mitBuild, fn) {
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-spa-'));
    let s;
    try {
      fs.cpSync(path.join(WURZEL, 'src'), path.join(ordner, 'src'), { recursive: true });
      fs.symlinkSync(path.join(WURZEL, 'node_modules'), path.join(ordner, 'node_modules'), 'junction');
      if (mitBuild) {
        fs.mkdirSync(path.join(ordner, 'public'));
        fs.writeFileSync(path.join(ordner, 'public/index.html'), '<html>SPA</html>');
        fs.writeFileSync(path.join(ordner, 'public/datei.txt'), 'DATEI');
      }
      s = await server({}, ordner);
      const ruf = (m, p) => req(m, p, undefined, null, { port: s.port });
      await fn(ruf);
    } finally {
      await s?.stop();
      fs.rmSync(ordner, { recursive: true, force: true });
    }
  }
  v('mit Build', () => mitKopie(true, async (ruf) => {
    assert.equal((await ruf('GET', '/datei.txt')).text, 'DATEI');
    const spa = await ruf('GET', '/planung/seite');
    assert.equal(spa.status, 200);
    assert.match(spa.text, /SPA/);
    erwarte(await ruf('GET', '/api/unbekannt'), 404, 'ROUTE_NOT_FOUND');
    erwarte(await ruf('POST', '/planung/seite'), 404, 'ROUTE_NOT_FOUND');
  }));
  v('ohne Build', () => mitKopie(false, async (ruf) => { erwarte(await ruf('GET', '/planung/seite'), 404, 'ROUTE_NOT_FOUND'); }));
});

fall('HTTP-014', 'P2', 'I', 'Body-Grösse (Standardlimit express.json: 100 kB = 102400 Byte)', (v) => {
  const roh = (bytes) => { const huelle = JSON.stringify({ code: 'X', title: 'T', description: '' }); return huelle.replace('""}', `"${'a'.repeat(bytes - huelle.length)}"}`); };
  v('102400 Byte erreichen den Handler', async () => {
    const raw = roh(102400);
    assert.equal(Buffer.byteLength(raw), 102400);
    erwarte(await req('POST', '/api/modules', undefined, 'A', { raw }), 400, 'VALIDATION_ERROR');
  });
  v('102401 Byte ergeben 413', () => unveraendert(async () => { assert.equal((await req('POST', '/api/modules', undefined, 'A', { raw: roh(102401) })).status, 413); }));
});

fall('HTTP-015', 'P2', 'I', 'Bereits begonnene Antwort', (v) => {
  v('Fehler geht an next, kein zweites Senden', () => {
    const r = antwort(true);
    const next = mock.fn();
    const fehler = new Error('x');
    errorHandler(fehler, { method: 'GET', originalUrl: '/' }, r, next);
    assert.equal(next.mock.callCount(), 1);
    assert.equal(next.mock.calls[0].arguments[0], fehler);
    assert.equal(r.aufrufe, 0);
  });
});

fall('HTTP-016', 'P3', 'I', 'DB-Konfiguration', (v) => {
  function konfiguration(env) {
    const mysql = require('mysql2/promise');
    const datei = require.resolve('../../src/confing/database');
    const [alt, original, modul] = [{ ...process.env }, mysql.createPool, require.cache[datei]];
    let optionen;
    try {
      for (const k of ['DB_PORT', 'DB_PORT_HOST', 'DB_NAME']) delete process.env[k];
      Object.assign(process.env, env);
      mysql.createPool = (o) => { optionen = o; return {}; };
      delete require.cache[datei];
      require(datei);
    } finally {
      mysql.createPool = original;
      require.cache[datei] = modul;
      Object.assign(process.env, alt);
      if (!alt.DB_PORT_HOST) delete process.env.DB_PORT_HOST;
    }
    return optionen;
  }
  v('nur DB_PORT', () => assert.equal(konfiguration({ DB_PORT: '1111' }).port, 1111));
  v('nur DB_PORT_HOST', () => assert.equal(konfiguration({ DB_PORT_HOST: '2222' }).port, 2222));
  v('beide: DB_PORT hat Vorrang', () => assert.equal(konfiguration({ DB_PORT: '1111', DB_PORT_HOST: '2222' }).port, 1111));
  v('keiner: 3307 und stundenplaner', () => { const o = konfiguration({}); assert.deepEqual([o.port, o.database], [3307, 'stundenplaner']); });
  v('DB_NAME wird übernommen', () => assert.equal(konfiguration({ DB_NAME: 'meine_db' }).database, 'meine_db'));
});
