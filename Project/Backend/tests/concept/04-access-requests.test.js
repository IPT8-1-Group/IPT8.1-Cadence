// 6.4 Zugangsanfragen und Freigabe
const { fall, start, assert, N, PASSWORT, zeichen } = require('./helpers/environment');

const H = start('zugangsanfragen');
const { F, EMAIL, req, erwarte, abgelehnt, unveraendert, steuerung, db, eine, mails, mailSteuerung } = H;

const GUELTIG = { firstName: 'Nina', lastName: 'Neu', email: 'nina@example.com', institution: 'Schule N', jobTitle: 'Lehrerin' };
const stellen = (b = {}, opt) => req('POST', '/api/access-requests', { ...GUELTIG, ...b }, null, opt);
const genehmigen = (id) => req('POST', `/api/admin/access-requests/${id}/approve`);
const ablehnen = (id) => req('POST', `/api/admin/access-requests/${id}/reject`);
const anfrage = (id) => eine('SELECT * FROM AccessRequest WHERE id = ?', [id]);
const konten = (email) => db('SELECT * FROM `User` WHERE email = ?', [email]);

fall('REQ-001', 'P1', 'I', 'Anfrage einreichen', (v) => {
  v('alle Felder, Strings werden getrimmt', async () => {
    const b = erwarte(await stellen({ firstName: ' Nina ', institution: ' Schule N ', jobTitle: ' Lehrerin ', additionalInformation: ' Hallo ' }), 201);
    const a = await anfrage(b.id);
    assert.deepEqual([a.first_name, a.last_name, a.email, a.institution, a.job_title, a.additional_info, a.status],
      ['Nina', 'Neu', GUELTIG.email, 'Schule N', 'Lehrerin', 'Hallo', 'pending']);
    assert.equal((await konten(GUELTIG.email)).length, 0);
  });
});

fall('REQ-002', 'P2', 'I', 'Pflichtfelder', (v) => {
  for (const feld of ['firstName', 'lastName', 'email', 'institution', 'jobTitle']) {
    for (const [n, w] of Object.entries({ fehlt: undefined, leer: '', Leerzeichen: '   ', 'falscher Typ': 42 })) {
      v(`${feld} · ${n}`, () => unveraendert(async () => { erwarte(await stellen({ [feld]: w }), 400, 'REQUIRED_FIELDS_MISSING'); }));
    }
  }
});

fall('REQ-003', 'P2', 'I', 'E-Mail-Prüfungen', (v) => {
  v('ungültige E-Mail', () => unveraendert(async () => { erwarte(await stellen({ email: 'keine-mail' }), 400, 'INVALID_EMAIL'); }));
  v('bestehendes Konto', () => unveraendert(async () => { erwarte(await stellen({ email: EMAIL.U1 }), 409, 'EMAIL_ALREADY_REGISTERED'); }));
  v('bestehende offene Anfrage', () => unveraendert(async () => { erwarte(await stellen({ email: EMAIL.R1 }), 409, 'REQUEST_ALREADY_PENDING'); }));
});

fall('REQ-004', 'P2', 'I', 'Aliase und optionale Felder', (v) => {
  for (const alias of ['jobTitle', 'job_title', 'funktion', 'function']) {
    v(alias, async () => { const b = erwarte(await stellen({ jobTitle: undefined, [alias]: 'Titel' }), 201); assert.equal((await anfrage(b.id)).job_title, 'Titel'); });
  }
  for (const [n, w] of [['fehlt', undefined], ['Zahl', 7]]) v(`additionalInformation ${n}`, async () => { const b = erwarte(await stellen({ additionalInformation: w }), 201); assert.equal((await anfrage(b.id)).additional_info, ''); });
  v('neue Anfrage nach Ablehnung', async () => { erwarte(await stellen({ email: EMAIL.R3 }), 201); });
});

fall('REQ-005', 'P2', 'I', 'Rate-Limit Anfrage', (v) => {
  v('elfte Anfrage gesperrt, Loginzähler unabhängig', async () => {
    const ip = 'anfrage-1';
    for (let i = 0; i < 10; i += 1) erwarte(await stellen({ email: `n${i}@example.com` }, { ip }), 201);
    erwarte(await stellen({ email: 'n11@example.com' }, { ip }), 429, 'RATE_LIMITED');
    erwarte(await req('POST', '/api/auth/login', { email: EMAIL.U1, password: PASSWORT }, null, { ip }), 200);
  });
});

