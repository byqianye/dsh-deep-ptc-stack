// End-to-end check of the session-scoped preset identity layer on a real host composition.
//
// A real third-party plugin uses composedPreset() as a capability switch: it maps the returned
// preset id onto its own modes, and stays inert when the id is not in its map. This preset
// registers deep-ptc-stack, which such a plugin has never heard of.
//
// The check runs the real layer inside a real booted host, with two third-party plugins mounted
// from their own packages. It asserts:
//   1. deep-ptc-stack mounts with the layer installed, and the layer owns the patched method;
//   2. a call made from inside an id-gating plugin's package is classified as that plugin and
//      receives the base id it accepts, so its own mode lookup succeeds;
//   3. a call from a plugin that never inspects preset ids keeps the native id;
//   4. host internals (subagent, schedule, registry) keep the exact id;
//   5. switching the layer off restores the raw identity for everyone.
//   PTC_RUNTIME_MODULES=/path/to/dsh/node_modules node scripts/check-preset-identity.mjs
import { registerHooks, createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import path from 'node:path';

const modules = process.env.PTC_RUNTIME_MODULES;
if (!modules) throw new Error('Set PTC_RUNTIME_MODULES to the runtime node_modules directory');
const stage = path.resolve(import.meta.dirname, '..');
const home = mkdtempSync(path.join(tmpdir(), 'deep-ptc-identity-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.DSH_HOME = path.join(home, '.dsh');
// Diagnostics belong to the throwaway home, never to the developer's real profile.
process.env.DSH_DEEP_PTC_COMPAT_LOG = path.join(home, 'preset-compat.log');
// Cordis evaluates `baseUrl` from a temporary no-op module under this isolated home.
// Mirror the packaged runtime's node_modules there so package-relative CommonJS probes
// (such as createRequire(baseUrl).resolve(...)) resolve the same host packages.
symlinkSync(modules, path.join(home, 'node_modules'), 'junction');

// Third-party plugins written before this preset existed. Each exports the code the probe reads
// and a call() the check drives directly, so the stack frame that matters belongs to the plugin
// package rather than to this script.
function writePlugin(dirName, packageName, source) {
  const dir = path.join(home, dirName);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: packageName, version: '1.0.0', type: 'module' }));
  writeFileSync(path.join(dir, 'index.js'), source);
  return { dir, url: pathToFileURL(path.join(dir, 'index.js')).href };
}
// The gate lives in the package's own code, which is exactly what the probe reads. It maps
// preset ids to its own modes and has no entry for deep-ptc-stack.
const gating = writePlugin('gating-plugin', 'gating-plugin', [
  'export const name = "gating-plugin";',
  'export const inject = ["agentPresets"];',
  'export const MODE_PRESET = { standard: "standard", ptc: "ptc", minimal: "minimal", cordis: "cordis" };',
  'export function apply() {}',
  '// Called from this package so the identity layer classifies THIS package.',
  'export function askPreset(presets, ctx, seen) {',
  '  const preset = presets.composedPreset(ctx);',
  '  seen.push({ preset, mode: MODE_PRESET[preset] ?? null });',
  '  return preset;',
  '}',
].join('\n'));
// This one never looks at the preset id, so it must keep the native one.
const plain = writePlugin('plain-plugin', 'plain-plugin', [
  'export const name = "plain-plugin";',
  'export const inject = ["agentPresets"];',
  'export function apply() {}',
  'export function askPreset(presets, ctx, seen) {',
  '  const preset = presets.composedPreset(ctx);',
  '  seen.push(preset);',
  '  return preset;',
  '}',
].join('\n'));

const parentURL = pathToFileURL(path.join(modules, '__identity__.mjs')).href;
const hooks = { resolve(specifier, context, next) {
  if (specifier === 'dsh-deep-ptc-stack') return next(pathToFileURL(path.join(stage, 'lib/index.mjs')).href, context);
  if (specifier === 'dsh-deep-ptc-stack/preset-compat') return next(pathToFileURL(path.join(stage, 'lib/preset/preset-compat.mjs')).href, context);
  if (specifier.startsWith('dsh-deep-ptc-stack/')) return next(pathToFileURL(path.join(stage, 'lib', `${specifier.split('/')[1]}.mjs`)).href, context);
  if (specifier.startsWith('@deepseek-ai/')) return next(specifier, { ...context, parentURL });
  return next(specifier, context);
} };
registerHooks(hooks);
const from = createRequire(path.join(modules, 'package.json'));
const load = name => import(pathToFileURL(from.resolve(name)).href);
const yaml = from('js-yaml');
const JsExpr = new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', resolve: data => typeof data === 'string', construct: data => ({ __jsExpr: data }) });
const schema = yaml.JSON_SCHEMA.extend(JsExpr);
const declared = file => yaml.load(readFileSync(path.join(modules, file), 'utf8'), { schema });

