#!/usr/bin/env node
import { readFileSync, readdirSync, existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import yaml from 'js-yaml';

const self = fileURLToPath(new URL('../', import.meta.url));
const HOME = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh');
const AGENTS_HOME = process.env.DSH_AGENTS_HOME?.trim() || join(homedir(), '.agents');
const profileArg = process.argv[2];
const profiles = profileArg
  ? [{ name: profileArg, dir: join(HOME, 'profiles', profileArg) }]
  : readdirSync(join(HOME, 'profiles'), { withFileTypes: true })
      .filter(e => e.isDirectory() && e.name !== 'node_modules' && e.name !== '_shared')
      .map(e => ({ name: e.name, dir: join(HOME, 'profiles', e.name) }));

const rowIds = file => {
  if (!existsSync(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(/^\s*-\s*id:\s*(\S+)\s*$/gm)].map(m => m[1].replace(/["']/g, ''));
};

const skillEntries = dir => {
  if (!existsSync(dir)) return [];
  const entries = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    let file;
    let skillPath;
    try {
      const type = item.isSymbolicLink() ? statSync(path) : item;
      if (type.isDirectory()) {
        file = join(path, 'SKILL.md');
        skillPath = path;
      } else if (type.isFile() && item.name.endsWith('.md')) {
        file = path;
        skillPath = path;
      }
    } catch {
      continue;
    }
    if (file === undefined) continue;
    if (!existsSync(file)) continue;
    let text;
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    const frontmatter = /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1];
    if (frontmatter === undefined) continue;
    try {
      const skill = yaml.load(frontmatter);
      if (typeof skill?.name === 'string') {
        let fingerprint;
        try { fingerprint = skillFingerprint(skillPath, file); }
        catch { fingerprint = `unreadable:${canonicalPath(skillPath)}`; }
        entries.push({ name: skill.name, file, fingerprint });
      }
    } catch {
      // The host skips malformed frontmatter, so it cannot participate in name resolution.
    }
  }
  return entries;
};

const projectRoot = cwd => {
  let current = resolve(cwd);
  while (true) {
    if (existsSync(join(current, '.git'))) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(cwd);
    current = parent;
  }
};

const canonicalPath = path => {
  try { return realpathSync(path); } catch { return resolve(path); }
};

const skillFingerprint = (path, skillFile) => {
  const hash = createHash('sha256');
  const visited = new Set();
  const normalizedSkillFile = canonicalPath(skillFile);
  const visit = current => {
    const target = canonicalPath(current);
    if (visited.has(target)) return;
    visited.add(target);
    const type = statSync(target);
    if (type.isDirectory()) {
      hash.update('directory\0');
      for (const name of readdirSync(target).sort()) {
        hash.update(`${name}\0`);
        visit(join(target, name));
      }
    } else if (type.isFile()) {
      hash.update('file\0');
      if (target === normalizedSkillFile) {
        const text = readFileSync(target, 'utf8');
        const frontmatter = /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text);
        hash.update(frontmatter ? `${frontmatter[0]}\0${text.slice(frontmatter[0].length).trim()}` : text);
      } else {
        hash.update(readFileSync(target));
      }
    }
  };
  visit(path);
  return hash.digest('hex');
};

const SELF_PRESET_ID = 'deep-ptc-stack';
const SELF_ROW_IDS = rowIds(join(self, 'cordis.patch.yml'));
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

  // 3) catalog names, using the host's root ranks
  const workRoot = projectRoot(process.cwd());
  const roots = [
    { path: join(workRoot, '.dsh', 'skills'), rank: 100, label: 'project-dsh', packageOwned: false },
    { path: join(workRoot, '.agents', 'skills'), rank: 200, label: 'project-agents', packageOwned: false },
  ];
  const packageRoots = new Set();
  const addPackageRoots = (base, label, packageOwned) => {
    for (const folder of ['skills', 'pstack-skills']) {
      const path = join(base, folder);
      if (existsSync(path)) {
        const key = canonicalPath(path);
        if (!packageRoots.has(key)) {
          packageRoots.add(key);
          roots.push({ path, rank: 300, label: `${label}:${folder}`, packageOwned });
        }
      }
    }
  };
  addPackageRoots(self, 'this-package', true);
  for (const name of bundles) {
    if (name === 'dsh-deep-ptc-stack') continue;
    const base = join(profile.dir, 'node_modules', name);
    if (existsSync(base)) addPackageRoots(base, name, false);
  }
  roots.push(
    { path: join(HOME, 'skills'), rank: 400, label: 'user-dsh', packageOwned: false },
    { path: join(AGENTS_HOME, 'skills'), rank: 500, label: 'user-agents', packageOwned: false },
  );
  const seen = new Map();
  for (const root of roots) {
    for (const skill of skillEntries(root.path)) {
      if (!seen.has(skill.name)) seen.set(skill.name, []);
      seen.get(skill.name).push({ ...root, fingerprint: skill.fingerprint });
    }
  }
  const shadowed = [...seen].filter(([, owners]) =>
    new Set(owners.map(owner => owner.fingerprint)).size > 1);
  const packageSkillClashes = [];
  if (shadowed.length > 0) {
    for (const [name, owners] of shadowed) {
      const ranks = [...new Set(owners.map(owner => owner.rank))].sort((a, b) => a - b);
      const winner = owners.filter(owner => owner.rank === ranks[0]).map(owner => owner.label).join(', ');
      const description = `技能 catalog 名称 ${name} 出现在多个根（${owners.map(o => `${o.label}@${o.rank}`).join(', ')}），较低 rank ${ranks[0]} 优先：${winner}`;
      const packageOwner = owners.find(owner => owner.packageOwned);
      const lowerPriorityCopies = owners.filter(owner => !owner.packageOwned && owner.rank > (packageOwner?.rank ?? -1));
      if (packageOwner && name === 'poteto-mode' && lowerPriorityCopies.length === owners.length - 1) {
        note(`默认工作模式由本包固定为 bundled pstack 的 poteto-mode：${description}`);
      } else if (packageOwner) {
        packageSkillClashes.push(name);
        bad(description);
      }
      else note(`已有根之间存在重名，不由本包引入：${description}`);
    }
  }
  if (packageSkillClashes.length === 0) ok(`本包技能 catalog 名称无遮蔽（检查 ${seen.size} 个名称、${roots.length} 个根）`);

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
