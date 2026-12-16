// 6.11 Feinplanung, Dauerberechnung und Verschieben
const { fall, start, assert, N, zeichen } = require('./helpers/environment');

const H = start('feinplanung');
const { F, req, erwarte, abgelehnt, unveraendert, steuerung, ressourcen, db, eine } = H;
const P = '/api/feinplanung';
const eintrag = (id) => eine('SELECT * FROM DetailedPlanning WHERE id = ?', [id]);
const plan = async (tag) => (await db('SELECT id, position FROM DetailedPlanning WHERE fk_course_day = ? ORDER BY position, id', [tag]));
const planIds = async (tag) => (await plan(tag)).map((e) => e.id);
const tagesplan = async (tag) => erwarte(await req('GET', `${P}?dayId=${tag}`), 200);
const anlegen = (b) => req('POST', P, { topic: 'Neu', dayId: F.D1, duration: 10, ...b });
const aendern = (id, b) => req('PUT', `${P}/${id}`, b);
const bewegen = (id, b, m = 'POST') => req(m, `${P}/${id}/move`, b);
const sortieren = (dayId, orderedIds, m = 'PUT') => req(m, `${P}/reorder`, { dayId, orderedIds });
const verknuepfe = (outline, id) => db('UPDATE DetailedPlanning SET fk_outline_planning = ? WHERE id = ?', [outline, id]);
const SCHREIBWEGE = { POST: [(b) => anlegen(b), 201], PUT: [(b) => aendern(F.F1, b), 200] };

fall('FIN-001', 'P1', 'I', 'Ungefilterte Liste', (v) => {
  v('nach Tag, Position, ID', async () => {
    const { insertId } = await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ("x",5,1,?)', [F.D2]);
    await db('UPDATE DetailedPlanning SET position = 9 WHERE id = ?', [F.F1]);
    assert.deepEqual(erwarte(await req('GET', P), 200).map((e) => e.id), [F.F2, F.F3, F.F1, insertId]);
  });
  v('leer', async () => { await db('DELETE FROM DetailedPlanning'); assert.deepEqual(erwarte(await req('GET', P), 200), []); });
});

fall('FIN-002', 'P1', 'I', 'Tagesplan', (v) => {
  v('15/30/45 Minuten', async () => {
    const b = await tagesplan(F.D1);
    assert.equal(b.day.id, F.D1);
    assert.deepEqual(b.entries.map((e) => [e.id, e.startMinute, e.endMinute, e.timeRange]), [[F.F1, 0, 15, "0-15'"], [F.F2, 15, 45, "15-45'"], [F.F3, 45, 90, "45-90'"]]);
    assert.deepEqual(b.summary, { totalDurationMin: 90, availableDurationMin: 210, remainingMin: 120, isOverCapacity: false });
  });
});

fall('FIN-003', 'P2', 'I', 'Tagesfilter', (v) => {
  v('Alias fk_course_day', async () => { assert.equal(erwarte(await req('GET', `${P}?fk_course_day=${F.D1}`), 200).day.id, F.D1); });
  v('dayId hat Vorrang', async () => { assert.equal(erwarte(await req('GET', `${P}?dayId=${F.D1}&fk_course_day=${F.D2}`), 200).day.id, F.D1); });
  v('Tag N', async () => { erwarte(await req('GET', `${P}?dayId=${N}`), 404, 'COURSE_DAY_NOT_FOUND'); });
  for (const w of ['0', '-1', '1.5', 'abc', '1&dayId=2']) v(`dayId=${w}`, async () => { erwarte(await req('GET', `${P}?dayId=${w}`), 400, 'INVALID_DAY'); });
});

