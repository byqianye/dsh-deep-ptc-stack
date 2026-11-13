// Session-scoped preset identity: two attempts for one session's id, decided per caller.
//
// The layer exists because a third-party plugin may use an agent-preset id as a capability
// switch. This preset registers `deep-ptc-stack`, which no external plugin has heard of, so
// an id-gating plugin would stay inert inside a Deep PTC session even though what it is
// looking at is a PTC composition plus a persona. Native id first; the base id the caller
// itself accepts second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decidePresetId, installPresetCompat, inspectCaller, packageProbe } from '../lib/preset-compat.mjs';
import { PRESET_META } from '../lib/model.mjs';

const opts = { nativeIds: ['deep-ptc-stack'], fallback: 'ptc' };

function fakePackage(root, name, code) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0' }));
  writeFileSync(join(dir, 'lib.js'), code);
  return dir;
}

test('the native id this layer reports is the one the fusion actually registers', () => {
  // A hard-coded 'deep-ptc' here would send every external plugin a preset id that does not
  // exist in this profile: the layer must follow PRESET_META, not the upstream package.
  assert.equal(PRESET_META.id, 'deep-ptc-stack');
  assert.equal(decidePresetId(PRESET_META.id, opts, { host: false, restricted: false }), 'deep-ptc-stack');
  // An id this layer does not own is returned untouched.
  assert.equal(decidePresetId('ptc', opts, { host: false, restricted: true, accepts: ['cordis'] }), 'ptc');
});

test('layer 1 keeps the native id for host, declaring and unrestricted callers', () => {
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: true }), 'deep-ptc-stack');
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: false, declares: true, restricted: true }), 'deep-ptc-stack');
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: false, restricted: false, accepts: [] }), 'deep-ptc-stack');
});

test('layer 2 answers with a base id the restricted caller accepts', () => {
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: false, restricted: true, accepts: ['ptc'] }), 'ptc');
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: false, restricted: true, accepts: ['cordis'] }), 'cordis');
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: false, restricted: true, accepts: ['cordis', 'ptc'] }), 'ptc');
  // No evidence of what it accepts: ptc is still the honest base claim, because this preset
  // is derived from the official PTC composition.
  assert.equal(decidePresetId('deep-ptc-stack', opts, { host: false, restricted: true, accepts: [] }), 'ptc');
});

test('other presets pass through unchanged', () => {
  assert.equal(decidePresetId('ptc', opts, { host: false, restricted: true, accepts: ['cordis'] }), 'ptc');
  assert.equal(decidePresetId('cordis', opts, { host: false, restricted: true, accepts: [] }), 'cordis');
  assert.equal(decidePresetId('standard', opts, { host: false }), 'standard');
});

test('per-package overrides beat the probe in both directions', () => {
  const support = { 'stubborn-plugin': 'native', 'picky-plugin': 'base' };
  const restricted = { host: false, restricted: true, accepts: ['ptc'] };
  assert.equal(decidePresetId('deep-ptc-stack', { ...opts, support }, { ...restricted, packageName: 'stubborn-plugin' }), 'deep-ptc-stack');
  assert.equal(decidePresetId('deep-ptc-stack', { ...opts, support }, { host: false, restricted: false, packageName: 'picky-plugin' }), 'ptc');
  // enabled:false is the kill switch: every caller keeps the exact id.
  assert.equal(decidePresetId('deep-ptc-stack', { ...opts, enabled: false }, restricted), 'deep-ptc-stack');
});

