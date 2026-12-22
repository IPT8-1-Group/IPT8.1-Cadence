// 6.3 Registrierung und Passwörter
const { fall, start, assert, PASSWORT, sha256, zeichen } = require('./helpers/environment');

const H = start('passwort');
const { F, EMAIL, req, jwt, erwarte, abgelehnt, unveraendert, steuerung, db, eine, sitzung, resetToken } = H;
const authService = require('../../src/services/authService');
const { verifyPassword } = require('../../src/utils/passwords');

const NEU = 'neu@example.com';
const registrieren = (b, als = null, p = '/api/auth') => req('POST', `${p}/register`, { email: NEU, password: PASSWORT, ...b }, als);
const setzen = (token, password) => req('POST', '/api/auth/set-password', { token, password }, null);
const aendern = (oldPassword, newPassword, als = 'U1') => req('POST', '/api/auth/change-password', { oldPassword, newPassword }, als);
const loginStatus = async (email, password) => (await req('POST', '/api/auth/login', { email, password }, null)).status;
const benutzer = (email) => eine('SELECT * FROM `User` WHERE email = ?', [email]);

fall('PWD-001', 'P1', 'I', 'Registrierung', (v) => {
  v('alle Profilfelder', async () => {
    const b = erwarte(await registrieren({ firstName: 'Nora', lastName: 'Neu', institution: 'Inst', jobTitle: 'Job' }), 201);
    const u = await benutzer(NEU);
    assert.deepEqual([u.id, u.first_name, u.last_name, u.institution, u.job_title, u.role, u.active], [b.id, 'Nora', 'Neu', 'Inst', 'Job', 'user', 1]);
    assert.equal(verifyPassword(PASSWORT, u.password_hash), true);
    assert.equal(await loginStatus(NEU, PASSWORT), 200);
  });
});

fall('PWD-002', 'P1', 'S', 'Keine unbefugte Admin-Erstellung', (v) => {
  for (const als of [null, 'U1']) for (const p of ['/api/auth', '/api', '']) {
    v(`${als || 'anonym'} über ${p}/register`, async () => {
      const r = await registrieren({ role: 'admin' }, als, p);
      const u = await benutzer(NEU);
      assert.notEqual(u?.role, 'admin', 'Admin-Konto wurde ohne Berechtigung erstellt');
      abgelehnt(r, 400, 401, 403, 404);
    });
  }
});

fall('PWD-003', 'P2', 'I', 'Ungültige oder vorhandene E-Mail', (v) => {
  for (const [n, email] of Object.entries({ fehlt: undefined, leer: '', 'ohne @': 'a.example.com', 'ohne Punkt': 'a@example' })) {
    v(n, () => unveraendert(async () => { erwarte(await registrieren({ email }), 400, 'INVALID_EMAIL'); }));
  }
  v('bereits vorhanden', () => unveraendert(async () => { erwarte(await registrieren({ email: EMAIL.U1 }), 409, 'EMAIL_ALREADY_REGISTERED'); }));
});

fall('PWD-004', 'P2', 'S', 'E-Mail-Format und Normalisierung', (v) => {
  for (const email of ['a@.', 'a b@example.com']) v(`"${email}" abweisen`, () => unveraendert(async () => { abgelehnt(await registrieren({ email }), 400); }));
  v('Leerzeichen am Rand werden entfernt', async () => {
    erwarte(await registrieren({ email: `  ${NEU}  ` }), 201);
    assert.equal((await eine('SELECT email FROM `User` ORDER BY id DESC LIMIT 1')).email, NEU);
  });
  v('bestehende Adresse mit Leerzeichen ist Dublette', () => unveraendert(async () => { abgelehnt(await registrieren({ email: ` ${EMAIL.U1}` }), 409); }));
  v('bestehende Adresse in Grossbuchstaben ist Dublette', () => unveraendert(async () => { abgelehnt(await registrieren({ email: EMAIL.U1.toUpperCase() }), 409); }));
});

