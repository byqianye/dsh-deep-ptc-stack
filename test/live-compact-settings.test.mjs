import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLiveCompactSettings } from '../src/client/live-compact-settings.js';

function harness(saved = {}, user = {}) {
  let hooks = [];
  let cursor = 0;
  let written;
  const form = {
    subscribe: () => () => {},
    getSnapshot: () => ({ status: 'ready', revision: 4, writable: true, value: saved, user }),
    mutate: async (ops, revision) => { written = { ops, revision }; return true; },
  };
  const React = {
    useCallback: callback => callback,
    useSyncExternalStore: (_subscribe, read) => read(),
    useState: initial => {
      const index = cursor++;
      hooks[index] ??= initial;
      return [hooks[index], value => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value; }];
    },
    useEffect: () => {},
  };
  const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() });
  const { LiveCompactSettings, dictionaries } = createLiveCompactSettings({ React, h });
  function render(locale = 'zh') {
    cursor = 0;
    const tree = LiveCompactSettings({ form, t: key => dictionaries[locale][key] ?? key });
    const nodes = [];
    const walk = node => {
      if (!node || typeof node !== 'object') return;
      nodes.push(node);
      node.children.forEach(walk);
    };
    walk(tree);
    return { nodes, fields: nodes.filter(node => node.props.id?.startsWith('live-compact-')) };
  }
  return { render, get written() { return written; } };
}

test('summary provider and model IDs save together as freeform values', async () => {
  const ui = harness();
  const initial = ui.render();
  for (const key of ['summarizationProvider', 'summarizationModel']) {
    const field = initial.fields.find(node => node.props.id.endsWith(key));
    assert.equal(field.type, 'input');
    assert.equal(field.props.inputMode, undefined);
  }
  initial.fields.find(node => node.props.id.endsWith('summarizationProvider')).props.onChange({ target: { value: '  provider-a ' } });
  initial.fields.find(node => node.props.id.endsWith('summarizationModel')).props.onChange({ target: { value: ' model-x  ' } });
  await ui.render().nodes.find(node => node.type === 'button').props.onClick();
  assert.deepEqual(ui.written, { revision: 4, ops: [
    { op: 'set', path: ['summarizationProvider'], value: 'provider-a' },
    { op: 'set', path: ['summarizationModel'], value: 'model-x' },
  ] });
});

test('summary IDs require a pair and saved overrides clear through unset', async () => {
  const incomplete = harness();
  incomplete.render().fields.find(node => node.props.id.endsWith('summarizationProvider'))
    .props.onChange({ target: { value: 'provider-a' } });
  assert.equal(incomplete.render().nodes.some(node => node.props.id === 'live-compact-summary-error'), true);
  assert.equal(incomplete.render().nodes.find(node => node.type === 'button').props.disabled, true);
  assert.equal(incomplete.written, undefined);

  const clearing = harness({ summarizationProvider: 'provider-a', summarizationModel: 'model-x' },
    { summarizationProvider: 'provider-a', summarizationModel: 'model-x' });
  for (const key of ['summarizationProvider', 'summarizationModel']) {
    clearing.render().fields.find(node => node.props.id.endsWith(key)).props.onChange({ target: { value: '' } });
  }
  await clearing.render().nodes.find(node => node.type === 'button').props.onClick();
  assert.deepEqual(clearing.written.ops, [
    { op: 'unset', path: ['summarizationProvider'] },
    { op: 'unset', path: ['summarizationModel'] },
  ]);
});

test('the settings hint does not retain the stale 1.3.5 engine version', () => {
  const ui = harness();
  for (const locale of ['zh', 'en']) {
    const hint = ui.render(locale).nodes.find(node => node.type === 'p');
    assert.doesNotMatch(hint.children[0], /1\.3\.5/u);
  }
});