fall('REQ-006', 'P1', 'I', 'Anfragen auflisten', (v) => {
  v('mehrere Status, neueste zuerst', async () => {
    const b = erwarte(await req('GET', '/api/admin/access-requests'), 200);
    assert.deepEqual(b.map((a) => a.id), [F.R2, F.R1, F.R3]);
    assert.deepEqual(b.map((a) => a.status), ['approved', 'pending', 'rejected']);
    assert.equal(b[1].funktion, 'Lehrerin');
    assert.equal(b[1].additionalInformation, 'Info');
  });
  v('leere Liste', async () => { await db('DELETE FROM AccessRequest'); assert.deepEqual(erwarte(await req('GET', '/api/admin/access-requests'), 200), []); });
});

fall('REQ-007', 'P1', 'I', 'Anfrage genehmigen', (v) => {
  v('Konto, Status, Token und Link', async () => {
    const b = erwarte(await genehmigen(F.R1), 200);
    const k = await konten(EMAIL.R1);
    assert.equal(k.length, 1);
    assert.deepEqual([k[0].role, k[0].active, k[0].first_name, k[0].last_name, k[0].institution, k[0].job_title], ['user', 1, 'Rita', 'Offen', 'Schule R', 'Lehrerin']);
    assert.equal((await anfrage(F.R1)).status, 'approved');
    assert.equal(k[0].reset_token, b.setPasswordToken);
    assert.ok(b.setPasswordLink.endsWith(`/set-password?token=${b.setPasswordToken}`));
  });
  // Seit Konzeptversion 1.0 ergänzt: mailService verschickt den Link.
  v('Freigabe-Mail enthält denselben Link', async () => {
    const b = erwarte(await genehmigen(F.R1), 200);
    assert.equal(b.emailSent, true);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, EMAIL.R1);
    assert.ok(mails[0].text.includes(b.setPasswordLink));
  });
  v('Mailversand scheitert: Freigabe bleibt gültig', async (t) => {
    t.mock.method(console, 'error', () => {});
    mailSteuerung.fehler = new Error('SMTP weg');
    const b = erwarte(await genehmigen(F.R1), 200);
    assert.equal(b.emailSent, false);
    assert.ok(b.setPasswordToken);
    assert.equal((await anfrage(F.R1)).status, 'approved');
  });
  v('abgelaufener Link: Anfrage wird wieder offen und neu genehmigbar', async () => {
    const alt = erwarte(await genehmigen(F.R1), 200).setPasswordToken;
    await db('UPDATE `User` SET reset_token_expires = NOW() - INTERVAL 1 HOUR WHERE email = ?', [EMAIL.R1]);
    const zeile = erwarte(await req('GET', '/api/admin/access-requests'), 200).find((a) => a.id === F.R1);
    assert.deepEqual([zeile.status, zeile.linkExpired], ['pending', true]);
    const neu = erwarte(await genehmigen(F.R1), 200).setPasswordToken;
    assert.notEqual(neu, alt);
    assert.equal((await konten(EMAIL.R1)).length, 1);
  });
});

fall('REQ-008', 'P1', 'I', 'Nicht genehmigbare Anfragen', (v) => {
  v('N', () => unveraendert(async () => { erwarte(await genehmigen(N), 404, 'ACCESS_REQUEST_NOT_FOUND'); }));
  v('R2 approved', () => unveraendert(async () => { erwarte(await genehmigen(F.R2), 409, 'ACCESS_REQUEST_ALREADY_PROCESSED'); }));
  v('R3 rejected', () => unveraendert(async () => { erwarte(await genehmigen(F.R3), 409, 'ACCESS_REQUEST_ALREADY_PROCESSED'); }));
});

const kontoZuR1 = () => db('INSERT INTO `User` (email,password_hash,role) VALUES (?, "x", "user")', [EMAIL.R1]);
fall('REQ-009', 'P2', 'I', 'Konto existiert bereits', (v) => {
  v('409, Anfrage wird trotzdem approved', async () => {
    await kontoZuR1();
    erwarte(await genehmigen(F.R1), 409, 'EMAIL_ALREADY_REGISTERED');
    assert.equal((await anfrage(F.R1)).status, 'approved');
    assert.equal((await konten(EMAIL.R1)).length, 1);
  });
});

fall('REQ-010', 'P1', 'O', 'Status bei Konflikt', (v, offen) => {
  offen('Genehmigung mit bestehendem Konto', 'Darf die Anfrage trotz 409 auf approved wechseln?', async () => {
    await kontoZuR1(); await genehmigen(F.R1);
    return `Status ${(await anfrage(F.R1)).status}`;
  });
});

fall('REQ-011', 'P1', 'I', 'Anfrage ablehnen', (v) => {
  for (const [n, danach] of [['erneut ablehnen', ablehnen], ['danach genehmigen', genehmigen]]) {
    v(n, async () => {
      erwarte(await ablehnen(F.R1), 200);
      assert.equal((await anfrage(F.R1)).status, 'rejected');
      assert.equal((await konten(EMAIL.R1)).length, 0);
      await unveraendert(async () => { erwarte(await danach(F.R1), 409, 'ACCESS_REQUEST_ALREADY_PROCESSED'); });
    });
  }
});

