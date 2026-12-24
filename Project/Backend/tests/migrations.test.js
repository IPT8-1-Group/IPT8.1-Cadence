'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { splitSql, readMigrations, runMigrations } = require('../src/scripts/migrate');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-migrate-'));
  fs.mkdirSync(path.join(directory, 'changes'));
  fs.writeFileSync(path.join(directory, 'create.sql'), 'CREATE TABLE Example (id INT);');
  fs.writeFileSync(path.join(directory, 'changes/001_column.sql'), 'ALTER TABLE Example ADD value INT;');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function database() {
  const state = { history: [], statements: [], tables: [], acquired: 1, ended: 0, released: 0 };
  const connection = {
    async query(sql, values = []) {
      if (sql.startsWith('SELECT GET_LOCK')) return [[{ acquired: state.acquired }]];
      if (sql.startsWith('SELECT RELEASE_LOCK')) { state.released++; return [[]]; }
      if (sql.includes('@@SESSION.sql_mode')) return [[{ sql_mode: state.sqlMode || 'STRICT_TRANS_TABLES' }]];
      if (sql.includes('information_schema.TABLES')) return [state.tables.map((name) => ({ name }))];
      if (sql.startsWith('CREATE TABLE IF NOT EXISTS SchemaMigration')) return [[]];
      if (sql.startsWith('SELECT name, checksum')) return [[...state.history].sort((a, b) => a.name.localeCompare(b.name))];
      if (sql.startsWith('INSERT INTO SchemaMigration')) {
        state.history.push({ name: values[0], checksum: values[1], status: sql.includes("'running'") ? 'running' : 'applied' });
        return [[]];
      }
      if (sql.startsWith('UPDATE SchemaMigration')) {
        const row = state.history.find((item) => item.name === values.at(-1));
        row.status = sql.includes("'failed'") ? 'failed' : 'applied';
        return [[]];
      }
      state.statements.push({ sql, values });
      if (state.failOn && sql.includes(state.failOn)) {
        throw Object.assign(new Error('sensitive query content'), { code: 'ER_BAD_FIELD_ERROR' });
      }
      return [[]];
    },
    async changeUser(value) { state.selectedDatabase = value.database; },
    async beginTransaction() { state.snapshot = structuredClone(state.history); },
    async commit() { delete state.snapshot; },
    async rollback() { state.history = state.snapshot; },
    async end() { state.ended++; },
  };
  const options = {
    env: { DB_NAME: 'cadence_test', DB_USER: 'tester', DB_PASSWORD: 'test-only' },
    log: { info() {}, warn() {} },
    createConnection: async (config) => { state.config = config; return connection; },
  };
  return { state, options };
}

test('delimiter parser preserves routine bodies, comments and quoted delimiters', () => {
  const sql = "-- comment ;\nDELIMITER //\nCREATE PROCEDURE p() BEGIN SELECT 'a;//'; SELECT 'it''s'; END //\nDELIMITER ;\nCALL p(); # comment ;\nSELECT `a;b`, \"x;y\";";
  const result = splitSql(sql);
  assert.equal(result.length, 3);
  assert.match(result[0], /SELECT 'a;\/\/'/);
  assert.match(result[0], /END$/);
  assert.match(result[1], /^CALL p\(\)$/);
  assert.equal(splitSql('/* comment ; */\n-- nothing\n# nothing').length, 0);
  assert.throws(() => splitSql("SELECT 'unfinished"), /offenes/);
});

test('all 15 delivered Cadence SQL files parse; stored procedures remain single statements', () => {
  const migrations = readMigrations(path.resolve(__dirname, '../../Database'));
  assert.equal(migrations.length, 15);
  assert.equal(migrations.at(-1).name, '014_unify_user_roles.sql');
  assert.equal(migrations[0].statements.length, 8);
  assert.equal(migrations.find((m) => m.name.startsWith('010_')).statements.length, 4);
  assert.equal(migrations.find((m) => m.name.startsWith('011_')).statements.length, 5);
  for (const migration of migrations) {
    for (const statement of migration.statements) assert.doesNotMatch(statement, /^\s*DELIMITER/im);
  }
});

test('fresh schema migrates once, subsequent start skips all application SQL', async (t) => {
  const directory = fixture(t);
  const { state, options } = database();
  await runMigrations({ ...options, directory });
  assert.deepEqual(state.history.map((row) => row.status), ['applied', 'applied']);
  assert.equal(state.statements.length, 2);
  state.tables = ['SchemaMigration', 'Example'];
  await runMigrations({ ...options, directory });
  assert.equal(state.statements.length, 2);
  assert.equal(state.ended, 2);
  assert.equal(state.released, 2);
});

