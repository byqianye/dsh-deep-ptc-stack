import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const script = join(root, 'scripts/audit-conflicts.mjs')

test('the conflict audit uses DSH catalog names and distinguishes expected overrides', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'dsh-conflict-audit-'))
  const dshHome = join(temporary, '.dsh')
  const agentsHome = join(temporary, '.agents')
  const profile = join(dshHome, 'profiles', 'test')
  const agentsSkills = join(agentsHome, 'skills')

  try {
    mkdirSync(profile, { recursive: true })
    mkdirSync(agentsSkills, { recursive: true })
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dsh: { profile: { bundles: [] } } }))
    cpSync(join(root, 'pstack-skills/how'), join(agentsSkills, 'how'), { recursive: true })
    cpSync(join(root, 'pstack-skills/poteto-mode'), join(agentsSkills, 'poteto-mode'), { recursive: true })

    const modeFile = join(agentsSkills, 'poteto-mode/SKILL.md')
    writeFileSync(modeFile, `${readFileSync(modeFile, 'utf8')}\nUser-installed mode version.\n`)
    const env = { ...process.env, DSH_HOME: dshHome, DSH_AGENTS_HOME: agentsHome }
    const expectedOverride = spawnSync(process.execPath, [script], { cwd: root, env, encoding: 'utf8' })
    assert.equal(expectedOverride.status, 0, expectedOverride.stderr + expectedOverride.stdout)
    assert.match(expectedOverride.stdout, /默认工作模式由本包固定为 bundled pstack 的 poteto-mode/u)

    const howFile = join(agentsSkills, 'how/SKILL.md')
    writeFileSync(howFile, `${readFileSync(howFile, 'utf8')}\n`)
    const sameSkill = spawnSync(process.execPath, [script], { cwd: root, env, encoding: 'utf8' })
    assert.equal(sameSkill.status, 0, sameSkill.stderr + sameSkill.stdout)
    assert.doesNotMatch(sameSkill.stdout, /技能 catalog 名称 how 出现在多个根/u)

    writeFileSync(howFile, `${readFileSync(howFile, 'utf8')}\nChanged user definition.\n`)
    const conflict = spawnSync(process.execPath, [script], { cwd: root, env, encoding: 'utf8' })
    assert.equal(conflict.status, 1, conflict.stderr + conflict.stdout)
    assert.match(conflict.stdout, /技能 catalog 名称 how 出现在多个根/u)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
})
