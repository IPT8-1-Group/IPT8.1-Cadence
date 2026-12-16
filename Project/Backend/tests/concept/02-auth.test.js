// 6.2 Authentifizierung, Rollen und Sitzungen
const { mock } = require('node:test');
const jsonwebtoken = require('jsonwebtoken');
const { fall, start, assert, PASSWORT, GEHEIMNIS, schluesselpaar } = require('./helpers/environment');
const { server, skript } = require('./helpers/process');

const H = start('auth');
const { F, EMAIL, req, jwt, erwarte, abgelehnt, unveraendert, steuerung, db, eine, sitzung } = H;
const routen = require('./helpers/routes')(F);

const login = (email, password, opt) => req('POST', '/api/auth/login', { email, password }, null, opt);
const tokenAnzahl = async () => (await eine('SELECT COUNT(*) n FROM Token')).n;
const mitKopf = (headers) => req('GET', '/api/auth/me', undefined, null, { headers });
const defekterKey = '-----BEGIN PRIVATE KEY-----\nkaputt\n-----END PRIVATE KEY-----\n';

fall('AUTH-001', 'P1', 'I', 'Login mit korrektem Passwort', (v) => {
  for (const wer of ['A', 'U1']) {
    v(wer, async () => {
      const res = await login(EMAIL[wer], PASSWORT);
      const b = erwarte(res, 200);
      const inhalt = jsonwebtoken.verify(b.token, GEHEIMNIS);
      assert.equal(inhalt.id, F[wer]);
      assert.match(b.private_key, /BEGIN PRIVATE KEY/);
      assert.equal(b.user.email, EMAIL[wer]);
      assert.equal(b.user.role, wer === 'A' ? 'admin' : 'user');
      assert.doesNotMatch(JSON.stringify(b.user), /hash|password/i);
      const t = await eine('SELECT * FROM Token WHERE fk_user_id = ?', [F[wer]]);
      assert.match(t.public_key, /BEGIN PUBLIC KEY/);
    });
  }
});

fall('AUTH-002', 'P1', 'I', 'Falsche Zugangsdaten', (v) => {
  const faelle = {
    'unbekannte E-Mail': ['x@example.com', PASSWORT], 'falsches Passwort': [EMAIL.U1, 'Falsch123'],
    'E-Mail fehlt': [undefined, PASSWORT], 'Passwort fehlt': [EMAIL.U1, undefined],
  };
  for (const [n, d] of Object.entries(faelle)) v(n, () => unveraendert(async () => { erwarte(await login(...d), 401, 'INVALID_CREDENTIALS'); }));
});

fall('AUTH-003', 'P1', 'I', 'Deaktiviertes Konto', (v) => {
  v('U0', () => unveraendert(async () => { erwarte(await login(EMAIL.U0, PASSWORT), 401, 'INVALID_CREDENTIALS'); }));
});

fall('AUTH-004', 'P2', 'S', 'Falsche Typen beim Login', (v) => {
  for (const [n, w] of Object.entries({ Zahl: 12345678, Objekt: { a: 1 }, Array: ['x'], Null: null })) {
    v(`Passwort als ${n}`, () => unveraendert(async () => { abgelehnt(await login(EMAIL.U1, w)); }));
    v(`E-Mail als ${n}`, () => unveraendert(async () => { abgelehnt(await login(w, PASSWORT)); }));
  }
});

fall('AUTH-005', 'P1', 'I', 'GET /me', (v) => {
  for (const [n, kopf] of Object.entries({ 'Authorization: Bearer': (t) => ({ authorization: `Bearer ${t}` }), 'x-auth-token': (t) => ({ 'x-auth-token': t }) })) {
    v(n, async () => {
      await db('UPDATE `User` SET first_name = "Aktuell" WHERE id = ?', [F.U1]);
      const { user } = erwarte(await mitKopf(kopf(jwt('U1'))), 200);
      assert.deepEqual([user.id, user.role, user.firstName, user.lastName, user.funktion], [F.U1, 'user', 'Aktuell', 'Eins', 'Lehrperson']);
      assert.equal(user.password_hash, undefined);
    });
  }
});

fall('AUTH-006', 'P1', 'I', 'Geschützte Routen ohne Zugangsdaten', (v) => {
  for (const r of routen.geschuetzt) {
    v(routen.name(r), () => unveraendert(async () => { erwarte(await req(r[0], r[1], r[2], null), 401, 'AUTHENTICATION_REQUIRED'); }));
  }
});