fall('FIN-004', 'P1', 'I', 'Kapazität', (v) => {
  for (const [n, zusatz, rest, ueber] of [['unter', 119, 1, false], ['exakt', 120, 0, false], ['über', 121, -1, true]]) v(`${n} Tagesdauer`, async () => {
    erwarte(await anlegen({ duration: zusatz }), 201);
    const { summary } = await tagesplan(F.D1);
    assert.deepEqual([summary.remainingMin, summary.isOverCapacity], [rest, ueber]);
  });
  v('leerer Tag', async () => { assert.deepEqual((await tagesplan(F.D2)).summary, { totalDurationMin: 0, availableDurationMin: 210, remainingMin: 210, isOverCapacity: false }); });
});

fall('FIN-005', 'P1', 'I', 'Einzelner Eintrag', (v) => {
  v('F1', async () => { assert.deepEqual(erwarte(await req('GET', `${P}/${F.F1}`), 200), { id: F.F1, topic: 'Einstieg', desc: null, method: null, medium: null, comment: null, dur_min: 15, position: 1, fk_course_day: F.D1, fk_outline_planning: null }); });
  v('N', async () => { erwarte(await req('GET', `${P}/${N}`), 404, 'LESSON_NOT_FOUND'); });
});

fall('FIN-006', 'P1', 'I', 'Eintrag anlegen', (v) => {
  v('alle Felder mit Trim', async () => {
    const b = erwarte(await anlegen({ topic: ' T ', desc: ' d ', method: ' m ', medium: ' x ', comment: ' c ', outlineId: F.O1 }), 201);
    const soll = { id: b.id, topic: 'T', desc: 'd', method: 'm', medium: 'x', comment: 'c', dur_min: 10, position: 4, fk_course_day: F.D1, fk_outline_planning: F.O1 };
    assert.deepEqual(b, soll);
    assert.deepEqual(erwarte(await req('GET', `${P}/${b.id}`), 200), soll);
  });
});

fall('FIN-007', 'P2', 'O', 'Ohne Dauer', (v, offen) => {
  // Durch DDL entschieden: dur_min INT NOT NULL DEFAULT 45.
  v('ausgelassen: Standard 45', async () => { assert.equal(erwarte(await anlegen({ duration: undefined }), 201).dur_min, 45); });
  for (const f of ['duration', 'dur_min']) offen(`${f}: null`, 'null ablehnen oder Standard 45 verwenden? Beide Feldnamen verhalten sich verschieden.', async () => {
    const r = await anlegen({ duration: undefined, [f]: null });
    return `HTTP ${r.status}${r.body.dur_min ? `, dur_min=${r.body.dur_min}` : ''}`;
  });
});

fall('FIN-008', 'P1', 'I', 'Textgrenzen', (v) => {
  const grenzen = { topic: 100, desc: 255, comment: 255, method: 100, medium: 100 };
  for (const [w, [ruf, ok]] of Object.entries(SCHREIBWEGE)) for (const [f, n] of Object.entries(grenzen)) {
    v(`${w} ${f} ${n}`, async () => { assert.equal(erwarte(await ruf({ [f]: zeichen(n) }), ok)[f].length, n); });
    v(`${w} ${f} ${n + 1}`, () => unveraendert(async () => { erwarte(await ruf({ [f]: zeichen(n + 1) }), 400, 'INVALID_ENTRY'); }));
    v(`${w} ${f} Zahl`, () => unveraendert(async () => { erwarte(await ruf({ [f]: 5 }), 400, 'INVALID_ENTRY'); }));
    if (f === 'topic') for (const x of ['', '  ', null]) v(`${w} topic ${JSON.stringify(x)}`, () => unveraendert(async () => { erwarte(await ruf({ topic: x }), 400, 'INVALID_ENTRY'); }));
    else v(`${w} ${f} null`, async () => { assert.equal(erwarte(await ruf({ [f]: null }), ok)[f], null); });
  }
});

