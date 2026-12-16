// 6.10 Themenzuordnung zu Kurstagen
const { fall, start, assert, N } = require('./helpers/environment');

const H = start('themenzuordnung');
const { F, req, erwarte, unveraendert, steuerung, ressourcen, db } = H;
const pfad = (kurs) => `/api/grobplanung/course/${kurs}/placements`;
const lesen = async (kurs = F.C1) => erwarte(await req('GET', pfad(kurs)), 200);
const setzen = (outlineId, fromDayId, targetDayId, orderedIds, kurs = F.C1) => req('PUT', pfad(kurs), { outlineId, fromDayId, targetDayId, orderedIds });
const platziere = (...zeilen) => db('INSERT INTO OutlinePlanningDay (fk_outline,fk_day,position) VALUES ?', [zeilen]);
const verknuepfe = (outline, ...fein) => db('UPDATE DetailedPlanning SET fk_outline_planning = ? WHERE id IN (?)', [outline, fein]);
const logisch = (outline, index) => db('UPDATE OutlinePlanning SET day_index = ? WHERE id = ?', [index, outline]);
const kurz = (l) => l.map((p) => [p.outlineId, p.dayId, p.position, p.linkedCount]);
const plan = async (tag) => (await db('SELECT id FROM DetailedPlanning WHERE fk_course_day = ? ORDER BY position, id', [tag])).map((d) => d.id);

fall('PLC-001', 'P1', 'I', 'Zuordnungen lesen', (v) => {
  v('explizites Placement', async () => { await platziere([F.O1, F.D2, 3]); assert.deepEqual(kurz(await lesen()), [[F.O1, F.D2, 3, 0]]); });
  v('nur über Feinplanung, zwei Detailzeilen', async () => { await verknuepfe(F.O1, F.F1, F.F2); assert.deepEqual(kurz(await lesen()), [[F.O1, F.D1, null, 2]]); });
  v('nur logisches day_index', async () => { await logisch(F.O2, 1); assert.deepEqual(kurz(await lesen()), [[F.O2, F.D2, 2, 0]]); });
  v('alle drei Arten zusammen', async () => {
    const { insertId: o4 } = await db('INSERT INTO OutlinePlanning (title,fk_module,day_index,position) VALUES ("4",?,0,7)', [F.M1]);
    await platziere([F.O1, F.D2, 1]); await verknuepfe(F.O2, F.F1);
    assert.deepEqual(new Set((await lesen()).map((p) => `${p.outlineId}@${p.dayId}`)), new Set([`${F.O1}@${F.D2}`, `${F.O2}@${F.D1}`, `${o4}@${F.D1}`]));
  });
});

fall('PLC-002', 'P1', 'I', 'Vorrang expliziter Zuordnungen', (v) => {
  v('Placement an anderem Tag', async () => { await logisch(F.O1, 0); await platziere([F.O1, F.D2, 1]); assert.deepEqual(kurz(await lesen()), [[F.O1, F.D2, 1, 0]]); });
  v('Feinplanung an anderem Tag', async () => { await logisch(F.O1, 1); await verknuepfe(F.O1, F.F1); assert.deepEqual(kurz(await lesen()), [[F.O1, F.D1, null, 1]]); });
});

fall('PLC-003', 'P2', 'I', 'Randfälle beim Lesen', (v) => {
  v('day_index ausserhalb der Tage', async () => { await logisch(F.O1, 99); assert.deepEqual(await lesen(), []); });
  v('Kurs N', async () => { assert.deepEqual(await lesen(N), []); });
  for (const id of ['0', '-1', 'abc', '1.5']) v(`Kurs-ID ${id}`, async () => { erwarte(await req('GET', pfad(id)), 400, 'INVALID_COURSE_ID'); });
});

fall('PLC-004', 'P1', 'I', 'Thema platzieren', (v) => {
  v('O1 vor O2 auf D1', async () => {
    await platziere([F.O2, F.D1, 1], [F.O2, F.D4, 1]);
    assert.deepEqual(erwarte(await setzen(F.O1, null, F.D1, [F.O1, F.O2]), 200), { status: 'saved' });
    assert.deepEqual(kurz(await lesen()), [[F.O1, F.D1, 1, 0], [F.O2, F.D1, 2, 0]]);
    assert.deepEqual(kurz(await lesen(F.C2)), [[F.O2, F.D4, 1, 0]]);
  });
});

fall('PLC-005', 'P1', 'I', 'Umsortieren und verschieben', (v) => {
  v('innerhalb D1 umsortieren', async () => { await platziere([F.O1, F.D1, 1], [F.O2, F.D1, 2]); erwarte(await setzen(F.O2, F.D1, F.D1, [F.O2, F.O1]), 200); assert.deepEqual(kurz(await lesen()), [[F.O2, F.D1, 1, 0], [F.O1, F.D1, 2, 0]]); });
  v('D1 nach D2', async () => { await platziere([F.O1, F.D1, 1], [F.O2, F.D2, 1]); erwarte(await setzen(F.O1, F.D1, F.D2, [F.O2, F.O1]), 200); assert.deepEqual(kurz(await lesen()), [[F.O2, F.D2, 1, 0], [F.O1, F.D2, 2, 0]]); });
});

