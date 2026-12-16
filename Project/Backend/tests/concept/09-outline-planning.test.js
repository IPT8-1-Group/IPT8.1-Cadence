// 6.9 Grobplanung und Modullayout
const { fall, start, assert, N, zeichen } = require('./helpers/environment');

const H = start('grobplanung');
const { F, req, erwarte, unveraendert, steuerung, ressourcen, db, eine } = H;
const P = '/api/grobplanung';
const ids = (b) => b.map((o) => o.id);
const thema = (id) => eine('SELECT * FROM OutlinePlanning WHERE id = ?', [id]);
const anlegen = (b) => req('POST', P, { title: 'Neu', desc: 'D', ...b });
const layout = (positions, modul = F.M1) => req('PUT', `${P}/module/${modul}/layout`, { positions });
const pos = (outlineId, dayIndex, position) => ({ outlineId, dayIndex, position });

fall('OUT-001', 'P1', 'I', 'Themenliste', (v) => {
  v('ohne Filter', async () => assert.deepEqual(ids(erwarte(await req('GET', P), 200)), [F.O1, F.O3, F.O2]));
  v('moduleId=M1, nach position', async () => { await db('UPDATE OutlinePlanning SET position = 9 WHERE id = ?', [F.O1]); assert.deepEqual(ids(erwarte(await req('GET', `${P}?moduleId=${F.M1}`), 200)), [F.O2, F.O1]); });
  v('C1 und C2 sehen dieselben Themen', async () => {
    const [a, b] = [erwarte(await req('GET', `${P}?courseId=${F.C1}`), 200), erwarte(await req('GET', `${P}?courseId=${F.C2}`), 200)];
    assert.deepEqual(ids(a), [F.O1, F.O2]);
    assert.deepEqual(a, b);
  });
});

fall('OUT-002', 'P2', 'I', 'Ungültige Filter', (v) => {
  v('beide Filter', async () => { erwarte(await req('GET', `${P}?moduleId=${F.M1}&courseId=${F.C1}`), 400, 'INVALID_FILTER'); });
  for (const f of ['moduleId', 'courseId']) {
    for (const w of ['0', '-1', 'abc', '1.5']) v(`${f}=${w}`, async () => { erwarte(await req('GET', `${P}?${f}=${w}`), 400, 'INVALID_FILTER'); });
    v(`${f}=N`, async () => assert.deepEqual(erwarte(await req('GET', `${P}?${f}=${N}`), 200), []));
  }
});

fall('OUT-003', 'P1', 'I', 'Einzelnes Thema', (v) => {
  v('O1', async () => assert.deepEqual(erwarte(await req('GET', `${P}/${F.O1}`), 200), { id: F.O1, title: 'Modellierung', desc: 'ER', fk_course: null, fk_module: F.M1, day_index: null, position: 0 }));
  v('N', async () => { erwarte(await req('GET', `${P}/${N}`), 404, 'OUTLINE_NOT_FOUND'); });
});

fall('OUT-004', 'P1', 'I', 'Thema anlegen', (v) => {
  for (const [f, w] of [['moduleId', F.M1], ['fk_module', F.M1], ['courseId', F.C1], ['fk_course', F.C1]]) v(`über ${f}`, async () => {
    const b = erwarte(await anlegen({ [f]: w }), 201);
    assert.deepEqual(b, { id: b.id, title: 'Neu', desc: 'D', fk_course: null, fk_module: F.M1, day_index: null, position: 2 });
    assert.deepEqual(await thema(b.id), b);
  });
});

const TEXTE_OK = { 'title 100': { title: zeichen(100) }, 'desc null': { desc: null }, 'desc 255': { desc: zeichen(255) } };
const TEXTE_FALSCH = { 'title leer': { title: '' }, 'title Whitespace': { title: '  ' }, 'title 101': { title: zeichen(101) }, 'title Zahl': { title: 5 }, 'desc 256': { desc: zeichen(256) }, 'desc Zahl': { desc: 5 } };

