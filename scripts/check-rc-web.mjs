// Run with Node and a DSH installation's node_modules in PTC_RUNTIME_MODULES.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { connect } from '../lib/creative/virtual-client.mjs';

const src = path.resolve(import.meta.dirname, '..');
const { values: args } = parseArgs({ options: {
  package: { type: 'string' }, 'legacy-package': { type: 'string' }, matrix: { type: 'boolean' },
  timeline: { type: 'boolean' }, resume: { type: 'boolean' }, search: { type: 'boolean' },
} });
assert.ok(process.env.PTC_RUNTIME_MODULES, 'Set PTC_RUNTIME_MODULES to the DSH installation');
const modules = path.resolve(process.env.PTC_RUNTIME_MODULES);
const cli = path.join(modules, '@deepseek-ai/dsh/lib/bin.js');
assert.ok(fs.existsSync(cli), 'Missing DSH CLI: ' + cli);
const host = JSON.parse(fs.readFileSync(path.join(modules, '@deepseek-ai/dsh/package.json'), 'utf8')).version;
const source = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8'));
const archive = args.package && path.resolve(args.package);
const legacyArchive = args['legacy-package'] && path.resolve(args['legacy-package']);
for (const file of [archive, legacyArchive].filter(Boolean)) {
  assert.ok(fs.statSync(file).isFile() && file.endsWith('.tgz'), 'Use an npm pack .tgz: ' + file);
}
if (args.matrix) assert.ok(archive, '--matrix requires --package');
const dependencies = ['js-yaml', 'argparse'].map(name => path.join(src, 'node_modules', name));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-package-'));
const install = path.join(scratch, 'candidate');
const installed = path.join(install, 'node_modules', source.name);
const legacy = path.join(scratch, 'legacy');
const legacyCommit = '622da264c0af7a0071068647af165e051faa211f';
const write = (file, object) => fs.writeFileSync(file, JSON.stringify(object));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const clean = (text, root) => text.replace(/https?:\/\/\S+/gu, '[url]').replaceAll(root, '$TEST');
const baseCase = { liveCompact: true, pstackSkills: true };
const cases = args.matrix ? [
  { liveCompact: false, pstackSkills: false },
  { liveCompact: false, pstackSkills: true },
  { liveCompact: true, pstackSkills: false },
  baseCase,
  { liveCompact: false, pstackSkills: true, legacyTakeover: true },
  { ...baseCase, skill: 'project' },
  { ...baseCase, skill: 'personal' },
  { ...baseCase, pstackSkills: false, skill: 'personal' },
  { ...baseCase, skill: 'hidden' },
  { ...baseCase, skill: 'missing' },
] : [baseCase];

function run(command, argv, options = {}) {
  const env = { ...process.env };
  delete env.npm_config_dry_run;
  delete env.NPM_CONFIG_DRY_RUN;
  const result = spawnSync(command, argv, { stdio: 'inherit', timeout: 120000, env, ...options });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, command + ' failed (' + (result.signal ?? result.status) + ')');
}

const npmCli = process.env.npm_execpath;
const npm = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmArgs = npmCli ? [npmCli] : [];

function installPackage(prefix, packageFile) {
  if (packageFile) {
    run(npm, [...npmArgs, 'install', '--offline', '--legacy-peer-deps', '--ignore-scripts', '--no-audit', '--no-fund', '--no-save',
      '--package-lock=false', '--install-links', '--prefix', prefix, packageFile, ...dependencies]);
    return;
  }
  fs.mkdirSync(installed, { recursive: true });
  for (const file of ['package.json', ...source.files]) {
    fs.cpSync(path.join(src, file), path.join(installed, file), { recursive: true });
  }
  for (const dep of dependencies) fs.cpSync(dep, path.join(install, 'node_modules', path.basename(dep)), { recursive: true });
}

