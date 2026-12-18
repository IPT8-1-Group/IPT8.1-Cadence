// 6.13 Durchgängige Backend-Abläufe
const { fall, start, assert, PASSWORT } = require('./helpers/environment');

const H = start('ablaeufe');
const { F, EMAIL, req, erwarte, steuerung, db, eine, mails } = H;
const login = (email, password) => req('POST', '/api/auth/login', { email, password }, null);
const ANFRAGE = { firstName: 'Nina', lastName: 'Neu', email: 'nina@example.com', institution: 'Schule N', jobTitle: 'Lehrerin' };
const genehmigen = (id) => req('POST', `/api/admin/access-requests/${id}/approve`);

fall('E2E-001', 'P1', 'I', 'Zugang bis Anmeldung', (v) => {
  v('Anfrage → Freigabe → Passwort → Login → me', async () => {
    const { id } = erwarte(await req('POST', '/api/access-requests', ANFRAGE, null), 201);
    assert.ok(erwarte(await req('GET', '/api/admin/access-requests'), 200).some((a) => a.id === id && a.status === 'pending'));
    const { setPasswordLink } = erwarte(await genehmigen(id), 200);
    const token = new URL(mails[0].text.match(/http\S+/)[0]).searchParams.get('token');
    assert.equal(token, new URL(setPasswordLink).searchParams.get('token'));
    erwarte(await req('POST', '/api/auth/set-password', { token, password: 'MeinPass1!' }, null), 200);
    erwarte(await req('POST', '/api/auth/set-password', { token, password: 'Nochmal12!' }, null), 400, 'RESET_LINK_INVALID');
    const b = erwarte(await login(ANFRAGE.email, 'MeinPass1!'), 200);
    const { user } = erwarte(await req('GET', '/api/auth/me', undefined, null, { headers: { authorization: `Bearer ${b.token}` } }), 200);
    assert.deepEqual([user.firstName, user.lastName, user.institution, user.jobTitle, user.funktion, user.role], ['Nina', 'Neu', 'Schule N', 'Lehrerin', 'Lehrerin', 'user']);
    assert.equal((await eine('SELECT COUNT(*) n FROM `User` WHERE email = ?', [ANFRAGE.email])).n, 1);
  });
});

// Baut Modul, zwei Klassen mit je zwei Tagen und zwei Themen über die API auf.
async function unterricht() {
  const m = erwarte(await req('POST', '/api/modules', { code: 'E2E', title: 'Modul', description: 'x' }), 201).data.id;
  erwarte(await req('PUT', `/api/modules/${m}/learning-objectives`, { learningObjectives: ['Z1', 'Z2'] }), 200);
  const k = []; const t = [];
  for (const n of [0, 1]) {
    k.push(erwarte(await req('POST', '/api/courses', { title: `K${n}`, moduleId: m }), 201).id);
    t.push([]);
    for (const d of ['2026-12-01', '2026-12-08']) t[n].push(erwarte(await req('POST', `/api/courses/${k[n]}/days`, { date: d, startTime: '08:00:00', endTime: '10:00:00' }), 201).id);
  }
  const [o1, o2] = [erwarte(await req('POST', '/api/grobplanung', { title: 'T1', moduleId: m }), 201).id, erwarte(await req('POST', '/api/grobplanung', { title: 'T2', moduleId: m }), 201).id];
  erwarte(await req('PUT', `/api/grobplanung/module/${m}/layout`, { positions: [{ outlineId: o1, dayIndex: 0, position: 0 }, { outlineId: o2, dayIndex: 1, position: 1 }] }), 200);
  return { m, k, t, o1, o2 };
}
const zuordnung = async (kurs) => erwarte(await req('GET', `/api/grobplanung/course/${kurs}/placements`), 200).map((p) => [p.outlineId, p.dayId, p.linkedCount]);
const fein = async (b) => erwarte(await req('POST', '/api/feinplanung', b), 201).id;
const tagesplan = async (tag) => erwarte(await req('GET', `/api/feinplanung?dayId=${tag}`), 200);

