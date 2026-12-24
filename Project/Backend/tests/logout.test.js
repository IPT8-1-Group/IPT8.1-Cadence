'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const express = require('express');
const jwt = require('jsonwebtoken');
const sendError = require('../src/utils/apiError');

const secret = 'local-regression-fixture-only-not-a-production-secret';

function loadSource(relative, overrides) {
  const filename = path.resolve(__dirname, relative);
  const realRequire = createRequire(filename);
  const sandbox = {
    module: { exports: {} },
    require(name) {
      return Object.hasOwn(overrides, name) ? overrides[name] : realRequire(name);
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

// Real controllers, service, model, JWT library and auth middleware; only SQL is isolated.
async function fixture(t) {
  const sessions = new Map([
    [11, { id: 11, fk_user_id: 1, public_key: 'key-11' }],
    [12, { id: 12, fk_user_id: 1, public_key: 'key-12' }],
    [21, { id: 21, fk_user_id: 2, public_key: 'key-21' }],
  ]);
  const users = [
    { id: 1, email: 'one@example.test', role: 'user', active: true },
    { id: 2, email: 'two@example.test', role: 'user', active: true },
  ];
  const pool = {
    async query(sql, values) {
      if (sql.startsWith('DELETE FROM `Token`')) {
        const row = sessions.get(values[0]);
        const matches = row && (values.length === 1 || row.fk_user_id === values[1]);
        if (matches) sessions.delete(row.id);
        return [{ affectedRows: matches ? 1 : 0 }];
      }
      if (sql.includes('JOIN `Token`')) {
        const user = users.find(user => user.email === values[0]);
        return [[...sessions.values()].filter(row => row.fk_user_id === user?.id)];
      }
      if (sql.includes('FROM `Token`')) {
        const row = sessions.get(values[0]);
        return [[row].filter(row => row && row.fk_user_id === values[1])];
      }
      if (sql.includes('FROM `User`')) {
        return [users.filter(user => user.id === values[0]).map(user => ({ ...user }))];
      }
      throw new Error('Unexpected test query');
    },
  };
  const model = loadSource('../src/models/authModel.js', {
    '../utils/transaction': { db: pool },
  });
  const service = loadSource('../src/services/authService.js', {
    '../models/authModel': model,
    '../config/auth': { JWT_SECRET: secret },
    '../utils/crypto': { verifyKeyPair: (publicKey, privateKey) => publicKey === privateKey },
  });
  const controller = loadSource('../src/controllers/authController.js', {
    '../models/authModel': model,
    '../services/authService': service,
    '../utils/apiError': sendError,
  });
  const middleware = loadSource('../src/middlewares/authMiddleware.js', {
    '../config/database': pool,
    '../config/auth': { JWT_SECRET: secret },
    '../services/authService': service,
    '../utils/apiError': sendError,
  });
  const app = express();
  app.use(express.json());
  app.post('/logout', controller.logout);
  app.get('/me', middleware.requireAuth, (req, res) => res.json({ user: req.user }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = 'http://127.0.0.1:' + server.address().port;
  const token = (id = 1, sid = 11) => jwt.sign({ id, sid }, secret, { expiresIn: '1h' });
  async function request(endpoint, accessToken, body, headers = {}) {
    if (accessToken !== undefined) headers.Authorization = 'Bearer ' + accessToken;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + endpoint, {
      method: endpoint === '/logout' ? 'POST' : 'GET',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  return { sessions, token, request };
}

test('logout after reload needs only JWT and immediately revokes exactly that session', async t => {
  const { sessions, token, request } = await fixture(t);
  const old = token();
  assert.equal((await request('/me', old)).status, 200);
  assert.equal((await request('/logout', old)).status, 200);
  assert.equal((await request('/me', old)).status, 401);
  assert.deepEqual([...sessions.keys()], [12, 21]);
  assert.equal((await request('/me', token(1, 12))).status, 200);
  assert.equal((await request('/me', token(2, 21))).status, 200);
  assert.equal((await request('/logout', old)).status, 401);
});

test('logout rejects invalid or sessionless credentials without deleting other sessions', async t => {
  const { sessions, request } = await fixture(t);
  for (const token of [
    'invalid',
    jwt.sign({ id: 1 }, secret),
    jwt.sign({ id: 1, sid: '11' }, secret),
    jwt.sign({ id: 1, sid: 21 }, secret),
    jwt.sign({ id: 1, sid: 11 }, secret, { expiresIn: -1 }),
  ]) {
    assert.equal((await request('/logout', token)).status, 401);
    assert.deepEqual([...sessions.keys()], [11, 12, 21]);
  }
});

test('logout supports x-auth-token and rejects malformed bearer headers', async t => {
  const { sessions, token, request } = await fixture(t);
  const bad = await request('/logout', undefined, undefined, { Authorization: 'Bearer' });
  assert.equal(bad.status, 401);
  assert.equal((await request('/logout', undefined, undefined, { 'x-auth-token': token() })).status, 200);
  assert.deepEqual([...sessions.keys()], [12, 21]);
});

test('legacy key logout remains compatible but invalid bearer cannot fall back to it', async t => {
  const { sessions, request } = await fixture(t);
  const body = { email: 'one@example.test', private_key: 'key-11' };
  assert.equal((await request('/logout', 'invalid', body)).status, 401);
  assert.equal(sessions.has(11), true);
  assert.equal((await request('/logout', undefined, body)).status, 200);
  assert.deepEqual([...sessions.keys()], [12, 21]);
});
