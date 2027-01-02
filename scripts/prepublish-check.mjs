#!/usr/bin/env node
/**
 * 发布前自检。
 *
 * 这个包的价值一半在「能更新」，而能更新的前提全在 `package.json` 与 npm 上：
 * 版本要合法 semver、包里不能夹带私有路径、`files` 字段要把该发的都发出去、
 * `exports` 要覆盖派生产物里的每个自引用。任何一条不对，发出去就是一个
 * 「装得上但更新不了」或「装上就 broken」的包。所以让它们变成可运行的检查，
 * 而不是发布时靠记忆。
 *
 * 用法：
 *   node scripts/prepublish-check.mjs          # 本地检查
 *   node scripts/prepublish-check.mjs --registry  # 额外查 npm 上的已发布版本
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { advisorPackageErrors } from './advisor-package-contract.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(join(root, 'upstreams.lock.json'), 'utf8'));

let problems = 0;
let warnings = 0;
const bad = text => { problems += 1; console.log(`  ✗ ${text}`); };
const warn = text => { warnings += 1; console.log(`  ! ${text}`); };
const ok = text => console.log(`  ✓ ${text}`);
const section = text => console.log(`\n${text}`);

// ── 1. 能更新所需的元数据 ───────────────────────────────────────────────────
section('① 插件页更新所需的元数据');

if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)) ok(`version ${manifest.version} 是合法 semver`);
else bad(`version "${manifest.version}" 不是合法 semver；updateRefusal 会以 "declares no semver version" 拒绝更新`);

if (manifest.name === 'dsh-deep-ptc-stack') ok('包名与 preset 无关，但必须与 registry 上一致');
else bad(`name "${manifest.name}" 与 registry 上要发布的包名不一致`);

for (const field of ['repository', 'homepage', 'bugs']) {
  const value = manifest[field];
  const url = typeof value === 'string' ? value : value?.url;
  if (!url) { warn(`${field} 缺失（不影响更新，但插件页看不到源码链接）`); continue; }
  if (url.includes('<') || url.includes('YOUR_')) bad(`${field} 仍是占位符：${url}`);
  else ok(`${field} → ${url}`);
}

// updateRefusal 要求 parsed.kind === 'registry' && parsed.name === bundle.name
// && !parsed.range.includes(':')。这三条由「怎么装」决定，不是 package.json
// 能保证的，所以这里只提醒。
console.log('  · 安装方式必须是 registry 源：git / tarball / file: / link: 都拿不到更新提示');

// ── 2. 必须发出去的文件 ─────────────────────────────────────────────────────
section('② files 字段与必发内容');

const files = manifest.files ?? [];
const required = [
  ['cordis.patch.yml', 'bundle 补丁，缺了宿主不认这个包'],
  ['lib', '全部运行时代码'],
  ['skills', 'Deep Group member skill'],
  ['compatibility.json', '派生源校验'],
];
for (const [entry, why] of required) {
  if (files.includes(entry)) ok(`files 含 ${entry}`);
  else bad(`files 缺 ${entry} —— ${why}`);
}
if (files.includes('README.md')) ok('files 含 README.md');
else bad('files 缺 README.md —— npm 页面上会是空描述');
// LICENSE 不需要列进 files：npm 无条件带上它（连同 LICENSE.* / LICENCE）。
if (existsSync(join(root, 'LICENSE'))) ok('LICENSE 存在（npm 自动打包，无需列进 files）');
else bad('LICENSE 不存在 —— MIT 要求随分发附带');
if (files.includes('NOTICE.md')) ok('files 含 NOTICE.md（三方版权声明）');
else warn('files 缺 NOTICE.md —— MIT 要求保留上游版权声明');
const tuiManifest = JSON.parse(readFileSync(join(root, 'tui/package.json'), 'utf8'));
if (tuiManifest.dependencies?.['dsh-deep-ptc-stack'] === manifest.version) {
  ok(`TUI ${tuiManifest.version} 依赖匹配内核 ${manifest.version}`);
} else {
  bad(`TUI 依赖 ${tuiManifest.dependencies?.['dsh-deep-ptc-stack'] ?? '(missing)'} 与主包 ${manifest.version} 不一致`);
}

// ── 3. exports 覆盖派生产物 ────────────────────────────────────────────────
section('③ exports 覆盖派生产物的每个自引用');

const exportsMap = manifest.exports ?? {};
const selfRefs = new Set(['dsh-deep-ptc-stack']);   // 包根
// Read the REAL derived composition: the self-referencing rows are produced by
// deriveDeepPtc() in code, so the bundled snapshot alone would miss them.
const { deriveDeepPtc } = await import(new URL('../lib/preset/model.mjs', import.meta.url));
const snapshot = JSON.parse(readFileSync(join(root, 'lib/preset/preset.json'), 'utf8'));
const walk = rows => {
  for (const row of rows ?? []) {
    if (row?.group === true) { walk(row.config); continue; }
    const name = row?.name;
    if (typeof name === 'string' && name.startsWith('dsh-deep-ptc-stack/')) {
      selfRefs.add(`dsh-deep-ptc-stack/${name.slice('dsh-deep-ptc-stack/'.length)}`);
    }
  }
};
walk(deriveDeepPtc(snapshot, {
  deepGroupSkillsDir: join(root, 'skills'),
  pstackSkillsDir: join(root, 'pstack-skills'),
}).preset.plugins);

const missing = [];
for (const ref of selfRefs) {
  const sub = ref.slice('dsh-deep-ptc-stack'.length);
  const key = sub === '' ? '.' : `.${sub}`;
  if (!exportsMap[key]) { missing.push(key); continue; }
  const target = join(root, exportsMap[key]);
  if (!existsSync(target)) { missing.push(`${key} → ${exportsMap[key]} (文件不存在)`); }
}
if (missing.length === 0) ok(`${selfRefs.size} 个自引用全部有 export 且文件存在`);
else for (const item of missing) bad(`exports 缺 ${item} —— 该行 import 时会抛 ERR_PACKAGE_PATH_NOT_EXPORTED，整个预设进 broken`);

section('④ advisor slot 的 Cordis 加载边界');
const advisorErrors = advisorPackageErrors(root, readFileSync(join(root, 'cordis.patch.yml'), 'utf8'));
if (advisorErrors.length === 0) ok('advisor loader target is package-contained and its nested package has no dsh.client');
else for (const error of advisorErrors) bad(error);

// ── 5. 私有路径与本地残留 ──────────────────────────────────────────────────
section('⑤ 不能进包的东西');

const privatePaths = [
  '/home/qianye',
  'deepseek-harness/default-workspace',
  'merge-research/dsh-deep',
];
let leaked = 0;
const scan = full => {
  if (!existsSync(full)) return;
  const stat = statSync(full);
  if (stat.isDirectory()) {
    for (const entry of readdirSync(full, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      scan(join(full, entry.name));
    }
    return;
  }
  if (!/\.(mjs|cjs|js|json|yml|md)$/.test(full)) return;
  const text = readFileSync(full, 'utf8');
  for (const needle of privatePaths) {
    if (text.includes(needle)) {
      leaked += 1;
      bad(`${full.slice(root.length)} 含本地绝对路径 "${needle}"`);
      break;
    }
  }
};
// Local planning/ledger notes are deliberately kept in the working tree and are not part
// of npm's files allowlist. Scan exactly what can ship, plus package metadata, rather than
// rejecting a harmless local note that npm will never include.
for (const entry of new Set(['package.json', ...manifest.files])) scan(join(root, entry));
if (leaked === 0) ok('npm files allowlist 中没有本地绝对路径');

for (const leftover of ['package-lock.json']) {
  if (existsSync(join(root, leftover))) warn(`${leftover} 会被 npm 忽略，但建议删除以免误提交`);
}

// ── 6. 技能目录形状 ────────────────────────────────────────────────────────
section('⑥ 技能目录形状');

const skillsDir = join(root, 'skills');
const dirs = existsSync(skillsDir) ? readdirSync(skillsDir, { withFileTypes: true }) : [];
const skillDirs = dirs.filter(entry => entry.isDirectory());
const stackSkills = skillDirs.filter(entry => entry.name.startsWith('st-'));
const extraSkills = skillDirs.filter(entry => !entry.name.startsWith('st-') && entry.name !== 'deep-group-member');
if (stackSkills.length === 0) ok('已移除 dsh-stack 的 st-* 技能目录');
else bad(`发现 ${stackSkills.length} 个不应随包发布的 st-* 技能目录`);
if (existsSync(join(skillsDir, 'deep-group-member', 'SKILL.md')) && files.includes('skills')) ok('外部成员 deep-group-member 技能已随 skills 发布');
else bad('外部成员 deep-group-member 技能缺失或未包含在 files 中');
if (extraSkills.length === 0) ok('没有未声明的额外技能目录');
else bad(`发现未声明的技能目录：${extraSkills.map(e => e.name).join(', ')}`);

const withoutBody = skillDirs.filter(entry => !existsSync(join(skillsDir, entry.name, 'SKILL.md')));
if (withoutBody.length === 0) ok('每个技能目录都有 SKILL.md');
else bad(`缺 SKILL.md：${withoutBody.map(e => e.name).join(', ')}`);

const looseFiles = dirs.filter(entry => entry.isFile());
if (looseFiles.length === 0) ok('skills 根没有散落文件（否则会被发现成根级技能，污染 catalog）');
else bad(`skills 根有散落文件：${looseFiles.map(e => e.name).join(', ')}`);

const pstackDir = join(root, 'pstack-skills');
const pstackDirs = existsSync(pstackDir) ? readdirSync(pstackDir, { withFileTypes: true }).filter(entry => entry.isDirectory()) : [];
const expectedSkills = Object.keys(lock.components.pstack.skills);
const actualSkills = new Set(pstackDirs.map(entry => entry.name));
const missingSkills = expectedSkills.filter(name => !actualSkills.delete(name));
if (missingSkills.length === 0 && actualSkills.size === 0) ok(expectedSkills.length + ' 个 pstack 技能目录与上游清单一致');
else bad('pstack 技能目录漂移。缺少 ' + JSON.stringify(missingSkills) + '，额外 ' + JSON.stringify([...actualSkills]));
if (files.includes('pstack-skills')) ok('files 含 pstack-skills');
else bad('files 缺 pstack-skills —— 发布包不会带 pstack 技能');
if (existsSync(join(root, 'LICENSE-PSTACK'))) ok('pstack 上游许可随包附带');
else bad('缺 LICENSE-PSTACK —— MIT 要求保留上游版权声明');
const pstackWithoutBody = pstackDirs.filter(entry => !existsSync(join(pstackDir, entry.name, 'SKILL.md')));
if (pstackWithoutBody.length === 0) ok('每个 pstack 技能目录都有 SKILL.md');
else bad(`pstack 缺 SKILL.md：${pstackWithoutBody.map(e => e.name).join(', ')}`);

const lcDir = join(root, 'live-compact');
if (existsSync(join(lcDir, 'shell.js')) && existsSync(join(lcDir, 'index.js')) && existsSync(join(lcDir, 'gate.js'))) ok('内置 Live Compact 运行时齐全');
else bad('live-compact/ 运行时缺失');
const lcManifest = existsSync(join(lcDir, 'package.json')) ? JSON.parse(readFileSync(join(lcDir, 'package.json'), 'utf8')) : null;
if (lcManifest && !('dsh' in lcManifest) && !('client' in (lcManifest.exports ?? {}))) ok('live-compact/package.json 不含 dsh.client（不是第二个客户端来源）');
else bad('live-compact/package.json 必须自带且不含 dsh 块');
if (existsSync(join(lcDir, 'LICENSE')) && existsSync(join(lcDir, 'LICENSE-PENRO'))) ok('Live Compact 与 Penro Loop 许可随包附带');
else bad('缺 Live Compact 许可文件');

// ── 6. 可选：查 registry ───────────────────────────────────────────────────
if (process.argv.includes('--registry')) {
  section('⑥ registry 上已发布的版本');
  try {
    const answer = execFileSync('npm', ['view', manifest.name, 'versions', 'dist-tags', '--json'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000,
    });
    const parsed = JSON.parse(answer);
    console.log(`  · 已发布：${JSON.stringify(parsed.versions ?? parsed)}`);
    console.log(`  · dist-tags：${JSON.stringify(parsed['dist-tags'] ?? {})}`);
    const latest = parsed['dist-tags']?.latest;
    if (latest === manifest.version) bad(`registry 上 latest 已经是 ${latest} —— 发之前先 npm version patch`);
    else ok(`本地 ${manifest.version} 比 registry latest ${latest ?? '(无)'} 新`);
  } catch (error) {
    warn(`查不到 registry（可能是未登录或网络不通）：${String(error.message).split('\n')[0]}`);
    console.log('  · 发布前需要 npm login（本机 npm whoami 曾报 ENEEDAUTH）');
  }
}

// ── 结论 ───────────────────────────────────────────────────────────────────
console.log(`\n${problems === 0 ? '✓ 可以发布' : `✗ ${problems} 项阻塞发布`}${warnings > 0 ? `（${warnings} 项提醒）` : ''}`);
process.exit(problems === 0 ? 0 : 1);