const config = path.join(home, 'cordis.yml');
writeFileSync(config, '[]\n');
// liveCompact is off: this throwaway home skips the bundled Live Compact engine, and the compaction row is not
// what this script measures.
const patches = [
  ...declared('@deepseek-ai/dsh-base/cordis.patch.yml'),
  { insert: [
    { id: 'agent-preset-registry', name: '@deepseek-ai/dsh-agent-preset-registry', config: { default: 'ptc' } },
    // Mount by the package's entry file: the loader imports ES modules and does not accept a
    // directory specifier.
    { id: 'gating-plugin', name: gating.url },
    { id: 'plain-plugin', name: plain.url },
  ] },
  ...declared('@deepseek-ai/dsh-web-app/presets/ptc.patch.yml'),
  { insert: [{ id: 'deep-ptc-settings', name: 'dsh-deep-ptc-stack', config: { environment: process.platform === 'win32' ? 'powershell' : 'bash', wslDistribution: '', liveCompact: false } }] },
];
const { boot } = await load('@deepseek-ai/dsh-app-boot');
const ctx = await boot('dsh', config, patches, async host => { host.loader.internal = undefined; }, pathToFileURL(modules + path.sep).href);
await ctx.get('loader')?.await();
const presets = ctx.get('agentPresets');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
for (let i = 0; i < 200; i++) {
  const found = (await presets.compositionInventory()).find(candidate => candidate.id === 'deep-ptc-stack');
  if (found !== undefined && !found.broken) break;
  await sleep(25);
}
const mounted = (await presets.compositionInventory()).find(candidate => candidate.id === 'deep-ptc-stack');
assert.equal(mounted?.broken, undefined, 'the preset mounts with the identity layer installed');
console.log('ok  deep-ptc-stack mounts with the identity layer installed');

// The layer must own the patched method: a version that silently no-ops would still pass a mount
// check while doing nothing for the plugins it exists for.
const layer = await import('dsh-deep-ptc-stack/preset-compat');
assert.equal(typeof presets.composedPreset, 'function');
const owner = layer.installPresetCompat({ agentPresets: presets }, { enabled: true, nativeIds: ['deep-ptc-stack'], fallback: 'ptc' });
assert.equal(owner.owner, false, 'the live layer already owns the method: install is idempotent');
console.log('ok  the live registry already carries the layer (a second install is a no-op)');

// A mounted preset scope is what real sessions read from. composedPreset() resolves a context by
// its scope parent, so this builds a context whose parent IS the retained preset generation: that
// is the same shape an Agent's ctx has when a plugin asks it for the mounted preset.
const scope = await presets.acquireScope('deep-ptc-stack');
const { createScope } = await load('@deepseek-ai/dsh-scope');
// A scope key must be an object (it is a WeakMap key and may carry a parent link); the retained
// generation's key is exactly such an object, and is the parent a session scope hangs off.
const child = createScope(ctx, {}, { parent: scope.key });
try {
  const sessionCtx = child.ctx;
  assert.equal(presets.composedPreset(sessionCtx), 'deep-ptc-stack',
    'a session-scoped context reads the native id before the layer decides anything');
  const gatingSeen = [];
  const plainSeen = [];
  const gatingModule = await import(gating.url);
  const plainModule = await import(plain.url);
  // Both calls originate inside a plugin package, which is what the layer classifies.
  const fromGating = gatingModule.askPreset(presets, sessionCtx, gatingSeen);
  const fromPlain = plainModule.askPreset(presets, sessionCtx, plainSeen);

  assert.equal(fromGating, 'ptc', 'an id-gating plugin receives the base id it accepts');
  assert.equal(gatingSeen[0].mode, 'ptc', 'its own mode lookup succeeds, so it is no longer inert');
  assert.equal(fromPlain, 'deep-ptc-stack', 'a plugin that never inspects preset ids keeps the native id');
  console.log(`ok  gating plugin saw ${JSON.stringify(gatingSeen[0])}; plain plugin saw ${fromPlain}`);
} finally {
  child.dispose();
  await scope[Symbol.asyncDispose]();
}

// Host internals are the calls that must keep the exact id.
for (const pkg of ['dsh-subagent', 'dsh-tool-schedule', 'dsh-agent-preset-registry']) {
  // The check is scoped to @deepseek-ai/: a third-party package reusing the name is a plugin.
  const frame = '/profile/node_modules/@deepseek-ai/' + pkg + '/lib/index.js';
  const info = layer.inspectCaller(['Error', '    at composedPreset (file:///x/lib/preset-compat.mjs:1:1)', '    at f (' + frame + ':10:3)'].join('\n'), 'deep-ptc-stack');
  assert.equal(info.host, true, frame + ' must be treated as the host');
  assert.equal(layer.decidePresetId('deep-ptc-stack', { nativeIds: ['deep-ptc-stack'], fallback: 'ptc' }, info), 'deep-ptc-stack');
}
console.log('ok  host internals (subagent, schedule, registry) keep the exact id');

// Unrestricted and self-declaring plugins keep the native id.
assert.equal(layer.decidePresetId('deep-ptc-stack', { nativeIds: ['deep-ptc-stack'], fallback: 'ptc' },
  { host: false, restricted: false, accepts: [] }), 'deep-ptc-stack');
assert.equal(layer.decidePresetId('deep-ptc-stack', { nativeIds: ['deep-ptc-stack'], fallback: 'ptc' },
  { host: false, declares: true, restricted: true, accepts: ['ptc'] }), 'deep-ptc-stack');
assert.equal(layer.decidePresetId('deep-ptc-stack', { enabled: false, nativeIds: ['deep-ptc-stack'], fallback: 'ptc' },
  { host: false, restricted: true, accepts: ['ptc'] }), 'deep-ptc-stack');
console.log('ok  unrestricted, self-declaring and switched-off callers keep the native id');

// The patched method stays transparent for the host's own reads.
assert.equal(presets.composedPreset(ctx), undefined, 'an unscoped host context has no bound preset, before and after the patch');
console.log('ok  the patched composedPreset stays transparent to the host');
process.exit(0);
