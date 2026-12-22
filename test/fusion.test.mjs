import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { persona } from '../lib/persona.mjs'
import { deriveDeepPtc, PRESET_META } from '../lib/model.mjs'
import snapshot from '../lib/preset/preset.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
const skillsDir = join(root, 'skills')

test('the fusion registers its own preset id, never reusing a source id', () => {
  assert.equal(PRESET_META.id, 'deep-ptc-stack')
  // Both source presets keep working side by side; reusing either id would make
  // the host reject the second registration as a duplicate.
  assert.notEqual(PRESET_META.id, 'deep-ptc')
  assert.notEqual(PRESET_META.id, 'dsh-stack')
  // The co-existence display name carries a suffix so the picker never shows two
  // identical entries while the old packages are still installed.
  assert.match(PRESET_META.name, /深度PTC模式/)
  assert.match(PRESET_META.name, /\(Stack\)/)
})

test('the skill strategy is unchanged: catalog summaries, bodies load on demand', () => {
  // The 29 skills ship as directories with SKILL.md, which is exactly what the
  // host's skill provider discovers. Nothing here preloads a body.
  const dirs = readdirSync(skillsDir, { withFileTypes: true }).filter(entry => entry.isDirectory() && entry.name.startsWith('st-'))
  assert.equal(dirs.length, 29, 'all 29 st-* skills ship with the bundle')
  assert.ok(existsSync(join(skillsDir, 'deep-group-member', 'SKILL.md')), 'the external member skill ships separately')
  for (const entry of dirs) {
    assert.ok(existsSync(join(skillsDir, entry.name, 'SKILL.md')), `${entry.name} has a SKILL.md`)
  }
  // No loose .md at the root: a stray file there would be discovered as a
  // root-level skill and pollute the catalog.
  const loose = readdirSync(skillsDir, { withFileTypes: true }).filter(entry => entry.isFile())
  assert.deepEqual(loose, [], 'no loose files at the skills root')

  // The catalog cap is raised to 480 because the routing clause ("Use when …")
  // sits at the END of these descriptions (pstack's longest is 464 chars); a tighter cap would cut it off.
  const { preset } = deriveDeepPtc(snapshot, { stackSkillsDir: skillsDir })
  const catalog = preset.plugins.find(row => row.id === 'tool-skill')
  assert.equal(catalog.config.catalogDescriptionMaxLength, 480)

  // The skill provider is reconfigured additively; the bundled default root is
  // left alone (bundledSkillDir would REPLACE the deployment default).
  const skills = preset.plugins.find(row => row.id === 'skill-filesystem')
  assert.equal(skills.config.customSkillDirs.at(-1), skillsDir)
  assert.equal(skills.config.customSkillDirs.length, 2, 'the host default and stack root are both retained')
  assert.equal('bundledSkillDir' in skills.config, false)
})

test('a missing skills directory skips the root instead of inventing a row', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), {})
  const skills = preset.plugins.find(row => row.id === 'skill-filesystem')
  // No stack directory supplied -> the official row is untouched, not duplicated.
  assert.deepEqual(skills.config, snapshot.plugins.find(row => row.id === 'skill-filesystem').config)
  assert.equal(preset.plugins.filter(row => row.id === 'skill-filesystem').length, 1)
  assert.match(report.skipped.join(' '), /stackSkillsDir/)
})

test('a preset without an official skill row warns instead of adding one', () => {
  const upstream = structuredClone(snapshot)
  upstream.plugins = upstream.plugins.filter(row => row.id !== 'skill-filesystem')
  const { preset, report } = deriveDeepPtc(upstream, { stackSkillsDir: skillsDir })
  // The reason this matters: a pushed row would start a SECOND provider with
  // includeDefaultRoots defaulting to true, mounting a deployment default root.
  assert.equal(preset.plugins.some(row => row.id === 'skill-filesystem'), false)
  assert.match(report.skipped.join(' '), /skill-filesystem row/)
})

test('the compaction row keeps the official engine when the bundled engine is switched off', () => {
  // The row is swapped to the package's ./live-compact export; liveCompact:false keeps the official engine.
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir, liveCompact: false })
  const engine = preset.plugins.find(row => row.id === 'compaction').config.find(row => row.id === 'compaction-basic')
  assert.equal(engine.name, '@deepseek-ai/dsh-compaction-basic')
  assert.equal(report.compaction, undefined)
})

test('every preset-id comparison in the shipped code names THIS bundle, not a source preset', () => {
  // Upstream comparisons to 'deep-ptc-stack' survived the merge in four places (the safe-mode probe, the
  // tool-state dock, the settings card and its locale namespace), which silently disabled them:
  // the preset id this package registers is deep-ptc-stack, so those checks never matched again.
  const files = ['lib/index.mjs', 'lib/client.js', 'scripts/check-preset.cjs']
  for (const file of files) {
    const text = readFileSync(join(root, file), 'utf8')
    const stale = [...text.matchAll(/'deep-ptc'(?!-stack)/gu)].map(match => match[0])
    assert.deepEqual(stale, [], `${file} compares against the source preset id`)
  }
})