function packLegacy() {
  const dir = path.join(scratch, 'source');
  const tar = path.join(scratch, 'source.tar');
  fs.mkdirSync(dir);
  run('git', ['archive', '--format=tar', '--output=' + tar, legacyCommit], { cwd: src });
  run('tar', ['-xf', tar, '-C', dir]);
  run(npm, [...npmArgs, 'pack', '--ignore-scripts', '--pack-destination', scratch], { cwd: dir, stdio: 'ignore' });
  return path.join(scratch, source.name + '-3.0.1.tgz');
}

function profilePaths(root) {
  const home = path.join(root, 'dsh');
  return { root, home, profile: path.join(home, 'profiles/web'), user: path.join(root, 'user') };
}

function deploy(profile, prefix) {
  const target = path.join(profile, 'node_modules');
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(path.join(prefix, 'node_modules'), target, { recursive: true });
  fs.symlinkSync(path.join(modules, '@deepseek-ai'), path.join(target, '@deepseek-ai'), 'junction');
  return path.join(target, source.name);
}

function configure({ root, home, profile, user }, scenario, { prefix = install, replay = false } = {}) {
  fs.mkdirSync(user);
  const bundled = deploy(profile, prefix);
  const manifest = read(path.join(bundled, 'package.json'));
  assert.equal(manifest.name, source.name);
  const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', manifest.name];
  if (args.timeline) bundles.push('@deepseek-ai/dsh-timeline');
  if (args.resume) bundles.push('@deepseek-ai/dsh-session-auto-resume');
  if (args.search) bundles.push('@deepseek-ai/dsh-experimental-session-search');
  write(path.join(profile, 'package.json'), { name: 'dsh-profile-web', private: true,
    dependencies: { [manifest.name]: manifest.version }, dsh: { profile: { bundles } } });
  const observer = path.join(profile, 'rc-observer.mjs');
  fs.copyFileSync(path.join(src, 'scripts/rc-observer.mjs'), observer);
  const { liveCompact, pstackSkills, skill, legacyTakeover } = scenario;
  write(path.join(profile, 'cordis.patch.yml'), [
    { id: 'deep-ptc-settings', config: { liveCompact, pstackSkills } },
    ...(legacyTakeover ? [{ id: 'compaction-spine', config: { takeoverPresets: true } }] : []),
    ...(replay ? [{ id: 'agent-default-model', config: { provider: 'matrix-replay', model: 'matrix-replay' } }] : []),
    { insert: [{ id: 'test-observer', name: pathToFileURL(observer).href }] },
  ]);
  if (skill === 'hidden') {
    const dir = path.join(home, 'storages', 'deep-ptc-skills');
    fs.mkdirSync(dir, { recursive: true });
    write(path.join(dir, 'skills.json'), { v: 1, hidden: ['poteto-mode'] });
  }
  if (skill === 'missing') fs.unlinkSync(path.join(bundled, 'pstack-skills', 'poteto-mode', 'SKILL.md'));
  if (skill === 'project' || skill === 'personal') {
    if (skill === 'project') run('git', ['init', '--quiet', root]);
    const dir = path.join(skill === 'project' ? root : user, skill === 'project' ? '.dsh' : '.agents', 'skills', 'poteto-mode');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: poteto-mode\ndescription: Isolated test skill.\n---\nMATRIX_PERSONAL_POTETO_MODE\n');
  }
}

