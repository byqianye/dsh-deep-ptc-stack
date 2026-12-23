// Regression for #18: apply() must never hold the Host boot.
//
// Earlier, apply() awaited `ctx.plugin({inject:[...]}).await()` and the agent-presets registry. When a
// service never settled on a given boot, the plugin stayed `starting` and the profile failed:
//   "Host startup exceeded 60 seconds; Still loading: deep-ptc-settings
//    (dsh-deep-ptc-stack, starting, 56 s)."
// Thanks to Freezecatmeow for the diagnosis and the first version of these tests (#19).
//
// Now apply() waits for no service: the layers start when their services exist, the preset is
// published in the background, and only a Deep PTC resolve waits for that first publication.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installLayers as apply, Config } from '../lib/index.mjs';
import { publishPreset } from '../lib/preset/preset-watch.mjs';

const never = () => new Promise(() => {});
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
// A minimal valid PTC composition so the official and creative presets parse.
const presetDocument = () => ({ content: '- id: ptc\n  config:\n    plugins:\n      - name: example-plugin\n        config: {}\n' });

function context({ plugin = () => ({ await: async () => {}, dispose: async () => {} }), agentPresets }) {
  const warnings = [];
  const ctx = {
    logger: { info() {}, warn: (...args) => warnings.push(args.join(' ')), error() {} },
    plugin,
    effect: () => () => {},
    on: () => () => {},
    inject() {},
    get commands() { return { register() {} }; },
    get sessionProjections() { return { register: async () => ({ stateOf: () => undefined, dispose() {} }) }; },
    agentPresets,
  };
  return { ctx, warnings };
}

test('apply() returns at once even when no host service ever becomes ready', async () => {
  const { ctx } = context({
    plugin: () => ({ await: never, dispose: async () => {} }),
    agentPresets: { register: never, readDocument: never, list: never, compositionInventory: never },
  });
  const started = Date.now();
  await apply(ctx, Config({}));
  assert.ok(Date.now() - started < 1_000, 'nothing in apply() waits for a service');
});

test('the preset is still published in the background on a healthy boot', async () => {
  const published = deferred();
  const { ctx } = context({ agentPresets: {
    register: async definition => { published.resolve(definition); return () => {}; },
    readDocument: async () => presetDocument(), list: async () => [], compositionInventory: async () => [],
  } });
  await apply(ctx, Config({}));
  const definition = await published.promise;
  assert.equal(definition.id, 'deep-ptc-stack');
});

test('a Deep PTC resolve waits for the first publication; other presets do not', async () => {
  const registry = deferred();
  const resolved = [];
  const agentPresets = {
    async resolve(id) { resolved.push(id); return { id }; },
    register: async () => { await registry.promise; return () => {}; },
    readDocument: async () => presetDocument(), list: async () => [], compositionInventory: async () => [],
  };
  const { ctx } = context({ agentPresets });
  await apply(ctx, Config({}));
  const deep = agentPresets.resolve('deep-ptc-stack');
  await agentPresets.resolve('ptc');
  await new Promise(done => setTimeout(done, 50));
  assert.deepEqual(resolved, ['ptc'], 'deep-ptc is held until our preset is registered');
  registry.resolve();
  assert.deepEqual(await deep, { id: 'deep-ptc-stack' });
  assert.deepEqual(resolved, ['ptc', 'deep-ptc-stack']);
});

test('a failed publication retries on the same declarations at the next Deep PTC resolve', async () => {
  let attempts = 0;
  let registered;
  const agentPresets = {
    resolve() { return registered; },
    async register(definition) {
      if (++attempts === 1) throw new Error('transient register failure');
      registered = definition;
      return () => { registered = undefined; };
    },
    readDocument: async () => presetDocument(), list: async () => [], compositionInventory: async () => [],
  };
  const { ctx } = context({ agentPresets });
  publishPreset(ctx, Config({}), { safeMode: false, reason: '', keepsExecution: false });
  assert.equal((await agentPresets.resolve('deep-ptc-stack')).id, 'deep-ptc-stack');
  assert.equal(attempts, 2);
  await agentPresets.resolve('deep-ptc-stack');
  assert.equal(attempts, 2, 'an unchanged successfully published generation is kept');
});

test('a resolve sees settings changed during an in-flight preset check', async () => {
  const reading = deferred();
  const resume = deferred();
  const document = { content: JSON.stringify([
    { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
    { id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem' },
  ]) };
  let registered;
  let notify;
  const agentPresets = {
    resolve() { return registered; },
    register(definition) {
      registered = definition;
      return () => { registered = undefined; };
    },
    readDocument: async () => document,
  };
  const { ctx } = context({ agentPresets });
  ctx.on = (name, handler) => { if (name === 'loader/volatile-update') notify = handler; };
  const config = Config({});
  publishPreset(ctx, config, { safeMode: false, reason: '', keepsExecution: false });
  const original = await agentPresets.resolve('deep-ptc-stack');
  agentPresets.readDocument = async () => {
    reading.resolve();
    await resume.promise;
    return document;
  };
  notify();
  await reading.promise;
  Object.assign(config, Config({ liveCompact: false, pstackSkills: false }));
  notify();
  const opening = agentPresets.resolve('deep-ptc-stack');
  resume.resolve();
  const updated = await opening;
  const engine = preset => preset.plugins.find(row => row.id === 'compaction-basic').name;
  const bundle = preset => preset.plugins.find(row => row.id === 'skill-filesystem').config?.bundledSkillDir;
  assert.equal(engine(original), 'dsh-deep-ptc-stack/live-compact');
  assert.ok(bundle(original));
  assert.equal(engine(updated), '@deepseek-ai/dsh-compaction-basic');
  assert.equal(bundle(updated), undefined);
});

test('switches changed and restored during startup cannot leave a stale first generation', async () => {
  const read = deferred();
  const registering = deferred();
  const resume = deferred();
  let registered;
  let notify;
  const agentPresets = {
    resolve() { return registered; },
    readDocument: async () => { await read.promise; return presetDocument(); },
    async register(definition) {
      registering.resolve();
      await resume.promise;
      registered = definition;
      return () => { registered = undefined; };
    },
  };
  const { ctx } = context({ agentPresets });
  ctx.on = (name, handler) => { if (name === 'loader/volatile-update') notify = handler; };
  const config = Config({});
  publishPreset(ctx, config, { safeMode: false, reason: '', keepsExecution: false });
  Object.assign(config, Config({ liveCompact: false, pstackSkills: false }));
  notify();
  read.resolve();
  await registering.promise;
  Object.assign(config, Config({ liveCompact: true, pstackSkills: true }));
  notify();
  resume.resolve();
  const updated = await agentPresets.resolve('deep-ptc-stack');
  const { fusion } = updated.plugins.find(row => row.id === 'skill-manager').config;
  assert.deepEqual(fusion.requested, { liveCompact: true, pstackSkills: true });
});
