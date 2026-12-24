'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sendError = require('../src/utils/apiError');

// Exercise the real controller with an isolated model; no production DB required.
function fixture() {
  const state = { writes: 0, transactions: 0, tokenDeletions: 0 };
  const user = { id: 2, role: 'user', active: true, jobTitle: 'Dozentin' };
  const model = {
    async findUserById() { return { ...user }; },
    async transaction(callback) { state.transactions++; return callback(); },
    async deleteTokensForUser() { state.tokenDeletions++; },
    async updateUser(id, fields) {
      state.writes++;
      state.fields = fields;
      return { ...user, ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) };
    },
  };
  const filename = path.resolve(__dirname, '../src/controllers/adminController.js');
  const sandbox = {
    module: { exports: {} },
    require(name) {
      if (name === '../models/authModel') return model;
      if (name === '../utils/apiError') return sendError;
      throw new Error('Unexpected controller dependency: ' + name);
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  async function update(body) {
    await sandbox.module.exports.updateUser({ params: { id: '2' }, user: { id: 1 }, body }, res);
    return res;
  }
  return { state, update };
}

for (const role of ['admin', 'user']) {
  test('admin can assign supported role: ' + role, async () => {
    const { state, update } = fixture();
    const res = await update({ role });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.role, role);
    assert.equal(state.writes, 1);
    assert.equal(res.body.jobTitle, 'Dozentin');
  });
}

for (const role of ['teacher', 'student', 'chef', '', null, 1, true, {}]) {
  test('unsupported role is rejected without writes: ' + JSON.stringify(role), async () => {
    const { state, update } = fixture();
    const res = await update({ role, active: false });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error.code, 'INVALID_USER');
    assert.equal(state.writes, 0);
    assert.equal(state.transactions, 0);
    assert.equal(state.tokenDeletions, 0);
  });
}

test('profile update without role still accepts a separate job title', async () => {
  const { state, update } = fixture();
  const res = await update({ jobTitle: 'Student' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.role, 'user');
  assert.equal(res.body.jobTitle, 'Student');
  assert.equal(state.writes, 1);
});
