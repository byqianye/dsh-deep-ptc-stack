#!/usr/bin/env node
/**
 * 冲突审计：装之前跑一遍，把「融合包会不会和已装插件打架」变成可复核的清单，
 * 而不是靠推断。
 *
 * 检查四类：
 *   1. preset id 撞车（同一 id 被两个包注册 → 宿主 register 抛 Duplicate）
 *   2. 根层 row id 撞车（两个包 insert 同一 id → 加载顺序决定谁活）
 *   3. 技能名撞车（同名技能跨层：nearest layer wins，预设层会盖掉用户层）
 *   4. 关键服务行是否被别的包 disabled（compaction-basic / skill-filesystem / tool-skill）
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(new URL('../', import.meta.url));
const HOME = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh');
const profileArg = process.argv[2];
const profiles = profileArg
  ? [{ name: profileArg, dir: join(HOME, 'profiles', profileArg) }]
  : readdirSync(join(HOME, 'profiles'), { withFileTypes: true })
      .filter(e => e.isDirectory() && e.name !== 'node_modules' && e.name !== '_shared')
      .map(e => ({ name: e.name, dir: join(HOME, 'profiles', e.name) }));

/** Rows a patch file declares with `- id: <x>`. */
const rowIds = file => {
  if (!existsSync(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(/^\s*-\s*id:\s*(\S+)\s*$/gm)].map(m => m[1].replace(/["']/g, ''));
};

/** Skill directory names under a root. */
const skillNames = dir => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isDirectory() && existsSync(join(e.path ?? dir, e.name, 'SKILL.md')))
    .map(e => e.name);
};

const SELF_PRESET_ID = 'deep-ptc-stack';
const SELF_ROW_IDS = rowIds(join(self, 'cordis.patch.yml'));
const SELF_SKILLS = skillNames(join(self, 'skills'));
const GUARDED_ROWS = ['compaction-basic', 'skill-filesystem', 'tool-skill'];

let problems = 0;
const bad = text => { problems += 1; console.log(`  ✗ ${text}`); };
const ok = text => console.log(`  ✓ ${text}`);
const note = text => console.log(`  · ${text}`);

for (const profile of profiles) {
  const manifestPath = join(profile.dir, 'package.json');
  if (!existsSync(manifestPath)) continue;
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch { continue; }
  const bundles = manifest?.dsh?.profile?.bundles;
  if (!Array.isArray(bundles)) continue;

  console.log(`\n── profile: ${profile.name} ──────────────────────────────`);

  // 1) preset id
  const presetDecls = new Map();
  for (const name of bundles) {
    for (const base of [join(profile.dir, 'node_modules', name), name === 'dsh-deep-ptc-stack' ? self : '']) {
      if (base === '' || !existsSync(base)) continue;
      const patch = join(base, 'cordis.patch.yml');
      if (!existsSync(patch)) continue;
      const text = readFileSync(patch, 'utf8');
      // A preset declaration is a ROW whose module is dsh-agent-preset; the
      // preset id lives in that row's config.id, not in the row id. Matching the
      // row id would also catch unrelated rows named "...-presets".
      for (const m of text.matchAll(
        /-\s*id:\s*(\S+)\s*\n\s*name:\s*['"]?@deepseek-ai\/dsh-agent-preset['"]?\s*\n\s*config:\s*\n\s*id:\s*(\S+)/g,
      )) {
        const id = m[2].replace(/["']/g, '');
        if (!presetDecls.has(id)) presetDecls.set(id, []);
        presetDecls.get(id).push(name);
      }
      // Also catch indented declarations inside a bundle patch (dsh-stack style).
      for (const m of text.matchAll(
        /name:\s*['"]?@deepseek-ai\/dsh-agent-preset['"]?[\s\S]{0,400}?\n\s*id:\s*([a-z0-9][a-z0-9-]*)/g,
      )) {
        const id = m[1];
        if (!presetDecls.has(id)) presetDecls.set(id, []);
        if (!presetDecls.get(id).includes(name)) presetDecls.get(id).push(name);
      }
    }
  }
  const selfPresetOwners = [...presetDecls].filter(([id]) => id === SELF_PRESET_ID).flatMap(([, v]) => v);
  if (selfPresetOwners.length > 1) bad(`preset id ${SELF_PRESET_ID} 被多个包声明：${selfPresetOwners.join(', ')}`);
  else ok(`preset id ${SELF_PRESET_ID} 未撞车（本机已注册：${[...presetDecls.keys()].join(', ') || '无第三方' }）`);

  // 2) root row ids
  const clashes = [];
  for (const name of bundles) {
    if (name === 'dsh-deep-ptc-stack') continue;
    const patch = join(profile.dir, 'node_modules', name, 'cordis.patch.yml');
    const ids = rowIds(patch);
    const shared = ids.filter(id => SELF_ROW_IDS.includes(id));
    if (shared.length > 0) clashes.push(`${name} 也声明 ${shared.join('/')}`);
  }
  if (clashes.length > 0) bad(`根层 row id 撞车：${clashes.join('；')}`);
  else ok(`根层 row id 未撞车（${SELF_ROW_IDS.join(', ')}）`);

  // 3) skill names, per root, with the real rank order
  const roots = [
    { path: join(profile.dir, '..', '..', 'skills'), rank: 400, label: 'user-dsh' },
    { path: join(self, 'skills'), rank: 300, label: 'fusion(custom)' },
  ];
  const seen = new Map();
  for (const root of roots) {
    for (const name of skillNames(root.path)) {
      if (!seen.has(name)) seen.set(name, []);
      seen.get(name).push(root);
    }
  }
  const shadowed = [...seen].filter(([, owners]) => owners.length > 1);
  if (shadowed.length > 0) {
    for (const [name, owners] of shadowed) {
      const winner = owners.slice().sort((a, b) => a.rank - b.rank)[0];
      bad(`技能名 ${name} 出现在多个根（${owners.map(o => `${o.label}@${o.rank}`).join(', ')}），rank ${winner.rank} 的 ${winner.label} 会盖掉其它`);
    }
  } else {
    ok(`技能名未撞车（融合包 ${SELF_SKILLS.length} 个，其它根 ${seen.size - SELF_SKILLS.length} 个）`);
  }

  // 4) guarded rows disabled elsewhere
  for (const name of bundles) {
    if (name === 'dsh-deep-ptc-stack') continue;
    const patch = join(profile.dir, 'node_modules', name, 'cordis.patch.yml');
    if (!existsSync(patch)) continue;
    const text = readFileSync(patch, 'utf8');
    for (const id of GUARDED_ROWS) {
      const re = new RegExp(`^\\s*-\\s*id:\\s*${id}\\s*\\n\\s*disabled:\\s*true`, 'm');
      if (re.test(text)) note(`${name} 在 profile 根 disabled 了 ${id}（只影响根层；预设内是独立树，不受影响）`);
    }
  }
}

console.log(`\n${problems === 0 ? '✓ 无阻塞冲突' : `✗ ${problems} 处需要处理`}`);
process.exit(problems === 0 ? 0 : 1);