fall('E2E-002', 'P1', 'I', 'Unterricht planen', (v) => {
  v('Modul bis Feinplanung', async () => {
    const { m, k, t, o1, o2 } = await unterricht();
    assert.deepEqual(await zuordnung(k[0]), [[o1, t[0][0], 0], [o2, t[0][1], 0]]);
    erwarte(await req('PUT', `/api/grobplanung/course/${k[0]}/placements`, { outlineId: o1, fromDayId: t[0][0], targetDayId: t[0][1], orderedIds: [o1, o2] }), 200);
    assert.deepEqual(await zuordnung(k[0]), [[o1, t[0][1], 0], [o2, t[0][1], 0]]);
    assert.deepEqual(await zuordnung(k[1]), [[o1, t[1][0], 0], [o2, t[1][1], 0]]);
    await fein({ topic: 'A', duration: 30, dayId: t[0][1], outlineId: o1 });
    await fein({ topic: 'B', duration: 60, dayId: t[0][1], outlineId: o2 });
    assert.deepEqual((await tagesplan(t[0][1])).summary, { totalDurationMin: 90, availableDurationMin: 120, remainingMin: 30, isOverCapacity: false });
    const { data } = erwarte(await req('GET', `/api/modules/${m}`), 200);
    assert.deepEqual([data.learningObjectives, data.statistics], [['Z1', 'Z2'], { courseCount: 2, dayCount: 4, detailedEntryCount: 2 }]);
  });
});

fall('E2E-003', 'P1', 'I', 'Thema mit Unterricht verschieben', (v) => {
  v('zwei Detailzeilen wandern mit', async () => {
    const { k, t, o1, o2 } = await unterricht();
    const [a, b, c] = [await fein({ topic: 'A', duration: 10, dayId: t[0][0], outlineId: o1 }), await fein({ topic: 'B', duration: 20, dayId: t[0][0], outlineId: o1 }), await fein({ topic: 'C', duration: 5, dayId: t[0][0] })];
    const vorher = await zuordnung(k[1]);
    erwarte(await req('PUT', `/api/grobplanung/course/${k[0]}/placements`, { outlineId: o1, fromDayId: t[0][0], targetDayId: t[0][1], orderedIds: [o2, o1] }), 200);
    const [p1, p2] = [await tagesplan(t[0][0]), await tagesplan(t[0][1])];
    assert.deepEqual([p1.entries.map((e) => e.id), p1.summary.totalDurationMin], [[c], 5]);
    assert.deepEqual([p2.entries.map((e) => e.id), p2.summary.totalDurationMin], [[a, b], 30]);
    assert.deepEqual(await zuordnung(k[0]), [[o2, t[0][1], 0], [o1, t[0][1], 2]]);
    assert.deepEqual(await zuordnung(k[1]), vorher);
  });
});

fall('E2E-004', 'P1', 'I', 'Löschen mit Abhängigkeiten', (v) => {
  v('Thema, Details, Kurse, Modul', async () => {
    const fremd = async () => [await db('SELECT * FROM Course WHERE id IN (?)', [[F.C1, F.C2, F.C3]]), await db('SELECT * FROM DetailedPlanning WHERE id IN (?)', [[F.F1, F.F2, F.F3]])];
    const vorher = await fremd();
    const { m, k, t, o1, o2 } = await unterricht();
    const f = await fein({ topic: 'A', duration: 10, dayId: t[0][0], outlineId: o1 });
    erwarte(await req('DELETE', `/api/grobplanung/${o1}`), 409, 'OUTLINE_LINKED');
    erwarte(await req('DELETE', `/api/feinplanung/${f}`), 204);
    erwarte(await req('DELETE', `/api/grobplanung/${o1}`), 204);
    erwarte(await req('DELETE', `/api/modules/${m}`), 409, 'MODULE_NOT_EMPTY');
    for (const id of k) erwarte(await req('DELETE', `/api/courses/${id}`), 204);
    erwarte(await req('DELETE', `/api/modules/${m}`), 409, 'MODULE_NOT_EMPTY'); // Thema o2 hängt noch am Modul
    erwarte(await req('DELETE', `/api/grobplanung/${o2}`), 204);
    erwarte(await req('DELETE', `/api/modules/${m}`), 204);
    for (const [tabelle, spalte, ids] of [['Course_day', 'fk_course_id', k], ['OutlinePlanning', 'fk_module', [m]], ['ModuleLearningObjective', 'fk_module', [m]], ['OutlinePlanningDay', 'fk_day', t.flat()]]) {
      assert.equal((await db(`SELECT * FROM ${tabelle} WHERE ${spalte} IN (?)`, [ids])).length, 0, `Waisen in ${tabelle}`);
    }
    assert.deepEqual(await fremd(), vorher);
  });
});

