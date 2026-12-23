import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function safePath(root, path) {
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || part.toLowerCase() === '.git' || /[\\:\0\r\n]/u.test(part))) {
    throw new Error('unsafe path: ' + path);
  }
  let current = resolve(root);
  for (const part of parts) {
    current = join(current, part);
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error('symlink in managed path: ' + current);
    }
  }
  return current;
}

export function readFile(root, path) {
  const file = safePath(root, path);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new Error('expected regular file: ' + path);
  return { data: fs.readFileSync(file), executable: Boolean(stat.mode & 0o111) };
}

function matches(current, expected) {
  if (!expected || !current) return current === expected;
  return current.executable === Boolean(expected.executable) && current.data.equals(expected.data ?? expected);
}

export function replaceFiles(root, changes, beforeWrite) {
  if (!changes.size) return;
  const staging = join(root, '.upstream-write');
  fs.mkdirSync(staging, { mode: 0o700 });
  const applied = [];
  let keepBackup = false;
  try {
    const entries = [];
    for (const [path, { before, after }] of changes) {
      if (!matches(readFile(root, path), before)) throw new Error('concurrent edit: ' + path);
      const next = join(staging, entries.length + '.new');
      const old = join(staging, entries.length + '.old');
      if (after) fs.writeFileSync(next, after.data ?? after, { mode: after.executable ? 0o755 : 0o644 });
      if (before) fs.writeFileSync(old, before.data ?? before, { mode: before.executable ? 0o755 : 0o644 });
      entries.push({ path, next, old, before, after });
    }
    const paths = entries.map(({ path, before }) => ({ path, existed: Boolean(before) }));
    fs.writeFileSync(join(staging, 'paths.json'), JSON.stringify({ pid: process.pid, paths }));
    beforeWrite?.();
    for (const entry of entries) {
      const { path, next, before, after } = entry;
      if (!matches(readFile(root, path), before)) throw new Error('concurrent edit: ' + path);
      const file = safePath(root, path);
      if (after) {
        fs.mkdirSync(dirname(file), { recursive: true });
        fs.renameSync(next, file);
      } else fs.unlinkSync(file);
      applied.push(entry);
    }
  } catch (error) {
    const failures = [];
    for (const { path, old, before, after } of applied.reverse()) {
      try {
        if (!matches(readFile(root, path), after)) throw new Error('concurrent edit: ' + path);
        if (before) fs.renameSync(old, safePath(root, path));
        else fs.unlinkSync(safePath(root, path));
      } catch (failure) {
        failures.push(failure);
      }
    }
    if (failures.length) {
      keepBackup = true;
      throw new AggregateError([error, ...failures], 'restore failed, backups in ' + staging + ': ' + failures.join(', '));
    }
    throw error;
  } finally {
    if (!keepBackup) fs.rmSync(staging, { recursive: true, force: true });
  }
}