fall('OUT-005', 'P2', 'I', 'Textgrenzen beim Anlegen', (v) => {
  for (const [n, b] of Object.entries(TEXTE_OK)) v(n, async () => { erwarte(await anlegen({ moduleId: F.M1, ...b }), 201); });
  for (const [n, b] of Object.entries(TEXTE_FALSCH)) v(n, () => unveraendert(async () => { erwarte(await anlegen({ moduleId: F.M1, ...b }), 400, 'INVALID_OUTLINE'); }));
  v('ohne Modul und Kurs', () => unveraendert(async () => { erwarte(await anlegen({}), 400, 'INVALID_OUTLINE'); }));
});

fall('OUT-006', 'P1', 'I', 'Thema mit Kurstag', (v) => {
  v('C1, D2 → day_index 1', async () => { const b = erwarte(await anlegen({ courseId: F.C1, dayId: F.D2 }), 201); assert.deepEqual([b.day_index, b.fk_module], [1, F.M1]); });
  v('früherer Tag mit höherer ID verschiebt den Index', async () => {
    await db('INSERT INTO Course_day (date,start_time,end_time,fk_course_id) VALUES (1,"08:00:00","09:00:00",?)', [F.C1]);
    assert.equal(erwarte(await anlegen({ courseId: F.C1, dayId: F.D2 }), 201).day_index, 2);
  });
});

fall('OUT-007', 'P1', 'I', 'Unpassende Zuordnungen', (v) => {
  for (const [n, b] of Object.entries({ 'Kurs und Modul widersprechen sich': { courseId: F.C1, moduleId: F.M2 }, 'Tag einer fremden Klasse': { courseId: F.C1, dayId: F.D4 }, 'dayId ohne courseId': { moduleId: F.M1, dayId: F.D1 }, 'Modul N': { moduleId: N }, 'Kurs N': { courseId: N } })) {
    v(n, () => unveraendert(async () => { erwarte(await anlegen(b), 404, 'MODULE_OR_DAY_NOT_FOUND'); }));
  }
});

fall('OUT-008', 'P2', 'I', 'ID-Typen beim Anlegen', (v) => {
  v('moduleId als String wird konvertiert', async () => { assert.equal(erwarte(await anlegen({ moduleId: String(F.M1) }), 201).fk_module, F.M1); });
  v('dayId als Zahl', async () => { erwarte(await anlegen({ courseId: F.C1, dayId: F.D1 }), 201); });
  for (const [n, b] of Object.entries({ 'dayId als String': { courseId: F.C1, dayId: String(F.D1) }, 'dayId 0': { courseId: F.C1, dayId: 0 }, 'dayId 1.5': { courseId: F.C1, dayId: 1.5 }, 'moduleId -1': { moduleId: -1 }, 'moduleId 1.5': { moduleId: 1.5 }, 'moduleId abc': { moduleId: 'abc' }, 'courseId -1': { courseId: -1 }, 'courseId 1.5': { courseId: 1.5 } })) {
    v(n, () => unveraendert(async () => { erwarte(await anlegen(b), 400, 'INVALID_OUTLINE'); }));
  }
});

fall('OUT-009', 'P1', 'I', 'Thema ändern', (v) => {
  v('Titel mit Trim, sichtbar in C1 und C2', async () => {
    erwarte(await req('PUT', `${P}/${F.O1}`, { title: ' Neu ', desc: 'D2' }), 200);
    for (const c of [F.C1, F.C2]) { const t = erwarte(await req('GET', `${P}?courseId=${c}`), 200).find((o) => o.id === F.O1); assert.deepEqual([t.title, t.desc], ['Neu', 'D2']); }
  });
  v('desc ausgelassen wird null', async () => { assert.equal(erwarte(await req('PUT', `${P}/${F.O1}`, { title: 'Neu' }), 200).desc, null); });
  v('N', () => unveraendert(async () => { erwarte(await req('PUT', `${P}/${N}`, { title: 'Neu' }), 404, 'OUTLINE_NOT_FOUND'); }));
});

fall('OUT-010', 'P2', 'I', 'Textgrenzen beim Ändern', (v) => {
  for (const [n, b] of Object.entries(TEXTE_OK)) v(n, async () => { erwarte(await req('PUT', `${P}/${F.O1}`, { title: 'T', ...b }), 200); });
  for (const [n, b] of Object.entries(TEXTE_FALSCH)) v(n, () => unveraendert(async () => { erwarte(await req('PUT', `${P}/${F.O1}`, { title: 'T', ...b }), 400, 'INVALID_OUTLINE'); }));
});

