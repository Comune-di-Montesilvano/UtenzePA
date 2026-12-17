// Test di scripts/ci/toolchain-update.mjs (job di test degli script in tests.yml).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pickTarget, integrityHex, verifyTarball, checkTrust, readPinned, applyUpdate, safe, tarballUrl, newerMysqlLts } from '../toolchain-update.mjs';

const now = Date.parse('2026-12-15T00:00:00Z');
const daysAgo = (d) => new Date(now - d * 86400_000).toISOString();

test('pickTarget: stessa major più alta oltre il cooldown → automerge', () => {
  const time = { '0.36.0': daysAgo(90), '0.36.1': daysAgo(40), '0.37.0': daysAgo(31), '0.38.0': daysAgo(2) };
  assert.deepEqual(pickTarget({ pinned: '0.36.0', versions: Object.keys(time), time, now, cooldownDays: 30 }),
    { target: '0.37.0', automerge: true });
});

test('pickTarget: major nuova con periodo più lungo, revisione manuale', () => {
  const time = { '12.23.0': daysAgo(90), '12.24.0': daysAgo(31), '13.0.0': daysAgo(45) };
  const p = { pinned: '12.23.0', versions: Object.keys(time), time, now, cooldownDays: 30, majorCooldownDays: 60 };
  assert.deepEqual(pickTarget(p), { target: '12.24.0', automerge: true });
  const onlyMajor = { '12.23.0': daysAgo(90), '13.0.0': daysAgo(45), '13.1.0': daysAgo(61) };
  assert.deepEqual(pickTarget({ ...p, versions: Object.keys(onlyMajor), time: onlyMajor }), { target: '13.1.0', automerge: false });
  const young = { '12.23.0': daysAgo(90), '13.0.0': daysAgo(45) };
  assert.equal(pickTarget({ ...p, versions: Object.keys(young), time: young }), null);
});

test('pickTarget: prerelease, troppo recenti o più vecchie del fissato → null; confronto numerico', () => {
  const time = { '1.0.0': daysAgo(100), '0.9.0': daysAgo(200), '1.1.0-rc.1': daysAgo(40), '1.1.0': daysAgo(3) };
  assert.equal(pickTarget({ pinned: '1.0.0', versions: Object.keys(time), time, now, cooldownDays: 30 }), null);
  const num = { '1.9.0': daysAgo(100), '1.10.0': daysAgo(40) };
  assert.equal(pickTarget({ pinned: '1.9.0', versions: Object.keys(num), time: num, now, cooldownDays: 30 }).target, '1.10.0');
});

test('integrityHex, verifyTarball, checkTrust', () => {
  const buf = Buffer.from('tarball');
  const integrity = `sha512-${createHash('sha512').update(buf).digest('base64')}`;
  assert.equal(integrityHex(integrity), createHash('sha512').update(buf).digest('hex'));
  assert.equal(verifyTarball(buf, integrity), createHash('sha256').update(buf).digest('hex'));
  assert.throws(() => verifyTarball(Buffer.from('altro'), integrity), /integrity/);
  assert.throws(() => integrityHex('sha1-abc'), /sha512/);
  const meta = { versions: { '1.0.0': { dist: { attestations: {} } }, '1.1.0': { dist: {} }, '2.0.0': { dist: { attestations: {} } } } };
  assert.throws(() => checkTrust(meta, '1.0.0', '1.1.0'), /provenienza/);
  assert.doesNotThrow(() => checkTrust(meta, '1.0.0', '2.0.0'));
});

const OLD = 'a'.repeat(64);
const PM = (v) => `{\n  "name": "x",\n  "packageManager": "pnpm@${v}+sha512.dead",\n  "private": true\n}\n`;
function repo() {
  const root = mkdtempSync(join(tmpdir(), 'toolchain-'));
  for (const d of ['backend', 'frontend', 'e2e', 'tinn']) mkdirSync(join(root, d));
  for (const d of ['backend', 'frontend']) {
    writeFileSync(join(root, d, 'Dockerfile'),
      `FROM node:26\nADD --checksum=sha256:${OLD} \\\n    https://registry.npmjs.org/corepack/-/corepack-0.36.0.tgz /tmp/corepack.tgz\n`);
  }
  writeFileSync(join(root, 'tinn', 'Dockerfile'), 'FROM python:3\n');
  for (const d of ['backend', 'frontend', 'e2e']) writeFileSync(join(root, d, 'package.json'), PM('12.23.0'));
  mkdirSync(join(root, 'docs', 'claude'), { recursive: true });
  writeFileSync(join(root, 'docs/claude/docker-windows.md'), 'npm install -g corepack@0.36.0 && corepack enable\n');
  writeFileSync(join(root, 'docker-compose.yml'), `services:\n  mysql:\n    image: mysql:8@sha256:${'e'.repeat(64)}\n`);
  return root;
}

