import { isDeepStrictEqual, parseArgs } from 'node:util';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { components, digest, fingerprint, inScope, json, managedFiles, outputs, patchName } from './upstream-files.mjs';
import { git, sourceRepo, workspace } from './upstream-git.mjs';
import { readFile, replaceFiles } from './upstream-transaction.mjs';

const root = resolve(import.meta.dirname, '..');
const lockPath = 'upstreams.lock.json';
const ids = Object.keys(components);
const help = 'upstream.mjs verify|check|diff|sync|refresh|rebuild|rollback [deep-ptc|pstack|live-compact] [--sources DIR] [--ref REF] [--out DIR] [--accept-local] [--json]';
const sha256 = /^[\w-]{43}$/u;
const fileFingerprint = /^[-x][\w-]{43}$/u;

function validateLock(lock) {
  if (lock.format !== 1 || !isDeepStrictEqual(Object.keys(lock.components).sort(), ids.toSorted())) throw new Error('invalid component lock');
  for (const id of ids) {
    const pin = lock.components[id];
    const { repository, license, scope } = components[id];
    if (pin.repository !== repository || pin.license !== license || !isDeepStrictEqual(pin.scope, scope)
      || !/^[a-f0-9]{40}$/u.test(pin.commit) || !/^\d+\.\d+\.\d+[\w.+-]*$/u.test(pin.version)
      || !sha256.test(pin.sourceSha256) || pin.patch !== patchName(id) || !sha256.test(pin.patchSha256)
      || !pin.files || Object.entries(pin.files).some(([path, value]) => !inScope(id, path) || !fileFingerprint.test(value))) {
      throw new Error('invalid pin: ' + id);
    }
  }
}

function checkFiles(id, pin, files) {
  const actual = outputs(id, files, pin.version);
  const names = new Set([...Object.keys(pin.files), ...Object.keys(actual.files)]);
  const changed = [...names].filter(path => actual.files[path] !== pin.files[path]);
  if (changed.length) throw new Error('file drift in ' + id + '\n' + changed.join('\n'));
  if (!isDeepStrictEqual(actual.skills, pin.skills)) throw new Error('skill catalog drift');
}

function replay(ws, base, pin, patch, id) {
  if (digest(patch) !== pin.patchSha256) throw new Error('patch drift: ' + pin.patch);
  const local = ws.apply(base, patch);
  checkFiles(id, pin, ws.files(local));
  return local;
}

function record(changes, path, before, after) {
  if (before?.executable === after?.executable && before?.data.equals(after?.data)) return;
  changes.set(path, { before, after });
}

function prepare(id, source, ws, base, files, changes) {
  const local = ws.tree(files);
  const patch = ws.patch(base, local);
  const { commit, version, sourceSha256 } = source;
  const pin = { ...components[id], version, commit, sourceSha256, patch: patchName(id), patchSha256: digest(patch), ...outputs(id, files, version) };
  replay(ws, base, pin, patch, id);
  record(changes, pin.patch, readFile(root, pin.patch), { data: patch, executable: false });
  return pin;
}

function backupPath(lock) {
  const gitDir = git(root, ['rev-parse', '--absolute-git-dir']).toString().trim();
  return join(gitDir, 'upstream-' + digest(lock.data) + '.json');
}

