// 6.6 Module und Lernziele
const { fall, start, assert, N, zeichen } = require('./helpers/environment');

const H = start('module');
const { F, req, erwarte, unveraendert, steuerung, ressourcen, db, eine } = H;

const P = '/api/modules';
const liste = async (q = '') => erwarte(await req('GET', `${P}${q}`), 200);
const ids = (b) => b.data.map((m) => m.id);
const modul = (id) => eine('SELECT id, code, title, `desc` FROM Module WHERE id = ?', [id]);
const ziele = async (id) => (await db('SELECT objective FROM ModuleLearningObjective WHERE fk_module = ? ORDER BY position', [id])).map((z) => z.objective);
const zieleSetzen = (id, learningObjectives) => req('PUT', `${P}/${id}/learning-objectives`, { learningObjectives });
const NEU = { code: 'NEU1', title: 'Neu', description: 'Text' };
const UNGUELTIGE_IDS = ['0', '-1', '1.5', 'abc', '01', '9007199254740993'];

fall('MOD-001', 'P1', 'I', 'Standardliste', (v) => {
  v('25 Module', async () => {
    await db('INSERT INTO Module (code,title) VALUES ?', [Array.from({ length: 22 }, (_, i) => [`X${i}`, `T${i}`])]);
    const b = await liste();
    assert.deepEqual(b.pagination, { page: 1, pageSize: 20, total: 25 });
    assert.equal(b.data.length, 20);
    assert.deepEqual(ids(b), [...ids(b)].sort((x, y) => y - x));
  });
});

fall('MOD-002', 'P2', 'I', 'Suche', (v) => {
  v('nach Code', async () => assert.deepEqual(ids(await liste('?search=M164')), [F.M1]));
  v('nach Titel', async () => assert.deepEqual(ids(await liste('?search=banken')), [F.M1]));
  v('leer ist ungefiltert', async () => assert.equal((await liste('?search=')).pagination.total, 3));
  v('kein Treffer', async () => { const b = await liste('?search=gibtesnicht'); assert.deepEqual([b.data, b.pagination.total], [[], 0]); });
  v('100 Zeichen', () => liste(`?search=${zeichen(100)}`));
  v('101 Zeichen', async () => { erwarte(await req('GET', `${P}?search=${zeichen(101)}`), 400, 'VALIDATION_ERROR'); });
});

fall('MOD-003', 'P2', 'I', 'Sortierung', (v) => {
  const erwartet = { code: [F.M0, F.M2, F.M1], title: [F.M1, F.M0, F.M2], updatedAt: [F.M0, F.M1, F.M2] };
  for (const [feld, auf] of Object.entries(erwartet)) {
    v(`${feld} asc`, async () => assert.deepEqual(ids(await liste(`?sortBy=${feld}&sortDirection=asc`)), auf));
    v(`${feld} desc`, async () => assert.deepEqual(ids(await liste(`?sortBy=${feld}&sortDirection=desc`)), [...auf].reverse()));
  }
  v('gleiche Titel: ID entscheidet', async () => {
    await db('UPDATE Module SET title = "Gleich"');
    assert.deepEqual(ids(await liste('?sortBy=title&sortDirection=asc')), [F.M0, F.M1, F.M2]);
    assert.deepEqual(ids(await liste('?sortBy=title&sortDirection=desc')), [F.M2, F.M1, F.M0]);
  });
});

fall('MOD-004', 'P2', 'I', 'Seiten', (v) => {
  v('page=1, pageSize=1', async () => { const b = await liste('?page=1&pageSize=1'); assert.deepEqual([ids(b), b.pagination.total], [[F.M2], 3]); });
  v('page=2, pageSize=1', async () => assert.deepEqual(ids(await liste('?page=2&pageSize=1')), [F.M1]));
  v('weit ausserhalb', async () => { const b = await liste('?page=999'); assert.deepEqual([b.data, b.pagination.total], [[], 3]); });
  v('pageSize=100', async () => assert.equal((await liste('?pageSize=100')).data.length, 3));
});

