// Legt eine leere Testdatenbank an und spielt create.sql + alle Migrationen ein.
const fs = require('fs');
const path = require('path');

function schemaOrdner() {
  const basis = path.resolve(__dirname, '../../..');
  const kandidaten = [
    process.env.TEST_SCHEMA_DIR,
    path.join(basis, 'Database'),
    path.join(basis, '../Database'),
    path.join(basis, '../database'),
  ].filter(Boolean);
  const treffer = kandidaten.find((ordner) => fs.existsSync(path.join(ordner, 'create.sql')));
  if (!treffer) {
    throw new Error(
      `Datenbank-Ordner mit create.sql nicht gefunden. Gesucht in:\n  ${kandidaten.join('\n  ')}\n` +
      'Bitte TEST_SCHEMA_DIR auf den Ordner "Database" setzen.',
    );
  }
  return treffer;
}

// Zerlegt ein SQL-Skript in Anweisungen; versteht DELIMITER wie der mariadb-Client.
function anweisungen(sql) {
  const ergebnis = [];
  let trenner = ';';
  let puffer = '';
  for (const zeile of sql.split(/\r?\n/)) {
    if (/^\s*--/.test(zeile)) continue;
    const neuerTrenner = zeile.match(/^\s*DELIMITER\s+(\S+)/i);
    if (neuerTrenner) {
      trenner = neuerTrenner[1];
      continue;
    }
    puffer += `${zeile}\n`;
    if (puffer.trimEnd().endsWith(trenner)) {
      const anweisung = puffer.trimEnd().slice(0, -trenner.length).trim();
      if (anweisung) ergebnis.push(anweisung);
      puffer = '';
    }
  }
  if (puffer.trim()) ergebnis.push(puffer.trim());
  return ergebnis;
}

async function skriptAusfuehren(verbindung, datei) {
  for (const anweisung of anweisungen(fs.readFileSync(datei, 'utf8'))) {
    try {
      await verbindung.query(anweisung);
    } catch (fehler) {
      fehler.message = `${path.basename(datei)}: ${fehler.message}`;
      throw fehler;
    }
  }
}

function migrationen() {
  const ordner = path.join(schemaOrdner(), 'changes');
  return fs.readdirSync(ordner).filter((d) => d.endsWith('.sql')).sort().map((d) => path.join(ordner, d));
}

async function schemaAnlegen(verbindung, dbName) {
  if (!/^cadence_test_\w+$/.test(dbName)) throw new Error(`Unzulässiger Testdatenbankname: ${dbName}`);
  await verbindung.query(`DROP DATABASE IF EXISTS ${dbName}`);
  await verbindung.query(`CREATE DATABASE ${dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await verbindung.query(`USE ${dbName}`);
  await skriptAusfuehren(verbindung, path.join(schemaOrdner(), 'create.sql'));
  for (const datei of migrationen()) await skriptAusfuehren(verbindung, datei);
}

module.exports = { schemaOrdner, schemaAnlegen, skriptAusfuehren, migrationen };
