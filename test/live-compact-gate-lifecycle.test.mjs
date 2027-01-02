import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENGINE_GENERATION,
  ENGINE_GENERATION_KEY,
  installPresetGate,
} from '../live-compact/gate.js';

const ISOLATE = Symbol.for('cordis.isolate');
const ORIGINAL_PRESET_ENTRY_KEY = Symbol.for('dsh-live-compact.preset-original-entry');
const STOCK = '@deepseek-ai/dsh-compaction-basic';
const OURS = 'dsh-deep-ptc-stack/live-compact';

function makeEngine(label) {
  return class CurrentLiveCompactEngine {
    static [ENGINE_GENERATION_KEY] = ENGINE_GENERATION;
    static label = label;
  };
}

function createHarness() {
  const modules = new Map();
  const loader = { unwrapExports: namespace => namespace.default };
  const generations = new Map();
  const fibers = [];
  const root = {
    get: name => name === 'agentPresets' ? { generations, definitions: new Map() } : undefined,
    registry: { values: () => fibers },
    logger: { info() {}, warn() {} },
  };
  const rootTree = { store: {} };
  const loaderRoot = { tree: rootTree };
  const owner = { options: { id: 'compaction-spine' }, loader: { root: loaderRoot }, parent: loaderRoot };
  rootTree.store[owner.options.id] = owner;

  let configListener;
  let disposeGate;
  const gateFiber = {
    uid: 1,
    state: 2,
    entry: owner,
    runtime: {},
    parent: { fiber: { entry: { options: { id: 'loader-parent' } } } },
  };
  root.fiber = gateFiber;
  root.effect = register => { disposeGate = register(); };
  root.on = (name, listener) => {
    if (name === 'internal/config') configListener = listener;
    return () => { if (configListener === listener) configListener = undefined; };
  };

  installPresetGate(root, { takeoverPresets: ['standard', 'ptc', 'minimal', 'cordis'] });

  async function mountEntry(group, options) {
    const entry = {
      options,
      parent: group,
      loader,
      getOuterStack: `${group.presetId}:${options.id}`,
      async update(nextOptions) {
        this.options = nextOptions;
        const namespace = await group.tree.import(nextOptions.name, this.getOuterStack);
        this.moduleNamespace = namespace;
        this.fiber = makeEntryFiber(this, loader.unwrapExports(namespace));
        group.ctx.reflect.store[group.key].value = this.fiber.runtime.callback?.[ENGINE_GENERATION_KEY] === ENGINE_GENERATION
          ? { [ENGINE_GENERATION_KEY]: ENGINE_GENERATION }
          : {};
      },
    };
    const namespace = await group.tree.import(options.name, entry.getOuterStack);
    entry.moduleNamespace = namespace;
    entry.fiber = makeEntryFiber(entry, loader.unwrapExports(namespace));
    const pluginContext = { fiber: entry.fiber, [ISOLATE]: group.ctx[ISOLATE] };
    new entry.fiber.runtime.callback(pluginContext, options.config);
    group.tree.store[options.id] = entry;
    return entry;
  }

  function createGroup(presetId, options) {
    const key = Symbol(presetId);
    const tree = {
      ctx: { loader },
      store: {},
      async import(name) {
        const namespace = modules.get(name);
        if (!namespace) throw new Error(`no fake module for ${name}`);
        return namespace;
      },
    };
    const groupFiber = { state: 2 };
    const group = {
      presetId,
      key,
      data: options,
      tree,
      ctx: {
        fiber: groupFiber,
        [ISOLATE]: { compaction: key },
        reflect: { store: { [key]: { value: {} } } },
      },
    };
    const groupEntry = {
      options: { id: 'compaction', group: true, isolate: { compaction: true } },
      parent: { tree },
      subgroup: group,
    };
    groupFiber.entry = groupEntry;
    generations.set(presetId, { mount: { fiber: groupFiber, presetId } });
    fibers.push({ name: '@deepseek-ai/dsh-agent-preset', fibers: [groupFiber] });
    return { group, groupFiber };
  }

  return {
    config(fiber, resolved) {
      assert.equal(typeof configListener, 'function');
      return configListener(fiber, () => resolved);
    },
    createGroup,
    dispose: async () => {
      owner.disabled = true;
      await disposeGate?.();
    },
    loader,
    modules,
    mountEntry,
    rootCallback: () => loader.unwrapExports(modules.get('./live-compact/shell.js')),
  };
}

function makeEntryFiber(entry, callback) {
  return {
    state: 2,
    entry,
    runtime: { callback },
    async dispose() { this.state = 0; },
    async await() {},
  };
}

test('direct derived Live Compact rows get distinct callbacks across hot update and survive gate unload', async () => {
  const harness = createHarness();
  const rootV1 = makeEngine('root-v1');
  const stockEngine = class StockCompactionEngine {};
  harness.modules.set(OURS, { default: rootV1 });
  harness.modules.set('./live-compact/shell.js', { default: rootV1 });
  harness.modules.set(STOCK, { default: stockEngine });

  // The derived preset is intentionally excluded from the official takeover selector.
  const derived = harness.createGroup('deep-ptc-stack', [{ id: 'compaction-basic', name: OURS, config: {} }]);
  const derivedOptions = harness.config(derived.groupFiber, derived.group.data);
  assert.strictEqual(derivedOptions, derived.group.data);
  derived.group.data = derivedOptions;
  const derivedEntry = await harness.mountEntry(derived.group, derivedOptions[0]);
  const derivedV1 = derivedEntry.fiber.runtime.callback;
  assert.notStrictEqual(derivedV1, harness.rootCallback());
  assert.equal(derivedV1[ENGINE_GENERATION_KEY], ENGINE_GENERATION);
  assert.equal(derivedEntry[ORIGINAL_PRESET_ENTRY_KEY], undefined);

  // A root HMR generation change produces a new root callback and a new preset wrapper.
  const rootV2 = makeEngine('root-v2');
  harness.modules.set(OURS, { default: rootV2 });
  harness.modules.set('./live-compact/shell.js', { default: rootV2 });
  const hotOptions = harness.config(derived.groupFiber, derived.group.data);
  await derivedEntry.update(hotOptions[0]);
  const derivedV2 = derivedEntry.fiber.runtime.callback;
  assert.notStrictEqual(derivedV2, rootV2);
  assert.notStrictEqual(derivedV2, derivedV1);

  // An official preset takeover keeps its stock callback so gate unload can restore it.
  const official = harness.createGroup('ptc', [{ id: 'compaction-basic', name: STOCK, config: {} }]);
  const officialOptions = harness.config(official.groupFiber, official.group.data);
  assert.equal(officialOptions[0].name, OURS);
  official.group.data = officialOptions;
  const officialEntry = await harness.mountEntry(official.group, officialOptions[0]);
  assert.notStrictEqual(officialEntry.fiber.runtime.callback, rootV2);
  assert.equal(officialEntry[ORIGINAL_PRESET_ENTRY_KEY].stock.name, STOCK);

  await harness.dispose();
  assert.equal(officialEntry.options.name, STOCK);
  assert.strictEqual(officialEntry.fiber.runtime.callback, stockEngine);
  assert.strictEqual(derivedEntry.fiber.runtime.callback, derivedV2);
  assert.equal(derivedEntry.options.name, OURS);
});