test('the probe collects the preset ids a restricted plugin accepts', () => {
  const root = mkdtempSync(join(tmpdir(), 'deep-ptc-probe-'));
  try {
    const gating = fakePackage(root, 'gating', "export const gate = preset => preset === 'ptc' || preset === 'standard';\n");
    const creative = fakePackage(root, 'creative-row', "export const gate = preset => preset === 'cordis';\n");
    const declares = fakePackage(root, 'declares-native', "export const PRESETS = ['deep-ptc-stack', 'ptc'];\n");
    const unrestricted = fakePackage(root, 'unrestricted', "export const read = rows => rows.map(row => row.id);\n");
    assert.deepEqual(packageProbe(gating, 'deep-ptc-stack'), { declares: false, restricted: true, accepts: ['ptc', 'standard'] });
    assert.deepEqual(packageProbe(creative, 'deep-ptc-stack'), { declares: false, restricted: true, accepts: ['cordis'] });
    assert.equal(packageProbe(declares, 'deep-ptc-stack').declares, true);
    assert.deepEqual(packageProbe(unrestricted, 'deep-ptc-stack'), { declares: false, restricted: false, accepts: [] });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the Cordis service proxy frame is skipped, so the real caller decides', () => {
  const root = mkdtempSync(join(tmpdir(), 'deep-ptc-proxy-'));
  try {
    const dir = fakePackage(root, 'gating', "export const gate = preset => preset === 'ptc';\n");
    const stack = ['Error',
      '    at composedPreset (file:///usr/local/lib/preset-compat.mjs:1:1)',
      '    at Object.apply (file:///C:/app/app.asar/node_modules/@deepseek-ai/cordis/lib/index.js:122:36)',
      '    at presetOf (file://' + join(dir, 'lib.js') + ':1:1)',
      '    at new apply (file:///C:/app/probe/index.mjs:1:1)',
    ].join('\n');
    const info = inspectCaller(stack, 'deep-ptc-stack');
    assert.equal(info.host, false);
    assert.equal(info.packageName, 'gating');
    assert.equal(info.restricted, true);
    assert.deepEqual(info.accepts, ['ptc']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('host internals keep the exact id, so subagent inheritance and scheduling are untouched', () => {
  // The host caller must sit under the official scope: a third-party package with a similar
  // name is a plugin, not the host, and must go through the two-layer decision.
  for (const pkg of ['dsh-subagent', 'dsh-tool-schedule', 'dsh-agent-preset-registry']) {
    for (const frame of [`/profile/node_modules/@deepseek-ai/${pkg}/lib/index.js`, `C:\\app\\node_modules\\@deepseek-ai\\${pkg}\\lib\\index.js`]) {
      const stack = ['Error', '    at composedPreset (file:///p/lib/preset-compat.mjs:1:1)', '    at compose (' + frame + ':120:9)'].join('\n');
      assert.equal(inspectCaller(stack, 'deep-ptc-stack').host, true, frame + ' is the host');
    }
  }
  // A third-party package that merely reuses the name is a plugin: the check is scoped to
  // @deepseek-ai/, not a bare path segment.
  const root = mkdtempSync(join(tmpdir(), 'dpt-lookalike-'));
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'dsh-subagent', version: '1.0.0' }));
    mkdirSync(join(root, 'lib'), { recursive: true });
    writeFileSync(join(root, 'lib', 'index.js'), 'export const x = 1;\n');
    const stack = ['Error', '    at composedPreset (file:///p/lib/preset-compat.mjs:1:1)',
      '    at compose (' + join(root, 'lib', 'index.js') + ':120:9)'].join('\n');
    assert.notEqual(inspectCaller(stack, 'deep-ptc-stack').host, true, 'an unscoped lookalike is a plugin');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('install is idempotent, dispose restores the original method', () => {
  const registry = { composedPreset() { return 'deep-ptc-stack'; } };
  const ctx = { agentPresets: registry };
  const first = installPresetCompat(ctx, opts);
  const second = installPresetCompat(ctx, opts);
  assert.equal(first.owner, true);
  assert.equal(second.owner, false);
  assert.equal(Object.hasOwn(registry, 'composedPreset'), true);
  first.dispose();
  assert.equal(registry.composedPreset(), 'deep-ptc-stack');
});

test('the registry is found through ctx.get too, and a missing one reports inactive', () => {
  const registry = { composedPreset() { return 'deep-ptc-stack'; } };
  // A plugin context may only expose services through get(); the layer must not silently
  // no-op on such a context, or the compat would look installed and do nothing.
  const viaGet = installPresetCompat({ get: name => (name === 'agentPresets' ? registry : undefined) }, opts);
  assert.equal(viaGet.active, true);
  assert.equal(viaGet.owner, true);
  viaGet.dispose();
  const missing = installPresetCompat({}, opts);
  assert.equal(missing.active, false);
  assert.equal(missing.owner, false);
  assert.equal(typeof missing.dispose, 'function');
});

test('a host without composedPreset is left alone instead of patched shallowly', () => {
  let calls = 0;
  const registry = { composedPreset: 'not-a-function', other() { calls += 1; } };
  const handle = installPresetCompat({ agentPresets: registry }, opts);
  assert.equal(handle.active, false);
  assert.equal(registry.composedPreset, 'not-a-function');
  assert.equal(calls, 0);
});