fall('AUTH-007', 'P1', 'I', 'Geschützte Routen mit ungültigem JWT', (v) => {
  const ungueltig = {
    manipuliert: () => { const [k, , s] = jwt('A').split('.'); return [k, Buffer.from(JSON.stringify({ id: F.A, role: 'admin', exp: 9999999999 })).toString('base64url'), s].join('.'); },
    abgelaufen: () => jwt('A', { expiresIn: -10 }),
    'noch nicht gültig': () => jwt('A', { notBefore: 600 }),
    'fremdes Secret': () => jwt('A', { secret: 'fremd' }),
    'ungültiges Format': () => 'kein.jwt',
  };
  for (const r of routen.geschuetzt) {
    for (const [n, token] of Object.entries(ungueltig)) {
      v(`${routen.name(r)} · ${n}`, () => unveraendert(async () => {
        erwarte(await req(r[0], r[1], r[2], null, { headers: { authorization: `Bearer ${token()}` } }), 401, 'TOKEN_INVALID');
      }));
    }
  }
});

fall('AUTH-008', 'P1', 'I', 'JWT eines inaktiven oder gelöschten Kontos', (v) => {
  v('U0 deaktiviert', async () => { erwarte(await req('GET', '/api/auth/me', undefined, 'U0'), 401, 'ACCOUNT_INACTIVE'); });
  v('UX nachträglich gelöscht', async () => {
    await db('DELETE FROM `User` WHERE id = ?', [F.U2]);
    erwarte(await req('GET', '/api/auth/me', undefined, 'U2'), 401, 'ACCOUNT_INACTIVE');
  });
});

fall('AUTH-009', 'P1', 'I', 'Admin-Routen', (v) => {
  for (const r of routen.admin) {
    v(`${routen.name(r)} · als U1`, () => unveraendert(async () => { erwarte(await req(r[0], r[1], r[2], 'U1'), 403, 'ADMIN_REQUIRED'); }));
    v(`${routen.name(r)} · anonym`, () => unveraendert(async () => { erwarte(await req(r[0], r[1], r[2], null), 401, 'AUTHENTICATION_REQUIRED'); }));
    v(`${routen.name(r)} · als A`, async () => { erwarte(await req(r[0], r[1], r[2], 'A'), r[3]); });
  }
});

fall('AUTH-010', 'P1', 'I', 'Rollenwechsel wirkt sofort', (v) => {
  v('admin → user', async () => {
    await db('UPDATE `User` SET role = "user" WHERE id = ?', [F.A]);
    erwarte(await req('GET', '/api/admin/users', undefined, 'A'), 403, 'ADMIN_REQUIRED');
  });
  v('user → admin', async () => {
    await db('UPDATE `User` SET role = "admin" WHERE id = ?', [F.U1]);
    erwarte(await req('GET', '/api/admin/users', undefined, 'U1'), 200);
  });
});

fall('AUTH-011', 'P2', 'I', 'Vorrang der Zugangsdaten', (v) => {
  v('gültiges JWT + ungültige Legacy-Daten', async () => {
    erwarte(await mitKopf({ authorization: `Bearer ${jwt('U1')}`, 'x-user-email': EMAIL.U2, 'x-private-key': 'x' }), 200);
  });
  v('ungültiges JWT + gültige Legacy-Daten im Body: kein Rückfall', async () => {
    const s = await sitzung('U1');
    erwarte(await req('GET', '/api/auth/me', s, null, { headers: { authorization: 'Bearer kaputt' } }), 401, 'TOKEN_INVALID');
  });
  v('Bearer (U1) vor x-auth-token (U2)', async () => {
    const { user } = erwarte(await mitKopf({ authorization: `Bearer ${jwt('U1')}`, 'x-auth-token': jwt('U2') }), 200);
    assert.equal(user.id, F.U1);
  });
  v('ungültiger Bearer vor gültigem x-auth-token', async () => {
    erwarte(await mitKopf({ authorization: 'Bearer kaputt', 'x-auth-token': jwt('U2') }), 401, 'TOKEN_INVALID');
  });
});