fall('FIN-009', 'P1', 'I', 'Dauergrenzen', (v) => {
  for (const [w, [ruf, ok]] of Object.entries(SCHREIBWEGE)) {
    for (const d of [1, 2147483647, '20']) v(`${w} ${JSON.stringify(d)}`, async () => { assert.equal(erwarte(await ruf({ duration: d }), ok).dur_min, Number(d)); });
    for (const d of [0, -1, 1.5, 'abc', 2147483648]) v(`${w} ${JSON.stringify(d)}`, () => unveraendert(async () => { erwarte(await ruf({ duration: d }), 400, 'INVALID_ENTRY'); }));
  }
});

fall('FIN-010', 'P2', 'S', 'Keine unerwartete Typumwandlung', (v) => {
  for (const [w, [ruf]] of Object.entries(SCHREIBWEGE)) {
    for (const d of [true, [], [20], {}]) v(`${w} Dauer ${JSON.stringify(d)}`, () => unveraendert(async () => { abgelehnt(await ruf({ duration: d }), 400); }));
    v(`${w} riesige Textlast`, () => unveraendert(async () => { abgelehnt(await ruf({ desc: zeichen(200000) }), 400, 413); }));
  }
});

fall('FIN-011', 'P1', 'I', 'Fehlende oder fremde Bezüge', (v) => {
  for (const [n, b, s, c] of [['topic fehlt', { topic: undefined }, 400, 'INVALID_ENTRY'], ['Tag fehlt', { dayId: undefined }, 400, 'INVALID_ENTRY'], ['Tag N', { dayId: N }, 404, 'COURSE_DAY_NOT_FOUND'], ['outlineId aus M2', { outlineId: F.O3 }, 400, 'OUTLINE_MODULE_MISMATCH'], ['outlineId N', { outlineId: N }, 400, 'OUTLINE_MODULE_MISMATCH']]) {
    v(n, () => unveraendert(async () => { erwarte(await anlegen(b), s, c); }));
  }
});

fall('FIN-012', 'P1', 'I', 'Thema ohne explizites Placement', (v) => {
  v('POST für D4 (C2)', async () => { assert.equal(erwarte(await anlegen({ dayId: F.D4, outlineId: F.O1 }), 201).fk_outline_planning, F.O1); });
  v('PUT F1 nach D4 mit Thema', async () => { const b = erwarte(await aendern(F.F1, { dayId: F.D4, outlineId: F.O1 }), 200); assert.deepEqual([b.fk_course_day, b.fk_outline_planning], [F.D4, F.O1]); });
});

fall('FIN-013', 'P2', 'I', 'Feld-Aliase', (v) => {
  const basis = { topic: 'A', dayId: undefined, duration: undefined };
  v('fk_course_day, dur_min, fk_outline_planning', async () => { const b = erwarte(await anlegen({ ...basis, fk_course_day: F.D2, dur_min: 7, fk_outline_planning: F.O1 }), 201); assert.deepEqual([b.fk_course_day, b.dur_min, b.fk_outline_planning], [F.D2, 7, F.O1]); });
  v('dayId, duration, outlineId als Strings', async () => { const b = erwarte(await anlegen({ dayId: String(F.D2), duration: '7', outlineId: String(F.O1) }), 201); assert.deepEqual([b.fk_course_day, b.dur_min, b.fk_outline_planning], [F.D2, 7, F.O1]); });
  v('bei Widerspruch gewinnen die DB-Namen', async () => { const b = erwarte(await anlegen({ dayId: F.D1, fk_course_day: F.D2, duration: 1, dur_min: 7, outlineId: F.O2, fk_outline_planning: F.O1 }), 201); assert.deepEqual([b.fk_course_day, b.dur_min, b.fk_outline_planning], [F.D2, 7, F.O1]); });
  v('widersprüchliches Modul wird abgelehnt', () => unveraendert(async () => { erwarte(await anlegen({ outlineId: F.O1, fk_outline_planning: F.O3 }), 400, 'OUTLINE_MODULE_MISMATCH'); }));
});

