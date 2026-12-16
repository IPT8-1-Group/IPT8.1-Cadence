// 6.5 Benutzerverwaltung
const { fall, start, assert, N, PASSWORT, zeichen } = require('./helpers/environment');

const H = start('benutzer');
const { F, EMAIL, req, erwarte, abgelehnt, unveraendert, steuerung, db, eine, sitzung } = H;
const patch = (id, b, als) => req('PATCH', `/api/admin/users/${id}`, b, als);
const benutzer = (id) => eine('SELECT * FROM `User` WHERE id = ?', [id]);
const FELDER = ['active', 'createdAt', 'email', 'firstName', 'funktion', 'id', 'institution', 'jobTitle', 'lastName', 'role'];

fall('ADM-001', 'P1', 'I', 'Benutzerliste', (v) => {
  v('mehrere Benutzer', async () => {
    const b = erwarte(await req('GET', '/api/admin/users'), 200);
    assert.deepEqual(b.map((u) => u.id), [F.A, F.U1, F.U2, F.U0].sort((x, y) => x - y));
    for (const u of b) assert.deepEqual(Object.keys(u).sort(), FELDER);
  });
  // Ohne Benutzer ist keine Anmeldung möglich; die leere Liste wird daher auf Modellebene geprüft.
  v('leere Datenbank (Modellebene)', async () => {
    await H.leeren();
    assert.deepEqual(await require('../../src/models/authModel').getAllUsers(), []);
  });
});

fall('ADM-002', 'P1', 'I', 'Benutzerdetail', (v) => {
  v('U1', async () => {
    const b = erwarte(await req('GET', `/api/admin/users/${F.U1}`), 200);
    assert.deepEqual(Object.keys(b).sort(), FELDER);
    assert.deepEqual([b.id, b.jobTitle, b.funktion], [F.U1, 'Lehrperson', 'Lehrperson']);
  });
  v('N', async () => { erwarte(await req('GET', `/api/admin/users/${N}`), 404, 'USER_NOT_FOUND'); });
});

fall('ADM-003', 'P1', 'I', 'Einzelne Felder ändern', (v) => {
  for (const [feld, wert, spalte] of [['firstName', 'Vor', 'first_name'], ['lastName', 'Nach', 'last_name'], ['institution', 'Inst', 'institution'], ['jobTitle', 'Job', 'job_title'], ['role', 'admin', 'role']]) {
    v(feld, async () => {
      const vorher = await benutzer(F.U1);
      const b = erwarte(await patch(F.U1, { [feld]: wert }), 200);
      assert.equal(b[feld], wert);
      assert.deepEqual(await benutzer(F.U1), { ...vorher, [spalte]: wert });
      if (feld === 'role') erwarte(await req('GET', '/api/admin/users', undefined, 'U1'), 200);
    });
  }
});

fall('ADM-004', 'P1', 'I', 'Deaktivieren beendet Sitzungen', (v) => {
  async function deaktiviert() {
    const s = await sitzung('U1'); await sitzung('U1'); await sitzung('U2');
    erwarte(await patch(F.U1, { active: false }), 200);
    return s;
  }
  v('DB active=0, alle Tokens von U1 gelöscht', async () => {
    await deaktiviert();
    assert.equal((await benutzer(F.U1)).active, 0);
    assert.deepEqual((await db('SELECT fk_user_id u FROM Token')).map((t) => t.u), [F.U2]);
  });
  v('JWT danach 401', async () => { await deaktiviert(); erwarte(await req('GET', '/api/auth/me', undefined, 'U1'), 401, 'ACCOUNT_INACTIVE'); });
  v('RSA-Zugriff danach 401', async () => { const s = await deaktiviert(); erwarte(await req('GET', '/api/auth/me', s, null), 401); });
});

fall('ADM-005', 'P2', 'I', 'Reaktivieren', (v) => {
  v('U1 deaktivieren und wieder aktivieren', async () => {
    const s = await sitzung('U1');
    erwarte(await patch(F.U1, { active: false }), 200);
    assert.equal(erwarte(await patch(F.U1, { active: true }), 200).active, 1);
    erwarte(await req('POST', '/api/auth/verify', s, null), 401);
    erwarte(await req('POST', '/api/auth/login', { email: EMAIL.U1, password: PASSWORT }, null), 200);
  });
  v('U0 aktivieren', async () => {
    erwarte(await patch(F.U0, { active: true }), 200);
    erwarte(await req('POST', '/api/auth/login', { email: EMAIL.U0, password: PASSWORT }, null), 200);
  });
});

