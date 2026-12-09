const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const pool = require('../src/confing/database');
const { JWT_SECRET } = require('../src/middlewares/authMiddleware');

let server;
let baseUrl;
let adminToken;

async function req(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json, headers: res.headers };
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  const [admins] = await pool.query('SELECT id, email, role FROM `User` WHERE role = "admin" AND active = 1 LIMIT 1');
  assert.ok(admins[0], 'Aktiver Admin in der DB erforderlich');
  adminToken = jwt.sign({ id: admins[0].id, email: admins[0].email, role: admins[0].role }, JWT_SECRET, { expiresIn: '1h' });
});

after(async () => {
  if (server) server.close();
  await pool.end();
});

describe('HTTP, Auth & Rollen', () => {
  it('blockiert geschuetzte Routen ohne Token und beantwortet 404/CORS', async () => {
    for (const path of ['/api/modules', '/api/courses', '/api/grobplanung', '/api/feinplanung', '/api/admin/users']) {
      const res = await req('GET', path);
      assert.equal(res.status, 401);
    }

    const notFound = await req('GET', '/api/gibt-es-nicht');
    assert.equal(notFound.status, 404);

    const opt = await fetch(`${baseUrl}/api/auth/login`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } });
    assert.equal(opt.status, 204);
  });

  it('prueft Login, /me und Admin-Zugriff', async () => {
    const bad = await req('POST', '/api/auth/login', { email: 'tester@example.com', password: 'falsch' });
    assert.equal(bad.status, 401);

    const me = await req('GET', '/api/auth/me', null, adminToken);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.role, 'admin');
    assert.equal(me.body.user.password_hash, undefined);
  });
});

describe('Zugangsanfragen, Passwoerter & Benutzerverwaltung', () => {
  const email = `be_test_${Date.now()}@schule.ch`;

  after(async () => {
    await pool.query('DELETE FROM AccessRequest WHERE email = ?', [email]);
    await pool.query('DELETE FROM `User` WHERE email = ?', [email]);
  });

  it('durchlaeuft Anfrage, Genehmigung, 24h-Ablauf, Passwort-Setzen und Deaktivierung', async () => {
    // 1. Anfrage stellen + Duplikat ablehnen
    const sub = await req('POST', '/api/access-requests', {
      firstName: 'Test',
      lastName: 'User',
      email,
      institution: 'SLUZ',
      jobTitle: 'Lehrperson',
    });
    assert.equal(sub.status, 201);

    const dup = await req('POST', '/api/access-requests', {
      firstName: 'Test',
      lastName: 'User',
      email,
      institution: 'SLUZ',
      jobTitle: 'Lehrperson',
    });
    assert.equal(dup.status, 409);

    // 2. Genehmigen + 24h Ablauf simulieren
    const app1 = await req('POST', `/api/admin/access-requests/${sub.body.id}/approve`, null, adminToken);
    assert.equal(app1.status, 200);
    assert.ok(app1.body.setPasswordToken);

    await pool.query('UPDATE `User` SET reset_token_expires = DATE_SUB(NOW(), INTERVAL 25 HOUR) WHERE email = ?', [email]);
    const list = await req('GET', '/api/admin/access-requests', null, adminToken);
    const reopened = list.body.find((r) => r.id === sub.body.id);
    assert.equal(reopened.status, 'pending');
    assert.equal(reopened.linkExpired, true);

    // 3. Erneut genehmigen & Passwort setzen (einmalig)
    const app2 = await req('POST', `/api/admin/access-requests/${sub.body.id}/approve`, null, adminToken);
    assert.equal(app2.status, 200);

    const setPw = await req('POST', '/api/auth/set-password', { token: app2.body.setPasswordToken, password: 'NewUser123!' });
    assert.equal(setPw.status, 200);

    const reuse = await req('POST', '/api/auth/set-password', { token: app2.body.setPasswordToken, password: 'OtherUser123!' });
    assert.equal(reuse.status, 400);

    // 4. Login als normaler User -> kein Admin-Zugriff (403) + Passwort aendern
    const login = await req('POST', '/api/auth/login', { email, password: 'NewUser123!' });
    assert.equal(login.status, 200);
    const userToken = login.body.token;
    const userId = login.body.user.id;

    const forbidden = await req('GET', '/api/admin/users', null, userToken);
    assert.equal(forbidden.status, 403);

    const chPw = await req('POST', '/api/auth/change-password', { oldPassword: 'NewUser123!', newPassword: 'Changed123!' }, userToken);
    assert.equal(chPw.status, 200);

    // 5. Selbstdeaktivierung verboten (400), fremden User deaktivieren -> sofort 401
    const me = await req('GET', '/api/auth/me', null, adminToken);
    const selfDeact = await req('PATCH', `/api/admin/users/${me.body.user.id}`, { active: false }, adminToken);
    assert.equal(selfDeact.status, 400);

    const deact = await req('PATCH', `/api/admin/users/${userId}`, { active: false }, adminToken);
    assert.equal(deact.status, 200);

    const afterDeact = await req('GET', '/api/auth/me', null, userToken);
    assert.equal(afterDeact.status, 401);
  });
});