fall('AUTH-012', 'P1', 'I', 'Legacy-Zugang mit E-Mail und RSA-Schlüssel', (v, offen) => {
  const body = (b) => req('GET', '/api/auth/me', b, null);
  v('gültig über Body', async () => { const s = await sitzung('U1'); assert.equal(erwarte(await body(s), 200).user.id, F.U1); });
  // Zeilenumbrüche sind in HTTP-Headern verboten, ein PEM-Key besteht aber aus mehreren Zeilen.
  offen('gültig über x-user-email/x-private-key', 'Kodierung des Schlüssels im Header festlegen (z. B. Base64)', async () => {
    const s = await sitzung('U1');
    const r = await mitKopf({ 'x-user-email': s.email, 'x-private-key': s.private_key.trim().replace(/\n/g, ' ') });
    return `einzeilig übertragener Key ergibt HTTP ${r.status}; mehrzeilig ist laut HTTP nicht sendbar`;
  });
  v('fremder Key', async () => { await sitzung('U1'); const fremd = schluesselpaar(); erwarte(await body({ email: EMAIL.U2, private_key: fremd.privateKey }), 401, 'AUTHENTICATION_REQUIRED'); });
  v('kaputter Key', async () => { await sitzung('U1'); erwarte(await body({ email: EMAIL.U1, private_key: defekterKey }), 401, 'AUTHENTICATION_REQUIRED'); });
  v('fehlender Key', async () => { await sitzung('U1'); erwarte(await body({ email: EMAIL.U1 }), 401, 'AUTHENTICATION_REQUIRED'); });
  v('abgelaufene Sitzung', async () => { const s = await sitzung('U1', -5); erwarte(await body(s), 401, 'AUTHENTICATION_REQUIRED'); });
});

fall('AUTH-013', 'P1', 'S', 'Legacy-Login im echten Ladepfad (server.js)', (v) => {
  v('Login, dann /me mit E-Mail und private_key', async () => {
    const s = await server({});
    try {
      const b = erwarte(await req('POST', '/api/auth/login', { email: EMAIL.U1, password: PASSWORT }, null, { port: s.port }), 200);
      const res = await req('GET', '/api/auth/me', { email: EMAIL.U1, private_key: b.private_key }, null, { port: s.port });
      erwarte(res, 200);
      assert.doesNotMatch(s.ausgabe, /is not a function|circular dependency/);
    } finally { await s.stop(); }
  });
});

fall('AUTH-014', 'P1', 'I', 'POST verify', (v) => {
  const verify = (b) => req('POST', '/api/auth/verify', b, null);
  v('passend', async () => { assert.deepEqual(erwarte(await verify(await sitzung('U1')), 200), { message: 'Valid' }); });
  v('fremder Key', async () => { const s = await sitzung('U1'); erwarte(await verify({ ...s, email: EMAIL.U2 }), 401, 'TOKEN_INVALID'); });
  v('defekter PEM', async () => { const s = await sitzung('U1'); erwarte(await verify({ ...s, private_key: defekterKey }), 401, 'TOKEN_INVALID'); });
  v('abgelaufen', async () => { erwarte(await verify(await sitzung('U1', -5)), 401, 'TOKEN_INVALID'); });
});

fall('AUTH-015', 'P1', 'I', 'POST refresh', (v) => {
  v('kurz vor Ablauf', async () => {
    const s = await sitzung('U1', 10);
    assert.deepEqual(erwarte(await req('POST', '/api/auth/refresh', s, null), 200), { message: 'Refreshed' });
    const { rest } = await eine('SELECT TIMESTAMPDIFF(SECOND, NOW(), expires_at) rest FROM Token WHERE id = ?', [s.id]);
    assert.ok(rest >= 290 && rest <= 301, `Restlaufzeit ${rest}s`);
  });
});

fall('AUTH-016', 'P1', 'I', 'Refresh ungültiger Token', (v) => {
  const faelle = {
    abgelaufen: () => sitzung('U1', -5),
    gelöscht: async () => { const s = await sitzung('U1'); await db('DELETE FROM Token WHERE id = ?', [s.id]); return s; },
    fremd: async () => ({ ...(await sitzung('U1')), email: EMAIL.U2 }),
  };
  for (const [n, daten] of Object.entries(faelle)) {
    v(n, async () => { const s = await daten(); await unveraendert(async () => { erwarte(await req('POST', '/api/auth/refresh', s, null), 401, 'TOKEN_INVALID'); }); });
  }
});

