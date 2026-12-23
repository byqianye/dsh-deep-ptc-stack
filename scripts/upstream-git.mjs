import { isUtf8 } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { components, project, sourcePath } from './upstream-files.mjs';
import { safePath } from './upstream-transaction.mjs';

// Git hooks and aliases may point these variables at their own index and object store.
const repositoryEnvironment = [
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT',
  'GIT_OBJECT_DIRECTORY', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_IMPLICIT_WORK_TREE', 'GIT_GRAFT_FILE',
  'GIT_INDEX_FILE', 'GIT_REPLACE_REF_BASE', 'GIT_PREFIX', 'GIT_SHALLOW_FILE', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_QUARANTINE_PATH',
];

export function git(cwd, args, input, privateRepo = false) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1' };
  for (const name of repositoryEnvironment) delete env[name];
  if (privateRepo) {
    env.GIT_CONFIG_NOSYSTEM = '1';
    env.GIT_CONFIG_GLOBAL = join(cwd, 'no-global-config');
    env.GIT_ATTR_NOSYSTEM = '1';
    args = ['-c', 'core.attributesFile=' + join(cwd, 'no-global-attributes'), ...args];
  }
  return execFileSync('git', ['-c', 'core.autocrlf=false', '-C', cwd, ...args], {
    input, stdio: 'pipe', maxBuffer: 128 * 1024 * 1024, env,
  });
}

function treeFiles(repo, tree, select = () => true) {
  const listing = git(repo, ['ls-tree', '-rz', tree]);
  if (!isUtf8(listing)) throw new Error('upstream Git paths must be UTF-8');
  const rows = listing.toString().split('\0').filter(Boolean);
  const entries = [];
  for (const row of rows) {
    const [mode, type, oid] = row.slice(0, row.indexOf('\t')).split(' ');
    const path = row.slice(row.indexOf('\t') + 1);
    if (!select(path)) continue;
    if (type !== 'blob' || !['100644', '100755'].includes(mode)) throw new Error('unsupported Git entry: ' + path);
    entries.push({ path, oid, executable: mode === '100755' });
  }
  const result = git(repo, ['cat-file', '--batch'], entries.map(entry => entry.oid + '\n').join(''));
  const files = new Map();
  let offset = 0;
  for (const { path, executable, oid } of entries) {
    const end = result.indexOf(10, offset);
    const [hash, type, size] = result.toString('ascii', offset, end).split(' ');
    if (hash !== oid || type !== 'blob') throw new Error('missing Git blob: ' + path);
    offset = end + 1 + Number(size);
    files.set(path, { data: result.subarray(end + 1, offset), executable });
    offset++;
  }
  return files;
}

export function sourceRepo(id, temp, sources) {
  const repo = join(sources ?? temp, id + '.git');
  const remote = 'https://github.com/' + components[id].repository + '.git';
  if (!sources) git(temp, ['init', '-q', '--template=', '--bare', repo]);
  function resolve(ref) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/u.test(ref)) throw new Error('invalid ref: ' + ref);
    if (!sources) git(repo, ['fetch', '--quiet', '--depth=1', '--no-tags', remote, ref]);
    return git(repo, ['rev-parse', '--verify', (sources ? ref : 'FETCH_HEAD') + '^{commit}']).toString().trim();
  }
  return {
    resolve,
    load(ref) {
      const commit = resolve(ref);
      const metadata = id === 'pstack' ? 'VERSION' : 'package.json';
      const selected = treeFiles(repo, commit, path => path === metadata || path === 'LICENSE' || sourcePath(id, path));
      if (!selected.has('LICENSE') || !selected.has(metadata)) throw new Error('missing upstream metadata: ' + id);
      return { commit, ...project(id, selected) };
    },
  };
}

// A private index holds projected upstream trees and downstream patches. No branch or commit is needed.
export function workspace(temp, id) {
  const dir = mkdtempSync(join(temp, 'trees-'));
  const raw = (args, input) => git(dir, args, input, true);
  const run = (...args) => raw(args).toString().trim();
  run('init', '-q', '--template=');
  const client = id === 'deep-ptc' ? 'lib/client.js' : null;
  function materialize(files) {
    const path = mkdtempSync(join(dir, 'files-'));
    for (const [name, file] of files) {
      if (name === client) continue;
      const dest = safePath(path, name);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, file.data, { mode: file.executable ? 0o755 : 0o644 });
    }
    return path;
  }
  return {
    tree(files) {
      const path = materialize(files);
      run('read-tree', '--empty');
      const paths = [...files.keys()].filter(name => name !== client);
      // Insert the original bytes and Git modes without worktree clean filters.
      const objects = raw(['hash-object', '-w', '--no-filters', '--stdin-paths'], paths.map(name => join(path, name) + '\n').join(''));
      const hashes = objects.toString().trimEnd().split('\n');
      const entries = paths.map((name, index) => {
        const mode = files.get(name).executable ? '100755' : '100644';
        return mode + ' ' + hashes[index] + '\t' + name + '\0';
      });
      raw(['update-index', '-z', '--index-info'], entries.join(''));
      return run('write-tree');
    },
    files(tree) {
      const files = treeFiles(dir, tree);
      if (client) {
        const path = materialize(files);
        const builder = join(path, 'scripts/build-client.mjs');
        copyFileSync(new URL('./build-client.mjs', import.meta.url), builder);
        execFileSync(process.execPath, [builder], { cwd: path });
        execFileSync(process.execPath, [builder, '--check'], { cwd: path });
        files.set(client, { data: readFileSync(join(path, client)), executable: false });
      }
      return files;
    },
    patch(base, target) {
      return raw(['diff', '--no-color', '--no-renames', '--binary', '--full-index', '--unified=0', base, target]);
    },
    apply(base, patch) {
      if (!patch.length) return base;
      run('read-tree', base);
      raw(['apply', '--cached', '--unidiff-zero', '--whitespace=nowarn', '-'], patch);
      return run('write-tree');
    },
    diff(a, b) {
      return run('diff', '--name-status', '--find-renames', a, b);
    },
    merge(base, local, candidate) {
      try {
        return run('merge-tree', '--write-tree', '--merge-base=' + base, local, candidate).split('\n')[0];
      } catch (error) {
        if (error.status === 1) throw new Error('three-way conflict in ' + id + '\n' + error.stdout);
        throw error;
      }
    },
  };
}
