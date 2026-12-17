// Versioni già nel lockfile (name@version) come `minimumReleaseAgeExclude` per il refresh
// notturno (lockfile-refresh.yml). pnpm verifica anche le voci già bloccate contro
// minimumReleaseAge: senza esclusioni, ogni versione entrata da meno di 30 giorni (Dependabot,
// autofix HIGH/CRITICAL a 48h) farebbe fallire il refresh. Escluse le versioni già su main,
// l'attesa vale solo per quelle che il refresh introduce; quelle bloccate restano il minimo,
// quindi nessun downgrade. Preso da ComunicaPA; qui ogni progetto (backend, frontend, e2e) ha
// il suo lockfile e alcuni pnpm-workspace.yaml hanno già un minimumReleaseAgeExclude proprio:
// `withExcludes` aggiunge le voci a quello esistente invece di crearne un secondo.
// Uso: node scripts/ci/lockfile-locked.mjs <pnpm-lock.yaml> <pnpm-workspace.yaml>
// (riscrive il workspace, anche se non esiste; il workflow lo ripristina con git dopo l'update).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Chiavi di `packages:` del lockfile v9 → name@version unici (senza suffissi peer). */
export function lockedVersions(text) {
  const out = new Set();
  let inPackages = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) { inPackages = line === 'packages:'; continue; }
    if (!inPackages) continue;
    const m = /^ {2}'?((?:@[^/@\s']+\/)?[^@\s'(]+)@([^('\s:]+)/.exec(line);
    if (m && !line.startsWith('   ')) out.add(`${m[1]}@${m[2]}`);
  }
  return [...out].sort();
}

export function excludeYaml(versions) {
  return ['minimumReleaseAgeExclude:', ...versions.map((v) => `  - '${v}'`)].join('\n') + '\n';
}

/**
 * pnpm-workspace.yaml con le versioni aggiunte a `minimumReleaseAgeExclude`: in coda alla
 * lista esistente (stesso blocco, niente chiave duplicata) o come blocco nuovo in fondo.
 */
export function withExcludes(workspace, versions) {
  const eol = workspace.includes('\r\n') ? '\r\n' : '\n';
  const lines = workspace.length ? workspace.split(/\r?\n/) : [];
  if (lines.length && lines.at(-1) === '') lines.pop();
  const items = versions.map((v) => `  - '${v}'`);
  const start = lines.findIndex((l) => /^minimumReleaseAgeExclude:\s*$/.test(l));
  if (start === -1) {
    if (/^minimumReleaseAgeExclude:/m.test(workspace)) throw new Error('minimumReleaseAgeExclude in forma inline: non gestito');
    return [...lines, 'minimumReleaseAgeExclude:', ...items].join(eol) + eol;
  }
  let end = start + 1;
  while (end < lines.length && (/^\s+/.test(lines[end]) || lines[end] === '')) end++;
  return [...lines.slice(0, end), ...items, ...lines.slice(end)].join(eol) + eol;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [lock = 'pnpm-lock.yaml', workspace = 'pnpm-workspace.yaml'] = process.argv.slice(2);
  let current = '';
  try {
    current = readFileSync(workspace, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e; // e2e/ non ha un pnpm-workspace.yaml
  }
  writeFileSync(workspace, withExcludes(current, lockedVersions(readFileSync(lock, 'utf8'))));
}
