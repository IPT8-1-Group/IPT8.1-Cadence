// 6.7 Kurse
const { fall, start, assert, N, zeichen } = require('./helpers/environment');

const H = start('kurse');
const { F, req, erwarte, abgelehnt, unveraendert, steuerung, db, eine } = H;
const P = '/api/courses';
const kurs = (id) => eine('SELECT id, title, `desc`, fk_module_id FROM Course WHERE id = ?', [id]);

fall('CRS-001', 'P1', 'I', 'Kursliste', (v) => {
  v('mehrere', async () => {
    const b = erwarte(await req('GET', P), 200);
    assert.deepEqual(b.sort((x, y) => x.id - y.id), [
      { id: F.C1, title: 'Klasse 1', desc: 'c1', fk_module_id: F.M1 }, { id: F.C2, title: 'Klasse 2', desc: 'c2', fk_module_id: F.M1 }, { id: F.C3, title: 'Klasse 3', desc: 'c3', fk_module_id: F.M2 }]);
  });
  v('keine', async () => { await db('DELETE FROM Course'); assert.deepEqual(erwarte(await req('GET', P), 200), []); });
});

fall('CRS-002', 'P1', 'I', 'Kursdetail', (v) => {
  v('C1 mit Tagen', async () => { const b = erwarte(await req('GET', `${P}/${F.C1}`), 200); assert.equal(b.title, 'Klasse 1'); assert.deepEqual(b.days.map((d) => d.id), [F.D1, F.D2]); });
  v('N', async () => { erwarte(await req('GET', `${P}/${N}`), 404, 'COURSE_NOT_FOUND'); });
});

fall('CRS-003', 'P1', 'I', 'Kurs erstellen', (v) => {
  for (const alias of ['moduleId', 'fk_module_id']) v(alias, async () => {
    const b = erwarte(await req('POST', P, { title: 'Neu', desc: 'D', [alias]: F.M1 }), 201);
    assert.deepEqual(await kurs(b.id), { id: b.id, title: 'Neu', desc: 'D', fk_module_id: F.M1 });
    assert.equal(b.fk_module_id, F.M1);
  });
  for (const [n, d] of [['fehlt', undefined], ['leer', '']]) v(`desc ${n} wird null`, async () => {
    const b = erwarte(await req('POST', P, { title: 'Neu', desc: d, moduleId: F.M1 }), 201);
    assert.deepEqual([b.desc, (await kurs(b.id)).desc], [null, null]);
  });
});

fall('CRS-004', 'P2', 'I', 'Pflichtfelder', (v) => {
  for (const [n, b] of Object.entries({ 'title fehlt': { moduleId: F.M1 }, 'title leer': { title: '', moduleId: F.M1 }, 'Modul fehlt': { title: 'X' }, 'Modul leer': { title: 'X', moduleId: '' } })) {
    v(n, () => unveraendert(async () => { erwarte(await req('POST', P, b), 400, 'REQUIRED_FIELDS_MISSING'); }));
  }
});

fall('CRS-005', 'P2', 'S', 'Ungültige Werte beim Erstellen', (v) => {
  const faelle = { 'Whitespace-Titel': { title: '   ' }, 'Titel Zahl': { title: 5 }, 'Titel Array': { title: ['a'] }, 'Titel Objekt': { title: { a: 1 } }, 'desc Zahl': { desc: 5 }, 'Modul 0': { moduleId: 0 }, 'Modul -1': { moduleId: -1 }, 'Modul 11.4': { moduleId: 11.4 }, 'Modul "abc"': { moduleId: 'abc' } };
  for (const [n, b] of Object.entries(faelle)) v(n, () => unveraendert(async () => { abgelehnt(await req('POST', P, { title: 'X', moduleId: F.M1, ...b }), 400); }));
  v('Modul N', () => unveraendert(async () => { abgelehnt(await req('POST', P, { title: 'X', moduleId: N }), 404); }));
});

fall('CRS-006', 'P2', 'O', 'Widersprüche und Längen', (v, offen) => {
  offen('fk_module_id und moduleId verschieden', 'Welcher Alias gilt bei Widerspruch?', async () => `fk_module_id gewinnt: ${erwarte(await req('POST', P, { title: 'X', fk_module_id: F.M1, moduleId: F.M2 }), 201).fk_module_id === F.M1}`);
  // Längen sind mit der DDL bekannt: title 100, desc 255.
  v('title 100 / desc 255 Zeichen werden gespeichert', async () => { erwarte(await req('POST', P, { title: zeichen(100), desc: zeichen(255), moduleId: F.M1 }), 201); });
  for (const [n, b] of Object.entries({ 'title 101': { title: zeichen(101) }, 'desc 256': { desc: zeichen(256) } })) {
    offen(n, 'Fehlercode bei Überlänge festlegen', () => unveraendert(async () => `HTTP ${(await req('POST', P, { title: 'X', moduleId: F.M1, ...b })).status}, nichts gespeichert`));
  }
});