fall('FIN-014', 'P1', 'I', 'Teiländerung', (v) => {
  v('nur comment', async () => { await verknuepfe(F.O1, F.F1); const vorher = await eintrag(F.F1); erwarte(await aendern(F.F1, { comment: 'K' }), 200); assert.deepEqual(await eintrag(F.F1), { ...vorher, comment: 'K' }); });
  v('{}', () => unveraendert(async () => { erwarte(await aendern(F.F1, {}), 200); }));
  v('outlineId null löst die Verknüpfung', async () => { await verknuepfe(F.O1, F.F1); assert.equal(erwarte(await aendern(F.F1, { outlineId: null }), 200).fk_outline_planning, null); });
});

fall('FIN-015', 'P1', 'I', 'Unbekannter Eintrag und Zusatzfelder', (v) => {
  v('N', () => unveraendert(async () => { erwarte(await aendern(N, { comment: 'K' }), 404, 'LESSON_NOT_FOUND'); }));
  v('position, id und foo werden ignoriert', () => unveraendert(async () => { erwarte(await aendern(F.F1, { position: 99, id: 7777, foo: 1 }), 200); }));
});

fall('FIN-016', 'P1', 'I', 'Eintrag verschieben', (v) => {
  for (const m of ['PUT', 'POST']) for (const alias of ['targetDayId', 'fk_course_day', 'dayId']) v(`${m} ${alias}`, async () => {
    const { insertId } = await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ("z",5,6,?)', [F.D2]);
    await verknuepfe(F.O1, F.F1);
    const vorher = await eintrag(F.F1);
    erwarte(await bewegen(F.F1, { [alias]: F.D2 }, m), 200);
    assert.deepEqual(await eintrag(F.F1), { ...vorher, fk_course_day: F.D2, position: 7 });
    assert.deepEqual(await planIds(F.D2), [insertId, F.F1]);
  });
});

fall('FIN-017', 'P1', 'I', 'Verknüpfung beim Verschieben', (v) => {
  for (const alias of ['targetOutlineId', 'fk_outline_planning', 'outlineId']) {
    v(`${alias} setzen`, async () => { assert.equal(erwarte(await bewegen(F.F1, { targetDayId: F.D2, [alias]: F.O2 }), 200).fk_outline_planning, F.O2); });
    v(`${alias} null`, async () => { await verknuepfe(F.O1, F.F1); assert.equal(erwarte(await bewegen(F.F1, { targetDayId: F.D2, [alias]: null }), 200).fk_outline_planning, null); });
  }
  v('ausgelassen bleibt erhalten', async () => { await verknuepfe(F.O1, F.F1); assert.equal(erwarte(await bewegen(F.F1, { targetDayId: F.D2 }), 200).fk_outline_planning, F.O1); });
  v('Thema aus fremdem Modul', () => unveraendert(async () => { erwarte(await bewegen(F.F1, { targetDayId: F.D2, targetOutlineId: F.O3 }), 400, 'OUTLINE_MODULE_MISMATCH'); }));
});

fall('FIN-018', 'P1', 'I', 'Verschieben über die Modulgrenze', (v) => {
  v('ohne Anpassung', async () => { await verknuepfe(F.O1, F.F1); await unveraendert(async () => { erwarte(await bewegen(F.F1, { targetDayId: F.D3 }), 400, 'OUTLINE_MODULE_MISMATCH'); }); });
  v('mit M2-Thema', async () => { await verknuepfe(F.O1, F.F1); assert.equal(erwarte(await bewegen(F.F1, { targetDayId: F.D3, targetOutlineId: F.O3 }), 200).fk_outline_planning, F.O3); });
  v('mit null', async () => { await verknuepfe(F.O1, F.F1); const b = erwarte(await bewegen(F.F1, { targetDayId: F.D3, targetOutlineId: null }), 200); assert.deepEqual([b.fk_course_day, b.fk_outline_planning], [F.D3, null]); });
});

