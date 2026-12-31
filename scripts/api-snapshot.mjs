#!/usr/bin/env node
// Fotografia delle risposte GET dell'API (JSON normalizzato, un file per endpoint) e
// confronto tra due fotografie. Serve a provare che un refactoring dell'SQL (o il
// cambio di database) non cambia i risultati sugli stessi dati.
//
//   node scripts/api-snapshot.mjs snap --out <dir>      (token in API_TOKEN, API in API_URL)
//   node scripts/api-snapshot.mjs diff <dir-prima> <dir-dopo>
//
// API_URL default http://localhost:3010/api/v1. Serve un utente Admin (Impostazioni, utenti).
// Gli id da provare si prendono dagli elenchi: stessi dati = stessi id nelle due fotografie.
import { mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const API = process.env.API_URL || 'http://localhost:3010/api/v1';
const YEAR = new Date().getFullYear();
const PERIOD = `from=${YEAR - 1}-01-01&to=${YEAR}-12-31`;
const IDS_PER_LIST = 6;

// Campi che cambiano a ogni chiamata o a ogni giro dei job, non con l'SQL.
const VOLATILE = new Set(['timestamp', 'path', 'running', 'last_run_at', 'last_success_at', 'last_attempt_at', 'generated_at', 'computed_at', 'uptime', 'version', 'next_run_at']);

const STATIC = [
  '/anomalies', '/forecast', '/forecast/types/LIGHT', '/forecast/types/GAS', '/forecast/types/WATER',
  '/forecast/types/INTERNET', '/forecast/types/MIXED', `/spending/chapters?year=${YEAR}`, `/spending/chapters?year=${YEAR - 1}`,
  '/utilities', '/utilities/counter', '/utilities/safeguarded', '/building', '/building/counter', '/building/legacy-count',
  '/plants', '/plants/summary', '/budget-chapters', '/commitments', '/contracts', '/third-parties', '/consip-agreement',
  '/consip-agreement/recommended', '/invoices/list', '/invoices/monthly-costs', '/invoice-patterns', '/invoice-patterns/unknown',
  '/utilizer-grant', '/utilizer-grant/summary', '/spending-destinations', '/spending-destinations/suggestions', '/acts',
  '/act-types', '/asset-functions', '/asset-natures', '/utility-types', '/complexes', '/system-users', '/map/points',
  '/accounting-import/active', '/outage-notices/recipients', `/audit-log?dateTo=${YEAR}-01-31`,
];

// Elenco da cui prendere gli id → endpoint per id.
const PER_ID = {
  '/utilities': (id) => [`/utilities/${id}`, `/utilities/${id}/chapter-info`, `/utilities/${id}/spending`],
  '/building': (id) => [`/building/${id}`, `/assets/${id}/costs?${PERIOD}`, `/assets/${id}/spend?${PERIOD}`],
  '/plants': (id) => [`/plants/${id}`, `/plants/${id}/costs?${PERIOD}`],
  '/budget-chapters': (id) => [
    `/budget-chapters/${id}`, `/budget-chapters/${id}/years`, `/budget-chapters/${id}/commitments`,
    `/budget-chapters/${id}/invoice-lines`, `/budget-chapters/${id}/utility-stats?period=last12`,
    `/budget-chapters/${id}/utility-stats?period=${YEAR - 1}`, `/budget-chapters/${id}/consumption-summary`, `/forecast/chapters/${id}`,
  ],
  '/commitments': (id) => [`/commitments/${id}`],
  '/contracts': (id) => [`/contracts/${id}`, `/contracts/${id}/chapters-summary`],
  '/invoices/list': (id) => [`/invoices/${id}`, `/invoices/${id}/payments`],
  '/third-parties': (id) => [`/third-parties/${id}`],
  '/consip-agreement': (id) => [`/consip-agreement/${id}`],
};

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) if (!VOLATILE.has(key)) out[key] = normalize(value[key]);
    return out;
  }
  return value;
}

function rows(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['data', 'items', 'rows', 'results']) if (Array.isArray(body?.[key])) return body[key];
  return [];
}

// Id distribuiti sull'elenco (primi, ultimi, in mezzo), ordinati: stessa scelta a dati uguali.
function pickIds(list) {
  const ids = [...new Set(rows(list).map((r) => r?.id).filter((id) => Number.isInteger(id)))].sort((a, b) => a - b);
  if (ids.length <= IDS_PER_LIST) return ids;
  const step = (ids.length - 1) / (IDS_PER_LIST - 1);
  return [...new Set(Array.from({ length: IDS_PER_LIST }, (_, i) => ids[Math.round(i * step)]))];
}

const fileName = (path) => path.replace(/^\//, '').replace(/[^a-zA-Z0-9=._-]+/g, '_') + '.json';

async function get(path, token) {
  const res = await fetch(API + path, { headers: { authorization: `Bearer ${token}` } });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body };
}

async function snap(out) {
  const token = process.env.API_TOKEN;
  if (!token) throw new Error('API_TOKEN mancante');
  mkdirSync(out, { recursive: true });
  const done = new Set();
  const save = async (path) => {
    if (done.has(path)) return null;
    done.add(path);
    const r = await get(path, token);
    writeFileSync(join(out, fileName(path)), JSON.stringify({ path, status: r.status, body: normalize(r.body) }, null, 1));
    if (r.status >= 500) console.log(`${r.status} ${path}`);
    return r;
  };
  for (const path of STATIC) {
    const r = await save(path);
    const perId = PER_ID[path];
    if (perId && r && r.status < 400) for (const id of pickIds(r.body)) for (const p of perId(id)) await save(p);
  }
  console.log(`${done.size} endpoint in ${out}`);
}

function diff(a, b) {
  const files = new Set([...readdirSync(a), ...readdirSync(b)]);
  let different = 0;
  for (const f of [...files].sort()) {
    // Rinormalizzate: una fotografia vecchia può avere campi diventati volatili dopo.
    const read = (dir) => (existsSync(join(dir, f)) ? JSON.stringify(normalize(JSON.parse(readFileSync(join(dir, f), 'utf8')))) : null);
    const left = read(a);
    const right = read(b);
    if (left === right) continue;
    different++;
    if (left === null || right === null) { console.log(`${f}: solo in ${left === null ? b : a}`); continue; }
    const l = JSON.parse(left), r = JSON.parse(right);
    console.log(`${l.path}: ${l.status} → ${r.status}${l.status === r.status ? ' (contenuto diverso)' : ''}`);
  }
  console.log(different ? `${different} endpoint diversi su ${files.size}` : `Nessuna differenza su ${files.size} endpoint`);
  process.exitCode = different ? 1 : 0;
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'snap' && args[0] === '--out' && args[1]) await snap(args[1]);
else if (cmd === 'diff' && args.length === 2) diff(args[0], args[1]);
else {
  console.error('Uso: api-snapshot.mjs snap --out <dir> | diff <dir-prima> <dir-dopo>');
  process.exitCode = 2;
}