fall('CRS-007', 'P1', 'I', 'Kurs ändern', (v) => {
  v('title und desc', async () => {
    const b = erwarte(await req('PUT', `${P}/${F.C1}`, { title: 'Neu', desc: 'D' }), 200);
    assert.deepEqual([b.title, b.desc, b.days.length], ['Neu', 'D', 2]);
    assert.deepEqual(await kurs(F.C1), { id: F.C1, title: 'Neu', desc: 'D', fk_module_id: F.M1 });
  });
  v('N', () => unveraendert(async () => { erwarte(await req('PUT', `${P}/${N}`, { title: 'Neu', desc: 'D' }), 404, 'COURSE_NOT_FOUND'); }));
});

fall('CRS-008', 'P2', 'S', 'Ungültige Änderung', (v) => {
  for (const [n, b] of Object.entries({ 'Titel leer': { title: '', desc: 'D' }, 'Titel Whitespace': { title: '  ', desc: 'D' }, 'Titel Zahl': { title: 5, desc: 'D' }, 'Titel fehlt': { desc: 'D' }, 'leeres Objekt': {} })) {
    v(n, () => unveraendert(async () => { abgelehnt(await req('PUT', `${P}/${F.C1}`, b), 400); }));
  }
  v('desc fehlt: bisheriger Wert geht nicht still verloren', async () => {
    const r = await req('PUT', `${P}/${F.C1}`, { title: 'Neu' });
    assert.ok([200, 400].includes(r.status));
    assert.equal((await kurs(F.C1)).desc, 'c1', 'desc wurde unbeabsichtigt auf NULL gesetzt');
  });
});

fall('CRS-009', 'P1', 'I', 'Kurs löschen', (v) => {
  v('ohne Beziehungen', async () => {
    const { insertId } = await db('INSERT INTO Course (title,fk_module_id) VALUES ("L",?)', [F.M1]);
    erwarte(await req('DELETE', `${P}/${insertId}`), 204);
    erwarte(await req('GET', `${P}/${insertId}`), 404);
  });
  v('N', () => unveraendert(async () => { erwarte(await req('DELETE', `${P}/${N}`), 204); }));
});

// Durch DDL entschieden: ON DELETE CASCADE auf Tage, Placements und Feinplanung.
fall('CRS-010', 'P1', 'O', 'Kurs mit Beziehungen löschen (Vertrag laut DDL: Kaskade)', (v) => {
  v('Tage, Placements und Feinplanung von C1', async () => {
    await db('INSERT INTO OutlinePlanningDay (fk_outline,fk_day,position) VALUES (?,?,1),(?,?,1)', [F.O1, F.D1, F.O1, F.D4]);
    const themen = await db('SELECT * FROM OutlinePlanning ORDER BY id');
    erwarte(await req('DELETE', `${P}/${F.C1}`), 204);
    assert.deepEqual((await db('SELECT id FROM Course_day ORDER BY id')).map((d) => d.id), [F.D3, F.D4, F.D5]);
    assert.deepEqual((await db('SELECT fk_day FROM OutlinePlanningDay')).map((d) => d.fk_day), [F.D4]);
    assert.equal((await db('SELECT id FROM DetailedPlanning')).length, 0);
    assert.deepEqual(await db('SELECT * FROM OutlinePlanning ORDER BY id'), themen);
  });
});

fall('CRS-011', 'P2', 'I', 'DB-Fehler je Operation', (v) => {
  const faelle = [['GET', P, undefined, /FROM Course$/, 'COURSES_LOAD_FAILED'], ['GET', `${P}/${F.C1}`, undefined, /FROM Course WHERE/, 'COURSE_LOAD_FAILED'], ['POST', P, { title: 'X', moduleId: F.M1 }, /INSERT INTO Course /, 'COURSE_CREATE_FAILED'],
    ['PUT', `${P}/${F.C1}`, { title: 'X', desc: 'x' }, /UPDATE Course /, 'COURSE_UPDATE_FAILED'], ['DELETE', `${P}/${F.C1}`, undefined, /DELETE FROM Course /, 'COURSE_DELETE_FAILED']];
  for (const [m, p, b, muster, code] of faelle) v(code, () => unveraendert(async () => { steuerung.fehler(muster); erwarte(await req(m, p, b), 500, code); }));
});
