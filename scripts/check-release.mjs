import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fingerprint } from './upstream-files.mjs';
import { readFile } from './upstream-transaction.mjs';

const root = resolve(import.meta.dirname, '..');
const node = process.execPath;
const npmCli = process.env.npm_execpath;
const npm = npmCli ? node : process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmArgs = npmCli ? [npmCli] : [];
const npmShell = !npmCli && process.platform === 'win32';
const { values } = parseArgs({ options: {
  sources: { type: 'string' },
  'host-modules': { type: 'string', multiple: true },
  'legacy-package': { type: 'string' },
  out: { type: 'string' },
} });
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const manifest = json(join(root, 'package.json'));
const { releaseHosts } = json(join(root, 'compatibility.json'));
assert.deepEqual([...releaseHosts].sort(), ['0.3.0-rc.3', '0.3.0-rc.4'], 'releaseHosts must contain rc.3 and rc.4 exactly once');
const overrides = new Map();
for (const input of values['host-modules'] ?? []) {
  const equals = input.indexOf('=');
  const version = input.slice(0, equals);
  assert.ok(releaseHosts.includes(version) && equals < input.length - 1 && !overrides.has(version),
    'Use --host-modules VERSION=/path/to/node_modules once for each release host');
  overrides.set(version, resolve(input.slice(equals + 1)));
}

function run(command, args, env = process.env) {
  const child = spawnSync(command, args, { cwd: root, env, stdio: 'inherit', shell: npmShell && command === npm });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, `${command} ${args.join(' ')} failed (${child.signal ?? child.status})`);
}

const verificationEnv = { ...process.env };
delete verificationEnv.npm_config_dry_run;
delete verificationEnv.NPM_CONFIG_DRY_RUN;

function checkArchive(archive, unpacked) {
  mkdirSync(unpacked);
  run('tar', ['-xf', archive, '-C', unpacked]);
  const packed = join(unpacked, 'package');
  assert.deepEqual(json(join(packed, 'package.json')), manifest, 'packaged package.json differs');
  const lock = json(join(root, 'upstreams.lock.json'));
  let count = 0;
  for (const { files } of Object.values(lock.components)) {
    for (const [path, expected] of Object.entries(files)) {
      if (path.startsWith('src/') || path.startsWith('scripts/')) continue;
      const actual = readFile(packed, path);
      assert.ok(actual, 'archive missing locked runtime file: ' + path);
      assert.equal(fingerprint(actual.data, actual.executable), expected, 'archive drift: ' + path);
      count++;
    }
  }
  for (const target of [manifest.main, manifest.dsh.bundle.patch, ...Object.values(manifest.exports)]) {
    if (!target.includes('*')) assert.ok(readFile(packed, target.replace(/^\.\//u, '')), 'archive missing entry: ' + target);
  }
  for (const path of ['README.md', 'LICENSE', 'NOTICE.md', 'compatibility.json']) {
    const actual = readFile(packed, path);
    assert.ok(actual?.data.equals(readFileSync(join(root, path))), 'archive missing or altered: ' + path);
  }
  console.log(`Archive verified: ${count} locked runtime files, entry points and metadata`);
}

const scratch = mkdtempSync(join(tmpdir(), 'deep-ptc-release-'));
try {
  run(node, ['scripts/upstream.mjs', 'verify']);
  const sourceArgs = values.sources ? ['--sources', resolve(values.sources)] : [];
  run(node, ['scripts/upstream.mjs', 'rebuild', '--out', join(scratch, 'replayed'), ...sourceArgs]);
  for (const script of ['check', 'test', 'check:tui', 'test:tui', 'prepublish:check']) run(npm, [...npmArgs, 'run', script], verificationEnv);

  const result = JSON.parse(execFileSync(npm, [...npmArgs, 'pack', '--ignore-scripts', '--json', '--pack-destination', scratch], {
    cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
    shell: npmShell,
    env: verificationEnv,
  }));
  const pack = Object.values(result)[0];
  assert.equal(pack?.name, manifest.name);
  assert.equal(pack.version, manifest.version);
  const archive = join(scratch, pack.filename);
  checkArchive(archive, join(scratch, 'archive'));

  for (const version of releaseHosts) {
    const prefix = join(scratch, version);
    if (!overrides.has(version)) {
      run(npm, [...npmArgs, 'install', '--prefix', prefix, '--no-save', '--package-lock=false', '--no-audit', '--no-fund',
        '--ignore-scripts', '@deepseek-ai/dsh@' + version], verificationEnv);
    }
    const modules = overrides.get(version) ?? join(prefix, 'node_modules');
    assert.equal(json(join(modules, '@deepseek-ai/dsh/package.json')).version, version, 'unexpected host at ' + modules);
    const replay = values['legacy-package'] ? ['--legacy-package', resolve(values['legacy-package'])] : [];
    run(node, ['scripts/check-rc-web.mjs', '--package', archive, '--matrix', ...replay], { ...process.env, PTC_RUNTIME_MODULES: modules });
  }
  console.log('Release gate passed');
  if (values.out) {
    const output = resolve(values.out);
    mkdirSync(output, { recursive: true });
    const destination = join(output, pack.filename);
    copyFileSync(archive, destination, 1);
    console.log(`Verified archive: ${destination}`);
    console.log(`SHA256: ${createHash('sha256').update(readFileSync(destination)).digest('hex')}`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
