import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { json, manifest, digest } from '../scripts/upstream-files.mjs';
import { workspace } from '../scripts/upstream-git.mjs';
import { replaceFiles } from '../scripts/upstream-transaction.mjs';

function temp(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'ptc-sync-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function write(root, path, data) {
  const full = join(root, path);
  fs.mkdirSync(join(full, '..'), { recursive: true });
  fs.writeFileSync(full, data);
}

function git(root, ...args) {
  return execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { stdio: 'pipe' }).toString().trim();
}

function commit(root) {
  git(root, 'add', '-f', '.');
  const tree = git(root, 'write-tree');
  const commit = git(root, 'commit-tree', tree, '-m', 'test fixture');
  git(root, 'update-ref', '--no-deref', 'HEAD', commit);
  return commit;
}

function run(root, ...args) {
  return spawnSync(process.execPath, [join(root, 'scripts/upstream.mjs'), ...args], { cwd: root, encoding: 'utf8' });
}

function passes(result) {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}

function rejects(result, expected) {
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, expected);
}

const a = Buffer.from('one');
const b = Buffer.from('two');
const c = Buffer.from('three');

test('projected trees preserve Git modes and bytes regardless of attributes', t => {
  const dir = temp(t);
  const ws = workspace(dir, 'pstack');
  const files = new Map([
    ['.gitattributes', { data: Buffer.from('*.txt text eol=lf\n'), executable: false }],
    ['notes.txt', { data: Buffer.from('first\r\nsecond\r\n'), executable: true }],
  ]);
  assert.deepEqual(ws.files(ws.tree(files)), files);
});

test('a second rename failure restores the first write and clears the writer lock', t => {
  const root = temp(t);
  write(root, 'a', a);
  write(root, 'b', b);
  const changes = new Map([['a', { before: a, after: b }], ['b', { before: b, after: c }]]);
  const original = fs.renameSync;
  let calls = 0;
  t.mock.method(fs, 'renameSync', (...args) => {
    if (++calls === 2) throw new Error('second rename failed');
    return original(...args);
  });
  assert.throws(() => replaceFiles(root, changes), /second rename failed/u);
  assert.deepEqual(fs.readFileSync(join(root, 'a')), a);
  assert.deepEqual(fs.readFileSync(join(root, 'b')), b);
  assert.deepEqual(fs.readdirSync(root).sort(), ['a', 'b']);
  replaceFiles(root, changes);
  assert.deepEqual(fs.readFileSync(join(root, 'a')), b);
  assert.deepEqual(fs.readFileSync(join(root, 'b')), c);
});

test('failed restoration retains backup bytes and prevents another writer', t => {
  const root = temp(t);
  write(root, 'a', a);
  write(root, 'b', b);
  const changes = new Map([['a', { before: a, after: b }], ['b', { before: b, after: c }]]);
  const original = fs.renameSync;
  let calls = 0;
  t.mock.method(fs, 'renameSync', (...args) => {
    if (++calls >= 2) throw new Error('rename failed');
    return original(...args);
  });
  assert.throws(() => replaceFiles(root, changes), /restore failed/u);
  assert.deepEqual(fs.readFileSync(join(root, '.upstream-write/0.old')), a);
  assert.throws(() => replaceFiles(root, changes), /EEXIST/u);
});

