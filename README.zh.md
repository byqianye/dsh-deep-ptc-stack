# dsh-deep-ptc-stack — 深度PTC模式

`dsh-deep-ptc-mode`（动态派生宿主 PTC 预设、运行环境可选、后台可插话）与
`dsh-stack`（29 个 st-* 循环技能、轮次收尾守卫）融合成**一个包、一个预设**。

- 预设 id：`deep-ptc-stack`
- 显示名：`深度PTC模式 (Stack)`（共存期后缀，见下）
- 骨架：deep-ptc 的**运行时派生**引擎（当前对齐上游 2.0.0）—— 宿主升级，预设跟着走
- 技能：29 个 st-* 原样随包，**路由式按需加载**，不预加载正文
- 侧边面板：子代理、后台任务、输出文件、SSH 连接，区块可拖动排序；输入框下方胶囊打开
- 对话卡片：`ui_card` 工具，页头 + 最多 6 块 + 4 个按钮，按钮可执行真实动作
- 项目卡片：`PROJECT-CARDS.md` 保存 R/F/Q，设置页编辑、审批、历史与回滚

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
| `lib/index.mjs` | 读设置、读官方声明、派生并注册预设；上游变化在设置变更与会话启动前确认 |
| `lib/model.mjs` | `deriveDeepPtc()` —— 四处融合扩展都在这里 |
| `lib/persona.mjs` | 合并人格的**唯一来源**，C1–C5 冲突逐条改写 |
| `lib/stack-loop.mjs` | 轮次收尾守卫，已适配 PTC 的内层派发事件 |
| `lib/preset-compat.mjs` | 会话级 preset 身份兼容：外部插件按 preset id 门控时，给出它认得的那个 id |
| `lib/freshness.mjs` | 在会话创建/恢复前确认一次上游声明，替代定时轮询 |
| `lib/preset-health.mjs` | 把宿主诊断拆成「已失败」与「仍在等服务」，后者不进安全模式 |
| `lib/session-activity.mjs` | 输出文件与 SSH 连接的会话投影（含 `run_code` 内写入的文件） |
| `lib/skill-context.mjs` + `lib/skill-card.mjs` | Skill 上下文卡片：逐项开关，关闭项在下一轮前移出上下文 |
| `lib/tool-state.mjs` | 工具状态与重置指令注册在插件根，闲置会话也能读 |
| `lib/mapped-shell.mjs` | WSL/Zsh/Bash 执行器，宿主执行器接口的探测统一在这里 |
| `lib/ssh.mjs` | 读 `~/.ssh/config` 的主机名/地址/用户/端口，不读密钥 |
| `lib/uninstall-guard/index.mjs` + `lib/guard-lifecycle.mjs` | 收悬空预设指针（守卫单独子目录，避免客户端包出现两个来源） |
| `lib/cards*.mjs` + `lib/card-*.mjs` | 对话卡片：块词汇、状态、按钮执行与按需 Skill |
| `lib/project-*.mjs` | 项目卡片：`PROJECT-CARDS.md` 的读写、审批与历史 |
| `lib/tool-overrides.mjs` | 按预设停用/屏蔽工具行并声明替代项 |
| `locale/{zh,en}.json` | 插件页标题与简介的双语条目 |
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

## 外部插件的 preset 身份兼容

第三方插件常把 agent preset id 当**能力开关**（用 id 决定要不要接管压缩、要不要点亮
界面控制）。本包注册的 id 是 `deep-ptc-stack`，这些插件全不认识，于是会出现
「插件装了却静默不动」。

`lib/preset-compat.mjs` 包住宿主的 `agentPresets.composedPreset`，按**调用方**分两层回答：

