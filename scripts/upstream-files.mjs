import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { readFile, safePath } from './upstream-transaction.mjs';

export const components = {
  'deep-ptc': {
    repository: 'lishize20040802-rgb/dsh-deep-ptc-mode', license: 'MIT',
    scope: ['lib', 'src/client', 'locale', 'skills', 'cordis.patch.yml', 'scripts/check-rc-web.mjs',
      'scripts/rc-observer.mjs', 'scripts/check-context-host.cjs', 'scripts/live-exports.json'],
  },
  pstack: {
    repository: 'michael-denyer/pstack-claude', license: 'MIT',
    scope: ['pstack-skills', 'LICENSE-PSTACK'],
  },
  'live-compact': {
    repository: 'Tranquillitatis-Lab/dsh-live-compact', license: 'MIT AND Apache-2.0',
    scope: ['live-compact'],
  },
};

export const digest = data => createHash('sha256').update(data).digest('base64url');
export const fingerprint = (data, executable = false) => (executable ? 'x' : '-') + digest(data);
export const json = object => Buffer.from(JSON.stringify(object, null, 2) + '\n');
export const patchName = id => 'patches/upstream/' + id + '.patch';
export const inScope = (id, path) => components[id].scope.some(scope => path === scope || path.startsWith(scope + '/'));

export function manifest(files) {
  return Object.fromEntries([...files.keys()].sort().map(path => {
    const file = files.get(path);
    return [path, fingerprint(file.data, file.executable)];
  }));
}

export function managedFiles(root, id) {
  const files = new Map();
  function collect(path) {
    const file = safePath(root, path);
    const stat = statSync(file, { throwIfNoEntry: false });
    if (!stat) return;
    if (!stat.isDirectory()) files.set(path, readFile(root, path));
    else for (const entry of readdirSync(file)) collect(path + '/' + entry);
  }
  components[id].scope.forEach(collect);
  return files;
}

function catalog(files) {
  const skills = new Map();
  const aliases = new Map([['reflect', 'pstack-reflect'], ['teach', 'pstack-teach'], ['poteto-help', 'pstack-poteto-help']]);
  for (const path of [...files.keys()].sort()) {
    if (path === 'LICENSE-PSTACK') continue;
    const [, dir, basename] = path.split('/');
    if (!basename) throw new Error('unexpected file: ' + path);
    const skill = 'pstack-skills/' + dir + '/SKILL.md';
    if (!files.has(skill)) throw new Error('missing skill: ' + skill);
    if (!path.endsWith('.md')) continue;
    const text = files.get(path).data.toString();
    if (path === skill) {
      const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text)?.[1];
      const name = /^name:\s*([\w-]+)\s*$/mu.exec(front)?.[1];
      if (name !== (aliases.get(dir) ?? dir)) throw new Error('unexpected skill name: ' + skill + ' → ' + name);
      skills.set(dir, name);
    }
    for (const [, link] of text.matchAll(/\]\(([^\s)#:\u0000]+\.md)(?:#[^)]*)?\)/gu)) {
      if (!files.has(posix.join(posix.dirname(path), link))) throw new Error('broken link: ' + path + ' → ' + link);
    }
  }
  if (!skills.has('poteto-mode')) throw new Error('missing skill: poteto-mode');
  if (new Set(skills.values()).size !== skills.size) throw new Error('duplicate skill name');
  return Object.fromEntries(skills);
}

function liveManifest(version) {
  return json({
    name: 'dsh-deep-ptc-stack-live-compact', version, private: true, type: 'module', main: './shell.js',
    description: 'Vendored dsh-live-compact ' + version + " engine inside dsh-deep-ptc-stack. This nested manifest has no dsh.client block on purpose: the host resolves each patch row to its nearest package.json, and a second dsh.client source in the same install would fail boot with 'resolves from multiple active Loader sources'.",
    license: 'MIT',
  }).subarray(0, -1);
}

export function outputs(id, files, version) {
  for (const path of files.keys()) if (!inScope(id, path)) throw new Error('file outside component scope: ' + path);
  for (const scope of components[id].scope) {
    if (![...files.keys()].some(path => path === scope || path.startsWith(scope + '/'))) throw new Error('missing scope: ' + scope);
  }
  if (id === 'live-compact') {
    if (!files.get('live-compact/package.json')?.data.equals(liveManifest(version))) throw new Error('invalid nested Live Compact package.json');
    for (const name of ['gate.js', 'shell.js', 'index.js', 'LICENSE', 'LICENSE-PENRO', 'NOTICE']) {
      if (!files.has('live-compact/' + name)) throw new Error('missing Live Compact file: ' + name);
    }
  }
  const result = { files: manifest(files) };
  if (id === 'pstack') result.skills = catalog(files);
  return result;
}

export function sourcePath(id, path) {
  if (id === 'pstack') {
    if (path === 'LICENSE') return 'LICENSE-PSTACK';
    if (path.startsWith('plugins/pstack/skills/')) return path.replace('plugins/pstack/skills/', 'pstack-skills/');
  } else if (id === 'live-compact') {
    if (!/^(?:\.|test\/|docs\/|README\.md$|CHANGELOG\.md$|cordis\.patch\.yml$)/u.test(path)) return 'live-compact/' + path;
  } else if (inScope(id, path)) return path;
}

export function project(id, source) {
  const license = source.get('LICENSE').data.toString();
  if (!/^MIT License\r?\n/u.test(license)) throw new Error('review upstream license: ' + id);
  const metadata = id === 'pstack' ? null : JSON.parse(source.get('package.json').data);
  const version = metadata ? metadata.version : source.get('VERSION').data.toString().trim();
  if (!/^\d+\.\d+\.\d+[\w.+-]*$/u.test(version)) throw new Error('bad version: ' + version);
  if (metadata && metadata.license !== 'MIT') throw new Error('review upstream package license: ' + id);
  if (id === 'live-compact' && !/^\s*Apache License\s+Version 2\.0\b/u.test(source.get('LICENSE-PENRO')?.data.toString())) {
    throw new Error('review Live Compact third-party license');
  }
  const files = new Map();
  for (const [path, { data, executable }] of source) {
    const target = sourcePath(id, path);
    if (!target) continue;
    let bytes = data;
    if (id === 'deep-ptc' && !data.includes(0) && isUtf8(data)) {
      const text = data.toString()
        .replaceAll('deep-ptc-mode', 'deep-ptc-stack')
        .replace(/(locale\s*:\s*['"])deep-ptc(['"])/gu, '$1deep-ptc-stack$2');
      if (text !== data.toString()) bytes = Buffer.from(text);
    }
    if (id === 'live-compact' && path === 'package.json') {
      bytes = liveManifest(version);
    }
    files.set(target, { data: bytes, executable });
  }
  return { version, files, sourceSha256: digest(json(manifest(source))) };
}