fall('PLC-006', 'P1', 'I', 'Verschieben nimmt Feinplanung mit', (v) => {
  v('F1 und F3 wandern, F2 bleibt', async () => {
    const { insertId: z } = await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ("Ziel",5,4,?)', [F.D2]);
    await verknuepfe(F.O1, F.F1, F.F3);
    erwarte(await setzen(F.O1, F.D1, F.D2, [F.O1]), 200);
    assert.deepEqual(await plan(F.D2), [z, F.F1, F.F3]);
    assert.deepEqual(await plan(F.D1), [F.F2]);
    assert.deepEqual(kurz(await lesen()), [[F.O1, F.D2, 1, 2]]);
  });
});

fall('PLC-007', 'P1', 'I', 'Zuordnung entfernen', (v) => {
  v('explizit und unverknüpft', async () => { await platziere([F.O1, F.D1, 1], [F.O2, F.D1, 2]); const fein = await plan(F.D1); erwarte(await setzen(F.O1, F.D1, null, []), 200); assert.deepEqual(kurz(await lesen()), [[F.O2, F.D1, 2, 0]]); assert.deepEqual(await plan(F.D1), fein); });
});

fall('PLC-008', 'P1', 'S', 'Logische Zuordnung entfernen', (v) => {
  v('entfernte Zuordnung bleibt entfernt', async () => { await logisch(F.O1, 0); erwarte(await setzen(F.O1, F.D1, null, []), 200); assert.deepEqual(await lesen(), [], 'Thema erscheint nach dem Entfernen wieder'); });
  v('explizites Placement mit gleichem day_index entfernen', async () => { await logisch(F.O1, 0); await platziere([F.O1, F.D1, 1]); erwarte(await setzen(F.O1, F.D1, null, []), 200); assert.deepEqual(await lesen(), []); });
  v('entfernt bleibt es auch nach Layoutwechsel', async () => {
    await logisch(F.O1, 0); erwarte(await setzen(F.O1, F.D1, null, []), 200);
    erwarte(await req('PUT', `/api/grobplanung/module/${F.M1}/layout`, { positions: [{ outlineId: F.O1, dayIndex: 1, position: 0 }, { outlineId: F.O2, dayIndex: null, position: 1 }] }), 200);
    assert.deepEqual(await lesen(), []);
  });
  v('Verschieben einer logischen Zuordnung bleibt nach Layoutwechsel erhalten', async () => {
    await logisch(F.O1, 0); erwarte(await setzen(F.O1, F.D1, F.D2, [F.O1]), 200);
    erwarte(await req('PUT', `/api/grobplanung/module/${F.M1}/layout`, { positions: [{ outlineId: F.O1, dayIndex: 0, position: 0 }, { outlineId: F.O2, dayIndex: null, position: 1 }] }), 200);
    assert.deepEqual(kurz(await lesen()), [[F.O1, F.D2, 1, 0]]);
  });
});

fall('PLC-009', 'P1', 'I', 'Verknüpftes Thema nicht entfernbar', (v) => {
  v('targetDayId null', async () => { await platziere([F.O1, F.D1, 1]); await verknuepfe(F.O1, F.F1); await unveraendert(async () => { erwarte(await setzen(F.O1, F.D1, null, []), 409, 'PLACEMENT_LINKED'); }); });
});

fall('PLC-010', 'P2', 'I', 'Validierung', (v) => {
  const gut = { outlineId: F.O1, fromDayId: null, targetDayId: F.D1, orderedIds: [F.O1] };
  const faelle = { 'fromDayId fehlt': { fromDayId: undefined }, 'targetDayId fehlt': { targetDayId: undefined }, 'outlineId fehlt': { outlineId: undefined }, 'outlineId null': { outlineId: null }, 'outlineId String': { outlineId: String(F.O1) }, 'fromDayId String': { fromDayId: String(F.D1) }, 'targetDayId String': { targetDayId: String(F.D1) }, 'targetDayId 0': { targetDayId: 0 }, 'targetDayId 1.5': { targetDayId: 1.5 }, 'orderedIds kein Array': { orderedIds: 'x' }, 'orderedIds doppelt': { orderedIds: [F.O1, F.O1] }, 'orderedIds String': { orderedIds: ['41'] }, 'orderedIds 0': { orderedIds: [0] } };
  for (const [n, b] of Object.entries(faelle)) v(n, () => unveraendert(async () => { erwarte(await req('PUT', pfad(F.C1), { ...gut, ...b }), 400, 'INVALID_PLACEMENT'); }));
  v('explizites null bei fromDayId ist erlaubt', async () => { erwarte(await req('PUT', pfad(F.C1), gut), 200); });
});