fall('OUT-011', 'P1', 'I', 'Layout speichern', (v) => {
  v('dayIndex 0, 364 und null', async () => {
    const { insertId: o4 } = await db('INSERT INTO OutlinePlanning (title,fk_module,position) VALUES ("4",?,2)', [F.M1]);
    const tage = await db('SELECT * FROM Course_day');
    assert.deepEqual(erwarte(await layout([pos(F.O2, 0, 0), pos(F.O1, 364, 5), pos(o4, null, 1)]), 200), { status: 'saved' });
    assert.deepEqual(erwarte(await req('GET', `${P}?moduleId=${F.M1}`), 200).map((o) => [o.id, o.day_index, o.position]), [[F.O2, 0, 0], [o4, null, 1], [F.O1, 364, 5]]);
    assert.deepEqual(await db('SELECT * FROM Course_day'), tage);
  });
});

fall('OUT-012', 'P2', 'I', 'Layoutvalidierung', (v) => {
  const faelle = { 'dayIndex -1': [pos(F.O1, -1, 0), pos(F.O2, 0, 1)], 'dayIndex 365': [pos(F.O1, 365, 0), pos(F.O2, 0, 1)], 'dayIndex 1.5': [pos(F.O1, 1.5, 0), pos(F.O2, 0, 1)], 'dayIndex fehlt': [{ outlineId: F.O1, position: 0 }, pos(F.O2, 0, 1)],
    'position -1': [pos(F.O1, 0, -1), pos(F.O2, 0, 1)], 'position 0.5': [pos(F.O1, 0, 0.5), pos(F.O2, 0, 1)], 'doppelte outlineId': [pos(F.O1, 0, 0), pos(F.O1, 0, 1)], 'keine Liste': 'x', 'fehlende Liste': undefined, 'outlineId 0': [pos(0, 0, 0)], 'outlineId String': [pos(String(F.O1), 0, 0), pos(F.O2, 0, 1)], 'null-Element': [null] };
  for (const [n, l] of Object.entries(faelle)) v(n, () => unveraendert(async () => { erwarte(await layout(l), 400, 'INVALID_LAYOUT'); }));
  for (const id of ['0', '-1', '1.5', 'abc']) v(`Modul-ID ${id}`, () => unveraendert(async () => { erwarte(await layout([], id), 400, 'INVALID_LAYOUT'); }));
});

fall('OUT-013', 'P1', 'I', 'Layoutkonflikt', (v) => {
  const gut = [pos(F.O1, 0, 1), pos(F.O2, 0, 0)];
  for (const [n, l] of Object.entries({ 'Thema fehlt': gut.slice(1), 'fremdes Thema zusätzlich': [...gut, pos(F.O3, 0, 2)], 'fremdes statt eigenem': [gut[0], pos(F.O3, 0, 0)] })) v(n, () => unveraendert(async () => { erwarte(await layout(l), 409, 'LAYOUT_CHANGED'); }));
  v('veraltete Themenliste', async () => { await db('INSERT INTO OutlinePlanning (title,fk_module) VALUES ("neu",?)', [F.M1]); await unveraendert(async () => { erwarte(await layout(gut), 409, 'LAYOUT_CHANGED'); }); });
  v('Modul N', () => unveraendert(async () => { erwarte(await layout(gut, N), 404, 'MODULE_NOT_FOUND'); }));
});

fall('OUT-014', 'P2', 'I', 'Leeres Layout', (v) => {
  v('Modul ohne Themen', async () => { erwarte(await layout([], F.M0), 200); });
  v('Modul mit Themen', () => unveraendert(async () => { erwarte(await layout([]), 409, 'LAYOUT_CHANGED'); }));
});

fall('OUT-015', 'P1', 'I', 'Layout-Rollback', (v) => {
  v('Fehler beim zweiten Positionsupdate', () => unveraendert(async () => {
    const s = steuerung.fehler(/UPDATE OutlinePlanning SET day_index/, { nr: 2 });
    erwarte(await layout([pos(F.O2, 1, 0), pos(F.O1, 2, 1)]), 500, 'LAYOUT_SAVE_FAILED');
    assert.equal(s.ausgeloest, 1);
    assert.equal(ressourcen.geholt, ressourcen.freigegeben);
  }));
});

