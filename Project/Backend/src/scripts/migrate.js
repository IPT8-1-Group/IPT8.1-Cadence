'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const backendDir = path.resolve(__dirname, '../..');
const hash = (value) => createHash('sha256').update(value).digest('hex');

/** SQL client delimiters, comments and quoted strings; one query per statement.
 * Designed for the checked-in MariaDB files, not arbitrary mysqldump scripts.
 * Requires standard SQL string quoting (NO_BACKSLASH_ESCAPES is rejected).
 */
function splitSql(input) {
  const sql = input.replace(/^\uFEFF/, '');
  let delimiter = ';';
  let mode = 'normal';
  let buffer = '';
  let hasCode = false;
  let lineStart = true;
  const statements = [];
  const flush = () => {
    if (hasCode) statements.push(buffer.trim());
    buffer = '';
    hasCode = false;
  };

  for (let i = 0; i < sql.length;) {
    if (mode === 'normal' && lineStart) {
      const directive = sql.slice(i).match(/^[\t ]*DELIMITER[\t ]+(\S+)[\t ]*(?:\r?\n|$)/i);
      if (directive) {
        if (hasCode) throw new Error('DELIMITER innerhalb eines unvollstaendigen Statements.');
        delimiter = directive[1];
        i += directive[0].length;
        lineStart = true;
        continue;
      }
    }
    const ch = sql[i];
    const next = sql[i + 1];
    if (mode === 'line') {
      buffer += ch;
      i++;
      if (ch === '\n') mode = 'normal';
      lineStart = ch === '\n';
      continue;
    }
    if (mode === 'block') {
      buffer += ch;
      i++;
      if (ch === '*' && next === '/') {
        buffer += '/';
        i++;
        mode = 'normal';
      }
      lineStart = ch === '\n';
      continue;
    }
    if (mode !== 'normal') {
      buffer += ch;
      i++;
      if (ch === '\\' && next !== undefined) {
        buffer += next;
        i++;
      } else if (ch === mode) {
        if (next === mode) {
          buffer += next;
          i++;
        } else mode = 'normal';
      }
      lineStart = false;
      continue;
    }
    if (sql.startsWith(delimiter, i)) {
      flush();
      i += delimiter.length;
      lineStart = false;
      continue;
    }
    if (ch === '#' || (ch === '-' && next === '-' && /\s/.test(sql[i + 2] || '\n'))) {
      mode = 'line';
    } else if (ch === '/' && next === '*') {
      mode = 'block';
      // MariaDB executable comments contain actual SQL.
      if (sql[i + 2] === '!' || sql.slice(i + 2, i + 4) === 'M!') hasCode = true;
      buffer += '/*';
      i += 2;
      lineStart = false;
      continue;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      mode = ch;
      hasCode = true;
    } else if (!/\s/.test(ch)) hasCode = true;
    buffer += ch;
    i++;
    lineStart = ch === '\n';
  }
  if (!['normal', 'line'].includes(mode)) throw new Error('SQL-Datei enthaelt ein offenes Zitat oder einen offenen Kommentar.');
  flush();
  return statements;
}