function assertSession(facts, scenario) {
  const deep = facts.preset === 'deep-ptc-stack';
  const live = deep ? scenario.liveCompact : true;
  const { skill, pstackSkills } = scenario;
  assert.deepEqual(facts.direct, ['run_code']);
  assert.equal(facts.groupVisible, deep, 'Deep Group visibility');
  assert.ok(facts.updates > 0);
  assert.equal(facts.compaction, live ? 'SpineCompactionEngine' : 'BasicCompactionEngine', 'preset-scoped compaction');
  assert.equal(facts.bindings.includes('live_compact_context'), live, 'archive tool binding');
  assert.equal(facts.archiveInSdk, live, 'archive tool in the program SDK');
  assert.equal(facts.archive.find.ok, live, 'archive search authorization');
  if (!live) {
    for (const result of Object.values(facts.archive)) {
      assert.deepEqual(result, { ok: false, code: 'UNKNOWN_TOOL' }, 'archive dispatch rejected before tool body');
    }
  }
  assert.equal(facts.archiveMutated, false, 'archive probe leaves session data intact');
  const personal = skill === 'project' || skill === 'personal';
  const bundled = deep && pstackSkills && !personal && skill !== 'hidden' && skill !== 'missing';
  assert.deepEqual(facts.modePrompts, bundled ? [1, 1] : [0, 0], 'default mode during repeated prompt assembly');
  const expectedSource = personal ? 'personal' : bundled ? 'package' : skill === 'hidden' && deep ? 'hidden' : 'unavailable';
  assert.deepEqual(facts.skillSources.map(row => row.source), [expectedSource, expectedSource], 'load skill twice with correct source');
  const expectedUserSkill = personal ? 'personal' : bundled || (skill === 'hidden' && deep) ? 'package' : 'unavailable';
  assert.equal(facts.userSkill, expectedUserSkill, 'explicit slash invocation source');
  if (!deep) return;
  assert.equal(facts.timeline, !!args.timeline);
  assert.equal(facts.autoResume, !!args.resume);
  assert.deepEqual(facts.layers, [true, true, true]);
  assert.equal(facts.writeDenied, true, 'hold denies a closing verdict through the RC tool pipeline');
  assert.equal(facts.sleepLock, true, 'sleep stays on until cancellation or completion');
  assert.deepEqual(facts.control, ['success', 'error', true, 'success', false]);
  assert.equal(facts.kind, 'main');
  assert.equal(facts.workspace, 'local');
  if (args.search) {
    assert.match(facts.searchResult, /projectmarkeralpha/u, 'PTC history is searchable from Deep PTC');
    for (const name of ['session_search', 'session_event_search', 'session_trace', 'session_event_trace', 'session_event_read']) {
      assert.ok(facts.bindings.includes(name), name + ' is registered');
      assert.ok(facts.searchSdk.includes(name), name + ' is visible to the model');
    }
  }
  assert.equal(facts.projectFile, 'workspace:' + facts.workspaceId, 'project cards use the registry identity');
  assert.equal(facts.workspaceRule, true);
  for (const dir of [facts.projectDirectory, facts.sessionDirectory, facts.otherProjectDirectory]) {
    assert.equal(fs.existsSync(path.join(dir, 'PROJECT-CARDS.md')), false);
  }
  if (facts.reorderedFile !== undefined) {
    assert.equal(facts.reorderedFile, facts.projectFile, 'a reordered workspace keeps its attached session');
    assert.equal(facts.afterReorder, 'deferred');
  }
  assert.deepEqual(facts.missing, []);
  assert.equal(facts.deferred, true, 'first SDK hides external schemas');
  assert.equal(facts.disclosed, true, 'load makes the selected schema visible');
  assert.equal(new Set(facts.bindings).size, facts.bindings.length);
  assert.ok(facts.matches > 0 && facts.skillSize > 0 && facts.groupSkillSize > 0);
}