test('an existing untracked database is not replayed or automatically baselined', async (t) => {
  const { state, options } = database();
  state.tables = ['User'];
  await assert.rejects(runMigrations({ ...options, directory: fixture(t) }), /Bestehende Datenbank ohne Historie/);
  assert.equal(state.history.length, 0);
  assert.equal(state.statements.length, 0);
});

test('explicit reviewed baseline records only the chosen prefix, then next run migrates pending files', async (t) => {
  const directory = fixture(t);
  const { state, options } = database();
  state.tables = ['Example'];
  await runMigrations({ ...options, directory, baselineThrough: '000_create.sql' });
  assert.equal(state.history.length, 1);
  assert.equal(state.statements.length, 0);
  await runMigrations({ ...options, directory });
  assert.equal(state.history.length, 2);
  assert.equal(state.statements.length, 1);
  assert.match(state.statements[0].sql, /^ALTER TABLE/);
});

test('baseline cannot be used against an empty database', async (t) => {
  const { state, options } = database();
  await assert.rejects(runMigrations({ ...options, directory: fixture(t), baselineThrough: '001_column.sql' }), /leere Datenbank/);
  assert.equal(state.history.length, 0);
});

test('changed applied migration is rejected before pending SQL executes', async (t) => {
  const directory = fixture(t);
  const { state, options } = database();
  await runMigrations({ ...options, directory });
  fs.appendFileSync(path.join(directory, 'create.sql'), '\n-- edited');
  await assert.rejects(runMigrations({ ...options, directory }), /Pruefsumme geaendert/);
  assert.equal(state.statements.length, 2);
});

test('DDL failure is recorded; later start refuses automatic replay and does not leak SQL', async (t) => {
  const directory = fixture(t);
  const { state, options } = database();
  state.failOn = 'ALTER TABLE';
  await assert.rejects(runMigrations({ ...options, directory }), (error) => {
    assert.match(error.message, /ER_BAD_FIELD_ERROR/);
    assert.doesNotMatch(error.message, /sensitive query/);
    return true;
  });
  assert.deepEqual(state.history.map((row) => row.status), ['applied', 'failed']);
  const count = state.statements.length;
  await assert.rejects(runMigrations({ ...options, directory }), /Status failed/);
  assert.equal(state.statements.length, count);
});

test('a running record from an interrupted process blocks replay', async (t) => {
  const directory = fixture(t);
  const { state, options } = database();
  const migration = readMigrations(directory)[0];
  state.history.push({ name: migration.name, checksum: migration.checksum, status: 'running' });
  await assert.rejects(runMigrations({ ...options, directory }), /Status running/);
  assert.equal(state.statements.length, 0);
});

test('failed lock acquisition does not release another connection lock', async (t) => {
  const { state, options } = database();
  state.acquired = 0;
  await assert.rejects(runMigrations({ ...options, directory: fixture(t) }), /Sperre nicht erhalten/);
  assert.equal(state.statements.length, 0);
  assert.equal(state.released, 0);
  assert.equal(state.ended, 1);
});

test('database creation requires explicit opt-in and quotes the database identifier through query parameters', async (t) => {
  const { state, options } = database();
  options.env.DB_CREATE_DATABASE = 'true';
  await runMigrations({ ...options, directory: fixture(t) });
  assert.equal(state.config.database, undefined);
  assert.match(state.statements[0].sql, /^CREATE DATABASE IF NOT EXISTS \?\?/);
  assert.deepEqual(state.statements[0].values, ['cadence_test']);
  assert.equal(state.selectedDatabase, 'cadence_test');
});

test('unsupported session SQL quoting is refused before any schema writes', async (t) => {
  const { state, options } = database();
  state.sqlMode = 'STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES';
  await assert.rejects(runMigrations({ ...options, directory: fixture(t) }), /NO_BACKSLASH_ESCAPES/);
  assert.equal(state.history.length, 0);
  assert.equal(state.statements.length, 0);
});

test('new migration may not be inserted before applied versions', async (t) => {
  const directory = fixture(t);
  fs.renameSync(path.join(directory, 'changes/001_column.sql'), path.join(directory, 'changes/003_column.sql'));
  const { state, options } = database();
  await runMigrations({ ...options, directory });
  fs.writeFileSync(path.join(directory, 'changes/002_late.sql'), 'SELECT 2;');
  await assert.rejects(runMigrations({ ...options, directory }), /Luecke/);
  assert.equal(state.statements.length, 2);
});