test('compaction is handed to the bundled Live Compact engine without touching the group realm', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir })
  const group = preset.plugins.find(row => row.id === 'compaction')
  assert.equal(group.isolate.compaction, true, 'the official realm isolation stays in place')
  assert.equal(group.isolate.toolResultPruner, true)
  const engine = group.config.find(row => row.id === 'compaction-basic')
  assert.equal(engine.name, 'dsh-deep-ptc-stack/live-compact')
  assert.equal(engine.config.thresholdRatio, 0.8)
  assert.equal(report.compaction, 'dsh-deep-ptc-stack/live-compact')
})

test('the stack loop guard rides beside the reachability guard, not over it', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir })
  const names = preset.plugins.map(row => row.name)
  assert.ok(names.includes('dsh-deep-ptc-stack/guard'), 'reachability guard still mounted')
  assert.ok(names.includes('dsh-deep-ptc-stack/stack-loop'), 'turn guard mounted too')
  assert.equal(report.stackLoop, true)
  // Different hook, different plane: one denies a call, the other steers a turn.
  assert.notEqual('dsh-deep-ptc-stack/guard', 'dsh-deep-ptc-stack/stack-loop')
})

test('the stack loop check list includes Zsh alongside the other supported shells', () => {
  const { preset } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir })
  const loop = preset.plugins.find(row => row.name === 'dsh-deep-ptc-stack/stack-loop')
  assert.deepEqual(loop.config.checkTools, ['bash', 'pwsh', 'zsh'])
})

test('Chinese skill descriptions are installed only with the Stack skill root', () => {
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir })
  const row = preset.plugins.find(row => row.name === 'dsh-deep-ptc-stack/skill-i18n')
  assert.deepEqual(row?.config, { mode: 'auto' })
  assert.equal(report.skillI18n, true)
  assert.ok(existsSync(join(root, 'lib/skill-i18n/index.mjs')))

  const withoutStackSkills = deriveDeepPtc(structuredClone(snapshot), {}).preset
  assert.equal(withoutStackSkills.plugins.some(row => row.name === 'dsh-deep-ptc-stack/skill-i18n'), false)
})

test('both guards can be turned off independently for diagnosis', () => {
  const { preset } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir, stackLoop: false })
  assert.equal(preset.plugins.some(row => row.name === 'dsh-deep-ptc-stack/stack-loop'), false)
  assert.equal(preset.plugins.some(row => row.name === 'dsh-deep-ptc-stack/guard'), true)
})

test('the merged persona carries every conflict resolution', () => {
  const text = `${persona().prefix}\n${persona().suffix}`
  // C1: size decides the ANNOUNCEMENT, never the tracking.
  assert.match(text, /Five minutes or less/)
  assert.match(text, /do NOT write a plan message/)
  assert.match(text, /More than twenty minutes/)
  // C2: run_code is the only entry point, inner calls obey the same rules.
  assert.match(text, /only tool you can call directly/)
  assert.match(text, /inner tool call counts as the same evidence/)
  // C3: reversible work starts; user-owned unknowns are asked about.
  assert.match(text, /The user owns:/)
  assert.match(text, /The tools own inspectable facts/)
  // C4: unlimited budget is not unlimited verbosity.
  assert.match(text, /unlimited token budget/)
  assert.match(text, /not unlimited verbosity/)
  // C5: tracking and announcing are separate.
  assert.match(text, /Tracking is not announcing/)
  // The skill contract stays routing-first and lazy.
  assert.match(text, /load on demand/)
  assert.match(text, /st-skill-router/)
  // The turn guard is announced, so the model knows why it was sent back.
  assert.match(text, /sends you back to verify/)
})