async function withHost({ root, home, user }, check, replay) {
  let server, output = '';
  try {
    const env = { HOME: user, USERPROFILE: user, DSH_HOME: home, APPDATA: user, LOCALAPPDATA: user, NO_COLOR: '1' };
    if (replay) env.PTC_MATRIX_REPLAY = JSON.stringify(replay);
    for (const key of ['PATH', 'SystemRoot', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'WINDIR', 'ProgramFiles', 'LANG']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    server = spawn(process.execPath, [cli, '--profile', 'web', '--port', '0', '--host', '127.0.0.1', '--no-open'],
      { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [server.stdout, server.stderr]) stream.on('data', bytes => { output += bytes.toString(); });
    const until = async (probe, time) => {
      const end = Date.now() + time;
      while (Date.now() < end && server.exitCode === null && server.signalCode === null) {
        const ready = probe();
        if (ready) return ready;
        await wait(100);
      }
      throw Error('Host timed out or exited: ' + clean(output, root).slice(-1600));
    };
    const url = await until(() => output.match(/http:\/\/(?:127\.0\.0\.1|localhost):\d+[^\s"'<>]*/u)?.[0], 60000);
    const client = await connect(url, { fetchImpl: (url, options) => fetch(url, { ...options, signal: options?.signal ?? AbortSignal.timeout(10000) }) });
    const sessionFacts = async id => {
      const file = path.join(home, id + '-facts.json');
      const facts = await until(() => fs.existsSync(file) && read(file), 30000);
      assert.ifError(facts.error ? Error(clean(facts.error, root)) : null);
      return facts;
    };
    return await check(client, sessionFacts, () => clean(output, root));
  } finally {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      const timeout = setTimeout(() => server.kill('SIGKILL'), 5000);
      server.kill();
      await exited;
      clearTimeout(timeout);
    }
  }
}

function remove(root) {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
}

async function checkSessions(client, sessionFacts, root, scenario) {
  const failures = [];
  const project = path.join(root, 'project');
  const cwd = path.join(project, 'src');
  fs.mkdirSync(cwd, { recursive: true });
  fs.mkdirSync(path.join(root, 'second-project'), { recursive: true });
  const presets = args.search ? ['ptc', 'deep-ptc-stack'] : ['deep-ptc-stack', 'ptc'];
  for (const agentPreset of presets) {
    const created = await createSession(client, cwd, agentPreset);
    const facts = await sessionFacts(created.sessionId);
    console.log(clean(JSON.stringify({ host, ...scenario, ...facts }), root));
    try { assertSession(facts, scenario); }
    catch (error) { failures.push(new Error(agentPreset + ': ' + error.message)); }
  }
  const res = await fetch(client.origin + '/deep-ptc/skills/list', { signal: AbortSignal.timeout(10000),
    headers: { cookie: client.cookie, origin: client.origin } });
  assert.equal(res.status, 200);
  const { skills, origin } = await res.json();
  assert.equal(origin, 'live');
  assert.ok(skills.some(row => row.name === 'deep-ptc-project-cards'));
  assert.ok(skills.some(row => row.name === 'deep-group-member'));
  if (failures.length > 0) throw new AggregateError(failures, JSON.stringify(scenario));
}

async function createSession(client, cwd, agentPreset) {
  const created = await client.call('session/create', { request: { agentPreset, cwd } });
  assert.equal(created.agentPreset, agentPreset);
  return created;
}

async function check(scenario) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-web-'));
  const paths = profilePaths(root);
  try {
    configure(paths, scenario);
    await withHost(paths, (client, sessionFacts) => checkSessions(client, sessionFacts, root, scenario));
  } finally {
    remove(root);
  }
}

async function checkLiveSettings() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-settings-'));
  const paths = profilePaths(root);
  const disabled = { liveCompact: false, pstackSkills: false };
  try {
    configure(paths, baseCase);
    await withHost(paths, async (client, sessionFacts) => {
      const ns = 'deep-ptc-settings';
      const { writable, namespaces } = await client.call('settings/describe', {});
      assert.equal(writable, true);
      let current = namespaces.find(row => row.ns === ns);
      assert.ok(current, 'Deep PTC is configurable through the host settings API');
      for (const scenario of [disabled, baseCase]) {
        current = await client.call('settings/update', { ns, patch: scenario, expectedRevision: current.revision });
        assert.equal(current.value.liveCompact, scenario.liveCompact);
        assert.equal(current.value.pstackSkills, scenario.pstackSkills);
        await checkSessions(client, sessionFacts, root, { ...scenario, settingsReload: true });
      }
    });
    console.log('PASS DSH ' + host + ' live settings updates through the Web API');
  } finally {
    remove(root);
  }
}

function assertReplay(previous, next, stage) {
  assert.equal(next.engine, 'SpineCompactionEngine');
  assert.deepEqual(next.before.events.slice(0, previous.events.length), previous.events, stage + ' preserved the original log');
  assert.deepEqual(next.before.messages, previous.messages, stage + ' rebuilt the original prompt surface');
  assert.deepEqual(next.before.task, previous.task, stage + ' restored the confirmed task');
  assert.deepEqual(next.after.task, previous.task, stage + ' preserved the task after continuing');
  assert.equal(next.after.events.some(event => event.type === 'user/message' &&
    event.data.content?.some(block => block.text === 'MATRIX_CONTINUE_' + stage.toUpperCase())), true);
  assert.ok(next.chatRequests.length > 0, stage + ' continued through the real AgentLoop');
}

function assertCompaction(facts, stage) {
  assert.equal(facts.compacted, true, stage + ' compacted the saved session');
  assert.equal(facts.compactionRequests, 1, stage + ' invoked the recording model for compaction');
  assert.ok(facts.after.events.slice(facts.before.events.length).some(event => event.type === 'compaction/summary' &&
    JSON.stringify(event.data).includes('MATRIX_COMPACTION_SUMMARY')), stage + ' saved the compaction summary');
}

async function checkUpgrade() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-replay-'));
  const paths = profilePaths(root);
  try {
    configure(paths, baseCase, { prefix: legacy, replay: true });
    const old = await withHost(paths, async (client, sessionFacts) => {
      const { sessionId } = await createSession(client, root, 'deep-ptc-stack');
      return { sessionId, facts: await sessionFacts(sessionId) };
    }, { stage: 'old' });
    assert.equal(old.facts.after.task?.items?.[0]?.text, 'Keep the saved matrix task');
    assertCompaction(old.facts, '3.0.1');
    const { sessionId } = old;
    const resume = stage => withHost(paths, async (client, sessionFacts) => {
      fs.unlinkSync(path.join(paths.home, sessionId + '-facts.json'));
      await client.call('session/rename', { request: { sessionId, title: 'Matrix ' + stage } });
      return sessionFacts(sessionId);
    }, { sessionId, stage });
    deploy(paths.profile, install);
    const upgraded = await resume('upgrade');
    assertReplay(old.facts.after, upgraded, 'upgrade');
    assertCompaction(upgraded, 'candidate');

    const broken = path.join(paths.profile, 'node_modules', source.name, 'lib/index.mjs');
    fs.writeFileSync(broken, 'throw new Error("matrix injected package load failure");\n');
    const failure = await withHost(paths, async (client, _sessionFacts, output) => {
      await assert.rejects(createSession(client, root, 'deep-ptc-stack'), /preset|deep-ptc-stack/iu);
      assert.match(output(), /matrix injected package load failure/u);
      const { items } = await client.call('session/list', { _request: {} });
      assert.ok(items.some(row => row.sessionId === sessionId), 'failed load preserved the saved session');
    }).then(() => undefined, error => error);

    deploy(paths.profile, legacy);
    const rolledBack = await resume('rollback');
    assertReplay(upgraded.after, rolledBack, 'rollback');
    if (failure) throw failure;
    console.log(JSON.stringify({ host, replay: '3.0.1 → candidate → injected load failure → 3.0.1',
      eventCounts: [old.facts, upgraded, rolledBack].map(facts => facts.after.events.length),
      compactions: [old.facts.compactionRequests, upgraded.compactionRequests], taskPreserved: true }));
  } finally {
    remove(root);
  }
}

try {
  installPackage(install, archive);
  const failures = [];
  for (const scenario of cases) {
    try { await check(scenario); }
    catch (error) { failures.push(error); console.error(error); }
  }
  if (args.matrix) {
    try { await checkLiveSettings(); }
    catch (error) { failures.push(error); console.error(error); }
    try {
      installPackage(legacy, legacyArchive ?? packLegacy());
      assert.equal(read(path.join(legacy, 'node_modules', source.name, 'package.json')).version, '3.0.1');
      await checkUpgrade();
    } catch (error) { failures.push(error); console.error(error); }
    try { run(process.execPath, [path.join(src, 'scripts/check-context-host.cjs'), installed]); }
    catch (error) { failures.push(error); console.error(error); }
  }
  if (failures.length) throw Error(failures.length + ' host scenarios failed');
  console.log('PASS ' + cases.length + ' isolated DSH profile scenario(s)');
} finally {
  remove(scratch);
}
