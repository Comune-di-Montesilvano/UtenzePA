// Aggiornamento delle versioni fissate che Dependabot non vede (preso da ComunicaPA,
// scripts/ci/toolchain-update.mjs, adattato ai tre progetti pnpm separati di UtenzePA):
// pnpm (packageManager con hash di backend/, frontend/ ed e2e/package.json, tutti uguali),
// corepack (ADD --checksum nei Dockerfile di backend/, frontend/, tinn/ che lo usano) e una LTS
// di mysql di major più nuova (solo segnalazione: Dependabot ne ignora le major, serve una migrazione dei dati).
// Playwright qui non serve: @playwright/test lo aggiorna Dependabot (/e2e) e la CI installa il
// browser della stessa versione (`playwright install`), nessuna immagine fissata a parte.
// Usato da toolchain-version-check.yml: sceglie la versione, verifica il tarball contro
// l'integrity del registry npm, riscrive i file e scrive su $GITHUB_OUTPUT cosa ha fatto;
// branch, commit e PR li fa il workflow.
// Regola come Dependabot: stessa major = auto-merge, major nuova = PR a revisione manuale;
// solo versioni stabili pubblicate da almeno `cooldown` giorni (`major-cooldown` per una major nuova).
// Uso: node scripts/ci/toolchain-update.mjs --tool pnpm|corepack|mysql [--cooldown-days 30] [--major-cooldown-days 60] [--root .]
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const STABLE = /^\d+\.\d+\.\d+$/;

/** Progetti pnpm (ognuno col suo package.json e pnpm-lock.yaml). */
export const PNPM_PROJECTS = ['backend', 'frontend', 'e2e'];
/** Cartelle con un Dockerfile in cui cercare corepack. */
export const DOCKER_DIRS = ['backend', 'frontend', 'tinn'];
/** Documentazione col comando `npm install -g corepack@X` da tenere allineato. */
export const COREPACK_DOCS = ['CLAUDE.md', 'docs/claude/docker-windows.md'];