fall('OUT-016', 'P2', 'O', 'Gleichzeitige Layouts', (v, offen) => {
  offen('zwei vollständige Layouts', 'Gilt Last-write-wins oder soll ein veralteter Stand abgelehnt werden?', async () => {
    const varianten = [[[F.O1, 0, 0], [F.O2, 0, 1]], [[F.O1, 3, 1], [F.O2, 3, 0]]];
    steuerung.barriere(/SELECT id FROM Module WHERE id = \? FOR UPDATE/);
    const r = await Promise.all(varianten.map((l) => layout(l.map((p) => pos(...p)))));
    steuerung.aus();
    const ende = JSON.stringify((await db('SELECT id,day_index,position FROM OutlinePlanning WHERE fk_module = ? ORDER BY id', [F.M1])).map((o) => Object.values(o)));
    assert.ok(varianten.map((x) => JSON.stringify(x)).includes(ende), `Mischzustand ${ende}`);
    return `beide HTTP ${r.map((x) => x.status).join('/')}, letzte Version gilt vollständig`;
  });
});

fall('OUT-017', 'P1', 'I', 'Thema löschen', (v) => {
  v('unverknüpft mit Placement', async () => {
    await db('INSERT INTO OutlinePlanningDay (fk_outline,fk_day,position) VALUES (?,?,1)', [F.O1, F.D1]);
    const fein = await db('SELECT * FROM DetailedPlanning');
    erwarte(await req('DELETE', `${P}/${F.O1}`), 204);
    assert.equal(await thema(F.O1), undefined);
    assert.deepEqual(await db('SELECT * FROM OutlinePlanningDay'), []);
    assert.deepEqual(await db('SELECT * FROM DetailedPlanning'), fein);
  });
  v('verknüpft', async () => { await db('UPDATE DetailedPlanning SET fk_outline_planning = ? WHERE id = ?', [F.O1, F.F1]); await unveraendert(async () => { erwarte(await req('DELETE', `${P}/${F.O1}`), 409, 'OUTLINE_LINKED'); }); });
  v('N', () => unveraendert(async () => { erwarte(await req('DELETE', `${P}/${N}`), 404, 'OUTLINE_NOT_FOUND'); }));
});

fall('OUT-018', 'P1', 'I', 'Klassenwechsel ist gesperrt', (v) => {
  for (const [n, b] of Object.entries({ 'nach C2': { courseId: F.C2 }, 'nach C3': { fk_course: F.C3 }, 'ohne Ziel': {} })) v(n, () => unveraendert(async () => { erwarte(await req('POST', `${P}/${F.O1}/move`, b), 409, 'MODULE_TOPIC_SHARED'); }));
});

fall('OUT-019', 'P2', 'I', 'DB-Fehler je Operation', (v) => {
  const faelle = [['GET', P, undefined, /FROM OutlinePlanning/, 'OUTLINES_LOAD_FAILED'], ['GET', `${P}/${F.O1}`, undefined, /FROM OutlinePlanning/, 'OUTLINE_LOAD_FAILED'], ['POST', P, { title: 'X', moduleId: F.M1 }, /INSERT INTO OutlinePlanning/, 'OUTLINE_CREATE_FAILED'],
    ['PUT', `${P}/${F.O1}`, { title: 'X' }, /UPDATE OutlinePlanning/, 'OUTLINE_UPDATE_FAILED'], ['DELETE', `${P}/${F.O1}`, undefined, /DELETE FROM OutlinePlanning WHERE/, 'OUTLINE_DELETE_FAILED']];
  for (const [m, p, b, muster, code] of faelle) v(code, () => unveraendert(async () => { steuerung.fehler(muster); erwarte(await req(m, p, b), 500, code); }));
});

fall('OUT-020', 'P1', 'I', 'Themen parallel anlegen', (v) => {
  v('zwei Themen im selben Modul', async () => {
    steuerung.barriere(/SELECT id FROM Module WHERE id = \? FOR UPDATE/);
    const r = await Promise.all([anlegen({ title: 'P1', moduleId: F.M1 }), anlegen({ title: 'P2', moduleId: F.M1 })]);
    assert.deepEqual(r.map((x) => erwarte(x, 201).position).sort(), [2, 3]);
  });
});