| 层 | 谁拿到 | 给什么 id |
|---|---|---|
| 第一层（原生） | 不限制预设名的插件；或自己声明了 `deep-ptc-stack` 的插件 | `deep-ptc-stack` |
| 第二层（基座） | 代码里限制预设名、且没声明本包 id 的插件 | 它自己白名单里真正接受的那个 id（默认 `ptc`；创造模式行是 `cordis`） |
| 恒定 | 宿主内部：子代理 header 继承、定时任务、注册表自身 | 永远是精确的 `deep-ptc-stack` |

`ptc` 不是冒充：本预设确实派生自官方 PTC 组合，只是加了人格与几行改写。

- 判定在**返回前**完成，不做运行时重试 —— `composedPreset()` 只返回一个字符串，
  宿主没有拒绝回调，插件门控不中就直接静默。所以读调用方自己的包内容（有界、带缓存）
  一次决定。
- 设置：`presetCompat`（默认开，kill switch）、`presetFallback`（默认 `ptc`）、
  `presetSupport`（按包名强制 `native` / `base`）。
- 局限：这是对实例方法的包装，依赖 `composedPreset` 保持同步签名；**DSH 升级后要复核**。
  按包内容探测是启发式的，代码里动态拼出来的 id 可能识别不到——那种情况用
  `presetSupport` 显式指定。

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

`lib/uninstall-guard/index.mjs` 在磁盘上判断三项（包在不在、bundles 有没有、行有没有
`disabled: true`），只在**不可用**时把 `selectedDefault` 回落到 `standard`，
并在 profile 留 `.dsh-deep-ptc-stack-guard.json` 备忘；重新装回时若指针仍是
回落值就自动恢复，用户期间另选过则不覆盖。

正常退出时三项都在，它一个字节都不改。

## 验证

```bash
NODE_ENV=development node --test           # 141 项（含 preset 身份兼容 11 项）
node scripts/check.mjs                     # 派生自检 + 源码形状
node scripts/audit-conflicts.mjs           # 与本机已装插件的冲突清单

# 真实宿主组合（需要宿主 runtime 的 node_modules）
export PTC_RUNTIME_MODULES="/path/to/dsh/node_modules"
node scripts/check-parity.mjs                   # 与官方 PTC 逐工具对齐
node scripts/check-parity.mjs own-row-fails     # 坏行 -> safe mode 兜底
node scripts/check-parity.mjs runtime-update    # 宿主声明变化 -> 自动跟进
node scripts/check-preset-identity.mjs          # 身份兼容层端到端（两个第三方插件实测）
```

`NODE_ENV=development` 是必需的：两个 UI 测试用 `react-test-renderer` 的 `act()`，
生产构建的 React 会直接抛 `act(...) is not supported in production builds`。

`PTC_RUNTIME_MODULES` 指向**宿主自己的** `node_modules`（桌面端安装目录下
`resources/app/dsh/node_modules`）。三个真实宿主脚本都用它解析官方模块；不给就跑不了。

`check-preset.cjs` 的行解析用 `liveCompact: false` 派生，因为 `dsh-live-compact` 是 profile
依赖、不在宿主 `node_modules` 里，从宿主的模块图解析必然失败。换行本身在同一脚本里单独断言。

## 已知限制

- **压缩换行需要 `dsh-live-compact`**。没装它的机器要把设置 `liveCompact` 关掉
  （默认 `true`）：那一行按名字指向 `dsh-live-compact`，包不存在时宿主会把整个
  预设判成 `broken: never started`，不是只掉一条告警。
- **不做 `dsh-live-compact` 探测**：它是 profile 的依赖，不在本包模块图里，
  从包里 import 会 `ERR_MODULE_NOT_FOUND`；它的 peer 也靠宿主 `routeLinked`
  的 peer interception 路由，Node 原生解析同样失败。所以无条件换名，
  让宿主自己的路由去解析。
- **压缩组未加额外 `isolate`**：官方 PTC 的 `compaction` 组本来就带
  `isolate: { compaction: true, toolResultPruner: true }`，预设内那条与服务
  组内那条天然分属两个 realm。