test('corepack: readPinned + applyUpdate sui Dockerfile che lo usano e sulla documentazione', () => {
  const root = repo();
  const pin = readPinned('corepack', root);
  assert.equal(pin.pinned, '0.36.0');
  assert.equal(pin.checksum, OLD);
  assert.deepEqual(pin.files, ['backend/Dockerfile', 'frontend/Dockerfile']);
  const NEW = 'b'.repeat(64);
  const touched = applyUpdate({ tool: 'corepack', root, ...pin, target: '0.37.0', sha256: NEW });
  assert.deepEqual(touched, [...pin.files, 'docs/claude/docker-windows.md']);
  for (const f of pin.files) {
    const t = readFileSync(join(root, f), 'utf8');
    assert.match(t, /corepack-0\.37\.0\.tgz/);
    assert.match(t, new RegExp(`sha256:${NEW}`));
    assert.doesNotMatch(t, /0\.36\.0|a{64}/);
  }
  assert.equal(readFileSync(join(root, 'docs/claude/docker-windows.md'), 'utf8'), 'npm install -g corepack@0.37.0 && corepack enable\n');
});

test('corepack: versioni diverse tra Dockerfile → errore', () => {
  const root = repo();
  writeFileSync(join(root, 'backend', 'Dockerfile'), `ADD --checksum=sha256:${OLD} x/corepack-0.35.0.tgz\n`);
  assert.throws(() => readPinned('corepack', root), /incoerenti/);
});

test('pnpm: tre package.json riscritti con hash hex, resto intatto; versioni diverse → errore', () => {
  const root = repo();
  const pin = readPinned('pnpm', root);
  assert.equal(pin.pinned, '12.23.0');
  const buf = Buffer.from('pnpm');
  const integrity = `sha512-${createHash('sha512').update(buf).digest('base64')}`;
  assert.deepEqual(applyUpdate({ tool: 'pnpm', root, ...pin, target: '12.24.1', integrity }),
    ['backend/package.json', 'frontend/package.json', 'e2e/package.json']);
  const hex = createHash('sha512').update(buf).digest('hex');
  for (const d of ['backend', 'frontend', 'e2e']) {
    assert.equal(readFileSync(join(root, d, 'package.json'), 'utf8'),
      `{\n  "name": "x",\n  "packageManager": "pnpm@12.24.1+sha512.${hex}",\n  "private": true\n}\n`);
  }
  writeFileSync(join(root, 'e2e', 'package.json'), PM('12.22.0'));
  assert.throws(() => readPinned('pnpm', root), /incoerenti/);
});

test('mysql: major dal compose, LTS dal digest del tag lts (innovation ignorate)', () => {
  assert.equal(readPinned('mysql', repo()).pinned, '8');
  const tags = [{ name: 'lts', digest: 'sha256:L' }, { name: '9', digest: 'sha256:L' }, { name: '9.7', digest: 'sha256:L' },
    { name: '26', digest: 'sha256:I' }, { name: 'innovation', digest: 'sha256:I' }, { name: '8', digest: 'sha256:E' }];
  assert.equal(newerMysqlLts('8', tags), '9');
  assert.equal(newerMysqlLts('9', tags), null);
  assert.throws(() => newerMysqlLts('8', tags.filter((t) => t.name !== 'lts')), /lts/);
  assert.throws(() => newerMysqlLts('8', tags.filter((t) => t.name !== '9')), /digest/);
});

test('safe e tarballUrl: dati del registry con forma inattesa → errore', () => {
  assert.equal(safe('published', '2026-12-05T16:12:56.049Z'), '2026-12-05T16:12:56.049Z');
  assert.throws(() => safe('published', '2026-12-05T16:12:56Z\nautomerge=true'), /inatteso/);
  assert.throws(() => safe('version', '1.0.0\nfiles=x'), /inatteso/);
  assert.equal(tarballUrl('corepack', '0.37.0', 'https://registry.npmjs.org/corepack/-/corepack-0.37.0.tgz'),
    'https://registry.npmjs.org/corepack/-/corepack-0.37.0.tgz');
  assert.throws(() => tarballUrl('corepack', '0.37.0', 'https://evil.example/corepack-0.37.0.tgz'), /inatteso/);
  assert.throws(() => applyUpdate({ tool: 'pnpm', root: repo(), pinned: '12.23.0', target: '12.24.1"', integrity: 'sha512-AA==', files: [] }), /inatteso/);
});

test('repo reale: versioni fissate leggibili e coerenti', () => {
  const root = new URL('../../../', import.meta.url);
  const r = decodeURIComponent(root.pathname).replace(/^\/([A-Za-z]:)/, '$1');
  assert.match(readPinned('pnpm', r).pinned, /^\d+\.\d+\.\d+$/);
  assert.match(readPinned('corepack', r).pinned, /^\d+\.\d+\.\d+$/);
  assert.match(readPinned('mysql', r).pinned, /^\d+$/);
});