export function cmpVersion(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/**
 * Versione da proporre: la più alta della stessa major (automerge), altrimenti la più alta in
 * assoluto (major nuova, revisione manuale). Solo stabili, più recenti del fissato, pubblicate
 * da almeno `cooldownDays` (`majorCooldownDays` per una major diversa). null = niente da fare.
 */
export function pickTarget({ pinned, versions, time, now, cooldownDays, majorCooldownDays = cooldownDays }) {
  const major = pinned.split('.')[0];
  const days = (v) => (v.split('.')[0] === major ? cooldownDays : majorCooldownDays);
  const ok = versions
    .filter((v) => STABLE.test(v) && cmpVersion(v, pinned) > 0)
    .filter((v) => time[v] && now - Date.parse(time[v]) >= days(v) * 86400_000)
    .sort(cmpVersion);
  const same = ok.filter((v) => v.split('.')[0] === major);
  if (same.length) return { target: same[same.length - 1], automerge: true };
  if (ok.length) return { target: ok[ok.length - 1], automerge: false };
  return null;
}

/**
 * Dati del registry (rete, non fidati) prima di finire in file o in $GITHUB_OUTPUT: solo la
 * forma attesa, mai a capo (un "\n" in $GITHUB_OUTPUT aggiungerebbe output falsi, es. automerge).
 */
const SAFE = {
  version: STABLE,
  sha256: /^[0-9a-f]{64}$/,
  sha512hex: /^[0-9a-f]{128}$/,
  major: /^\d{1,3}$/,
  published: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/,
};
export function safe(kind, value) {
  const v = String(value ?? '');
  if (!SAFE[kind].test(v)) throw new Error(`${kind} inatteso dal registry: ${JSON.stringify(v).slice(0, 80)}`);
  return v;
}

/** Tarball solo dal registry npm (dist.tarball è un dato del registry stesso). */
export function tarballUrl(pkg, version, url) {
  const base = pkg.split('/').pop();
  const expected = `https://registry.npmjs.org/${pkg}/-/${base}-${safe('version', version)}.tgz`;
  if (url !== expected) throw new Error(`dist.tarball inatteso: ${url} (atteso ${expected})`);
  return expected;
}

/** "sha512-<base64>" → hex (formato di packageManager `pnpm@X+sha512.<hex>`). */
export function integrityHex(integrity) {
  const m = /^sha512-([A-Za-z0-9+/=]+)$/.exec(integrity ?? '');
  if (!m) throw new Error(`integrity non sha512: ${integrity}`);
  return safe('sha512hex', Buffer.from(m[1], 'base64').toString('hex'));
}

/** Tarball scaricato coerente con dist.integrity del registry; ritorna lo sha256 hex. */
export function verifyTarball(buf, integrity) {
  const got = `sha512-${createHash('sha512').update(buf).digest('base64')}`;
  if (got !== integrity) throw new Error(`integrity del tarball diversa dal registry: ${got} != ${integrity}`);
  return safe('sha256', createHash('sha256').update(buf).digest('hex'));
}

/** Mai un calo di fiducia: se il fissato aveva l'attestazione di provenienza npm, serve anche sul nuovo. */
export function checkTrust(meta, pinned, target) {
  const had = !!meta.versions?.[pinned]?.dist?.attestations;
  const has = !!meta.versions?.[target]?.dist?.attestations;
  if (had && !has) throw new Error(`${target} senza attestazione di provenienza, ${pinned} l'aveva`);
}

function only(values, what) {
  const u = [...new Set(values)];
  if (u.length !== 1) throw new Error(`${what} incoerenti o assenti: ${u.join(' ') || '(nessuno)'}`);
  return u[0];
}

/** Testo di un file, null se non esiste (lettura diretta, senza controllo prima: niente race). */
function readIfExists(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/** Dockerfile esistenti col testo (percorsi con `/` anche su Windows: finiscono in --allow di gh-commit.mjs). */
function dockerfiles(root) {
  return DOCKER_DIRS.map((d) => `${d}/Dockerfile`)
    .map((f) => ({ f, text: readIfExists(join(root, f)) }))
    .filter((d) => d.text !== null);
}

const MYSQL_RE = /image: mysql:(\d+)@sha256:[0-9a-f]{64}/;

/** Versione fissata (e file da riscrivere) per lo strumento. */
export function readPinned(tool, root) {
  if (tool === 'mysql') {
    const m = MYSQL_RE.exec(readFileSync(join(root, 'docker-compose.yml'), 'utf8'));
    if (!m) throw new Error('docker-compose.yml: image mysql:<major>@sha256 non trovata');
    return { pinned: m[1] };
  }
  if (tool === 'pnpm') {
    const files = PNPM_PROJECTS.map((p) => `${p}/package.json`);
    const pinned = only(files.map((f) => {
      const pm = JSON.parse(readFileSync(join(root, f), 'utf8')).packageManager ?? '';
      return /^pnpm@(\d+\.\d+\.\d+)(\+.*)?$/.exec(pm)?.[1] ?? `${f}: ${pm || '(assente)'}`;
    }), 'versioni pnpm in packageManager');
    return { pinned, files };
  }
  const used = dockerfiles(root).filter((d) => d.text.includes('corepack-'));
  const files = used.map((d) => d.f);
  const texts = used.map((d) => d.text);
  const pinned = only(texts.flatMap((t) => [...t.matchAll(/corepack-(\d+\.\d+\.\d+)\.tgz/g)].map((m) => m[1])), 'versioni corepack');
  const checksum = only(texts.flatMap((t) => [...t.matchAll(/--checksum=sha256:([0-9a-f]{64})/g)].map((m) => m[1])), 'checksum corepack');
  return { pinned, checksum, files };
}

function replaceAll(text, from, to, file) {
  if (!text.includes(from)) throw new Error(`${file}: "${from}" non trovato`);
  return text.split(from).join(to);
}

/**
 * Major della LTS di mysql (tag `lts`, stesso digest di un tag numerico `<N>`), se più nuova
 * del fissato. Non la più alta in assoluto: le innovation (oggi `26`, numerate per anno) non
 * sono LTS e non vanno in produzione. null = niente da segnalare.
 */
export function newerMysqlLts(pinned, tags) {
  const lts = tags.find((t) => t.name === 'lts')?.digest;
  if (!lts) throw new Error('Docker Hub: tag mysql:lts non trovato');
  const major = tags.find((t) => /^\d+$/.test(t.name) && t.digest === lts)?.name;
  if (!major) throw new Error('Docker Hub: nessun tag mysql:<N> con il digest di lts');
  return Number(major) > Number(pinned) ? major : null;
}

/** Riscrive i file; ritorna i percorsi toccati (per l'allowlist del commit). */
export function applyUpdate({ tool, root, pinned, target: rawTarget, sha256, integrity, checksum, files }) {
  const target = safe('version', rawTarget);
  if (tool === 'pnpm') {
    const value = `"packageManager": "pnpm@${target}+sha512.${integrityHex(integrity)}"`;
    for (const f of files) {
      const p = join(root, f);
      const text = readFileSync(p, 'utf8');
      const re = /"packageManager":\s*"pnpm@[^"]+"/;
      if (!re.test(text)) throw new Error(`${f}: packageManager non trovato`);
      writeFileSync(p, text.replace(re, value));
    }
    return [...files];
  }
  for (const f of files) {
    let text = readFileSync(join(root, f), 'utf8');
    text = replaceAll(text, `corepack-${pinned}.tgz`, `corepack-${target}.tgz`, f);
    text = replaceAll(text, `--checksum=sha256:${checksum}`, `--checksum=sha256:${safe('sha256', sha256)}`, f);
    writeFileSync(join(root, f), text);
  }
  const touched = [...files];
  // Comando documentato per installare pnpm in un container senza corepack incluso.
  for (const doc of COREPACK_DOCS) {
    const p = join(root, doc);
    const text = readIfExists(p);
    if (text === null) continue;
    if (text.includes(`corepack@${pinned}`)) {
      writeFileSync(p, text.split(`corepack@${pinned}`).join(`corepack@${target}`));
      touched.push(doc);
    }
  }
  return touched;
}

async function main() {
  const { values: a } = parseArgs({ options: {
    tool: { type: 'string' }, 'cooldown-days': { type: 'string', default: '30' },
    'major-cooldown-days': { type: 'string', default: '60' }, root: { type: 'string', default: '.' },
  } });
  if (!['pnpm', 'corepack', 'mysql'].includes(a.tool)) throw new Error('--tool pnpm|corepack|mysql');
  const root = a.root;
  const pin = readPinned(a.tool, root);
  const out = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  if (a.tool === 'mysql') {
    // Solo segnalazione (issue): una major di mysql richiede verifica e migrazione dei dati.
    const res = await fetch('https://hub.docker.com/v2/namespaces/library/repositories/mysql/tags?page_size=100');
    if (!res.ok) throw new Error(`Docker Hub: HTTP ${res.status}`);
    const tags = ((await res.json()).results ?? []).map((t) => ({ name: String(t.name), digest: String(t.digest ?? '') }));
    const major = newerMysqlLts(pin.pinned, tags);
    if (!major) { console.log(`mysql ${pin.pinned}: nessuna LTS più nuova`); return; }
    console.log(`mysql ${pin.pinned} → LTS ${major}: solo segnalazione`);
    out('pinned', pin.pinned); out('target', safe('major', major)); out('mode', 'issue');
    return;
  }
  const meta = await (await fetch(`https://registry.npmjs.org/${a.tool}`)).json();
  const pick = pickTarget({
    pinned: pin.pinned, versions: Object.keys(meta.versions ?? {}), time: meta.time ?? {},
    now: Date.now(), cooldownDays: Number(a['cooldown-days']), majorCooldownDays: Number(a['major-cooldown-days']),
  });
  if (!pick) { console.log(`${a.tool} ${pin.pinned}: niente da aggiornare`); return; }
  const target = safe('version', pick.target);
  const published = safe('published', meta.time[target]);
  checkTrust(meta, pin.pinned, target);
  const dist = meta.versions[target].dist;
  const url = tarballUrl(a.tool, target, dist.tarball);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${url}: HTTP ${res.status}`);
  const sha256 = verifyTarball(Buffer.from(await res.arrayBuffer()), dist.integrity);
  const touched = applyUpdate({ tool: a.tool, root, ...pin, target, sha256, integrity: dist.integrity });
  console.log(`${a.tool} ${pin.pinned} → ${target} (automerge=${pick.automerge}): ${touched.join(' ')}`);
  out('pinned', pin.pinned); out('target', target); out('published', published);
  out('automerge', String(pick.automerge === true)); out('files', touched.join(' '));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1); });
}