fall('PLC-011', 'P1', 'I', 'Unbekannte oder fremde Objekte', (v) => {
  for (const [n, a] of Object.entries({ 'Kurs N': [F.O1, null, F.D1, [F.O1], N], 'Thema N': [N, null, F.D1, [N]], 'Tag N': [F.O1, null, N, [F.O1]], 'Tag von C2': [F.O1, null, F.D4, [F.O1]], 'Thema aus M2': [F.O3, null, F.D1, [F.O3]] })) v(n, () => unveraendert(async () => { erwarte(await setzen(...a), 404, 'PLACEMENT_NOT_FOUND'); }));
});

fall('PLC-012', 'P1', 'I', 'Veralteter Ursprung', (v) => {
  for (const [n, vor, a] of [['falscher Ursprung', [[F.O1, F.D2, 1]], [F.O1, F.D1, F.D2, [F.O1]]], ['bereits zugeordnet, fromDayId null', [[F.O1, F.D1, 1]], [F.O1, null, F.D2, [F.O1]]], ['bereits am Ziel', [[F.O1, F.D1, 1], [F.O1, F.D2, 1]], [F.O1, F.D1, F.D2, [F.O1]]]]) {
    v(n, async () => { await platziere(...vor); await unveraendert(async () => { erwarte(await setzen(...a), 409, 'PLACEMENT_CHANGED'); }); });
  }
});

fall('PLC-013', 'P1', 'I', 'Unvollständige Zielreihenfolge', (v) => {
  for (const [n, l] of Object.entries({ fehlend: [F.O1], zusätzlich: [F.O1, F.O2, N], fremd: [F.O1, F.O3], 'veraltet (leer)': [] })) v(n, async () => { await platziere([F.O2, F.D1, 1]); await unveraendert(async () => { erwarte(await setzen(F.O1, null, F.D1, l), 409, 'PLACEMENT_CHANGED'); }); });
});

fall('PLC-014', 'P1', 'I', 'Rollback bei DB-Fehler', (v) => {
  for (const [n, muster, nr] of [['nach Löschen des Ursprungs', /SELECT position FROM DetailedPlanning/, 1], ['nach der ersten Detailverschiebung', /UPDATE DetailedPlanning SET fk_course_day/, 2], ['nach dem ersten Zielupdate', /INSERT INTO OutlinePlanningDay/, 2]]) {
    v(n, async () => {
      await platziere([F.O1, F.D1, 1], [F.O2, F.D2, 1]); await verknuepfe(F.O1, F.F1, F.F2);
      await unveraendert(async () => {
        const s = steuerung.fehler(muster, { nr });
        erwarte(await setzen(F.O1, F.D1, F.D2, [F.O2, F.O1]), 500, 'PLACEMENT_SAVE_FAILED');
        assert.equal(s.ausgeloest, 1);
      });
      assert.equal(ressourcen.geholt, ressourcen.freigegeben);
    });
  }
});

fall('PLC-015', 'P1', 'S', 'Gleichzeitiges Verschieben', (v) => {
  const barriere = () => steuerung.barriere(/SELECT id FROM Course WHERE id = \? FOR UPDATE/);
  v('dasselbe Thema zweimal D1 → D2', async () => {
    await platziere([F.O1, F.D1, 1]); await verknuepfe(F.O1, F.F1); barriere();
    const r = await Promise.all([setzen(F.O1, F.D1, F.D2, [F.O1]), setzen(F.O1, F.D1, F.D2, [F.O1])]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
    assert.deepEqual(kurz(await lesen()), [[F.O1, F.D2, 1, 1]]);
  });
  v('entgegengesetzt: O1 D1 → D2, O2 D2 → D1', async () => {
    await platziere([F.O1, F.D1, 1], [F.O2, F.D2, 1]); await verknuepfe(F.O1, F.F1); barriere();
    const r = await Promise.all([setzen(F.O1, F.D1, F.D2, [F.O2, F.O1]), setzen(F.O2, F.D2, F.D1, [F.O1, F.O2])]);
    r.forEach((x) => assert.ok([200, 409].includes(x.status), `HTTP ${x.status}`));
    assert.equal(r.filter((x) => x.status === 200).length >= 1, true);
    const p = await lesen();
    assert.deepEqual(p.map((x) => x.outlineId).sort(), [F.O1, F.O2]);
    assert.equal((await plan(F.D1)).length + (await plan(F.D2)).length, 3);
  });
});

fall('PLC-016', 'P2', 'I', 'Klassen sind unabhängig', (v) => {
  v('O1 in C1 umplatzieren', async () => {
    await platziere([F.O1, F.D1, 1], [F.O1, F.D4, 1]);
    const vorher = await lesen(F.C2);
    erwarte(await setzen(F.O1, F.D1, F.D2, [F.O1]), 200);
    assert.deepEqual(await lesen(F.C2), vorher);
  });
});

fall('PLC-017', 'P2', 'I', 'DB-Fehler beim Lesen', (v) => {
  v('GET', async () => { steuerung.fehler(/FROM OutlinePlanning topic/); const r = await req('GET', pfad(F.C1)); erwarte(r, 500, 'PLACEMENTS_LOAD_FAILED'); assert.doesNotMatch(r.text, /GEHEIM|SELECT/); });
});