fall('AUTH-017', 'P1', 'I', 'POST logout', (v) => {
  async function abgemeldet() {
    const s = await sitzung('U1'); const andere = await sitzung('U2');
    erwarte(await req('POST', '/api/auth/logout', s, null), 200);
    assert.deepEqual((await db('SELECT id FROM Token')).map((t) => t.id), [andere.id]);
    return s;
  }
  v('genau diese Tokenzeile gelöscht', abgemeldet);
  v('danach verify abgewiesen', async () => { erwarte(await req('POST', '/api/auth/verify', await abgemeldet(), null), 401, 'TOKEN_INVALID'); });
  v('danach refresh abgewiesen', async () => { erwarte(await req('POST', '/api/auth/refresh', await abgemeldet(), null), 401, 'TOKEN_INVALID'); });
  v('danach Legacy-Zugriff abgewiesen', async () => { erwarte(await req('GET', '/api/auth/me', await abgemeldet(), null), 401, 'AUTHENTICATION_REQUIRED'); });
});

fall('AUTH-018', 'P2', 'I', 'Logout ohne gültigen Token', (v) => {
  const faelle = {
    'bereits abgemeldet': async () => { const s = await sitzung('U1'); await db('DELETE FROM Token WHERE id = ?', [s.id]); return s; },
    fehlend: async () => ({}),
    ungültig: async () => ({ email: EMAIL.U2, private_key: defekterKey }),
  };
  for (const [n, daten] of Object.entries(faelle)) {
    v(n, async () => { await sitzung('U2'); const s = await daten(); await unveraendert(async () => { erwarte(await req('POST', '/api/auth/logout', s, null), 401, 'TOKEN_INVALID'); }); });
  }
});

fall('AUTH-019', 'P1', 'S', 'Logout beendet auch das JWT', (v) => {
  v('JWT nach Logout', async () => {
    const b = erwarte(await login(EMAIL.U1, PASSWORT), 200);
    erwarte(await req('POST', '/api/auth/logout', { email: EMAIL.U1, private_key: b.private_key }, null), 200);
    assert.equal((await mitKopf({ authorization: `Bearer ${b.token}` })).status, 401, 'JWT gilt nach Logout weiter');
  });
});

fall('AUTH-020', 'P2', 'I', 'Mehrere Sitzungen', (v) => {
  v('zweimal U1, einmal U2; eine U1-Sitzung abmelden', async () => {
    const [a, b, c] = [erwarte(await login(EMAIL.U1, PASSWORT), 200), erwarte(await login(EMAIL.U1, PASSWORT), 200), erwarte(await login(EMAIL.U2, PASSWORT), 200)];
    assert.equal(new Set([a.private_key, b.private_key, c.private_key]).size, 3);
    erwarte(await req('POST', '/api/auth/logout', { email: EMAIL.U1, private_key: a.private_key }, null), 200);
    assert.equal(await tokenAnzahl(), 2);
    erwarte(await req('POST', '/api/auth/verify', { email: EMAIL.U1, private_key: b.private_key }, null), 200);
    erwarte(await req('POST', '/api/auth/verify', { email: EMAIL.U2, private_key: c.private_key }, null), 200);
    erwarte(await req('POST', '/api/auth/verify', { email: EMAIL.U1, private_key: a.private_key }, null), 401);
  });
});

fall('AUTH-021', 'P1', 'I', 'Token-Zeitgrenzen', (v) => {
  const ablauf = Date.parse('2030-01-01T12:00:00Z') / 1000;
  for (const [n, d, gueltig] of [['1 Sekunde vor Ablauf', -1, true], ['exakt bei Ablauf', 0, false], ['1 Sekunde nach Ablauf', 1, false]]) {
    v(`DB-Token ${n}`, async () => {
      const s = await sitzung('U1');
      await db('UPDATE Token SET expires_at = FROM_UNIXTIME(?) WHERE id = ?', [ablauf, s.id]);
      steuerung.dbZeit(ablauf + d);
      erwarte(await req('POST', '/api/auth/verify', s, null), gueltig ? 200 : 401);
    });
    v(`JWT ${n} (8 Stunden)`, async () => {
      const t0 = Math.floor(Date.now() / 1000) * 1000;
      const b = erwarte(await login(EMAIL.U1, PASSWORT), 200);
      const { iat, exp } = jsonwebtoken.decode(b.token);
      assert.equal(exp - iat, 8 * 3600);
      assert.ok(iat * 1000 >= t0);
      mock.timers.enable({ apis: ['Date'], now: (exp + d) * 1000 });
      try { erwarte(await mitKopf({ authorization: `Bearer ${b.token}` }), gueltig ? 200 : 401); } finally { mock.timers.reset(); }
    });
  }
});