fall('MOD-005', 'P2', 'I', 'Ungültige Seitenwerte', (v) => {
  for (const f of ['page', 'pageSize']) for (const w of UNGUELTIGE_IDS) v(`${f}=${w}`, async () => { erwarte(await req('GET', `${P}?${f}=${w}`), 400, 'VALIDATION_ERROR'); });
  v('pageSize=101', async () => { erwarte(await req('GET', `${P}?pageSize=101`), 400, 'VALIDATION_ERROR'); });
  v('Offset-Überlauf', async () => { erwarte(await req('GET', `${P}?page=9007199254740991&pageSize=100`), 400, 'VALIDATION_ERROR'); });
});

fall('MOD-006', 'P2', 'I', 'Ungültige Query', (v) => {
  for (const q of ['foo=1', 'sortBy=id', 'sortBy=title;DROP TABLE Module', 'sortDirection=up', 'sortDirection=DESC', 'search[]=a', 'search[a]=b', 'search=a&search=b', 'page=1&page=2', 'sortBy=code&sortBy=title']) {
    v(q, () => unveraendert(async () => { erwarte(await req('GET', `${P}?${q.replace(/ /g, '%20')}`), 400, 'VALIDATION_ERROR'); }));
  }
});

fall('MOD-007', 'P1', 'I', 'Detail mit Statistik', (v) => {
  v('M1', async () => {
    await db('INSERT INTO ModuleLearningObjective (fk_module,objective,position) VALUES (?, "B", 1), (?, "A", 0)', [F.M1, F.M1]);
    await db('INSERT INTO DetailedPlanning (topic,dur_min,position,fk_course_day) VALUES ("x",5,1,?)', [F.D4]);
    const { data } = erwarte(await req('GET', `${P}/${F.M1}`), 200);
    assert.deepEqual(data.learningObjectives, ['A', 'B']);
    assert.deepEqual(data.statistics, { courseCount: 2, dayCount: 4, detailedEntryCount: 4 });
  });
});

fall('MOD-008', 'P2', 'I', 'Leeres Modul', (v) => {
  v('M0', async () => {
    const { data } = erwarte(await req('GET', `${P}/${F.M0}`), 200);
    assert.deepEqual(data, { id: F.M0, code: 'M000', title: 'Leeres Modul', description: 'leer', externalUrl: null, assessments: [], learningObjectives: [], createdAt: null, updatedAt: null, statistics: { courseCount: 0, dayCount: 0, detailedEntryCount: 0 } });
  });
});

fall('MOD-009', 'P2', 'I', 'Modul-IDs', (v) => {
  for (const [m, suffix, body] of [['GET', ''], ['PATCH', '', { title: 'X' }], ['DELETE', ''], ['PUT', '/learning-objectives', { learningObjectives: [] }]]) {
    for (const id of UNGUELTIGE_IDS) v(`${m} ${id}${suffix}`, () => unveraendert(async () => { erwarte(await req(m, `${P}/${id}${suffix}`, body), 400, 'VALIDATION_ERROR'); }));
    v(`${m} N${suffix}`, () => unveraendert(async () => { erwarte(await req(m, `${P}/${N}${suffix}`, body), 404, 'NOT_FOUND'); }));
  }
});

fall('MOD-010', 'P1', 'I', 'Modul erstellen', (v) => {
  v('Trim für code/title, description unverändert', async () => {
    const { data } = erwarte(await req('POST', P, { code: ' NEU1 ', title: ' Neu ', description: ' Text ' }), 201);
    assert.deepEqual(await modul(data.id), { id: data.id, code: 'NEU1', title: 'Neu', desc: ' Text ' });
    const { data: gelesen } = erwarte(await req('GET', `${P}/${data.id}`), 200);
    assert.deepEqual([gelesen.code, gelesen.title, gelesen.description], ['NEU1', 'Neu', ' Text ']);
  });
});

fall('MOD-011', 'P2', 'I', 'Pflichtfelder', (v) => {
  for (const f of ['code', 'title', 'description']) {
    const werte = { fehlt: undefined, Zahl: 5, Null: null, ...(f === 'description' ? {} : { leer: '', Leerzeichen: '  ' }) };
    for (const [n, w] of Object.entries(werte)) v(`${f} ${n}`, () => unveraendert(async () => {
      const b = erwarte(await req('POST', P, { ...NEU, [f]: w }), 400, 'VALIDATION_ERROR');
      assert.deepEqual(Object.keys(b.error.details.fields), [f]);
    }));
  }
  v("description='' ist zulässig", async () => { erwarte(await req('POST', P, { ...NEU, description: '' }), 201); });
});

