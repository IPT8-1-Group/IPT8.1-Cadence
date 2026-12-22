// 6.8 Kurstage und Zeitdaten
const { fall, start, assert, N } = require('./helpers/environment');

const H = start('kurstage');
const { F, req, erwarte, abgelehnt, unveraendert, steuerung, db, eine } = H;
const P = '/api/courses';
const sek = (iso) => Date.parse(iso) / 1000;
const tag = (id) => eine('SELECT id, date, start_time, end_time, fk_course_id FROM Course_day WHERE id = ?', [id]);
const anlegen = (b, kurs = F.C1) => req('POST', `${P}/${kurs}/days`, b);
const ROUTEN = { direkt: (id) => `${P}/days/${id}`, verschachtelt: (id) => `${P}/${F.C1}/days/${id}` };

fall('DAY-001', 'P1', 'I', 'Tage eines Kurses', (v) => {
  v('sortiert nach Datum und Startzeit', async () => {
    const { insertId: spaet } = await db('INSERT INTO Course_day (date,start_time,end_time,fk_course_id) VALUES (?, "13:00:00","15:30:00",?)', [sek('2026-11-02T00:00:00Z'), F.C1]);
    const { insertId: frueh } = await db('INSERT INTO Course_day (date,start_time,end_time,fk_course_id) VALUES (?, "08:00:00","09:00:00",?)', [sek('2026-10-01T00:00:00Z'), F.C1]);
    const b = erwarte(await req('GET', `${P}/${F.C1}/days`), 200);
    assert.deepEqual(b.map((d) => d.id), [frueh, F.D1, spaet, F.D2]);
    assert.deepEqual(b[2], { id: spaet, date: sek('2026-11-02T00:00:00Z'), startTime: '13:00:00', endTime: '15:30:00', courseId: F.C1, durationMin: 150 });
  });
});

fall('DAY-002', 'P2', 'I', 'Leere Tagesliste', (v) => {
  v('Kurs ohne Tage', async () => { await db('DELETE FROM Course_day WHERE fk_course_id = ?', [F.C1]); assert.deepEqual(erwarte(await req('GET', `${P}/${F.C1}/days`), 200), []); });
  v('Kurs N', async () => { assert.deepEqual(erwarte(await req('GET', `${P}/${N}/days`), 200), []); });
});

fall('DAY-003', 'P1', 'I', 'Einzelner Tag', (v) => {
  v('D1', async () => { assert.deepEqual(erwarte(await req('GET', `${P}/days/${F.D1}`), 200), { id: F.D1, date: sek('2026-11-02T00:00:00Z'), startTime: '08:15:00', endTime: '11:45:00', courseId: F.C1, durationMin: 210 }); });
  v('N', async () => { assert.deepEqual(erwarte(await req('GET', `${P}/days/${N}`), 404), { error: { code: 'COURSE_DAY_NOT_FOUND', message: 'Kurstag nicht gefunden' } }); });
});

fall('DAY-004', 'P1', 'I', 'Tag anlegen', (v) => {
  v('2026-12-10, 08:15–16:45', async () => {
    const b = erwarte(await anlegen({ date: '2026-12-10', startTime: '08:15:00', endTime: '16:45:00' }), 201);
    assert.deepEqual([b.date, b.durationMin, b.courseId], [sek('2026-12-10T00:00:00Z'), 510, F.C1]);
    assert.deepEqual(await tag(b.id), { id: b.id, date: b.date, start_time: '08:15:00', end_time: '16:45:00', fk_course_id: F.C1 });
  });
});

fall('DAY-005', 'P2', 'I', 'Standardwerte und Aliase', (v) => {
  v('ohne Zeiten', async () => { const b = erwarte(await anlegen({ date: '2026-12-10' }), 201); assert.deepEqual([b.startTime, b.endTime], ['08:15:00', '16:45:00']); });
  v('ohne Datum: jetzt in Sekunden', async () => { const b = erwarte(await anlegen({}), 201); assert.ok(Math.abs(b.date - Date.now() / 1000) <= 3); });
  v('Datum als Unixsekunden', async () => { assert.equal(erwarte(await anlegen({ date: 1790000000 }), 201).date, 1790000000); });
  v('start_time/end_time', async () => { assert.equal(erwarte(await anlegen({ start_time: '09:00:00', end_time: '10:00:00' }), 201).durationMin, 60); });
});

fall('DAY-006', 'P2', 'I', 'Tag für unbekannten Kurs', (v) => {
  v('N', () => unveraendert(async () => { assert.deepEqual(erwarte(await anlegen({ date: '2026-12-10' }, N), 404), { error: { code: 'COURSE_NOT_FOUND', message: 'Kurs nicht gefunden' } }); }));
});

fall('DAY-007', 'P2', 'S', 'Ungültige Datums- und Zeitwerte', (v) => {
  const faelle = { 'Datum "2026-13-45"': { date: '2026-13-45' }, 'Datum "morgen"': { date: 'morgen' }, 'date=0': { date: 0 }, 'Millisekunden': { date: 1790000000000 }, 'Zeit 25:00': { startTime: '25:00:00', endTime: '26:00:00' }, 'Zeit "abc"': { startTime: 'abc' }, 'Ende vor Start': { startTime: '12:00:00', endTime: '08:00:00' }, 'Ende gleich Start': { startTime: '08:00:00', endTime: '08:00:00' } };
  for (const [n, b] of Object.entries(faelle)) {
    v(`POST ${n}`, () => unveraendert(async () => { abgelehnt(await anlegen({ date: '2026-12-10', ...b }), 400); }));
    v(`PUT ${n}`, () => unveraendert(async () => { abgelehnt(await req('PUT', `${P}/days/${F.D1}`, b), 400); }));
  }
});