fall('AUTH-022', 'P2', 'I', 'Rate-Limit Login', (v) => {
  v('10 Aufrufe über alle Aliase, der elfte wird gesperrt', async () => {
    const aliase = ['/api/auth/login', '/api/login', '/login'];
    const ip = 'limit-1';
    for (let i = 0; i < 10; i += 1) erwarte(await req('POST', aliase[i % 3], {}, null, { ip }), 401, 'INVALID_CREDENTIALS');
    for (const p of aliase) erwarte(await req('POST', p, {}, null, { ip }), 429, 'RATE_LIMITED');
  });
});

fall('AUTH-023', 'P2', 'I', 'Rate-Limit-Fenster', (v) => {
  const { loginLimiter } = require('../../src/middlewares/rateLimiter');
  function zaehle(ip) {
    let status = 200;
    loginLimiter({ ip }, { status(s) { status = s; return this; }, json() {} }, () => {});
    return status;
  }
  const jetzt = 1_900_000_000_000;
  const beiUhr = (fn) => { mock.timers.enable({ apis: ['Date'], now: jetzt }); try { return fn((ms) => mock.timers.setTime(jetzt + ms)); } finally { mock.timers.reset(); } };
  v('zweite IP ist unabhängig', () => beiUhr(() => {
    for (let i = 0; i < 11; i += 1) zaehle('a1');
    assert.equal(zaehle('a1'), 429);
    assert.equal(zaehle('a2'), 200);
  }));
  v('exakt nach 60 s noch gesperrt', () => beiUhr((uhr) => {
    for (let i = 0; i < 11; i += 1) zaehle('b1');
    uhr(60000);
    assert.equal(zaehle('b1'), 429);
  }));
  v('nach 60 s + 1 ms wieder frei', () => beiUhr((uhr) => {
    for (let i = 0; i < 11; i += 1) zaehle('c1');
    uhr(60001);
    assert.equal(zaehle('c1'), 200);
  }));
});

fall('AUTH-024', 'P1', 'S', 'JWT-Konfiguration', (v) => {
  v('fremdes Secret wird abgewiesen', async () => { erwarte(await mitKopf({ authorization: `Bearer ${jwt('A', { secret: 'fremd' })}` }), 401, 'TOKEN_INVALID'); });
  v('Start ohne JWT_SECRET wird abgelehnt', async () => {
    const r = await skript(['-e', "require('./src/app'); process.exit(0)"], { JWT_SECRET: undefined });
    assert.notEqual(r.code, 0, 'App startet ohne JWT_SECRET mit fest eingebautem Schlüssel');
  });
  v('bekannter Fallback-Schlüssel gewährt keinen Zugriff', async () => {
    const s = await server({ JWT_SECRET: undefined }).catch(() => null);
    if (!s) return; // Startverweigerung erfüllt das Soll ebenfalls
    try {
      const token = jwt('A', { secret: 'cadence_secret_key_2026' });
      const r = await req('GET', '/api/admin/users', undefined, null, { port: s.port, headers: { authorization: `Bearer ${token}` } });
      assert.equal(r.status, 401, 'Admin-Zugriff mit öffentlich bekanntem Schlüssel möglich');
    } finally { await s.stop(); }
  });
});

fall('AUTH-025', 'P2', 'I', 'DB-Ausfall in der Authentifizierung', (v) => {
  v('Middleware', async () => {
    steuerung.fehler(/FROM `User` WHERE id/);
    erwarte(await req('GET', '/api/modules'), 500, 'INTERNAL_ERROR');
    assert.ok(!H.protokoll.some((s) => /FROM Module/.test(s)), 'geschützter Handler darf nicht laufen');
  });
  v('Login: Benutzer lesen', async () => { steuerung.fehler(/FROM `User` WHERE email/); erwarte(await login(EMAIL.U1, PASSWORT), 500, 'INTERNAL_ERROR'); });
  v('Login: Token schreiben', async () => { steuerung.fehler(/INSERT INTO `Token`/); erwarte(await login(EMAIL.U1, PASSWORT), 500, 'INTERNAL_ERROR'); assert.equal(await tokenAnzahl(), 0); });
});