fall('FIN-019', 'P2', 'I', 'Fehler beim Verschieben', (v) => {
  for (const [n, b] of Object.entries({ 'Ziel fehlt': {}, 'Ziel 0': { targetDayId: 0 }, 'Ziel -1': { targetDayId: -1 }, 'Ziel 1.5': { targetDayId: 1.5 }, 'Ziel abc': { targetDayId: 'abc' } })) v(n, () => unveraendert(async () => { erwarte(await bewegen(F.F1, b), 400, 'TARGET_DAY_REQUIRED'); }));
  v('Zieltag N ohne Thema', () => unveraendert(async () => { erwarte(await bewegen(F.F1, { targetDayId: N }), 404, 'COURSE_DAY_NOT_FOUND'); }));
  v('Zieltag N mit Thema: Modulprüfung greift zuerst', async () => { await verknuepfe(F.O1, F.F1); await unveraendert(async () => { erwarte(await bewegen(F.F1, { targetDayId: N }), 400, 'OUTLINE_MODULE_MISMATCH'); }); });
  v('Eintrag N', () => unveraendert(async () => { erwarte(await bewegen(N, { targetDayId: F.D2 }), 404, 'LESSON_NOT_FOUND'); }));
});

fall('FIN-020', 'P2', 'I', 'Verschieben auf denselben Tag', (v) => {
  v('ohne neue Verknüpfung', () => unveraendert(async () => { erwarte(await bewegen(F.F1, { targetDayId: F.D1 }), 200); }));
  v('mit neuer Verknüpfung', async () => { const b = erwarte(await bewegen(F.F1, { targetDayId: F.D1, targetOutlineId: F.O1 }), 200); assert.deepEqual([b.position, b.fk_outline_planning], [1, F.O1]); assert.deepEqual(await planIds(F.D1), [F.F1, F.F2, F.F3]); });
});

fall('FIN-021', 'P1', 'I', 'Umsortieren', (v) => {
  for (const m of ['PUT', 'POST']) v(m, async () => {
    const b = erwarte(await sortieren(F.D1, [F.F3, F.F1, F.F2], m), 200);
    assert.deepEqual(b.entries.map((e) => [e.id, e.position, e.startMinute, e.endMinute]), [[F.F3, 1, 0, 45], [F.F1, 2, 45, 60], [F.F2, 3, 60, 90]]);
    assert.deepEqual(await planIds(F.D1), [F.F3, F.F1, F.F2]);
  });
});

fall('FIN-022', 'P1', 'I', 'Unvollständiges Umsortieren', (v) => {
  for (const [n, l] of Object.entries({ fehlend: [F.F1, F.F2], doppelt: [F.F1, F.F2, F.F2], zusätzlich: [F.F1, F.F2, F.F3, N], fremd: [F.F1, F.F2, N] })) v(n, () => unveraendert(async () => { erwarte(await sortieren(F.D1, l), 409, 'PLAN_CHANGED'); }));
  v('veraltete Liste', async () => { await db('UPDATE DetailedPlanning SET fk_course_day = ? WHERE id = ?', [F.D2, F.F3]); await unveraendert(async () => { erwarte(await sortieren(F.D1, [F.F3, F.F2, F.F1]), 409, 'PLAN_CHANGED'); }); });
});

fall('FIN-023', 'P2', 'I', 'Validierung beim Umsortieren', (v) => {
  for (const [n, a] of Object.entries({ 'Tag fehlt': [undefined, [F.F1]], 'Tag abc': ['abc', [F.F1]], 'Liste fehlt': [F.D1, undefined], 'kein Array': [F.D1, 'x'], 'String-ID': [F.D1, ['51', F.F2, F.F3]], 'Bruch-ID': [F.D1, [1.5]] })) v(n, () => unveraendert(async () => { erwarte(await sortieren(...a), 400, 'REORDER_FIELDS_REQUIRED'); }));
});