describe('Module, Kurse, Grob- und Feinplanung', () => {
  let modId;
  let courseId;
  let day1Id;
  let day2Id;

  after(async () => {
    if (modId) await pool.query('DELETE FROM OutlinePlanning WHERE fk_module = ?', [modId]);
    if (courseId) await pool.query('DELETE FROM Course WHERE id = ?', [courseId]);
    if (modId) await pool.query('DELETE FROM Module WHERE id = ?', [modId]);
  });

  it('erstellt Modul, Lernziele, Kurs, Tage, Grobplanung und verschiebt Feinplanung', async () => {
    // 1. Modul + Lernziele
    const mod = await req('POST', '/api/modules', { code: `T${Date.now() % 100000}`, title: 'Testmodul', description: 'Desc' }, adminToken);
    assert.equal(mod.status, 201);
    modId = mod.body.data.id;

    const goals = await req('PUT', `/api/modules/${modId}/learning-objectives`, { learningObjectives: ['Ziel 1', 'Ziel 2'] }, adminToken);
    assert.equal(goals.status, 200);
    assert.deepEqual(goals.body.data.learningObjectives, ['Ziel 1', 'Ziel 2']);

    // 2. Kurs + 2 Kurstage
    const course = await req('POST', '/api/courses', { title: 'Testkurs', fk_module_id: modId }, adminToken);
    assert.equal(course.status, 201);
    courseId = course.body.id;

    const d1 = await req('POST', `/api/courses/${courseId}/days`, { date: '2026-12-10', startTime: '08:15', endTime: '11:45' }, adminToken);
    const d2 = await req('POST', `/api/courses/${courseId}/days`, { date: '2026-12-17', startTime: '08:15', endTime: '11:45' }, adminToken);
    assert.equal(d1.status, 201);
    assert.equal(d2.status, 201);
    day1Id = d1.body.id;
    day2Id = d2.body.id;

    // 3. Modul mit Kurs darf nicht geloescht werden (409)
    const delMod = await req('DELETE', `/api/modules/${modId}`, null, adminToken);
    assert.equal(delMod.status, 409);

    // 4. Grobplanung erstellen
    const grob = await req('POST', '/api/grobplanung', { title: 'Thema A', fk_module: modId, fk_course: courseId }, adminToken);
    assert.equal(grob.status, 201);

    // 5. Feinplanung erstellen, umsortieren und verschieben
    const f1 = await req('POST', '/api/feinplanung', { topic: 'Einstieg', dur_min: 15, fk_course_day: day1Id }, adminToken);
    const f2 = await req('POST', '/api/feinplanung', { topic: 'Uebung', dur_min: 30, fk_course_day: day1Id }, adminToken);
    assert.equal(f1.status, 201);
    assert.equal(f2.status, 201);

    const reordered = await req('POST', '/api/feinplanung/reorder', { dayId: day1Id, orderedIds: [f2.body.id, f1.body.id] }, adminToken);
    assert.equal(reordered.status, 200);
    assert.equal(reordered.body.entries[0].id, f2.body.id);
    assert.equal(reordered.body.summary.totalDurationMin, 45);

    const moved = await req('POST', `/api/feinplanung/${f1.body.id}/move`, { targetDayId: day2Id }, adminToken);
    assert.equal(moved.status, 200);
    assert.equal(moved.body.fk_course_day, day2Id);
  });
});