fall('ADM-006', 'P2', 'I', 'Sonderfälle', (v) => {
  v('N', () => unveraendert(async () => { erwarte(await patch(N, { firstName: 'X' }), 404, 'USER_NOT_FOUND'); }));
  v('leeres Objekt', () => unveraendert(async () => { erwarte(await patch(F.U1, {}), 200); }));
  const aliase = ['jobTitle', 'job_title', 'funktion', 'function'];
  for (const a of aliase) v(`Alias ${a}`, async () => { assert.equal(erwarte(await patch(F.U1, { [a]: 'T' }), 200).jobTitle, 'T'); });
  aliase.slice(0, 3).forEach((a, i) => v(`Vorrang ${a}`, async () => {
    assert.equal(erwarte(await patch(F.U1, Object.fromEntries(aliase.slice(i).map((k) => [k, k]))), 200).jobTitle, a);
  }));
});

fall('ADM-007', 'P1', 'S', 'Typprüfung', (v) => {
  const faelle = { "active 'false'": { active: 'false' }, 'active 0': { active: 0 }, 'active 1': { active: 1 }, 'active Objekt': { active: {} }, 'Rolle ungültig': { role: 'chef' } };
  for (const f of ['firstName', 'lastName', 'institution', 'jobTitle']) {
    faelle[`${f} Null`] = { [f]: null };
    faelle[`${f} Array`] = { [f]: ['x'] };
    faelle[`${f} überlang`] = { [f]: zeichen(f === 'institution' ? 151 : 101) };
  }
  for (const [n, b] of Object.entries(faelle)) v(n, () => unveraendert(async () => { abgelehnt(await patch(n.startsWith('active') ? F.U0 : F.U1, b), 400); }));
});

fall('ADM-008', 'P2', 'I', 'Nicht erlaubte Felder werden ignoriert', (v) => {
  for (const [f, w] of [['email', 'x@example.com'], ['password_hash', 'x'], ['reset_token', 'x'], ['id', 7777]]) {
    v(f, async () => {
      const vorher = await benutzer(F.U1);
      erwarte(await patch(F.U1, { [f]: w, firstName: 'Neu' }), 200);
      assert.deepEqual(await benutzer(F.U1), { ...vorher, first_name: 'Neu' });
    });
  }
});

fall('ADM-009', 'P1', 'O', 'Schutz des Admins', (v, offen) => {
  // Seit Konzeptversion 1.0 im Code entschieden: Selbstdeaktivierung ist gesperrt.
  v('sich selbst deaktivieren: 400 ohne Sitzungswiderruf', async () => {
    await sitzung('A');
    await unveraendert(async () => { erwarte(await patch(F.A, { active: false }), 400, 'SELF_DEACTIVATION_FORBIDDEN'); });
  });
  offen('letzten Admin zu user machen', 'Muss mindestens ein aktiver Admin bleiben?', async () => {
    const r = await patch(F.A, { role: 'user' });
    return `HTTP ${r.status}, verbleibende Admins: ${(await eine('SELECT COUNT(*) n FROM `User` WHERE role="admin" AND active=1')).n}`;
  });
});

fall('ADM-010', 'P1', 'S', 'Deaktivierung bei DB-Fehler', (v) => {
  v('Benutzerupdate scheitert nach Tokenlöschung', async () => {
    await sitzung('U1');
    await unveraendert(async () => { steuerung.fehler(/UPDATE `User` SET/); erwarte(await patch(F.U1, { active: false }), 500); steuerung.aus(); });
  });
});

fall('ADM-011', 'P2', 'I', 'DB-Fehler', (v) => {
  const faelle = {
    Liste: [() => req('GET', '/api/admin/users'), /ORDER BY id ASC/, 'USERS_LOAD_FAILED'],
    Detail: [() => req('GET', `/api/admin/users/${F.U1}`), /SELECT id, first_name/, 'INTERNAL_ERROR'],
    Update: [() => patch(F.U1, { firstName: 'X' }), /UPDATE `User`/, 'INTERNAL_ERROR'],
  };
  for (const [n, [ruf, m, code]] of Object.entries(faelle)) v(n, async () => { steuerung.fehler(m); const r = await ruf(); erwarte(r, 500, code); assert.doesNotMatch(r.text, /GEHEIM|SELECT|UPDATE/); });
});