fall('DAY-008', 'P1', 'I', 'Einzelne Felder ändern', (v) => {
  for (const [r, pfad] of Object.entries(ROUTEN)) {
    for (const [f, w, spalte, gespeichert, dauer] of [['date', '2026-12-24', 'date', sek('2026-12-24T00:00:00Z'), 210], ['startTime', '09:15:00', 'start_time', '09:15:00', 150], ['endTime', '12:45:00', 'end_time', '12:45:00', 270]]) {
      v(`${r} · ${f}`, async () => {
        const vorher = await tag(F.D1);
        assert.equal(erwarte(await req('PUT', pfad(F.D1), { [f]: w }), 200).durationMin, dauer);
        assert.deepEqual(await tag(F.D1), { ...vorher, [spalte]: gespeichert });
      });
    }
  }
});

fall('DAY-009', 'P1', 'S', 'Tag über falschen Kurs ansprechen', (v) => {
  for (const m of ['PUT', 'DELETE']) v(`${m} /courses/C3/days/D1`, () => unveraendert(async () => { abgelehnt(await req(m, `${P}/${F.C3}/days/${F.D1}`, m === 'PUT' ? { startTime: '09:00:00' } : undefined), 403, 404); }));
});

fall('DAY-010', 'P2', 'I', 'Sonderfälle beim Ändern', (v) => {
  v('N', () => unveraendert(async () => { erwarte(await req('PUT', `${P}/days/${N}`, { startTime: '09:00:00' }), 404); }));
  v('{} für D1', () => unveraendert(async () => { erwarte(await req('PUT', `${P}/days/${F.D1}`, {}), 200); }));
});

fall('DAY-011', 'P1', 'I', 'Tag löschen', (v) => {
  for (const [r, pfad] of Object.entries(ROUTEN)) {
    v(`${r} · D2 ohne Beziehungen`, async () => { erwarte(await req('DELETE', pfad(F.D2)), 204); erwarte(await req('GET', `${P}/days/${F.D2}`), 404); });
    v(`${r} · N`, () => unveraendert(async () => { erwarte(await req('DELETE', pfad(N)), 204); }));
  }
});

// Durch DDL entschieden: ON DELETE CASCADE auf Placements und Feinplanung.
fall('DAY-012', 'P1', 'O', 'Tag mit Beziehungen löschen (Vertrag laut DDL: Kaskade)', (v) => {
  v('D1 mit Placement und Feinplanung', async () => {
    await db('INSERT INTO OutlinePlanningDay (fk_outline,fk_day,position) VALUES (?,?,1),(?,?,1)', [F.O1, F.D1, F.O2, F.D2]);
    const { insertId } = await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ("bleibt",5,1,?)', [F.D2]);
    erwarte(await req('DELETE', `${P}/days/${F.D1}`), 204);
    assert.deepEqual((await db('SELECT fk_day FROM OutlinePlanningDay')).map((d) => d.fk_day), [F.D2]);
    assert.deepEqual((await db('SELECT id FROM DetailedPlanning')).map((d) => d.id), [insertId]);
    assert.equal((await db('SELECT id FROM OutlinePlanning')).length, 3);
  });
});

fall('DAY-013', 'P2', 'I', 'DB-Fehler je Operation', (v) => {
  const faelle = [['GET', `${P}/${F.C1}/days`, undefined, /FROM Course_day/, 'Fehler beim Laden der Kurstage'], ['GET', `${P}/days/${F.D1}`, undefined, /FROM Course_day/, 'Fehler beim Laden des Kurstags'], ['POST', `${P}/${F.C1}/days`, {}, /INSERT INTO Course_day/, 'Fehler beim Anlegen des Kurstags'],
    ['PUT', `${P}/days/${F.D1}`, {}, /UPDATE Course_day/, 'Fehler beim Aktualisieren des Kurstags'], ['DELETE', `${P}/days/${F.D1}`, undefined, /DELETE FROM Course_day/, 'Fehler beim Löschen des Kurstags']];
  for (const [m, p, b, muster, text] of faelle) v(text, () => unveraendert(async () => {
    steuerung.fehler(muster);
    const result = erwarte(await req(m, p, b), 500);
    assert.equal(result.error.message, text);
    assert.equal(typeof result.error.code, 'string');
    steuerung.aus();
    erwarte(await req('GET', P), 200);
  }));
});

fall('DAY-014', 'P2', 'O', 'Zeitumstellung und Gleichstand', (v, offen) => {
  for (const d of ['2026-03-29', '2026-10-25']) offen(`Datum ${d}`, 'Zeitzone des gespeicherten Datums festlegen', async () => {
    const { date } = erwarte(await anlegen({ date: d }), 201);
    const schweiz = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date(date * 1000));
    assert.equal(schweiz, d, 'Tagesverschiebung in Schweizer Zeit');
    return `gespeichert als Mitternacht UTC (${date}), Schweizer Datum bleibt ${schweiz}`;
  });
  offen('gleiches Datum und gleiche Startzeit', 'Reihenfolge bei Gleichstand festlegen', async () => {
    await anlegen({ date: '2026-12-10' }); await anlegen({ date: '2026-12-10' });
    return 'Kursliste sortiert nur nach date,start_time; Themenzuordnung zusätzlich nach id';
  });
});
