import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deriveDeepPtc, PRESET_META } from '../lib/model.mjs'
import { deepGroupSkillsDir, pstackSkillsDir } from '../lib/core/settings.mjs'
import snapshot from '../lib/preset/preset.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
const pstackDir = join(root, 'pstack-skills')
const deepGroupDir = join(root, 'skills')

test('runtime settings resolve the separate Deep Group and pstack skill roots', () => {
  assert.equal(deepGroupSkillsDir(), deepGroupDir)
  assert.equal(pstackSkillsDir(), pstackDir)
})

test('the single DSH preset uses poteto-mode by default', () => {
  assert.equal(PRESET_META.id, 'deep-ptc-stack')
  assert.equal(PRESET_META.name, '深度PTC模式')

  const { preset } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir })
  const persona = preset.plugins.find(row => row.name === '@deepseek-ai/dsh-persona').config
  const prompt = `${persona.prefix}\n${persona.suffix}`
  assert.match(prompt, /load it with the DSH `skill` tool by the exact catalog name `poteto-mode`/u)
  assert.match(prompt, /user-facing slash form is `\/poteto-mode`/u)
  assert.match(prompt, /Deep PTC `run_code` tool contract/u)

  const skills = preset.plugins.find(row => row.id === 'skill-filesystem')
  assert.deepEqual(skills.config.customSkillDirs, [
    ...snapshot.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs,
    deepGroupDir,
    pstackDir,
  ])
  assert.equal(preset.plugins.some(row => /stack-loop|skill-i18n/u.test(row.name)), false)
})

test('only pstack skills remain in the bundled skill roots', () => {
  const pluginSkillDirs = readdirSync(join(root, 'skills'), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
  assert.deepEqual(pluginSkillDirs, ['deep-group-member'])
  assert.ok(existsSync(join(root, 'skills/deep-group-member/SKILL.md')))

  const pstackSkillDirs = readdirSync(pstackDir, { withFileTypes: true }).filter(entry => entry.isDirectory())
  assert.equal(pstackSkillDirs.length, 69)
  for (const entry of pstackSkillDirs) assert.ok(existsSync(join(pstackDir, entry.name, 'SKILL.md')))
  const catalogNames = pstackSkillDirs.map(entry => {
    const body = readFileSync(join(pstackDir, entry.name, 'SKILL.md'), 'utf8')
    return /^name:\s*([a-z0-9-]+)$/mu.exec(body)?.[1]
  })
  assert.equal(new Set(catalogNames).size, 69)
  assert.ok(catalogNames.includes('pstack-reflect'))
  assert.ok(catalogNames.includes('pstack-teach'))
  assert.ok(catalogNames.includes('pstack-poteto-help'))
  assert.equal(catalogNames.includes('reflect'), false)
  assert.equal(catalogNames.includes('teach'), false)
  assert.equal(catalogNames.includes('poteto-help'), false)
})

test('a disabled pstack root keeps the Deep Group skill available', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: '' })
  assert.deepEqual(
    preset.plugins.find(row => row.id === 'skill-filesystem').config,
    {
      ...snapshot.plugins.find(row => row.id === 'skill-filesystem').config,
      customSkillDirs: [...snapshot.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs, deepGroupDir],
    },
  )
  assert.match(report.skipped.join(' '), /pstackSkillsDir/u)
})

test('a preset without the official skill row does not add a second provider', () => {
  const upstream = structuredClone(snapshot)
  upstream.plugins = upstream.plugins.filter(row => row.id !== 'skill-filesystem')
  const { preset, report } = deriveDeepPtc(upstream, { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir })
  assert.equal(preset.plugins.some(row => row.id === 'skill-filesystem'), false)
  assert.match(report.skipped.join(' '), /skill-filesystem row/u)
})

test('the bundled Live Compact engine replaces the preset compaction row', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir })
  const group = preset.plugins.find(row => row.id === 'compaction')
  assert.equal(group.isolate.compaction, true)
  assert.equal(group.isolate.toolResultPruner, true)
  const engine = group.config.find(row => row.id === 'compaction-basic')
  assert.equal(engine.name, 'dsh-deep-ptc-stack/live-compact')
  assert.equal(engine.config.thresholdRatio, 0.8)
  assert.equal(report.compaction, 'dsh-deep-ptc-stack/live-compact')
})

test('the official compaction engine remains available when Live Compact is disabled', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir, liveCompact: false })
  const engine = preset.plugins.find(row => row.id === 'compaction').config.find(row => row.id === 'compaction-basic')
  assert.equal(engine.name, '@deepseek-ai/dsh-compaction-basic')
  assert.equal(report.compaction, undefined)
})

test('the derived preset has no active dsh-stack integration rows', () => {
  const { preset } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir })
  const serialized = JSON.stringify(preset)
  assert.equal(serialized.includes('stack-loop'), false)
  assert.equal(serialized.includes('skill-i18n'), false)
  assert.equal(serialized.includes('dsh-stack/'), false)
  assert.ok(preset.plugins.some(row => row.name === 'dsh-deep-ptc-stack/guard'))
})

test('every derived package row is exported and present', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const { preset } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir })
  const required = new Set(['executor', 'terminal', 'jobs-tool', 'ask-user', 'guard', 'tool-compatibility', 'environment', 'lab', 'uninstall-guard', 'live-compact'])
  for (const row of preset.plugins) {
    if (!row.name?.startsWith('dsh-deep-ptc-stack/')) continue
    required.add(row.name.slice('dsh-deep-ptc-stack/'.length))
  }
  assert.equal(manifest.exports['./stack-loop'], undefined)
  assert.equal(manifest.exports['./skill-i18n'], undefined)
  for (const id of required) {
    assert.ok(manifest.exports[`./${id}`], `exports ./${id}`)
    assert.ok(existsSync(join(root, manifest.exports[`./${id}`])), `${manifest.exports[`./${id}`]} exists`)
  }
  assert.equal(manifest.name, 'dsh-deep-ptc-stack')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
})

test('profile support rows do not resolve to a second client package', async () => {
  const yaml = (await import('js-yaml')).default
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.dsh.client.platform, 'web')

  const patch = yaml.load(readFileSync(join(root, 'cordis.patch.yml'), 'utf8'))
  const rows = patch.flatMap(entry => entry.insert ?? [])
  const settings = rows.find(row => row.id === 'deep-ptc-settings')
  const guard = rows.find(row => row.id === 'deep-ptc-stack-uninstall-guard')
  assert.ok(settings !== undefined && guard !== undefined)
  assert.equal(settings.name, manifest.name)

  let dir = dirname(join(root, guard.name))
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir)
    assert.notEqual(parent, dir)
    dir = parent
  }
  const nearest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  assert.equal(nearest.dsh?.client, undefined)
  assert.notEqual(nearest.name, manifest.name)
})

test('pstack and Live Compact are included in the package with their licenses', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.ok(manifest.files.includes('pstack-skills'))
  assert.ok(manifest.files.includes('live-compact'))
  assert.ok(manifest.files.includes('LICENSE-PSTACK'))
  assert.equal(manifest.exports['./live-compact'], './live-compact/shell.js')
  assert.ok(existsSync(join(root, 'live-compact/shell.js')))
  const nested = JSON.parse(readFileSync(join(root, 'live-compact/package.json'), 'utf8'))
  assert.equal('dsh' in nested, false)
  const gate = readFileSync(join(root, 'live-compact/gate.js'), 'utf8')
  assert.match(gate, /const OURS = "dsh-deep-ptc-stack\/live-compact";/u)
})
