import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { syncSnapshots } from '../scripts/sync-snapshot.mjs';
import { DEFAULT_MODE_INSTRUCTIONS } from '../lib/preset/fusion.mjs';

const fixture = name => fileURLToPath(new URL('fixtures/' + name + '-0.3.0-rc.3.patch.yml', import.meta.url));
const preset = 'lib/preset/preset.json';
const base = 'lib/preset/base-snapshot.json';

function workdir(t) {
  const root = mkdtempSync(join(tmpdir(), 'ptc-snapshot-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  mkdirSync(join(root, 'lib/preset'), { recursive: true });
  for (const file of [preset, base, 'compatibility.json']) {
    copyFileSync(new URL('../' + file, import.meta.url), join(root, file));
  }
  return root;
}

const contents = root => [preset, base].map(file => readFileSync(join(root, file), 'utf8'));

test('refresh removes old appended work modes and the next refresh has no diff', t => {
  const root = workdir(t);
  const previous = JSON.parse(contents(root)[0]);
  const persona = previous.plugins.find(row => row.id === 'persona').config;
  const original = persona.suffix;
  persona.suffix += ('\n\n' + DEFAULT_MODE_INSTRUCTIONS).repeat(2);
  writeFileSync(join(root, preset), JSON.stringify(previous));
  const refresh = () => syncSnapshots(root, fixture('ptc'), fixture('base'));
  refresh();
  const updated = contents(root);
  assert.equal(JSON.parse(updated[0]).plugins.find(row => row.id === 'persona').config.suffix, original);
  assert.doesNotMatch(updated[0], /## Default working mode/u);
  refresh();
  assert.deepEqual(contents(root), updated);
});

test('missing or invalid second declaration leaves both previous snapshots intact', t => {
  const root = workdir(t);
  const second = join(root, 'base.patch.yml');
  // A byte change is pending even if the two fixtures describe the same host.
  writeFileSync(join(root, preset), contents(root)[0] + '\n');
  const before = contents(root);
  assert.throws(() => syncSnapshots(root, fixture('ptc'), second), { code: 'ENOENT' });
  assert.deepEqual(contents(root), before);
  writeFileSync(second, '[]');
  assert.throws(() => syncSnapshots(root, fixture('ptc'), second), /both shell executors/u);
  assert.deepEqual(contents(root), before);
});