function saveBackup(lock, changes) {
  const rows = [...changes].map(([path, { before, after }]) => ({
    path, before: before && before.data.toString('base64'), executable: before?.executable,
    expected: after && fingerprint(after.data, after.executable),
  }));
  const file = backupPath(lock);
  const data = json(rows);
  const temp = mkdtempSync(join(dirname(file), 'upstream-backup-'));
  try {
    const pending = join(temp, 'backup.json');
    writeFileSync(pending, data, { mode: 0o600 });
    try {
      linkSync(pending, file);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!readFileSync(file).equals(data)) throw new Error('different backup exists for this version: ' + file);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function rollback(lock) {
  const file = backupPath(lock);
  if (!existsSync(file)) throw new Error('no backup for this version');
  const changes = new Map();
  for (const { path, before, executable, expected } of JSON.parse(readFileSync(file))) {
    if (path !== lockPath && !ids.some(id => path === patchName(id) || inScope(id, path))) throw new Error('invalid backup path: ' + path);
    if (changes.has(path)) throw new Error('duplicate backup path: ' + path);
    const current = readFile(root, path);
    const value = current && fingerprint(current.data, current.executable);
    if (value !== expected) throw new Error('rollback would overwrite local change: ' + path);
    changes.set(path, { before: current, after: before === null ? null : { data: Buffer.from(before, 'base64'), executable } });
  }
  const previous = changes.get(lockPath)?.after;
  if (!previous) throw new Error('missing lock in backup');
  validateLock(JSON.parse(previous.data));
  replaceFiles(root, changes, () => {
    const staged = git(root, ['--literal-pathspecs', 'diff', '--cached', '--name-only', '--', ...changes.keys()]);
    if (staged.length) throw new Error('staged changes in rollback paths\n' + staged);
  });
  console.log('restored ' + changes.size + ' files');
}

function main(temp) {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    sources: { type: 'string' }, ref: { type: 'string' }, out: { type: 'string' }, 'accept-local': { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) return console.log(help);
  const [command, name] = positionals;
  const selected = name ? [name] : ids;
  if (positionals.length > 2 || (name && !ids.includes(name)) || !['verify', 'check', 'diff', 'sync', 'rollback', 'rebuild', 'refresh'].includes(command)) throw new Error(help);
  if ((['sync', 'diff'].includes(command) || values.ref) && !name) throw new Error('select one component');
  if (command === 'sync' && !values.ref) throw new Error('sync requires an explicit --ref');
  if ((command === 'refresh') !== Boolean(values['accept-local'])) throw new Error('only refresh requires --accept-local');
  if ((command === 'rebuild') !== Boolean(values.out)) throw new Error('only rebuild requires --out DIR');
  if (values.ref && !['check', 'sync', 'diff'].includes(command)) throw new Error('unexpected --ref');
  if (values.json && command !== 'check') throw new Error('--json is only supported by check');
  if (command === 'rollback' && (name || values.sources)) throw new Error(help);
  const sources = values.sources && resolve(values.sources);
  const currentLock = readFile(root, lockPath);
  if (!currentLock) throw new Error('missing ' + lockPath);
  const lock = JSON.parse(currentLock.data);
  validateLock(lock);
  if (command === 'rollback') return rollback(currentLock);
  const changes = new Map();
  const candidates = [];
  for (const id of selected) {
    const pin = lock.components[id];
    const files = command === 'rebuild' ? null : managedFiles(root, id);
    const patch = readFile(root, pin.patch)?.data;
    if (command !== 'refresh') {
      if (!patch || digest(patch) !== pin.patchSha256) throw new Error('patch drift: ' + pin.patch);
      if (files) checkFiles(id, pin, files);
    }
    if (!values.json) console.log(id, pin.version, pin.commit);
    if (command === 'verify' && !sources) continue;
    const repo = sourceRepo(id, temp, sources);
    if (command === 'check') {
      const target = repo.load(values.ref ?? 'HEAD');
      if (values.json) {
        candidates.push({
          component: id,
          pinnedVersion: pin.version,
          pinnedCommit: pin.commit,
          candidateVersion: target.version,
          candidateCommit: target.commit,
          changed: target.commit !== pin.commit,
        });
      } else {
        console.log('candidate', target.version, target.commit, target.commit === pin.commit ? 'current' : 'changed');
      }
      continue;
    }
    const previous = repo.load(pin.commit);
    if (previous.sourceSha256 !== pin.sourceSha256 || previous.version !== pin.version) throw new Error('source drift: ' + id);
    const ws = workspace(temp, id);
    const base = ws.tree(previous.files);
    if (command === 'refresh') {
      lock.components[id] = prepare(id, previous, ws, base, files, changes);
      continue;
    }
    const local = replay(ws, base, pin, patch, id);
    if (command === 'verify') continue;
    if (command === 'rebuild') {
      for (const [path, after] of ws.files(local)) changes.set(path, { before: null, after });
      continue;
    }
    const target = repo.load(values.ref ?? 'HEAD');
    console.log('candidate', target.version, target.commit);
    const upstream = ws.tree(target.files);
    console.log('upstream changes\n' + ws.diff(base, upstream));
    console.log('local patches\n' + ws.diff(base, local));
    const merged = ws.merge(base, local, upstream);
    const next = ws.files(merged);
    console.log('merged changes\n' + ws.diff(local, merged));
    lock.components[id] = prepare(id, target, ws, upstream, next, changes);
    if (command === 'diff') return;
    for (const path of new Set([...files.keys(), ...next.keys()])) record(changes, path, files.get(path) ?? null, next.get(path) ?? null);
  }
  if (values.json) console.log(JSON.stringify(candidates));
  if (command === 'rebuild') {
    const dir = resolve(values.out);
    mkdirSync(dir);
    replaceFiles(dir, changes);
    return;
  }
  if (command === 'sync' || command === 'refresh') {
    const nextLock = { data: json(lock), executable: false };
    record(changes, lockPath, currentLock, nextLock);
    replaceFiles(root, changes, command === 'sync' ? () => {
      const status = git(root, ['--literal-pathspecs', 'status', '--porcelain', '--untracked-files=all', '--', ...components[name].scope, lockPath, patchName(name)]);
      if (status.length) throw new Error('uncommitted changes in managed files\n' + status);
      saveBackup(nextLock, changes);
    } : undefined);
    console.log('updated', changes.size, 'files');
  }
}

const temp = mkdtempSync(join(tmpdir(), 'ptc-upstream-'));
try {
  main(temp);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
