# dsh-deep-ptc-stack — 深度PTC模式

`dsh-deep-ptc-mode`（动态派生宿主 PTC 预设、运行环境可选、后台可插话）与
`dsh-stack`（29 个 st-* 循环技能、轮次收尾守卫）融合成**一个包、一个预设**。

- 预设 id：`deep-ptc-stack`
- 显示名：`深度PTC模式 (Stack)`（共存期后缀，见下）
- 骨架：deep-ptc 的**运行时派生**引擎 —— 宿主升级，预设跟着走
- 技能：29 个 st-* 原样随包，**路由式按需加载**，不预加载正文

## 为什么以 deep-ptc 为骨架

两边的根本差异不在功能，在**预设怎么产生**：

- `dsh-deep-ptc-mode` 读**已安装宿主**的官方 `ptc.patch.yml`，逐行改写后注册。
  宿主升级 → 官方预设变 → 它跟着变。
- `dsh-stack` 把全部行写死在 `preset/agent.cordis.yml`。宿主加行它不跟。

融合选前者当骨架，是因为 stack 提供的两样东西（技能目录、`st-loop.mjs`）
都只是普通 plugin 行，塞进派生结果毫无难度；反过来把 deep-ptc 塞进静态 YAML，
等于把最难替代的能力扔掉。

## 组成

| 文件 | 作用 |
|---|---|
| `cordis.patch.yml` | 只两行：settings 行 + 卸载守卫行，都挂在 profile 根 |
| `lib/index.mjs` | 读设置、读官方声明、派生并注册预设；5 秒轮询感知上游变化 |
| `lib/model.mjs` | `deriveDeepPtc()` —— 四处融合扩展都在这里 |
| `lib/persona.mjs` | 合并人格的**唯一来源**，C1–C5 冲突逐条改写 |
| `lib/stack-loop.mjs` | 轮次收尾守卫，已适配 PTC 的内层派发事件 |
| `lib/uninstall-guard.mjs` + `lib/guard-lifecycle.mjs` | 收悬空预设指针 |
| `skills/` | 29 个 st-*，逐字节保留 |

## 四处融合扩展

`deriveDeepPtc()` 在官方 PTC 组合之上做四件事，**每一件都只改已有的行，不新增**：

1. **技能根** — 给官方 `skill-filesystem` 行的 `customSkillDirs` 追加本包 `skills/`。
   rank 300，**叠加**：项目根（100/200）与用户自己的技能根（400/500）都还在。
   官方行缺失时**只 warn 不 push** —— push 一条新行会带默认 `includeDefaultRoots: true`
   和宿主默认 `bundledSkillDir`，凭空多挂一个部署默认根。
2. **目录描述上限** — `tool-skill.catalogDescriptionMaxLength = 400`。
   st-* 的「Use when …」在描述**尾部**（最长 349 字符），更紧的上限会正好截掉路由信号。
3. **轮次收尾守卫** — 追加一条 `stack-loop` 行。与 reachability guard 并存：
   前者在工具调用期拦单次调用，它在轮次收尾期把「改完没验证」打回。
4. **压缩换行** — 把 `compaction-basic` 换成 `dsh-live-compact`。
   `dsh-live-compact` 的 gate 用 `PRESET_IDS` 白名单判定接管与否，白名单里没有
   任何第三方预设 id，所以不改名的话长会话会静默退回原版压缩。

## 技能策略（未改变）

- 技能**正文不进上下文**。只注入 29 条一行摘要（约 1.7k token 的固定前缀）。
- 模型按需调 `skill({ name })` 加载**一个**。
- 路由：需要 st-* 之外的能力时，先走 `st-skill-router`，它映射到唯一目标模块，
  你只读那一个 `GUIDE.md`。新增/合并 skill 走 `st-skill-governance`。
- 同名技能**跨层**时 nearest layer wins：预设层会盖掉用户层。本包 29 个技能名
  与 `~/.dsh/skills/` 下现有的（`st-skill-router`、`st-skill-governance`）不重叠。

