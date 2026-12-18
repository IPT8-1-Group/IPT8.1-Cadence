// node:test-Reporter: schreibt das Testprotokoll nach Kapitel 10 (CSV) und
// eine Zusammenfassung mit allen Befunden (Markdown).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const git = () => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unbekannt'; } };

module.exports = async function* protokoll(quelle) {
  const zeilen = [];
  const stoerungen = [];
  for await (const { type, data } of quelle) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    const m = /^([A-Z0-9]+-\d{3}) (P\d)\/([ISO]) · ([\s\S]*)$/.exec(data.name);
    const fehler = data.details?.error;
    const text = String(fehler?.cause?.message ?? fehler?.message ?? '');
    if (!m) {
      if (type === 'test:fail' && fehler?.failureType !== 'subtestsFailed' && !/subtests? failed/.test(text)) stoerungen.push(`${data.name}: ${text}`);
      continue;
    }
    if (zeilen.length % 100 === 99) yield `${zeilen.length + 1} Varianten …\n`;
    const uebersprungen = typeof data.skip === 'string' || data.skip === true;
    zeilen.push({
      id: m[1], prio: m[2], art: m[3], variante: m[4],
      status: type === 'test:fail' ? 'fehlgeschlagen' : uebersprungen ? 'blockiert' : 'bestanden',
      text: (type === 'test:fail' ? text : uebersprungen ? String(data.skip) : '').replace(/\s+/g, ' ').slice(0, 400),
    });
  }
  zeilen.sort((a, b) => a.id.localeCompare(b.id));
  const zusatz = process.env.KONZEPT_ART ? `-${process.env.KONZEPT_ART}` : '';
  const ordner = path.join(__dirname, '../report');
  fs.mkdirSync(ordner, { recursive: true });
  const datum = new Date().toLocaleString('de-CH', { timeZone: 'Europe/Zurich' });

  const csv = (w) => `"${String(w).replace(/"/g, '""')}"`;
  fs.writeFileSync(path.join(ordner, `test-report${zusatz}.csv`), `\ufeff${[
    ['Test-ID', 'Variante', 'Prio', 'Art', 'Datum', 'Testende Person', 'Status', 'Ist-Ergebnis / Bemerkung'],
    ...zeilen.map((z) => [z.id, z.variante, z.prio, z.art, datum, 'automatisiert', z.status, z.text]),
  ].map((z) => z.map(csv).join(';')).join('\r\n')}\r\n`);

  const zaehle = (f) => ['bestanden', 'fehlgeschlagen', 'blockiert'].map((s) => zeilen.filter((z) => f(z) && z.status === s).length);
  const md = (s) => s.replace(/\|/g, '\\|').replace(/</g, '&lt;');
  const gruppen = (status) => {
    const g = new Map();
    for (const z of zeilen.filter((x) => x.status === status)) g.set(z.id, [...(g.get(z.id) || []), z]);
    return [...g.values()];
  };
  const bereiche = [...new Set(zeilen.map((z) => z.id.split('-')[0]))];
  const tabelle = (status) => gruppen(status).map((g) => `| ${g[0].id} | ${g[0].prio}/${g[0].art} | ${g.length} | ${md(g[0].variante)} | ${md(g[0].text)} |`);
  fs.writeFileSync(path.join(ordner, `test-report${zusatz}.md`), [
    '# Testprotokoll Backend – Cadence', '',
    `Datum: ${datum} · Commit: ${git()} · Node ${process.version}`, '',
    `${zeilen.length} ausgeführte Varianten in ${new Set(zeilen.map((z) => z.id)).size} Testfallgruppen. Alle Einzelergebnisse: test-report${zusatz}.csv`, '',
    '| Bereich | bestanden | fehlgeschlagen | blockiert |', '| --- | ---: | ---: | ---: |',
    ...bereiche.map((b) => `| ${b} | ${zaehle((z) => z.id.startsWith(`${b}-`)).join(' | ')} |`),
    `| **Total** | ${zaehle(() => true).map((n) => `**${n}**`).join(' | ')} |`, '',
    ...(stoerungen.length ? ['## Störungen ausserhalb der Testfälle', '', ...stoerungen.map((s) => `- ${md(s)}`), ''] : []),
    '## Befunde (fehlgeschlagen)', '', 'Je Testfallgruppe ist die erste Variante gezeigt.', '',
    '| ID | Prio/Art | Varianten | Beispiel | Ist-Ergebnis |', '| --- | --- | ---: | --- | --- |', ...tabelle('fehlgeschlagen'), '',
    '## Blockiert (offene Fachregeln)', '', '| ID | Prio/Art | Varianten | Beispiel | Frage und Ist-Verhalten |', '| --- | --- | ---: | --- | --- |', ...tabelle('blockiert'), '',
  ].join('\n'));
  const [ok, rot, blockiert] = zaehle(() => true);
  yield `\n${ok} bestanden, ${rot} fehlgeschlagen, ${blockiert} blockiert\nProtokoll: ${path.relative(process.cwd(), path.join(ordner, `test-report${zusatz}.md`))}\n`;
};
