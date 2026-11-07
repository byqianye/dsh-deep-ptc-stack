import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  clearDanglingPointers, restorePointers, readSelectedDefault, readText, inspectProfile,
} from '../lib/guard-lifecycle.mjs'

const PACKAGE = 'dsh-deep-ptc-stack'
const OPTIONS = { presetId: 'deep-ptc-stack', fallbackId: 'standard', packageName: PACKAGE }
const PATCH = pointer => `- id: agent-preset-registry
  name: '@deepseek-ai/dsh-agent-preset-registry'
  config:
    default: standard
    selectedDefault: ${pointer}
`

/** A throwaway DSH_HOME with one profile, installed or not. */
function fixture({ bundled = true, installed = true, pointer = 'deep-ptc-stack' } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'deep-ptc-stack-guard-'))
  const dir = join(home, 'profiles', 'test')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'cordis.patch.yml'), PATCH(pointer))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'p',
    dsh: { profile: { bundles: bundled ? ['@deepseek-ai/dsh-base', PACKAGE] : ['@deepseek-ai/dsh-base'] } },
  }, null, 2))
  if (installed) {
    const pkgDir = join(dir, 'node_modules', PACKAGE)
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ name: PACKAGE, version: '1.0.0' }))
  }
  const ctx = {
    home,
    dir,
    pointer: () => readSelectedDefault(readText(join(dir, 'cordis.patch.yml'))),
    setPointer: value => writeFileSync(join(dir, 'cordis.patch.yml'), PATCH(value)),
    setBundled: on => writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name: 'p',
      dsh: { profile: { bundles: on ? ['@deepseek-ai/dsh-base', PACKAGE] : ['@deepseek-ai/dsh-base'] } },
    }, null, 2)),
    memoPath: join(dir, '.dsh-deep-ptc-stack-guard.json'),
    dispose: () => rmSync(home, { recursive: true, force: true }),
  }
  return ctx
}

test('a usable install never touches the pointer (normal exit must be a no-op)', () => {
  const f = fixture()
  try {
    const results = clearDanglingPointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'deep-ptc-stack')
    assert.equal(results.filter(result => result.changed).length, 0)
    assert.equal(readText(f.memoPath), null, 'no memo when nothing was cleared')
  } finally { f.dispose() }
})

test('a bundle removed from the manifest releases a dangling pointer', () => {
  const f = fixture()
  try {
    f.setBundled(false)
    const results = clearDanglingPointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'standard', 'the pointer falls back, or new sessions throw agent-preset/not-found')
    assert.equal(results.filter(result => result.changed).length, 1)
    assert.notEqual(readText(f.memoPath), null, 'the memo records why it was cleared')
  } finally { f.dispose() }
})

test('a missing package directory also releases the pointer', () => {
  const f = fixture({ installed: false })
  try {
    clearDanglingPointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'standard')
  } finally { f.dispose() }
})

test('reinstalling restores the pointer the user had chosen', () => {
  const f = fixture()
  try {
    f.setBundled(false)
    clearDanglingPointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'standard')

    f.setBundled(true)
    restorePointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'deep-ptc-stack', 'the earlier choice comes back without the user re-picking it')
  } finally { f.dispose() }
})

test('a pointer the user re-picked is never overwritten on restore', () => {
  const f = fixture()
  try {
    f.setBundled(false)
    clearDanglingPointers(f.home, OPTIONS)
    f.setPointer('ptc')          // the user chose another preset meanwhile
    f.setBundled(true)
    restorePointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'ptc', 'an explicit user choice wins over our memo')
  } finally { f.dispose() }
})

test('a pointer aimed at another preset is left alone entirely', () => {
  const f = fixture({ pointer: 'dsh-stack' })
  try {
    f.setBundled(false)
    const results = clearDanglingPointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'dsh-stack')
    assert.equal(results.filter(result => result.changed).length, 0)
  } finally { f.dispose() }
})

test('a patch that disables our row counts as unusable', () => {
  const f = fixture()
  try {
    // The guard looks for the PRESET row (`preset-<id>`), which is the row the
    // host disables when the bundle is turned off — not the settings row.
    writeFileSync(join(f.dir, 'cordis.patch.yml'), `${PATCH('deep-ptc-stack')}- id: preset-deep-ptc-stack
  name: '@deepseek-ai/dsh-agent-preset'
  disabled: true
`)
    const state = inspectProfile({ dir: f.dir, patchPath: join(f.dir, 'cordis.patch.yml'),
      manifestPath: join(f.dir, 'package.json'), memoPath: f.memoPath }, PACKAGE)
    assert.equal(state.disabled, true)
    assert.equal(state.usable, false)
    clearDanglingPointers(f.home, OPTIONS)
    assert.equal(f.pointer(), 'standard')
  } finally { f.dispose() }
})

test('the preset id and package name match this bundle, not the source packages', () => {
  const f = fixture()
  try {
    // A guard ported without editing these constants would clear the WRONG
    // package's pointer while leaving ours dangling.
    assert.equal(inspectProfile({ dir: f.dir, patchPath: join(f.dir, 'cordis.patch.yml'),
      manifestPath: join(f.dir, 'package.json'), memoPath: f.memoPath }, 'some-other-package').usable, false)
    assert.equal(inspectProfile({ dir: f.dir, patchPath: join(f.dir, 'cordis.patch.yml'),
      manifestPath: join(f.dir, 'package.json'), memoPath: f.memoPath }, PACKAGE).usable, true)
  } finally { f.dispose() }
})