## 与已装插件的关系

`node scripts/audit-conflicts.mjs` 会把这件事变成可复核的清单，不靠推断。
本机（22 个 bundle）实测：**无阻塞冲突**。

| 相邻插件 | 关系 | 结论 |
|---|---|---|
| `dsh-live-compact` | 它 disabled 了根层 `compaction-basic` 并 insert `compaction-spine`；本包在预设内换成 `dsh-live-compact` | 不双注册 —— 预设内行落在预设自己的 realm（官方 `compaction` 组本就带 `isolate`），根层那条落在 root realm，互不可见 |
| `@deepseek-harness-tui/dsh-tui` | 它 disabled 了根层 `compaction-basic` / `skill-filesystem` / `tool-skill` | 只影响根层；预设内是独立 `EntryTree`，不受影响 |
| `@tt-a1i/archify-dsh` | 它自带一个 `skill-filesystem` 实例（`includeDefaultRoots: false`） | 服务多实例，各自 provider；技能名不重叠 |
| `dsh-stack` | 旧包，preset id `dsh-stack` | 可共存（id 不同）。验证通过后再摘 |
| `dsh-deep-ptc-mode` | 旧包，preset id `deep-ptc` | 同上 |
| `dsh-purge-community` | 注册 `unrestricted` 预设 | id 不同，不冲突 |
| `@michengai/dsh-skills-manager` | 管理用户级 skill | 不碰预设层技能根 |

## 安装

```bash
# 插件页
plugin_manager({ action: "install_bundle", target: "dsh-deep-ptc-stack" })
```

装完**新建一个空会话**，在选择器里选「深度PTC模式 (Stack)」。
已在跑的会话保留它启动时的组合，不会切换。

**共存期命名**：显示名带 `(Stack)` 后缀，因为旧的 `dsh-deep-ptc-mode` 显示名
本来就是「深度PTC模式」，共存期选择器里会出现两个同名项。摘掉旧包后，
把 `lib/model.mjs` 里的 `PRESET_META.name` 改回「深度PTC模式」发一版。

## 升级

**必须发 npm registry**。插件页的「有新版本」判定走
`pnpm view <name> versions`，且 `updateRefusal` 明确拒绝非 registry 源
（`is not installed from a registry under its own name`）。
git 源与 tarball 源**永远不会有更新提示**。

```bash
npm version patch && npm publish
```

## 卸载

`lib/uninstall-guard.mjs` 在磁盘上判断三项（包在不在、bundles 有没有、行有没有
`disabled: true`），只在**不可用**时把 `selectedDefault` 回落到 `standard`，
并在 profile 留 `.dsh-deep-ptc-stack-guard.json` 备忘；重新装回时若指针仍是
回落值就自动恢复，用户期间另选过则不覆盖。

正常退出时三项都在，它一个字节都不改。

## 验证

```bash
NODE_ENV=development node --test          # 126 项
node scripts/check.mjs                     # 派生自检 + 源码形状
node scripts/audit-conflicts.mjs           # 与本机已装插件的冲突清单
```

`NODE_ENV=development` 是必需的：两个 UI 测试用 `react-test-renderer` 的 `act()`，
生产构建的 React 会直接抛 `act(...) is not supported in production builds`。

## 已知限制

- **只对装了 `dsh-live-compact` 的机器有意义**。没装时会多一条加载告警，
  压缩行解析失败但不会崩（`shell.js` 是薄入口设计）。本包不做探测，
  理由见下。
- **不做 `dsh-live-compact` 探测**：它是 profile 的依赖，不在本包模块图里，
  从包里 import 会 `ERR_MODULE_NOT_FOUND`；它的 peer 也靠宿主 `routeLinked`
  的 peer interception 路由，Node 原生解析同样失败。所以无条件换名，
  让宿主自己的路由去解析。
- **压缩组未加额外 `isolate`**：官方 PTC 的 `compaction` 组本来就带
  `isolate: { compaction: true, toolResultPruner: true }`，预设内那条与服务
  组内那条天然分属两个 realm。