fall('FIN-024', 'P2', 'I', 'Leere Reihenfolge', (v) => {
  v('leerer Tag', async () => { assert.deepEqual(erwarte(await sortieren(F.D2, []), 200).entries, []); });
  v('belegter Tag', () => unveraendert(async () => { erwarte(await sortieren(F.D1, []), 409, 'PLAN_CHANGED'); }));
  v('Tag N', async () => { erwarte(await sortieren(N, []), 404, 'COURSE_DAY_NOT_FOUND'); });
});

fall('FIN-025', 'P1', 'I', 'Eintrag löschen', (v) => {
  v('F1', async () => { await verknuepfe(F.O1, F.F1); erwarte(await req('DELETE', `${P}/${F.F1}`), 204); assert.deepEqual(await planIds(F.D1), [F.F2, F.F3]); assert.ok(await eine('SELECT id FROM OutlinePlanning WHERE id=?', [F.O1])); assert.ok(await eine('SELECT id FROM Course_day WHERE id=?', [F.D1])); });
  v('N', () => unveraendert(async () => { erwarte(await req('DELETE', `${P}/${N}`), 204); }));
});

fall('FIN-026', 'P1', 'I', 'Rollback und Verbindungen', (v) => {
  const lesen = /SELECT id, topic.*WHERE id = \?/;
  const faelle = { 'nach INSERT': [() => anlegen({}), lesen, 1, 'LESSON_CREATE_FAILED'], 'nach UPDATE': [() => aendern(F.F1, { comment: 'K' }), lesen, 2, 'LESSON_UPDATE_FAILED'], 'nach erstem Reorder-Update': [() => sortieren(F.D1, [F.F3, F.F2, F.F1]), /UPDATE DetailedPlanning SET position/, 2, 'LESSON_REORDER_FAILED'] };
  for (const [n, [ruf, muster, nr, code]] of Object.entries(faelle)) v(n, () => unveraendert(async () => { const s = steuerung.fehler(muster, { nr }); erwarte(await ruf(), 500, code); assert.equal(s.ausgeloest, 1); assert.equal(ressourcen.geholt, ressourcen.freigegeben); }));
  v('Eintrag nicht vorhanden: Verbindung frei', async () => { erwarte(await aendern(N, { comment: 'K' }), 404); assert.equal(ressourcen.geholt, ressourcen.freigegeben); });
});

fall('FIN-027', 'P1', 'S', 'Gleichzeitige Änderungen', (v) => {
  const barriere = () => steuerung.barriere(/SELECT id FROM Course_day WHERE id IN/);
  const eindeutig = async (...tage) => { for (const t of tage) { const p = (await plan(t)).map((e) => e.position); assert.equal(new Set(p).size, p.length, `doppelte Positionen an Tag ${t}: ${p}`); } };
  const gesamt = async (n) => assert.equal((await eine('SELECT COUNT(*) n FROM DetailedPlanning')).n, n);
  const kontrolliert = (r) => r.forEach((x) => assert.ok([200, 201, 409].includes(x.status), `HTTP ${x.status} ${x.text}`));
  v('zwei Creates am selben Tag', async () => { barriere(); const r = await Promise.all([anlegen({ topic: 'A' }), anlegen({ topic: 'B' })]); assert.deepEqual(r.map((x) => x.status), [201, 201]); await eindeutig(F.D1); await gesamt(5); });
  v('entgegengesetzte Moves', async () => {
    const { insertId } = await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ("z",5,1,?)', [F.D2]);
    barriere(); const r = await Promise.all([bewegen(F.F1, { targetDayId: F.D2 }), bewegen(insertId, { targetDayId: F.D1 })]);
    kontrolliert(r); await eindeutig(F.D1, F.D2); await gesamt(4);
  });
  v('Move gegen Reorder', async () => { barriere(); const r = await Promise.all([bewegen(F.F1, { targetDayId: F.D2 }), sortieren(F.D1, [F.F3, F.F2, F.F1])]); kontrolliert(r); await eindeutig(F.D1, F.D2); await gesamt(3); });
  v('zwei Moves desselben Eintrags', async () => { barriere(); const r = await Promise.all([bewegen(F.F1, { targetDayId: F.D2 }), bewegen(F.F1, { targetDayId: F.D4 })]); kontrolliert(r); await gesamt(3); assert.ok([F.D2, F.D4].includes((await eintrag(F.F1)).fk_course_day)); await eindeutig(F.D1, F.D2, F.D4); });
});

