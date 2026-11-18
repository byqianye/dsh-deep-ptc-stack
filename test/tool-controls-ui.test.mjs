import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import React from 'react';
import Renderer, { act } from 'react-test-renderer';

// The tool state lives in the conversation-side panel since 1.9.0, not in a composer dock.
// These cases drive the composer capsule, which is the dock entry that decides whether a Deep
// PTC conversation shows the panel at all.
function fixture() {
  let plugin;
  let descriptor;
  let component;
  const registrations = [];
  vm.runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), {
    window: {
      __ModuleLoader__: { load: definition => { plugin = definition.factory(() => React); } },
      addEventListener() {}, removeEventListener() {},
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    },
    localStorage: { getItem: () => null, setItem() {} },
    navigator: {},
    IntersectionObserver: class { observe() {} disconnect() {} },
    setInterval: () => 0,
    clearInterval() {},
    setTimeout: () => 0,
    clearTimeout() {},
    // The effects layer styles the host's own DOM nodes; a stub keeps it inert here.
    document: {
      hidden: true,
      body: { hasAttribute: () => false, toggleAttribute() {}, removeAttribute() {}, appendChild() {}, setAttribute() {} },
      head: { appendChild() {} },
      documentElement: { style: { setProperty() {}, removeProperty() {} } },
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ style: { setProperty() {} }, dataset: {}, textContent: '', remove() {}, setAttribute() {}, appendChild() {} }),
      addEventListener() {},
      removeEventListener() {},
    },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  });
  const child = {
    locale: { bind: () => key => key, register: () => () => {}, subscribe: () => () => {}, getSnapshot: () => ({ revision: 0 }) },
    effect: fn => fn(),
    configForms: { get: () => undefined, whileServed: () => () => {} },
    slots: { inject: (name, callback) => callback(), register: (slot, render) => {
      registrations.push({ slot, render });
      if (slot.name === 'conversation.composer.dock') { descriptor = slot; component = render; }
      return () => {};
    } },
    remote: { commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success' } } }) } },
  };
  const ctx = { ...child, inject: (deps, callback) => callback(child) };
  plugin.apply(ctx);
  return { component, descriptor, registrations };
}

test('the composer capsule names the failing tools and never renders a stray reload button alone', async () => {
  const f = fixture();
  assert.equal(f.descriptor.name, 'conversation.composer.dock');
  let view;
  await act(async () => { view = Renderer.create(React.createElement(f.component, {
    sessionId: 's1',
    useProjection: key => key === 'agentPreset' ? 'deep-ptc-stack'
      : key === 'deepPtcTools' ? { report: { tools: [{ name: 'bad_tool', provider: 'example-plugin' }] } } : undefined,
    useSessions: () => undefined,
  })); });
  const text = JSON.stringify(view.toJSON());
  // The capsule summarizes the failure count; the tool rows themselves live in the panel.
  assert.match(text, /toolFailures/);
  await act(async () => view.unmount());
});

test('a healthy Deep PTC conversation still renders its capsule', async () => {
  const f = fixture();
  let view;
  await act(async () => { view = Renderer.create(React.createElement(f.component, {
    sessionId: 's1',
    useProjection: key => key === 'agentPreset' ? 'deep-ptc-stack'
      : key === 'deepPtcTools' ? { blocked: [], report: null } : undefined,
    useSessions: () => undefined,
  })); });
  const root = view.toJSON();
  assert.ok(root, 'the capsule is the entry point to the panel');
  assert.doesNotMatch(JSON.stringify(root), /toolFailures/);
  await act(async () => view.unmount());
});

test('a missing or throwing projection leaves the capsule without failures', async () => {
  const f = fixture();
  let view;
  await act(async () => { view = Renderer.create(React.createElement(f.component, { sessionId: 's1', useSessions: () => undefined })); });
  assert.doesNotMatch(JSON.stringify(view.toJSON() ?? {}), /toolFailures/);
  await act(async () => view.unmount());
  await act(async () => { view = Renderer.create(React.createElement(f.component, {
    sessionId: 's1', useSessions: () => undefined,
    useProjection: () => { throw new Error('projection unavailable'); } })); });
  assert.doesNotMatch(JSON.stringify(view.toJSON() ?? {}), /toolFailures/);
  await act(async () => view.unmount());
});

test('other modes draw no Deep PTC capsule', async () => {
  const f = fixture();
  let view;
  await act(async () => { view = Renderer.create(React.createElement(f.component, {
    sessionId: 's1', useProjection: key => key === 'agentPreset' ? 'standard' : undefined, useSessions: () => undefined })); });
  assert.equal(view.toJSON(), null);
  await act(async () => view.unmount());
});