fall('PWD-005', 'P1', 'I', 'Passwortregel an allen Eingaben', (v) => {
  const werte = [
    ['7 Zeichen', 'abcde12', false], ['8 Zeichen', 'abcde12!', true], ['nur Buchstaben', 'abcdefghij', false], ['nur Zahlen', '1234567890', false],
    ['Buchstaben und Zahl ohne Sonderzeichen', 'abcdefgh1', false], ['fehlend', undefined, false], ['Null', null, false], ['Zahl', 12345678, false], ['Objekt', { a: 1 }, false],
  ];
  for (const [n, pw, ok] of werte) {
    v(`register · ${n}`, async () => { erwarte(await registrieren({ password: pw }), ok ? 201 : 400, ok ? undefined : 'INVALID_PASSWORD'); });
    v(`set-password · ${n}`, async () => { erwarte(await setzen(await resetToken('U1'), pw), ok ? 200 : 400, ok ? undefined : 'INVALID_PASSWORD'); });
    v(`change-password · ${n}`, async () => {
      erwarte(await aendern(PASSWORT, pw), ok ? 200 : 400, ok ? undefined : (pw == null ? 'PASSWORDS_REQUIRED' : 'INVALID_PASSWORD'));
    });
  }
});

fall('PWD-006', 'P2', 'I', 'Standardwerte und Jobtitel-Aliase', (v) => {
  v('ohne Rolle und Profil', async () => {
    erwarte(await registrieren({}), 201);
    const u = await benutzer(NEU);
    assert.deepEqual([u.role, u.first_name, u.last_name, u.institution, u.job_title], ['user', '', '', '', '']);
  });
  const reihenfolge = ['jobTitle', 'job_title', 'funktion', 'function'];
  for (const alias of reihenfolge) v(alias, async () => { erwarte(await registrieren({ [alias]: 'Titel' }), 201); assert.equal((await benutzer(NEU)).job_title, 'Titel'); });
  reihenfolge.slice(0, 3).forEach((erster, i) => v(`${erster} hat Vorrang vor ${reihenfolge.slice(i + 1).join(', ')}`, async () => {
    erwarte(await registrieren(Object.fromEntries(reihenfolge.slice(i).map((k) => [k, k]))), 201);
    assert.equal((await benutzer(NEU)).job_title, erster);
  }));
});

fall('PWD-007', 'P2', 'S', 'Ungültige Profilwerte (Grenzen laut DDL)', (v) => {
  const faelle = {
    'unbekannte Rolle': { role: 'superuser' }, 'firstName als Objekt': { firstName: { a: 1 } }, 'firstName als Array': { firstName: ['a'] },
    'firstName 101 Zeichen': { firstName: zeichen(101) }, 'lastName 101 Zeichen': { lastName: zeichen(101) },
    'institution 151 Zeichen': { institution: zeichen(151) }, 'jobTitle 101 Zeichen': { jobTitle: zeichen(101) },
    'email 51 Zeichen': { email: `${zeichen(39)}@example.com` },
  };
  for (const [n, b] of Object.entries(faelle)) v(n, () => unveraendert(async () => { abgelehnt(await registrieren(b), 400); }));
});

fall('PWD-008', 'P1', 'I', 'Passwort setzen mit gültigem Token', (v) => {
  v('T gültig', async () => {
    erwarte(await setzen(await resetToken('U1'), 'Neues1234!'), 200);
    const u = await benutzer(EMAIL.U1);
    assert.equal(verifyPassword('Neues1234!', u.password_hash), true);
    assert.deepEqual([u.reset_token, u.reset_token_expires], [null, null]);
    assert.equal(await loginStatus(EMAIL.U1, 'Neues1234!'), 200);
  });
});