fall('MOD-012', 'P2', 'I', 'Textgrenzen', (v) => {
  const grenzen = { code: 20, title: 100, description: 255 };
  for (const [m, pfad, status] of [['POST', P, 201], ['PATCH', `${P}/${F.M0}`, 200]]) {
    const b = (f, w) => (m === 'POST' ? { ...NEU, [f]: w } : { [f]: w });
    for (const [f, n] of Object.entries(grenzen)) {
      v(`${m} ${f} ${n}`, async () => { assert.equal(erwarte(await req(m, pfad, b(f, zeichen(n))), status).data[f], zeichen(n)); });
      v(`${m} ${f} ${n + 1}`, () => unveraendert(async () => { erwarte(await req(m, pfad, b(f, zeichen(n + 1))), 400, 'VALIDATION_ERROR'); }));
    }
    v(`${m} code 20 + Leerzeichen: Limit nach Trim`, async () => { erwarte(await req(m, pfad, b('code', ` ${zeichen(20)} `)), status); });
    v(`${m} description 254 + 2 Leerzeichen: Limit vor Trim`, () => unveraendert(async () => { erwarte(await req(m, pfad, b('description', ` ${zeichen(254)} `)), 400); }));
  }
});

fall('MOD-013', 'P2', 'I', 'Ungültiger Body beim Erstellen', (v) => {
  v('Zusatzfeld', () => unveraendert(async () => { erwarte(await req('POST', P, { ...NEU, id: 5 }), 400, 'VALIDATION_ERROR'); }));
  v('Array', () => unveraendert(async () => { erwarte(await req('POST', P, [NEU]), 400, 'VALIDATION_ERROR'); }));
  // express.json() lehnt null bereits im Parser ab, deshalb INVALID_JSON statt VALIDATION_ERROR.
  v('null', () => unveraendert(async () => { erwarte(await req('POST', P, null), 400, 'INVALID_JSON'); }));
});

fall('MOD-014', 'P1', 'I', 'Doppelter Modulcode', (v) => {
  v('POST', () => unveraendert(async () => { erwarte(await req('POST', P, { ...NEU, code: 'M164' }), 409, 'MODULE_CODE_EXISTS'); }));
  v('PATCH mit weiterem Feld', () => unveraendert(async () => { erwarte(await req('PATCH', `${P}/${F.M2}`, { title: 'Anders', code: 'M164' }), 409, 'MODULE_CODE_EXISTS'); }));
});

fall('MOD-015', 'P1', 'I', 'Einzelne Felder ändern', (v) => {
  for (const [f, w, s] of [['code', 'M999', 'code'], ['title', 'Neu', 'title'], ['description', 'Neu', 'desc'], ['description', '', 'desc']]) {
    v(`${f} = "${w}"`, async () => {
      erwarte(await zieleSetzen(F.M1, ['Z1', 'Z2']), 200);
      const vorher = await modul(F.M1);
      const { data } = erwarte(await req('PATCH', `${P}/${F.M1}`, { [f]: w }), 200);
      assert.equal(data[f], w);
      assert.deepEqual(data.learningObjectives, ['Z1', 'Z2']);
      assert.deepEqual(await modul(F.M1), { ...vorher, [s]: w });
    });
  }
});

fall('MOD-016', 'P2', 'I', 'Ungültiger Patch', (v) => {
  const faelle = { '{}': [{}, 'request'], 'unbekanntes Feld': [{ foo: 1 }, 'foo'], 'title Zahl': [{ title: 5 }, 'title'], 'description Zahl': [{ description: 5 }, 'description'], 'code leer': [{ code: ' ' }, 'code'], 'title leer': [{ title: '' }, 'title'] };
  for (const [n, [b, feld]] of Object.entries(faelle)) v(n, () => unveraendert(async () => {
    const r = erwarte(await req('PATCH', `${P}/${F.M1}`, b), 400, 'VALIDATION_ERROR');
    assert.ok(feld in r.error.details.fields);
  }));
});