fall('FIN-028', 'P2', 'O', 'Gleichzeitige Textänderungen', (v, offen) => {
  offen('zwei PUTs auf F1', 'Strategie gegen verlorene Änderungen festlegen (z. B. Versionsfeld)', async () => {
    steuerung.barriere(/UPDATE DetailedPlanning SET \?/);
    const r = await Promise.all([aendern(F.F1, { comment: 'A' }), aendern(F.F1, { comment: 'B' })]);
    steuerung.aus();
    return `beide HTTP ${r.map((x) => x.status).join('/')}, gespeichert "${(await eintrag(F.F1)).comment}" – die andere Änderung geht ohne Hinweis verloren`;
  });
});

fall('FIN-029', 'P2', 'I', 'DB-Fehler je Operation', (v) => {
  const faelle = [['LESSON_PLAN_LOAD_FAILED', () => req('GET', P), /FROM DetailedPlanning/], ['LESSON_LOAD_FAILED', () => req('GET', `${P}/${F.F1}`), /FROM DetailedPlanning/], ['LESSON_CREATE_FAILED', () => anlegen({}), /INSERT INTO DetailedPlanning/], ['LESSON_UPDATE_FAILED', () => aendern(F.F1, { comment: 'K' }), /UPDATE DetailedPlanning/],
    ['LESSON_MOVE_FAILED', () => bewegen(F.F1, { targetDayId: F.D2 }), /UPDATE DetailedPlanning/], ['LESSON_REORDER_FAILED', () => sortieren(F.D1, [F.F3, F.F2, F.F1]), /UPDATE DetailedPlanning/], ['LESSON_DELETE_FAILED', () => req('DELETE', `${P}/${F.F1}`), /DELETE FROM DetailedPlanning/]];
  for (const [code, ruf, muster] of faelle) v(code, () => unveraendert(async () => { steuerung.fehler(muster); erwarte(await ruf(), 500, code); }));
});

fall('FIN-030', 'P2', 'I', 'Summen nach jeder Mutation', (v) => {
  const pruefe = async (tag, dauern) => {
    const b = await tagesplan(tag);
    assert.deepEqual(b.entries.map((e) => e.dur_min), dauern);
    let m = 0;
    for (const e of b.entries) { assert.deepEqual([e.startMinute, e.endMinute], [m, m + e.dur_min]); m += e.dur_min; }
    assert.deepEqual([b.summary.totalDurationMin, b.summary.remainingMin], [m, 210 - m]);
  };
  v('Create', async () => { erwarte(await anlegen({ duration: 10 }), 201); await pruefe(F.D1, [15, 30, 45, 10]); });
  v('Update', async () => { erwarte(await aendern(F.F2, { duration: 5 }), 200); await pruefe(F.D1, [15, 5, 45]); });
  v('Delete', async () => { erwarte(await req('DELETE', `${P}/${F.F2}`), 204); await pruefe(F.D1, [15, 45]); });
  v('Move', async () => { erwarte(await bewegen(F.F2, { targetDayId: F.D2 }), 200); await pruefe(F.D1, [15, 45]); await pruefe(F.D2, [30]); });
  v('Reorder', async () => { erwarte(await sortieren(F.D1, [F.F3, F.F2, F.F1]), 200); await pruefe(F.D1, [45, 30, 15]); });
});