test('the persona keeps the run readable step by step', () => {
  const text = `${persona().prefix}\n${persona().suffix}`
  // The status line is per step, and the program description never stands in for it.
  assert.match(text, /one status line at the top of every step/)
  assert.match(text, /Per step, not per turn/)
  assert.match(text, /description` on run_code labels the program, it does not narrate/)
  // One visible command -> its own row through the shell binding, not raw child_process.
  assert.match(text, /tools\.bash\(\{ description, command \}\)/)
  assert.match(text, /Raw Node stays for what no binding covers/)
})

test('the persona does not promise a plan message for short work', () => {
  const text = `${persona().prefix}\n${persona().suffix}`
  // The naive Stack rule ("more than two steps -> write a numbered plan") must
  // never appear without the C1 band qualifier, or the model gets two
  // contradictory orders and alternates between them.
  const bareRule = /For work with more than two steps, keep a short numbered plan in the todo list\./
  const banded = /Five minutes or less[\s\S]{0,400}do NOT write a plan message/
  assert.equal(bareRule.test(text) && !banded.test(text), false)
  assert.ok(banded.test(text))
})

test('no source package name leaks into the derived composition', () => {
  const { preset } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir })
  const serialized = JSON.stringify(preset)
  assert.equal(serialized.includes('dsh-deep-ptc-mode'), false)
  assert.equal(serialized.includes('dsh-stack/'), false)
})

test('the package manifest exposes every subpath the derived rows import', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const exportsMap = manifest.exports
  // Each derived row names `<pkg>/<subpath>`; a missing export entry makes the
  // row throw ERR_PACKAGE_PATH_NOT_EXPORTED and puts the whole preset in broken.
  for (const id of ['executor', 'terminal', 'jobs-tool', 'ask-user', 'guard', 'tool-compatibility', 'environment', 'lab', 'stack-loop', 'uninstall-guard']) {
    assert.ok(exportsMap[`./${id}`], `exports ./${id}`)
    assert.ok(existsSync(join(root, exportsMap[`./${id}`])), `${exportsMap[`./${id}`]} exists`)
  }
  assert.equal(manifest.name, 'dsh-deep-ptc-stack')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
})

test('profile support rows resolve outside the client-declaring manifest (one client source)', async () => {
  // Host rule (dsh-client-modules/lib/index.js:815-862, 946-951): every Loader row is
  // resolved to its NEAREST package.json, and a package that declares dsh.client may be
  // the source of exactly one row. This bundle ships a browser half, so a second row
  // pointing anywhere inside the package root makes the whole host refuse to boot with
  // "resolves from multiple active Loader sources".
  const yaml = (await import('js-yaml')).default
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.dsh.client.platform, 'web', 'this bundle is a client package')

  const patch = yaml.load(readFileSync(join(root, 'cordis.patch.yml'), 'utf8'))
  const rows = patch.flatMap(entry => entry.insert ?? [])
  const settings = rows.find(row => row.id === 'deep-ptc-settings')
  const guard = rows.find(row => row.id === 'deep-ptc-stack-uninstall-guard')
  assert.ok(settings !== undefined && guard !== undefined, 'both profile-root rows are inserted')

  // Row 1 owns the client half: it names the package root.
  assert.equal(settings.name, manifest.name)

  // Row 2 must land on a manifest that does not declare dsh.client.
  let dir = dirname(join(root, guard.name))
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir)
    assert.notEqual(parent, dir, 'the guard row resolves to no package at all')
    dir = parent
  }
  const nearest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  assert.equal(nearest.dsh?.client, undefined)
  assert.notEqual(nearest.name, manifest.name, 'the guard row must not resolve back to the client package')

  const { preset } = deriveDeepPtc(snapshot, { stackSkillsDir: skillsDir })
  const skillI18n = preset.plugins.find(row => row.name === 'dsh-deep-ptc-stack/skill-i18n')
  assert.ok(skillI18n, 'the skill language row is installed with the Stack skill root')
  const skillI18nTarget = manifest.exports['./skill-i18n']
  assert.equal(typeof skillI18nTarget, 'string', 'the skill language subpath is exported')
  const skillI18nDir = dirname(join(root, skillI18nTarget))
  const skillI18nManifest = JSON.parse(readFileSync(join(skillI18nDir, 'package.json'), 'utf8'))
  assert.equal(skillI18nManifest.dsh?.client, undefined)
  assert.notEqual(skillI18nManifest.name, manifest.name)
})

test('the pstack skill root is mounted additively and can be switched off', () => {
  const pstackDir = join(root, 'pstack-skills')
  const dirs = readdirSync(pstackDir, { withFileTypes: true }).filter(entry => entry.isDirectory())
  assert.equal(dirs.length, 69, 'all 69 pstack skills ship with the bundle')
  for (const entry of dirs) assert.ok(existsSync(join(pstackDir, entry.name, 'SKILL.md')), `${entry.name} has a SKILL.md`)
  const { preset, report } = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir, pstackSkillsDir: pstackDir })
  const skills = preset.plugins.find(row => row.id === 'skill-filesystem')
  assert.deepEqual(skills.config.customSkillDirs.slice(-2), [skillsDir, pstackDir], 'stack root first, pstack root second')
  assert.equal(report.pstackSkillRoot, pstackDir)
  // Off: the caller passes '' (settingsOf drops the dir when pstackSkills is false) and no root is invented.
  const off = deriveDeepPtc(structuredClone(snapshot), { stackSkillsDir: skillsDir, pstackSkillsDir: '' })
  assert.deepEqual(off.preset.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs, [
    ...snapshot.plugins.find(row => row.id === 'skill-filesystem').config.customSkillDirs, skillsDir,
  ])
  assert.match(off.report.skipped.join(' '), /pstackSkillsDir/)
})

test('the bundled Live Compact engine ships inside the package under its nested manifest', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.exports['./live-compact'], './live-compact/shell.js')
  assert.ok(manifest.files.includes('live-compact'))
  assert.ok(existsSync(join(root, 'live-compact/shell.js')))
  const nested = JSON.parse(readFileSync(join(root, 'live-compact/package.json'), 'utf8'))
  assert.equal('dsh' in nested, false, 'nested manifest carries no dsh.client: one client source per install')
  const gate = readFileSync(join(root, 'live-compact/gate.js'), 'utf8')
  assert.match(gate, /const OURS = "dsh-deep-ptc-stack\/live-compact";/, 'gate rewrites official presets to the subpath export')
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: compaction-spine/)
  assert.match(patch, /name: "\.\/live-compact\/shell.js"/)
})

