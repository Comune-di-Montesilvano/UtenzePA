// Test di scripts/ci/lockfile-locked.mjs (job run-tests di tests.yml).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockedVersions, excludeYaml, withExcludes } from '../lockfile-locked.mjs';

const LOCK = `lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      foo:
        specifier: ^1.0.0
        version: 1.2.3

packages:

  '@scope/pkg@2.0.0':
    resolution: {integrity: sha512-x}

  foo@1.2.3:
    resolution: {integrity: sha512-y}
    engines: {node: '>=20'}

snapshots:

  '@scope/pkg@2.0.0(foo@1.2.3)':
    dependencies:
      foo: 1.2.3

  foo@1.2.3: {}
`;

test('lockedVersions: chiavi di packages, scope compresi, niente snapshots/peer', () => {
  assert.deepEqual(lockedVersions(LOCK), ['@scope/pkg@2.0.0', 'foo@1.2.3']);
});

test('excludeYaml: blocco minimumReleaseAgeExclude quotato', () => {
  assert.equal(excludeYaml(['@scope/pkg@2.0.0', 'foo@1.2.3']), "minimumReleaseAgeExclude:\n  - '@scope/pkg@2.0.0'\n  - 'foo@1.2.3'\n");
});

test('withExcludes: aggiunge alla lista esistente senza duplicare la chiave', () => {
  const ws = 'overrides:\n  tar: $tar\nminimumReleaseAgeExclude:\n  - nodemailer@9.0.6\nallowBuilds:\n  bcrypt: true\n';
  assert.equal(withExcludes(ws, ['foo@1.2.3']),
    "overrides:\n  tar: $tar\nminimumReleaseAgeExclude:\n  - nodemailer@9.0.6\n  - 'foo@1.2.3'\nallowBuilds:\n  bcrypt: true\n");
});

test('withExcludes: blocco nuovo in fondo, file vuoto o assente, CRLF conservato', () => {
  assert.equal(withExcludes('overrides:\r\n  a: ^1\r\n', ['foo@1.2.3']), "overrides:\r\n  a: ^1\r\nminimumReleaseAgeExclude:\r\n  - 'foo@1.2.3'\r\n");
  assert.equal(withExcludes('', ['foo@1.2.3']), "minimumReleaseAgeExclude:\n  - 'foo@1.2.3'\n");
  assert.throws(() => withExcludes('minimumReleaseAgeExclude: [a@1]\n', ['foo@1.2.3']), /inline/);
});