fall('E2E-005', 'P1', 'I', 'Deaktivierung', (v) => {
  async function ablauf() {
    const b = erwarte(await login(EMAIL.U1, PASSWORT), 200);
    erwarte(await req('PATCH', `/api/admin/users/${F.U1}`, { active: false }), 200);
    return b;
  }
  const mitJwt = (b, p) => req('GET', p, undefined, null, { headers: { authorization: `Bearer ${b.token}` } });
  v('JWT und Adminzugriff', async () => { const b = await ablauf(); erwarte(await mitJwt(b, '/api/auth/me'), 401, 'ACCOUNT_INACTIVE'); erwarte(await mitJwt(b, '/api/admin/users'), 401); });
  v('Legacy-Zugriff', async () => { const b = await ablauf(); erwarte(await req('GET', '/api/auth/me', { email: EMAIL.U1, private_key: b.private_key }, null), 401); });
  v('Neuanmeldung', async () => { await ablauf(); erwarte(await login(EMAIL.U1, PASSWORT), 401); });
  v('andere Benutzer weiter aktiv', async () => { await ablauf(); erwarte(await login(EMAIL.U2, PASSWORT), 200); erwarte(await req('GET', '/api/modules', undefined, 'U2'), 200); });
});

fall('E2E-006', 'P1', 'S', 'Fehler und Wiederholung', (v) => {
  for (const [n, muster] of Object.entries({ 'Reset-Token': /SET reset_token = \?/, Statuswechsel: /UPDATE AccessRequest SET status/ })) {
    v(`Freigabe scheitert beim ${n}, Wiederholung gelingt`, async () => {
      steuerung.fehler(muster);
      erwarte(await genehmigen(F.R1), 500);
      steuerung.aus();
      const r = await genehmigen(F.R1);
      assert.equal((await eine('SELECT COUNT(*) n FROM `User` WHERE email = ?', [EMAIL.R1])).n, 1);
      assert.equal(r.status, 200, `Wiederholung ergibt ${r.status} ${r.body?.error?.code}: Person erhält keinen Passwort-Link`);
      assert.ok(r.body.setPasswordToken);
    });
  }
  v('Planung scheitert, Wiederholung ohne Duplikate', async () => {
    const { k, t, o1, o2 } = await unterricht();
    await fein({ topic: 'A', duration: 10, dayId: t[0][0], outlineId: o1 });
    const b = { outlineId: o1, fromDayId: t[0][0], targetDayId: t[0][1], orderedIds: [o2, o1] };
    const vorher = await zuordnung(k[0]);
    steuerung.fehler(/INSERT INTO OutlinePlanningDay/, { nr: 2 });
    erwarte(await req('PUT', `/api/grobplanung/course/${k[0]}/placements`, b), 500);
    steuerung.aus();
    assert.deepEqual(await zuordnung(k[0]), vorher);
    erwarte(await req('PUT', `/api/grobplanung/course/${k[0]}/placements`, b), 200);
    assert.deepEqual(await zuordnung(k[0]), [[o2, t[0][1], 0], [o1, t[0][1], 1]]);
    assert.equal((await tagesplan(t[0][1])).entries.length, 1);
  });
});
