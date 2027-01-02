import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { advisorPackageErrors } from '../scripts/advisor-package-contract.mjs';

function fixture(t, nestedManifest = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-advisor-contract-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const advisor = join(root, 'lib/advisor-slot');
  mkdirSync(advisor, { recursive: true });
  writeFileSync(join(advisor, 'index.mjs'), 'export const name = \"advisor\";\n');
  writeFileSync(join(advisor, 'package.json'), JSON.stringify(nestedManifest));
  return root;
}

function cordisRow(name) {
  return [
    '- insert:',
    '    - id: auxiliary-model-deep-ptc-discussion',
    `      name: ${JSON.stringify(name)}`,
    '      config: {}',
    '',
  ].join('\n');
}

test('advisor row target stays inside its nested package boundary', t => {
  const root = fixture(t);
  assert.deepEqual(advisorPackageErrors(root, cordisRow('./lib/advisor-slot/index.mjs')), []);
});

test('advisor row rejects missing and outside targets', t => {
  const root = fixture(t);
  assert.match(advisorPackageErrors(root, cordisRow('./lib/advisor-slot/missing.mjs')).join('\n'), /does not exist/u);
  assert.match(advisorPackageErrors(root, cordisRow('../outside.mjs')).join('\n'), /relative path inside lib\/advisor-slot/u);
});

test('advisor row rejects a symlink that resolves outside its package boundary', t => {
  const root = fixture(t);
  const external = join(root, 'external.mjs');
  writeFileSync(external, 'export {};\n');
  symlinkSync(external, join(root, 'lib/advisor-slot/external.mjs'));
  assert.match(
    advisorPackageErrors(root, cordisRow('./lib/advisor-slot/external.mjs')).join('\n'),
    /resolves outside lib\/advisor-slot/u,
  );
});

test('advisor nested package rejects a dsh.client declaration', t => {
  const root = fixture(t, { dsh: { client: { platform: 'web' } } });
  assert.match(advisorPackageErrors(root, cordisRow('./lib/advisor-slot/index.mjs')).join('\n'), /must not declare dsh\.client/u);
});

test('advisor nested package requires its own package manifest', t => {
  const root = fixture(t);
  rmSync(join(root, 'lib/advisor-slot/package.json'));
  assert.match(
    advisorPackageErrors(root, cordisRow('./lib/advisor-slot/index.mjs')).join('\n'),
    /package\.json is required/u,
  );
});

test('advisor nested package manifest cannot resolve outside its package directory', t => {
  const root = fixture(t);
  const advisorManifest = join(root, 'lib/advisor-slot/package.json');
  const external = join(root, 'external-package.json');
  writeFileSync(external, '{}');
  rmSync(advisorManifest);
  symlinkSync(external, advisorManifest);
  assert.match(
    advisorPackageErrors(root, cordisRow('./lib/advisor-slot/index.mjs')).join('\n'),
    /package\.json must be contained/u,
  );
});
