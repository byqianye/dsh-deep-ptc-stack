import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const source = readFileSync(new URL('../scripts/link-host.mjs', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replaceAll('import.meta.dirname', '"/plugin/scripts"');

function run({ argument, envRoot, roots, mtimes = {} }) {
  const dirs = new Set();
  const contents = new Map();
  for (const [root, packages] of Object.entries(roots)) {
    const scope = path.join(root, 'resources/app/dsh/node_modules/@deepseek-ai');
    dirs.add(scope);
    contents.set(scope, packages);
    for (const name of packages) dirs.add(path.join(scope, name));
  }
  const writes = [];
  const output = [];
  const target = '/plugin/node_modules/@deepseek-ai';
  dirs.add(target);
  contents.set(target, []);
  const context = {
    existsSync: candidate => dirs.has(candidate),
    lstatSync: () => ({ isSymbolicLink: () => false }),
    mkdirSync: (...args) => writes.push(['mkdir', ...args]),
    readdirSync: candidate => contents.get(candidate) ?? [],
    readlinkSync: () => '',
    rmSync: (...args) => writes.push(['rm', ...args]),
    statSync: candidate => ({ mtimeMs: mtimes[candidate] ?? 0 }),
    symlinkSync: (...args) => writes.push(['link', ...args]),
    homedir: () => '/test/home',
    join: path.join,
    resolve: path.resolve,
    process: {
      argv: ['node', '/plugin/scripts/link-host.mjs', ...(argument ? [argument] : [])],
      env: envRoot ? { DSH_HOST_ROOT: envRoot } : {},
      exit: code => { throw Object.assign(new Error(`process exit ${code}`), { exitCode: code }); },
    },
    console: {
      log: (...args) => output.push(args.join(' ')),
      error: (...args) => output.push(args.join(' ')),
    },
  };
  let exitCode = 0;
  try {
    vm.runInNewContext(source, context, { filename: 'link-host.mjs' });
  } catch (error) {
    if (error.exitCode === undefined) throw error;
    exitCode = error.exitCode;
  }
  return { output, writes, exitCode };
}

test('explicit host argument wins over environment and newer discovered hosts', () => {
  const result = run({
    argument: '/explicit',
    envRoot: '/environment',
    roots: { '/explicit': ['dsh-base'], '/environment': ['dsh-base'], '/test/home/Applications/DSH Desktop/current': ['dsh-base'] },
    mtimes: {
      '/explicit/resources/app/dsh/node_modules/@deepseek-ai': 10,
      '/environment/resources/app/dsh/node_modules/@deepseek-ai': 20,
      '/test/home/Applications/DSH Desktop/current/resources/app/dsh/node_modules/@deepseek-ai': 30,
    },
  });
  assert.ok(result.output.includes('host: /explicit'));
  assert.ok(result.writes.some(row => row[1] === '/explicit/resources/app/dsh/node_modules/@deepseek-ai/dsh-base'));
});

test('DSH_HOST_ROOT wins over newer discovered hosts when no argument is given', () => {
  const result = run({
    envRoot: '/environment',
    roots: { '/environment': ['dsh-base'], '/test/home/Applications/DSH Desktop/current': ['dsh-base'] },
    mtimes: {
      '/environment/resources/app/dsh/node_modules/@deepseek-ai': 10,
      '/test/home/Applications/DSH Desktop/current/resources/app/dsh/node_modules/@deepseek-ai': 30,
    },
  });
  assert.ok(result.output.includes('host: /environment'));
  assert.ok(result.writes.some(row => row[1] === '/environment/resources/app/dsh/node_modules/@deepseek-ai/dsh-base'));
});

test('an invalid argument or environment host fails before any filesystem write', () => {
  for (const selection of [{ argument: '/missing' }, { envRoot: '/missing' }]) {
    const result = run({
      ...selection,
      roots: { '/test/home/Applications/DSH Desktop/current': ['dsh-base'] },
      mtimes: { '/test/home/Applications/DSH Desktop/current/resources/app/dsh/node_modules/@deepseek-ai': 30 },
    });
    assert.equal(result.exitCode, 1);
    assert.deepEqual(result.writes, []);
    assert.ok(result.output.some(line => line.includes('/missing')));
  }
});

test('automatic discovery still chooses the freshest available host', () => {
  const result = run({
    roots: { '/test/home/Applications/DSH Desktop/current': ['dsh-base'], '/opt/dsh': ['dsh-base'] },
    mtimes: {
      '/test/home/Applications/DSH Desktop/current/resources/app/dsh/node_modules/@deepseek-ai': 10,
      '/opt/dsh/resources/app/dsh/node_modules/@deepseek-ai': 20,
    },
  });
  assert.ok(result.output.includes('host: /opt/dsh'));
});