fall('REQ-012', 'P2', 'I', 'Unbekannte Anfrage ablehnen', (v) => {
  v('N', () => unveraendert(async () => { erwarte(await ablehnen(N), 404, 'ACCESS_REQUEST_NOT_FOUND'); }));
});

fall('REQ-013', 'P1', 'S', 'Genehmigung ist atomar', (v) => {
  for (const [n, muster] of Object.entries({ Benutzeranlage: /INSERT INTO `User`/, 'Reset-Token': /SET reset_token = \?/, Statusänderung: /UPDATE AccessRequest SET status/ })) {
    v(`Fehler bei ${n}`, () => unveraendert(async () => { const s = steuerung.fehler(muster); erwarte(await genehmigen(F.R1), 500); assert.equal(s.ausgeloest, 1); steuerung.aus(); }));
  }
});

fall('REQ-014', 'P1', 'S', 'Genehmigung parallel', (v) => {
  v('zweimal approve', async () => {
    steuerung.barriere(/INSERT INTO `User`/);
    const r = await Promise.all([genehmigen(F.R1), genehmigen(F.R1)]);
    steuerung.aus();
    assert.equal((await konten(EMAIL.R1)).length, 1);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
    const ok = r.find((x) => x.status === 200);
    assert.equal((await konten(EMAIL.R1))[0].reset_token, ok.body.setPasswordToken);
  });
  v('approve gegen reject', async () => {
    steuerung.barriere(/UPDATE AccessRequest SET status/);
    const [a, b] = await Promise.all([genehmigen(F.R1), ablehnen(F.R1)]);
    steuerung.aus();
    assert.deepEqual([a.status, b.status].sort(), [200, 409], 'beide Entscheide wurden angenommen');
    assert.equal((await konten(EMAIL.R1)).length, a.status === 200 ? 1 : 0);
  });
});

fall('REQ-015', 'P1', 'S', 'Gleiche Anfrage parallel', (v) => {
  v('zwei identische E-Mails', async () => {
    steuerung.barriere(/INSERT INTO AccessRequest/);
    const r = await Promise.all([stellen(), stellen()]);
    steuerung.aus();
    assert.equal((await db('SELECT id FROM AccessRequest WHERE email = ?', [GUELTIG.email])).length, 1, 'mehrere offene Anfragen gespeichert');
    assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  });
});

fall('REQ-016', 'P2', 'I', 'DB-Fehler', (v) => {
  v('Anfrage speichern', () => unveraendert(async () => { steuerung.fehler(/INSERT INTO AccessRequest/); erwarte(await stellen(), 500, 'ACCESS_REQUEST_CREATE_FAILED'); }));
  v('Liste laden', async () => { steuerung.fehler(/FROM AccessRequest ar/); erwarte(await req('GET', '/api/admin/access-requests'), 500, 'ACCESS_REQUESTS_LOAD_FAILED'); });
});

fall('REQ-018', 'P1', 'S', 'Commitfehler duerfen keinen Erfolg melden', (v) => {
  v('Anfrage erstellen', () => unveraendert(async () => {
    steuerung.fehler(/^COMMIT$/);
    erwarte(await stellen(), 500, 'ACCESS_REQUEST_CREATE_FAILED');
  }));
  v('Genehmigung', () => unveraendert(async () => {
    steuerung.fehler(/^COMMIT$/);
    erwarte(await genehmigen(F.R1), 500);
  }));
  v('Ablehnung', () => unveraendert(async () => {
    steuerung.fehler(/^COMMIT$/);
    erwarte(await ablehnen(F.R1), 500);
  }));
});

fall('REQ-017', 'P2', 'S', 'Feldgrenzen (laut DDL) und Zusatzfelder', (v) => {
  const faelle = {
    'firstName 101': { firstName: zeichen(101) }, 'lastName 101': { lastName: zeichen(101) }, 'email 51': { email: `${zeichen(39)}@example.com` },
    'institution 151': { institution: zeichen(151) }, 'jobTitle 101': { jobTitle: zeichen(101) }, 'additionalInformation 65536 Byte': { additionalInformation: zeichen(65536) },
  };
  for (const [n, b] of Object.entries(faelle)) v(n, () => unveraendert(async () => { abgelehnt(await stellen(b), 400); }));
  v('status/role/id nicht vom Client steuerbar', async () => {
    const r = await stellen({ status: 'approved', role: 'admin', id: 7777 });
    if (r.status === 400) return;
    const b = erwarte(r, 201);
    assert.notEqual(b.id, 7777);
    assert.equal((await anfrage(b.id)).status, 'pending');
  });
});