test('upstream sync detects drift, preserves edits, and restores a previous pin', t => {
  const dir = temp(t);
  const sources = join(dir, 'sources');
  const upstream = join(sources, 'pstack.git');
  const root = join(dir, 'checkout');
  for (const path of [upstream, root]) {
    fs.mkdirSync(path, { recursive: true });
    git(path, 'init', '-q');
  }
  const file = 'plugins/pstack/skills/poteto-mode/SKILL.md';
  const local = 'pstack-skills/poteto-mode/SKILL.md';
  const extra = 'pstack-skills/another/SKILL.md';
  const oldSkill = '---\nname: poteto-mode\n---\n\nold\n\nend\n';
  const localSkill = oldSkill.replace('end', 'downstream');
  const license = 'MIT License\n\nsample copyright\n';
  write(upstream, 'LICENSE', license);
  write(upstream, 'VERSION', '1.0.1\n');
  write(upstream, file, oldSkill);
  const previous = commit(upstream);
  const source = new Map(['LICENSE', 'VERSION', file].map(path => [path, { data: fs.readFileSync(join(upstream, path)), executable: false }]));
  write(upstream, 'VERSION', '1.0.2\n');
  write(upstream, file, oldSkill.replace('old', 'upstream'));
  write(upstream, 'plugins/pstack/skills/another/SKILL.md', '---\nname: another\n---\n');
  const upgrade = commit(upstream);
  write(upstream, file, oldSkill.replace('end', 'conflict'));
  const conflict = commit(upstream);

  for (const name of ['upstream.mjs', 'upstream-files.mjs', 'upstream-git.mjs', 'upstream-transaction.mjs']) {
    write(root, 'scripts/' + name, fs.readFileSync(new URL('../scripts/' + name, import.meta.url)));
  }
  const lock = JSON.parse(fs.readFileSync(new URL('../upstreams.lock.json', import.meta.url)));
  Object.assign(lock.components.pstack, { version: '1.0.1', commit: previous, sourceSha256: digest(json(manifest(source))) });
  write(root, 'upstreams.lock.json', json(lock));
  write(root, local, localSkill);
  write(root, 'LICENSE-PSTACK', license);
  const pstack = ['pstack', '--sources', sources];
  passes(run(root, 'refresh', ...pstack, '--accept-local'));
  commit(root);
  const originalLock = fs.readFileSync(join(root, 'upstreams.lock.json'));
  passes(run(root, 'verify', ...pstack));
  const indexPath = join(root, '.git', 'index');
  const beforeIndex = fs.readFileSync(indexPath);
  passes(spawnSync(process.execPath, ['scripts/upstream.mjs', 'verify', ...pstack], {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, GIT_DIR: join(root, '.git'), GIT_INDEX_FILE: indexPath, GIT_WORK_TREE: root },
  }));
  assert.deepEqual(fs.readFileSync(indexPath), beforeIndex);

  const output = passes(run(root, 'diff', ...pstack, '--ref', upgrade));
  const candidates = JSON.parse(passes(run(root, 'check', ...pstack, '--ref', upgrade, '--json')));
  assert.deepEqual(candidates, [{
    component: 'pstack',
    pinnedVersion: '1.0.1',
    pinnedCommit: previous,
    candidateVersion: '1.0.2',
    candidateCommit: upgrade,
    changed: true,
  }]);
  const currentCandidates = JSON.parse(passes(run(root, 'check', ...pstack, '--ref', previous, '--json')));
  assert.equal(currentCandidates[0].changed, false);
  assert.equal(currentCandidates[0].candidateCommit, previous);
  assert.match(output, /A\s+pstack-skills\/another\/SKILL.md/u);
  assert.equal(fs.existsSync(join(root, extra)), false);
  rejects(run(root, 'sync', ...pstack, '--ref', conflict), /three-way conflict[\s\S]*poteto-mode\/SKILL.md/u);
  assert.deepEqual(fs.readFileSync(join(root, 'upstreams.lock.json')), originalLock);
  assert.equal(git(root, 'status', '--short'), '');
  write(root, local, localSkill + 'manual edit\n');
  rejects(run(root, 'sync', ...pstack, '--ref', upgrade), /file drift/u);
  assert.match(fs.readFileSync(join(root, local), 'utf8'), /manual edit/u);
  write(root, local, localSkill);
  const patch = 'patches/upstream/pstack.patch';
  git(root, 'rm', '--cached', patch);
  rejects(run(root, 'sync', ...pstack, '--ref', upgrade), /uncommitted changes/u);
  git(root, 'add', patch);

  write(root, 'local-notes.txt', 'unrelated');
  passes(run(root, 'sync', ...pstack, '--ref', upgrade));
  assert.equal(fs.readFileSync(join(root, local), 'utf8'), localSkill.replace('old', 'upstream'));
  assert.equal(fs.readFileSync(join(root, extra), 'utf8'), '---\nname: another\n---\n');
  assert.equal(fs.readFileSync(join(root, 'local-notes.txt'), 'utf8'), 'unrelated');
  passes(run(root, 'verify', ...pstack));
  const outputDir = join(dir, 'rebuilt');
  passes(run(root, 'rebuild', ...pstack, '--out', outputDir));
  assert.deepEqual(fs.readFileSync(join(outputDir, local)), fs.readFileSync(join(root, local)));
  assert.deepEqual(fs.readFileSync(join(outputDir, extra)), fs.readFileSync(join(root, extra)));
  git(root, 'add', extra);
  rejects(run(root, 'rollback'), /staged changes in rollback paths/u);
  assert.equal(git(root, 'diff', '--cached', '--name-only'), extra);
  git(root, 'rm', '--cached', extra);
  const upgradedSkill = fs.readFileSync(join(root, local), 'utf8');
  write(root, local, upgradedSkill + 'manual edit\n');
  rejects(run(root, 'rollback'), /would overwrite local change/u);
  write(root, local, upgradedSkill);
  passes(run(root, 'rollback'));
  assert.equal(fs.readFileSync(join(root, local), 'utf8'), localSkill);
  assert.equal(fs.existsSync(join(root, extra)), false);
  assert.deepEqual(fs.readFileSync(join(root, 'upstreams.lock.json')), originalLock);
  passes(run(root, 'verify', ...pstack));
  assert.equal(git(root, 'status', '--short'), '?? local-notes.txt');
});