function readMigrations(directory) {
  const names = fs.readdirSync(path.join(directory, 'changes'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name).sort();
  const versions = new Set(['000']);
  for (const name of names) {
    if (!/^\d{3}_[A-Za-z0-9_-]+\.sql$/.test(name)) throw new Error(`Ungueltiger Migrationsname: ${name}`);
    const version = name.slice(0, 3);
    if (versions.has(version)) throw new Error(`Doppelte Migrationsnummer: ${version}`);
    versions.add(version);
  }
  return ['000_create.sql', ...names].map((name) => {
    const filename = name === '000_create.sql'
      ? path.join(directory, 'create.sql') : path.join(directory, 'changes', name);
    const bytes = fs.readFileSync(filename);
    const statements = splitSql(bytes.toString('utf8'));
    if (!statements.length) throw new Error(`Leere Migration: ${name}`);
    return { name, checksum: hash(bytes), statements };
  });
}

function findSqlDirectory() {
  const candidates = [path.join(backendDir, 'database'), path.resolve(backendDir, '../Database')];
  const found = candidates.find((dir) => fs.existsSync(path.join(dir, 'create.sql')));
  if (!found) throw new Error('SQL-Dateien fehlen: Backend/database oder Project/Database bereitstellen.');
  return found;
}

function connectionSettings(env) {
  for (const key of ['DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!env[key]?.trim()) throw new Error(`${key} muss fuer Migrationen gesetzt sein.`);
  }
  const port = Number(env.DB_PORT || env.DB_PORT_HOST || 3307);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Ungueltiger DB_PORT.');
  return {
    host: env.DB_HOST || '127.0.0.1', port,
    user: env.DB_USER, password: env.DB_PASSWORD,
    database: env.DB_NAME,
    charset: 'utf8mb4', multipleStatements: false, connectTimeout: 15000,
  };
}

async function runMigrations(options = {}) {
  const env = options.env || process.env;
  const log = options.log || console;
  const migrations = readMigrations(options.directory || findSqlDirectory());
  const settings = connectionSettings(env);
  const createDatabase = env.DB_CREATE_DATABASE === 'true';
  const createConnection = options.createConnection || require('mysql2/promise').createConnection;
  const connection = await createConnection({ ...settings, ...(createDatabase ? { database: undefined } : {}) });
  const lockName = `cadence:migrate:${hash(settings.database).slice(0, 48)}`;
  let locked = false;
  try {
    if (createDatabase) {
      await connection.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [settings.database]);
      await connection.changeUser({ database: settings.database });
    }
    const [[lock]] = await connection.query('SELECT GET_LOCK(?, 60) AS acquired', [lockName]);
    if (Number(lock.acquired) !== 1) throw new Error('Eine andere Migration laeuft; Sperre nicht erhalten.');
    locked = true;

    const [[session]] = await connection.query('SELECT @@SESSION.sql_mode AS sql_mode');
    if (String(session.sql_mode).split(',').includes('NO_BACKSLASH_ESCAPES')) {
      throw new Error('NO_BACKSLASH_ESCAPES wird vom SQL-Parser nicht unterstuetzt.');
    }
    const [tables] = await connection.query(
      'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
      [settings.database],
    );
    const existingTables = tables.filter((table) => table.name.toLowerCase() !== 'schemamigration');

    await connection.query(`CREATE TABLE IF NOT EXISTS SchemaMigration (
      name VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
      checksum CHAR(64) CHARACTER SET ascii NOT NULL,
      status VARCHAR(20) NOT NULL,
      started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      applied_at DATETIME NULL,
      error_code VARCHAR(100) NULL
    ) ENGINE=InnoDB`);
    const [history] = await connection.query('SELECT name, checksum, status FROM SchemaMigration ORDER BY name');
    const known = new Map(migrations.map((migration) => [migration.name, migration]));
    for (const row of history) {
      if (!known.has(row.name)) throw new Error(`Historische Migration fehlt im Deployment: ${row.name}`);
      if (known.get(row.name).checksum !== row.checksum) throw new Error(`Pruefsumme geaendert: ${row.name}. Originaldatei wiederherstellen.`);
      if (row.status !== 'applied') throw new Error(`Migration ${row.name} hat Status ${row.status}. Datenbank vor einem erneuten Versuch manuell pruefen.`);
    }
    const prefix = migrations.slice(0, history.length).map((migration) => migration.name);
    if (history.some((row, index) => row.name !== prefix[index])) {
      throw new Error('Luecke in der Migrationshistorie. Keine nachtraeglichen Migrationen vor bereits angewendeten Versionen einfuegen.');
    }

    if (options.baselineThrough) {
      if (history.length) throw new Error('Baseline nur bei leerer Migrationshistorie erlaubt.');
      if (!existingTables.length) throw new Error('Baseline nicht fuer eine leere Datenbank verwenden.');
      const last = migrations.findIndex((migration) => migration.name === options.baselineThrough);
      if (last < 0) throw new Error('Unbekannte Baseline-Datei. Exakten Dateinamen verwenden.');
      await connection.beginTransaction();
      try {
        for (const migration of migrations.slice(0, last + 1)) {
          await connection.query(
            "INSERT INTO SchemaMigration (name, checksum, status, applied_at) VALUES (?, ?, 'applied', CURRENT_TIMESTAMP)",
            [migration.name, migration.checksum],
          );
        }
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      }
      log.info(`[Migration] Gepruefte Baseline bis ${options.baselineThrough} erfasst; keine Anwendungs-SQL ausgefuehrt.`);
      return;
    }
    if (!history.length && existingTables.length) {
      throw new Error('Bestehende Datenbank ohne Historie: zuerst Schema sichern/pruefen und eine gepruefte Baseline erfassen. Keine Migration ausgefuehrt.');
    }

    for (const migration of migrations.slice(history.length)) {
      log.info(`[Migration] Starte ${migration.name}`);
      await connection.query(
        "INSERT INTO SchemaMigration (name, checksum, status) VALUES (?, ?, 'running')",
        [migration.name, migration.checksum],
      );
      try {
        for (const statement of migration.statements) await connection.query(statement);
        await connection.query(
          "UPDATE SchemaMigration SET status = 'applied', applied_at = CURRENT_TIMESTAMP WHERE name = ?",
          [migration.name],
        );
      } catch (error) {
        // SQL/parameter values are deliberately not written to logs.
        const code = String(error.code || 'UNKNOWN').slice(0, 100);
        try {
          await connection.query("UPDATE SchemaMigration SET status = 'failed', error_code = ? WHERE name = ?", [code, migration.name]);
        } catch { /* A lost connection leaves a 'running' record, which also blocks retries. */ }
        throw new Error(
          `Migration ${migration.name} fehlgeschlagen (${code}). ` +
          'Teilweise DDL-Aenderungen sind moeglich; nicht blind erneut ausfuehren.',
          { cause: error },
        );
      }
      log.info(`[Migration] OK ${migration.name}`);
    }
    log.info('[Migration] Datenbankschema aktuell.');
  } finally {
    if (locked) {
      try { await connection.query('SELECT RELEASE_LOCK(?)', [lockName]); }
      catch { log.warn('[Migration] Sperrfreigabe fehlgeschlagen; Verbindung wird geschlossen.'); }
    }
    await connection.end();
  }
}

module.exports = { runMigrations, splitSql, readMigrations };

if (require.main === module) {
  (async () => {
    const envFile = path.join(backendDir, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    const args = process.argv.slice(2);
    if (args.length && !(args.length === 2 && args[0] === '--baseline-through')) {
      throw new Error('Aufruf: node src/scripts/migrate.js [--baseline-through DATEINAME.sql]');
    }
    await runMigrations({ baselineThrough: args[1] });
  })().catch((error) => {
    // Connection errors can contain account details: log only their code.
    console.error('[Migration]', error.code ? `Verbindungs-/Datenbankfehler ${error.code}` : error.message);
    process.exitCode = 1;
  });
}
