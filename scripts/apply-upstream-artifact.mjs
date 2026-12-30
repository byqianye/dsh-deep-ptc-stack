import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { execFileSync } from 'node:child_process';
import { components, inScope, patchName } from './upstream-files.mjs';

const { values } = parseArgs({ options: {
  dir: { type: 'string' }, component: { type: 'string' }, base: { type: 'string' },
} });
if (!values.dir || !values.component || !values.base) throw new Error('expected --dir DIR --component COMPONENT --base COMMIT');

const artifactDir = resolve(values.dir);
const patch = readFileSync(resolve(artifactDir, 'candidate.patch'));
const metadata = JSON.parse(readFileSync(resolve(artifactDir, 'candidate.json'), 'utf8'));
const allowedComponents = ['all', ...Object.keys(components)];
assert(allowedComponents.includes(values.component), 'invalid selected component');
assert.equal(metadata.format, 1, 'unsupported artifact format');
assert.equal(metadata.repository, process.env.GITHUB_REPOSITORY, 'artifact repository mismatch');
assert.equal(metadata.runId, process.env.GITHUB_RUN_ID, 'artifact workflow run mismatch');
assert.equal(metadata.runAttempt, process.env.GITHUB_RUN_ATTEMPT, 'artifact workflow attempt mismatch');
assert.equal(metadata.baseCommit, values.base, 'artifact base commit mismatch');
assert.equal(metadata.component, values.component, 'artifact component mismatch');
assert.match(metadata.patchSha256, /^[a-f0-9]{64}$/u, 'invalid patch digest');
assert.equal(createHash('sha256').update(patch).digest('hex'), metadata.patchSha256, 'candidate patch digest mismatch');
assert(Array.isArray(metadata.candidates) && metadata.candidates.length > 0, 'artifact has no changed candidates');

const seen = new Set();
for (const candidate of metadata.candidates) {
  assert(Object.hasOwn(components, candidate.component), 'invalid candidate component');
  assert(!seen.has(candidate.component), 'duplicate candidate component');
  seen.add(candidate.component);
  assert.match(candidate.candidateCommit, /^[a-f0-9]{40}$/u, 'invalid candidate commit');
  assert.match(candidate.pinnedVersion, /^\d+\.\d+\.\d+[\w.+-]*$/u, 'invalid pinned version');
  assert.match(candidate.candidateVersion, /^\d+\.\d+\.\d+[\w.+-]*$/u, 'invalid candidate version');
  if (values.component !== 'all') assert.equal(candidate.component, values.component, 'candidate does not match the selection');
}

if (values.component !== 'all') {
  assert.deepEqual([...seen], [values.component], 'single-component artifact has unexpected candidates');
}

function git(args, encoding = 'utf8') {
  return execFileSync('git', args, { encoding, maxBuffer: 128 * 1024 * 1024 });
}

assert.equal(git(['rev-parse', 'HEAD']).trim(), values.base, 'checked out base does not match artifact');
assert.equal(git(['status', '--porcelain', '--untracked-files=all']).trim(), '', 'working tree is not clean');
assert.equal(git(['diff', '--cached', '--name-only']).trim(), '', 'index is not clean');
git(['apply', '--cached', '--check', resolve(artifactDir, 'candidate.patch')]);
git(['apply', '--cached', resolve(artifactDir, 'candidate.patch')]);
const paths = git(['diff', '--cached', '--name-only', '-z'], null).toString().split(String.fromCharCode(0)).filter(Boolean);
assert(paths.length > 0, 'candidate patch has no file changes');

for (const path of paths) {
  const allowed = path === 'upstreams.lock.json'
    || [...seen].some(component => path === patchName(component) || inScope(component, path));
  assert(allowed, 'candidate patch contains a path outside the component scope: ' + path);
}

const lock = JSON.parse(git(['show', ':upstreams.lock.json']));
for (const candidate of metadata.candidates) {
  const pin = lock.components[candidate.component];
  assert.equal(pin.commit, candidate.candidateCommit, 'candidate commit differs from lock file');
  assert.equal(pin.version, candidate.candidateVersion, 'candidate version differs from lock file');
}

git(['restore', '--worktree', '--', ...paths]);
console.log('Applied validated upstream artifact for ' + [...seen].join(', '));