fall('PWD-009', 'P1', 'I', 'Passwort setzen mit ungültigem Token', (v) => {
  v('Token fehlt', () => unveraendert(async () => { erwarte(await setzen(undefined, 'Neues1234!'), 400, 'TOKEN_REQUIRED'); }));
  v('Token unbekannt', () => unveraendert(async () => { erwarte(await setzen(zeichen(64, 'a'), 'Neues1234!'), 400, 'RESET_LINK_INVALID'); }));
  v('Token abgelaufen', async () => { const t = await resetToken('U1', -5); await unveraendert(async () => { erwarte(await setzen(t, 'Neues1234!'), 400, 'RESET_LINK_INVALID'); }); });
  v('Token bereits verwendet', async () => {
    const t = await resetToken('U1');
    erwarte(await setzen(t, 'Neues1234!'), 200);
    await unveraendert(async () => { erwarte(await setzen(t, 'Anders1234!'), 400, 'RESET_LINK_INVALID'); });
  });
});

fall('PWD-010', 'P1', 'I', 'Ungültiges Passwort verbraucht den Token nicht', (v) => {
  v('erst kurz, dann gültig', async () => {
    const t = await resetToken('U1');
    await unveraendert(async () => { erwarte(await setzen(t, 'kurz1'), 400, 'INVALID_PASSWORD'); });
    erwarte(await setzen(t, 'Neues1234!'), 200);
  });
});

fall('PWD-011', 'P1', 'I', 'Reset-Token-Erstellung', (v) => {
  v('64 Hexzeichen, 24 Stunden, zweiter ersetzt ersten', async () => {
    const [a, b] = [await authService.createPasswordResetToken(F.U1), await authService.createPasswordResetToken(F.U1)];
    for (const t of [a, b]) assert.match(t, /^[0-9a-f]{64}$/);
    assert.notEqual(a, b);
    const u = await eine('SELECT reset_token, TIMESTAMPDIFF(SECOND, NOW(), reset_token_expires) rest FROM `User` WHERE id = ?', [F.U1]);
    assert.equal(u.reset_token, b);
    assert.ok(Math.abs(u.rest - 86400) <= 5, `Restlaufzeit ${u.rest}s`);
    erwarte(await setzen(a, 'Neues1234!'), 400, 'RESET_LINK_INVALID');
    erwarte(await setzen(b, 'Neues1234!'), 200);
  });
});

fall('PWD-012', 'P1', 'I', 'Reset-Token-Zeitgrenze', (v) => {
  const ablauf = Date.parse('2030-01-01T12:00:00Z') / 1000;
  for (const [n, d, ok] of [['vor', -1, true], ['exakt bei', 0, false], ['nach', 1, false]]) {
    v(`${n} Ablauf`, async () => {
      const t = await resetToken('U1');
      await db('UPDATE `User` SET reset_token_expires = FROM_UNIXTIME(?) WHERE id = ?', [ablauf, F.U1]);
      steuerung.dbZeit(ablauf + d);
      erwarte(await setzen(t, 'Neues1234!'), ok ? 200 : 400);
    });
  }
});

fall('PWD-013', 'P1', 'S', 'Reset-Token parallel nur einmal nutzbar', (v) => {
  v('zwei gleichzeitige Aufrufe', async () => {
    const t = await resetToken('U1');
    steuerung.barriere(/reset_token = NULL/);
    const r = await Promise.all([setzen(t, 'ErstesPw1!'), setzen(t, 'ZweitesPw2!')]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 400], 'Token wurde mehrfach eingelöst');
  });
});

fall('PWD-014', 'P1', 'I', 'Passwort ändern', (v) => {
  v('U1', async () => {
    erwarte(await aendern(PASSWORT, 'Neues1234!'), 200);
    assert.equal(await loginStatus(EMAIL.U1, 'Neues1234!'), 200);
    assert.equal(await loginStatus(EMAIL.U1, PASSWORT), 401);
    assert.equal(await loginStatus(EMAIL.U2, PASSWORT), 200);
  });
});

