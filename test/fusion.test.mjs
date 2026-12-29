import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deriveDeepPtc, personaFrom, PRESET_META } from '../lib/model.mjs'
import { deepGroupSkillsDir, pstackSkillsDir } from '../lib/core/settings.mjs'
import { DEFAULT_MODE_INSTRUCTIONS } from '../lib/preset/fusion.mjs'
import { serviceFor } from '../lib/core/preset-service.mjs'
import { rewritePresetConfig } from '../live-compact/gate.js'
import { owns, installHybrid } from '../live-compact/penro-host.js'
import snapshot from '../lib/preset/preset.json' with { type: 'json' }
import lock from '../upstreams.lock.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
const pstackDir = join(root, 'pstack-skills')
const deepGroupDir = join(root, 'skills')

test('runtime settings resolve the separate Deep Group and pstack skill roots', () => {
  assert.equal(deepGroupSkillsDir(), deepGroupDir)
  assert.equal(pstackSkillsDir(), pstackDir)
})

test('the base persona excludes default-mode instructions, including repeated legacy suffixes', () => {
  assert.equal(PRESET_META.id, 'deep-ptc-stack')
  assert.equal(PRESET_META.name, '深度PTC模式')

  const { preset } = deriveDeepPtc(structuredClone(snapshot), { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir })
  const persona = preset.plugins.find(row => row.name === '@deepseek-ai/dsh-persona').config
  assert.doesNotMatch(persona.suffix, /## Default working mode/u)
  const legacy = structuredClone(snapshot)
  const base = legacy.plugins.find(row => row.name === '@deepseek-ai/dsh-persona').config
  base.suffix = base.suffix.trimEnd() + ('\n\n' + DEFAULT_MODE_INSTRUCTIONS).repeat(3)
  assert.equal(personaFrom(legacy).suffix, persona.suffix.trimEnd())
  assert.equal(preset.plugins.find(row => row.id === 'skill-manager').config.fusion.planned.pstackSkills, 'mounted')

  const skills = preset.plugins.find(row => row.id === 'skill-filesystem')
  assert.deepEqual(skills.config.customSkillDirs, [
    ...snapshot.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs,
    deepGroupDir,
  ])
  assert.equal(skills.config.bundledSkillDir, pstackDir)
  assert.equal(preset.plugins.some(row => /stack-loop|skill-i18n/u.test(row.name)), false)
})

test('only pstack skills remain in the bundled skill roots', () => {
  const pluginSkillDirs = readdirSync(join(root, 'skills'), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
  assert.deepEqual(pluginSkillDirs, ['deep-group-member'])
  assert.ok(existsSync(join(root, 'skills/deep-group-member/SKILL.md')))

  const pstackSkillDirs = readdirSync(pstackDir, { withFileTypes: true }).filter(entry => entry.isDirectory())
  const catalog = Object.fromEntries(pstackSkillDirs.map(entry => {
    const body = readFileSync(join(pstackDir, entry.name, 'SKILL.md'), 'utf8')
    return [entry.name, /^name:\s*([a-z0-9-]+)$/mu.exec(body)?.[1]]
  }))
  assert.deepEqual(catalog, lock.components.pstack.skills)
  const catalogNames = Object.values(catalog)
  assert.equal(new Set(catalogNames).size, catalogNames.length)
  assert.ok(catalogNames.includes('pstack-reflect'))
  assert.ok(catalogNames.includes('pstack-teach'))
  assert.ok(catalogNames.includes('pstack-poteto-help'))
  assert.equal(catalogNames.includes('reflect'), false)
  assert.equal(catalogNames.includes('teach'), false)
  assert.equal(catalogNames.includes('poteto-help'), false)
})

test('a missing pstack root keeps the Deep Group skill available', () => {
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

test('disabling the pstack bundle removes its inherited root without affecting other skills', () => {
  const upstream = structuredClone(snapshot)
  const inherited = upstream.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs
  inherited.push(pstackDir)
  upstream.plugins.find(row => row.id === 'skill-filesystem').config.bundledSkillDir = pstackDir
  const { preset, report } = deriveDeepPtc(upstream, { deepGroupSkillsDir: deepGroupDir, pstackSkillsDir: pstackDir, pstackSkills: false })
  assert.deepEqual(preset.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs,
    [...inherited.filter(dir => dir !== pstackDir), deepGroupDir])
  assert.equal(preset.plugins.find(row => row.id === 'skill-filesystem').config.bundledSkillDir, undefined)
  assert.equal(report.fusion.planned.pstackSkills, 'disabled')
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

test('root takeover targets official preset identities even with a legacy true selector', () => {
  const stock = '@deepseek-ai/dsh-compaction-basic'
  const bundled = 'dsh-deep-ptc-stack/live-compact'
  const group = [{ id: 'compaction-basic', name: stock }]
  const entry = { group: true, isolate: { compaction: true }, presetId: 'deep-ptc-stack', presetIds: ['deep-ptc-stack', 'ptc'] }
  assert.equal(rewritePresetConfig(group, true, {}, entry, true), group)
  assert.equal(rewritePresetConfig(group, true, {}, entry, ['ptc', 'deep-ptc-stack']), group)
  assert.equal(rewritePresetConfig(group, true, {}, { ...entry, presetId: 'preset-ptc' }, ['ptc'])[0].name, bundled)
  const other = { id: 'preset-ptc', name: '@deepseek-ai/dsh-agent-preset', config: { id: 'deep-ptc-stack', plugins: group } }
  assert.equal(rewritePresetConfig(other, true), other)
  const official = { ...other, config: { ...other.config, id: 'ptc' } }
  assert.equal(rewritePresetConfig(official, true).config.plugins[0].name, bundled)
})

test('archive tool visibility and execution follow the leased compaction service', async () => {
  const stock = {}
  let active
  let source
  const tools = { ctx: { on: () => () => {} }, include: registered => {
    source = registered
    return () => { source = undefined }
  } }
  const engine = { hostService: name => name === 'tools' ? tools : undefined, standDown: () => false }
  const other = { ...engine }
  const makeAgent = leased => ({ session: { id: 'test' }, ctx: { get: name => name === 'agentPresets'
    ? { serviceFor: () => leased() } : engine } })
  const agent = makeAgent(() => active)
  const wrong = makeAgent(() => stock)
  const oldHost = { ...agent, ctx: { get: name => name === 'compaction' ? engine : undefined } }
  const pairing = { liveAgent: () => agent }
  assert.equal(serviceFor(agent, 'compaction'), undefined, 'the host root service is only a legacy fallback')
  assert.equal(owns(engine, oldHost), true)
  const releaseRoot = installHybrid(engine, pairing)
  const releaseOther = installHybrid(other, pairing)
  try {
    active = { [Symbol.for('cordis.original')]: other }
    assert.equal(owns(engine, agent), false)
    assert.equal(owns(other, agent), true)
    const tool = source.get('live_compact_context', agent)
    assert.ok(tool)
    assert.deepEqual(source.getAll(wrong), [])
    assert.equal(source.get('live_compact_context', wrong), undefined)
    active = stock
    assert.equal(source.get('live_compact_context', agent), undefined)
    assert.throws(() => tool.execute({ action: 'find' }, { agent }), /unavailable/u)
  } finally {
    releaseOther()
    releaseRoot()
  }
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
