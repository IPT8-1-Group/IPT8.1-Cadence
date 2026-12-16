// Startet die Tests aus dem Testkonzept.
//   node tests/concept/run.js                 alle Tests
//   node tests/concept/run.js --art I         nur Ist-Tests (I, S oder O)
//   node tests/concept/run.js --id PLC-008    einzelne Testfallgruppe
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const wurzel = path.resolve(__dirname, '../..');
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };

// Vorprüfung: Ohne startfähiges Backend wären alle Tests nur Folgefehler.
const probleme = [];
for (const datei of fs.readdirSync(path.join(wurzel, 'src'), { recursive: true }).filter((d) => d.endsWith('.js'))) {
  const r = spawnSync(process.execPath, ['--check', path.join(wurzel, 'src', datei)], { encoding: 'utf8' });
  if (r.status !== 0) probleme.push(`Syntaxfehler: ${r.stderr.split('\n').slice(0, 5).join('\n  ')}`);
}
for (const paket of ['express', 'jsonwebtoken', 'mysql2', 'nodemailer', 'winston']) {
  try { require.resolve(paket, { paths: [wurzel] }); } catch { probleme.push(`Paket fehlt: ${paket} (npm install ${paket})`); }
}
try { require('./helpers/schema').schemaOrdner(); } catch (f) { probleme.push(f.message); }
if (probleme.length) {
  console.error(`Das Backend ist nicht startfähig. Tests wurden nicht ausgeführt:\n\n- ${probleme.join('\n- ')}\n`);
  process.exit(2);
}

const dateien = fs.readdirSync(__dirname).filter((d) => d.endsWith('.test.js')).sort();
const bereich = { HTTP: '01', AUTH: '02', PWD: '03', REQ: '04', ADM: '05', MOD: '06', CRS: '07', DAY: '08', OUT: '09', PLC: '10', FIN: '11', SYS: '12', E2E: '13' }[arg('id')?.split('-')[0]];
const muster = arg('id') ? `^${arg('id')} ` : arg('art') ? `P\\d/${arg('art')} ·` : null;
const r = spawnSync(process.execPath, [
  '--test',
  ...(muster ? [`--test-name-pattern=${muster}`] : []),
  // Einzelne Testfallgruppe: ausführliche Ausgabe. Sonst: Protokolldateien.
  `--test-reporter=${arg('id') ? 'spec' : require('url').pathToFileURL(path.join(__dirname, 'helpers/reporter.js'))}`,
  ...dateien.filter((d) => !bereich || d.startsWith(bereich)).map((d) => path.join(__dirname, d)),
], { stdio: 'inherit', cwd: wurzel, env: { ...process.env, KONZEPT_ART: arg('art') || '' } });
process.exit(r.status ?? 1);