fall('PWD-015', 'P1', 'I', 'Passwort ändern: Fehlerfälle', (v) => {
  const faelle = {
    'altes fehlt': [undefined, 'Neues1234!', 400, 'PASSWORDS_REQUIRED'], 'neues fehlt': [PASSWORT, undefined, 400, 'PASSWORDS_REQUIRED'],
    'neues ungültig': [PASSWORT, 'kurz1', 400, 'INVALID_PASSWORD'], 'altes falsch': ['Falsch123', 'Neues1234!', 401, 'INVALID_CURRENT_PASSWORD'],
  };
  for (const [n, [a, b, s, c]] of Object.entries(faelle)) v(n, () => unveraendert(async () => { erwarte(await aendern(a, b), s, c); }));
  v('Benutzer zwischenzeitlich gelöscht', async () => {
    let geloescht = false;
    steuerung.haken(async (sql, p, weiter) => {
      const r = await weiter();
      if (!geloescht && /institution, job_title AS jobTitle, created_at/.test(sql)) { geloescht = true; await db('DELETE FROM `User` WHERE id = ?', [F.U1]); }
      return r;
    });
    erwarte(await aendern(PASSWORT, 'Neues1234!'), 404, 'USER_NOT_FOUND');
  });
});

fall('PWD-016', 'P1', 'S', 'Passwortwechsel beendet alte Sitzungen', (v) => {
  const wege = {
    Änderung: () => aendern(PASSWORT, 'Neues1234!'),
    Reset: async () => setzen(await resetToken('U1'), 'Neues1234!'),
  };
  for (const [n, weg] of Object.entries(wege)) {
    v(`${n}: altes JWT`, async () => {
      const alt = jwt('U1', { alter: 60 });
      erwarte(await weg(), 200);
      assert.equal((await req('GET', '/api/auth/me', undefined, null, { headers: { authorization: `Bearer ${alt}` } })).status, 401, 'altes JWT gilt weiter');
    });
    v(`${n}: alte RSA-Sitzung`, async () => {
      const s = await sitzung('U1');
      erwarte(await weg(), 200);
      assert.equal((await req('POST', '/api/auth/verify', s, null)).status, 401, 'alte Sitzung gilt weiter');
    });
  }
});

fall('PWD-017', 'P1', 'S', 'Passwortspeicherung', (v) => {
  v('gespeicherter Hash ist kein gültiges Loginpasswort', async () => { assert.equal(await loginStatus(EMAIL.U1, sha256(PASSWORT)), 401, 'Anmeldung mit dem DB-Hash möglich'); });
  v('gespeicherter Hash ist kein gültiges altes Passwort', async () => { assert.equal((await aendern(sha256(PASSWORT), 'Neues1234!')).status, 401); });
  v('Registrierung speichert gesalzen', async () => {
    erwarte(await registrieren({}), 201); erwarte(await registrieren({ email: 'neu2@example.com' }), 201);
    assert.notEqual((await benutzer(NEU)).password_hash, (await benutzer('neu2@example.com')).password_hash, 'gleiches Passwort ergibt gleichen Hash (ungesalzenes SHA-256)');
  });
  v('Änderung speichert gesalzen', async () => {
    erwarte(await aendern(PASSWORT, 'Neues1234!'), 200);
    assert.notEqual((await benutzer(EMAIL.U1)).password_hash, sha256('Neues1234!'), 'ungesalzenes SHA-256');
  });
});

fall('PWD-018', 'P2', 'O', 'Passwort-Sonderfälle', (v, offen) => {
  const status = async (pw) => `HTTP ${(await registrieren({ password: pw })).status}`;
  offen('10 000 Zeichen', 'Obergrenze für Passwörter festlegen', () => status(`a1${zeichen(9998)}`));
  offen('nur Unicode-Buchstaben und Zahl', 'Zählen Umlaute als Buchstaben?', () => status('äöüäöüäö1'));
  offen('neues = altes Passwort', 'Wiederverwendung erlaubt?', async () => `HTTP ${(await aendern(PASSWORT, PASSWORT)).status}`);
});
