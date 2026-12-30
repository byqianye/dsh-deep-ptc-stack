import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const helper = join(root, 'scripts/apply-upstream-artifact.mjs');
const candidateCommit = 'c7f71d33fa604d651d3b52ddf7d8bd2c5eabd1ee';

function fixture(t, includeOutsidePath = false) {
  const temporary = mkdtempSync(join(tmpdir(), 'upstream-artifact-test-'));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const checkout = join(temporary, 'checkout');
  const artifact = join(temporary, 'artifact');
  mkdirSync(checkout);
  mkdirSync(artifact);

  const lock = JSON.parse(readFileSync(join(root, 'upstreams.lock.json'), 'utf8'));
  const oldPin = lock.components['live-compact'];
  write(checkout, 'upstreams.lock.json', JSON.stringify(lock, null, 2) + '\n');
  write(checkout, 'live-compact/plan.js', "export const plan = 'old';\n");
  write(checkout, 'live-compact/obsolete.js', "export const obsolete = true;\n");
  write(checkout, 'outside.js', "export const outside = true;\n");
  git(checkout, 'init', '-q');
  git(checkout, 'config', 'user.name', 'Artifact test');
  git(checkout, 'config', 'user.email', 'artifact-test@example.invalid');
  git(checkout, 'add', '--all');
  git(checkout, 'commit', '-m', 'artifact test base');
  const base = git(checkout, 'rev-parse', 'HEAD');

  lock.components['live-compact'] = {
    ...oldPin,
    version: '1.4.0',
    commit: candidateCommit,
  };
  write(checkout, 'upstreams.lock.json', JSON.stringify(lock, null, 2) + '\n');
  write(checkout, 'live-compact/plan.js', "export const plan = 'candidate';\n");
  write(checkout, 'live-compact/README.en.md', '# Live Compact 1.4.0\n');
  rmSync(join(checkout, 'live-compact/obsolete.js'));
  if (includeOutsidePath) renameSync(join(checkout, 'outside.js'), join(checkout, 'live-compact/outside.js'));
  git(checkout, 'add', '--all');
  const patch = execFileSync('git', ['-C', checkout, 'diff', '--cached', '--binary', base, '--']);
  const metadata = {
    format: 1,
    repository: 'byqianye/dsh-deep-ptc-stack',
    runId: '12345',
    runAttempt: '1',
    baseCommit: base,
    component: 'live-compact',
    candidates: [{
      component: 'live-compact',
      pinnedVersion: oldPin.version,
      candidateVersion: '1.4.0',
      candidateCommit,
    }],
    patchSha256: createHash('sha256').update(patch).digest('hex'),
  };
  writeFileSync(join(artifact, 'candidate.patch'), patch);
  writeFileSync(join(artifact, 'candidate.json'), JSON.stringify(metadata));
  git(checkout, 'reset', '--hard', 'HEAD');
  git(checkout, 'clean', '-fd');
  return { checkout, artifact, base, metadata };
}

function write(rootPath, path, text) {
  const file = join(rootPath, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim();
}

function run(data, metadata = data.metadata) {
  writeFileSync(join(data.artifact, 'candidate.json'), JSON.stringify(metadata));
  return spawnSync(process.execPath, [
    helper, '--dir', data.artifact, '--component', 'live-compact', '--base', data.base,
  ], {
    cwd: data.checkout,
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_REPOSITORY: 'byqianye/dsh-deep-ptc-stack',
      GITHUB_RUN_ID: '12345',
      GITHUB_RUN_ATTEMPT: '1',
    },
  });
}

test('applies scoped upstream changes including file additions and deletions', t => {
  const data = fixture(t);
  const result = run(data);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(readFileSync(join(data.checkout, 'live-compact/README.en.md'), 'utf8'), '# Live Compact 1.4.0\n');
  assert.match(readFileSync(join(data.checkout, 'live-compact/plan.js'), 'utf8'), /candidate/u);
  assert.equal(existsSync(join(data.checkout, 'live-compact/obsolete.js')), false);
});

test('rejects moving a file from outside the component scope into it', t => {
  const data = fixture(t, true);
  const result = run(data);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /outside the component scope/u);
});

test('rejects a patch that does not match the artifact metadata digest', t => {
  const data = fixture(t);
  const patchPath = join(data.artifact, 'candidate.patch');
  const patch = readFileSync(patchPath);
  writeFileSync(patchPath, Buffer.concat([patch, Buffer.from('tampered\n')]));
  const result = run(data);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /candidate patch digest mismatch/u);
});