fall('MOD-017', 'P2', 'I', 'externalUrl', (v) => {
  for (const w of ['https://a.example', 'http://a.example', null]) v(`${w}: gespeichert`, async () => { const result = erwarte(await req('PATCH', `${P}/${F.M1}`, { externalUrl: w, title: 'Neu' }), 200); assert.equal(result.data.externalUrl, w); const saved = erwarte(await req('GET', `${P}/${F.M1}`), 200); assert.equal(saved.data.externalUrl, w); });
  for (const w of ['/relativ', 'ftp://a.example', 'kein url', 5]) v(`${w}: 400`, () => unveraendert(async () => { erwarte(await req('PATCH', `${P}/${F.M1}`, { externalUrl: w, title: 'Neu' }), 400, 'VALIDATION_ERROR'); }));
});

fall('MOD-018', 'P1', 'I', 'Lernziele ersetzen', (v) => {
  v('setzen mit Trim, umsortieren, leeren', async () => {
    for (const [ein, aus] of [[[' A ', 'B'], ['A', 'B']], [['B', 'A'], ['B', 'A']], [[], []]]) {
      assert.deepEqual(erwarte(await zieleSetzen(F.M1, ein), 200).data.learningObjectives, aus);
      assert.deepEqual(await ziele(F.M1), aus);
    }
  });
});

fall('MOD-019', 'P2', 'I', 'Ungültige Lernziele', (v) => {
  const faelle = { 'Feld fehlt': {}, 'kein Array': { learningObjectives: 'A' }, 'leeres Ziel': { learningObjectives: [''] }, 'Whitespace-Ziel': { learningObjectives: ['A', '  '] }, 'Null als Ziel': { learningObjectives: [null] }, 'Zahl als Ziel': { learningObjectives: [5] }, Zusatzfeld: { learningObjectives: ['A'], x: 1 } };
  for (const [n, b] of Object.entries(faelle)) v(n, async () => {
    await zieleSetzen(F.M1, ['Alt']);
    await unveraendert(async () => { erwarte(await req('PUT', `${P}/${F.M1}/learning-objectives`, b), 400, 'VALIDATION_ERROR'); });
  });
});

fall('MOD-020', 'P1', 'I', 'Lernziele atomar', (v) => {
  v('INSERT-Fehler nach DELETE', async () => {
    await zieleSetzen(F.M1, ['Alt 1', 'Alt 2']);
    await unveraendert(async () => {
      const s = steuerung.fehler(/INSERT INTO ModuleLearningObjective/);
      erwarte(await zieleSetzen(F.M1, ['Neu']), 500, 'INTERNAL_ERROR');
      assert.equal(s.ausgeloest, 1);
    });
    assert.equal(ressourcen.geholt, ressourcen.freigegeben);
  });
});

fall('MOD-021', 'P1', 'I', 'Lernziele parallel', (v) => {
  v('zwei vollständige Listen', async () => {
    const [a, b] = [['A1', 'A2', 'A3'], ['B1', 'B2']];
    steuerung.barriere(/SELECT id FROM Module WHERE id = \? FOR UPDATE/);
    const r = await Promise.all([zieleSetzen(F.M1, a), zieleSetzen(F.M1, b)]);
    r.forEach((x) => erwarte(x, 200));
    const ende = JSON.stringify(await ziele(F.M1));
    assert.ok([JSON.stringify(a), JSON.stringify(b)].includes(ende), ende);
  });
});

fall('MOD-022', 'P2', 'O', 'Lernziele: Duplikate und Länge', (v, offen) => {
  offen('doppelte Ziele', 'Sind doppelte Lernziele erlaubt?', async () => `HTTP ${(await zieleSetzen(F.M1, ['A', 'A'])).status}`);
  // Spaltengrenze ist mit DDL 004 bekannt: TEXT = 65 535 Byte.
  v('65 535 Byte werden gespeichert', async () => { erwarte(await zieleSetzen(F.M1, [zeichen(65535)]), 200); });
  offen('65 536 Byte', 'Höchstlänge und Fehlercode festlegen (DDL: TEXT = 65 535 Byte)', async () => {
    await zieleSetzen(F.M1, ['Alt']);
    const r = await zieleSetzen(F.M1, [zeichen(65536)]);
    assert.deepEqual(await ziele(F.M1), ['Alt']);
    return `HTTP ${r.status} ${r.body?.error?.code}; alte Ziele erhalten`;
  });
});

