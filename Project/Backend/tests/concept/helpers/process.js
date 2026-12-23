// Startet das Backend oder ein Skript als eigenen Prozess (echter Ladepfad).
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');

const WURZEL = path.resolve(__dirname, '../../..');
const UTC = ['-r', path.join(__dirname, 'utc.js')];

function freierPort() {
  return new Promise((ok) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

function umgebung(env) {
  const ergebnis = { ...process.env, ...env };
  delete ergebnis.NODE_TEST_CONTEXT;
  for (const [k, w] of Object.entries(env || {})) if (w === undefined) delete ergebnis[k];
  return ergebnis;
}

// Läuft bis zum Prozessende und liefert { code, ausgabe }.
function skript(argumente, env, cwd = WURZEL) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [...UTC, ...argumente], { cwd, env: umgebung(env) });
    let ausgabe = '';
    p.stdout.on('data', (t) => { ausgabe += t; });
    p.stderr.on('data', (t) => { ausgabe += t; });
    p.on('close', (code) => ok({ code, ausgabe }));
  });
}

async function server(env, cwd = WURZEL) {
  const port = await freierPort();
  const p = spawn(process.execPath, [...UTC, 'src/server.js'], { cwd, env: umgebung({ PORT: String(port), ...env }) });
  const prozess = { port, ausgabe: '', code: null };
  const ende = new Promise((ok) => p.on('close', (code) => { prozess.code = code; ok(); }));
  prozess.stop = async () => { p.kill(); await ende; };
  await new Promise((ok, fehler) => {
    const uhr = setTimeout(() => { p.kill(); fehler(new Error(`Server startet nicht:\n${prozess.ausgabe}`)); }, 60000);
    const lesen = (t) => {
      prozess.ausgabe += t;
      if (/Server running/.test(prozess.ausgabe)) { clearTimeout(uhr); ok(); }
    };
    p.stdout.on('data', lesen);
    p.stderr.on('data', lesen);
    p.on('close', (code) => { clearTimeout(uhr); fehler(new Error(`Server beendet mit Code ${code}:\n${prozess.ausgabe}`)); });
  });
  return prozess;
}

module.exports = { WURZEL, skript, server };