fall('MOD-023', 'P1', 'I', 'Modul löschen', (v) => {
  v('leeres M0', async () => { erwarte(await req('DELETE', `${P}/${F.M0}`), 204); assert.equal(await modul(F.M0), undefined); });
  v('M1 mit Kursen', () => unveraendert(async () => { erwarte(await req('DELETE', `${P}/${F.M1}`), 409, 'MODULE_NOT_EMPTY'); }));
});

// Durch DDL entschieden: Themen → RESTRICT (Migration 010), Lernziele → CASCADE (004).
fall('MOD-024', 'P1', 'O', 'Modul ohne Kurse löschen (Vertrag laut DDL)', (v) => {
  v('mit Thema: 409, nichts gelöscht', async () => {
    await db('INSERT INTO OutlinePlanning (title,fk_module) VALUES ("T",?)', [F.M0]);
    await unveraendert(async () => { erwarte(await req('DELETE', `${P}/${F.M0}`), 409, 'MODULE_NOT_EMPTY'); });
  });
  v('mit Lernzielen: 204, keine Waisen', async () => {
    await zieleSetzen(F.M0, ['A']);
    erwarte(await req('DELETE', `${P}/${F.M0}`), 204);
    assert.deepEqual(await ziele(F.M0), []);
  });
});

fall('MOD-025', 'P2', 'I', 'DB-Fehler je Operation', (v) => {
  const id = `${P}/${F.M0}`;
  const faelle = {
    Liste: ['GET', P, undefined, /FROM Module m/], Detail: ['GET', id, undefined, /FROM Module WHERE/], Statistik: ['GET', id, undefined, /COUNT\(DISTINCT/],
    Erstellen: ['POST', P, NEU, /INSERT INTO Module /], Patch: ['PATCH', id, { title: 'X' }, /UPDATE Module/], Löschen: ['DELETE', id, undefined, /DELETE FROM Module WHERE/],
    Lernziele: ['PUT', `${id}/learning-objectives`, { learningObjectives: ['A'] }, /DELETE FROM ModuleLearning/],
  };
  for (const [n, [m, p, b, muster]] of Object.entries(faelle)) v(n, () => unveraendert(async () => {
    const s = steuerung.fehler(muster);
    erwarte(await req(m, p, b), 500, 'INTERNAL_ERROR');
    assert.equal(s.ausgeloest, 1);
    assert.equal(ressourcen.geholt, ressourcen.freigegeben);
  }));
  v('Löschen mit FK-Fehler: 409', () => unveraendert(async () => { steuerung.fehler(/DELETE FROM Module WHERE/, { code: 'ER_ROW_IS_REFERENCED_2' }); erwarte(await req('DELETE', id), 409, 'MODULE_NOT_EMPTY'); }));
  v('Patch mit FK-Fehler: 500', () => unveraendert(async () => { steuerung.fehler(/UPDATE Module/, { code: 'ER_NO_REFERENCED_ROW_2' }); erwarte(await req('PATCH', id, { title: 'X' }), 500, 'INTERNAL_ERROR'); }));
});

fall('MOD-026', 'P2', 'O', 'Änderungszeit', (v, offen) => {
  offen('nach Patch nach updatedAt sortieren', 'Echte Änderungszeit ausliefern? Spalte updated_at existiert seit Migration 006.', async () => {
    erwarte(await req('PATCH', `${P}/${F.M0}`, { title: 'Zuletzt geändert' }), 200);
    const b = await liste('?sortBy=updatedAt&sortDirection=desc');
    return `zuletzt geändertes Modul an Position ${ids(b).indexOf(F.M0) + 1} von 3, updatedAt=${b.data[0].updatedAt}`;
  });
});
