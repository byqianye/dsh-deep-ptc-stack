# dsh-deep-ptc-stack — 深度PTC模式 (Stack)

把 [dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) 的
**运行时派生引擎** 与 [dsh-stack](https://github.com/58fly/dsh-stack) 的
**29 个 st-* 循环技能 + 轮次收尾守卫** 融合成 **一个包、一个预设**。

- 预设 id：`deep-ptc-stack`
- 显示名：`深度PTC模式 (Stack)` —— `(Stack)` 后缀是共存标记，见「与旧包的共存」
- 骨架：deep-ptc 的**运行时派生**引擎，当前对齐上游 **2.6.5**；宿主升级，预设跟着变
- 技能：29 个 st-* 逐字内置，**按需经路由加载**，不预载进上下文
- 侧边面板：子代理、后台任务、输出文件与 SSH 连接，从输入框下方的胶囊打开

> 当前版本 **2.6.6**，验证基准宿主 **DSH Desktop 0.2.2-rc.5**。
> 本轮为维护性发布，无运行时行为变更；与上游最新版本的差距见下一节。

## 上游参考

本包是**两个 MIT 项目的融合**，不是任一上游的 fork 分支：它注册自己的预设 id，
与 `deep-ptc`、`dsh-stack` 可以同时安装。

| 上游仓库 | 本包采用的版本 | 上游当前最新 | 版权 | 在本包里的角色 |
|---|---|---|---|---|
| [lishize20040802-rgb/dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) | **2.6.5** | 2.6.9 | Copyright (c) 2026 lishize20040802-rgb | **骨架**：`lib/` 的大部分——运行时派生引擎、执行环境、工具协作层、可达性守卫、对话卡片、项目卡片、侧边面板 |
| [58fly/dsh-stack](https://github.com/58fly/dsh-stack) | **0.3.3** | 0.3.4 | Copyright (c) 2026 sunjingzhi | `skills/` 的 29 个 st-* 技能正文、`lib/stack-loop.mjs`、`lib/guard-lifecycle.mjs`、卸载守卫 |
| [aicodeking/deepseek-stack](https://github.com/aicodeking/deepseek-stack) | 最初来源 | — | Copyright (c) 2026 AICodeKing | 上述 29 个技能正文的最初来源（经 dsh-stack 中转） |

三者均为 MIT License；本包自己的修改同样以 MIT 发布。逐文件的改动清单、逐字未改的部分、
为什么不做 GitHub fork、以及每轮同步的操作方式，都写在 **[NOTICE.md](NOTICE.md)**。

### 上游差距（2.6.6 发布时）

骨架对齐 2.6.5，技能对齐 0.3.3。上游此后发布的内容**尚未并入**本包：

| 上游版本 | 内容 | 状态 |
|---|---|---|
| deep-ptc-mode 2.6.6 | 项目卡片按会话设置访问权限、等待回答提示点、卡片弹出防御 | 未同步 |
| deep-ptc-mode 2.6.7 | 项目卡作用域改为折线树 | 未同步 |
| deep-ptc-mode 2.6.8 | 先建卡再动手、稀有任务卡失效加固 | 未同步 |
| deep-ptc-mode 2.6.9 | 按会话的创造模式、项目卡按工作区可见、运行时状态审计 | 未同步 |
| dsh-stack 0.3.4 | 技能与守卫的上游修订 | 未同步 |

同步计划与步骤：见 [NOTICE.md 的「上游跟进」](NOTICE.md#上游跟进)。
每轮同步后必须重跑本文件的「验证」一节并更新上表。

## 为什么骨架是 deep-ptc

两边差的不是功能，而是**预设怎么产生**：

- `dsh-deep-ptc-mode` 读取**已安装宿主**的官方 `ptc.patch.yml`，逐行改写后注册结果。
  宿主升级 → 官方预设变化 → 它跟着变。
- `dsh-stack` 把每一行硬编码在 `preset/agent.cordis.yml`。宿主新增一行，它不跟。

融合取前者做骨架，因为 stack 贡献的两样东西（技能目录与 `st-loop.mjs`）都是普通插件行，
塞进派生结果没有难度；反过来把 deep-ptc 压成静态 YAML，会丢掉最难替代的那项能力。

## 安装与启用

```bash
# 从插件页安装
plugin_manager({ action: "install_bundle", target: "dsh-deep-ptc-stack" })
```

安装后**新建一个空会话**，在预设选择器里选「深度PTC模式 (Stack)」。
已经在跑的会话保持它启动时的组合，不会中途切换。

**与旧包的共存**：显示名带 `(Stack)` 后缀，是因为旧的 `dsh-deep-ptc-mode` 已经叫
「深度PTC模式」，共存时选择器会出现两个同名条目。确认旧包卸载后，把
`lib/model.mjs` 的 `PRESET_META.name` 改回「深度PTC模式」再发布即可。

## 四处融合扩展

`deriveDeepPtc()` 在官方 PTC 组合之上做四件事，**每一件都改已有行，不新增复制行**：

1. **技能根** —— 把本包的 `skills/` 追加到官方 `skill-filesystem` 行的
   `customSkillDirs`，rank 300，**增量**：项目根（100/200）与用户自己的技能根（400/500）
   都保留。官方行缺失时**只告警、不补行**——补出来的行会带默认
   `includeDefaultRoots: true` 与宿主的默认 `bundledSkillDir`，等于凭空挂一个部署默认根。
2. **目录描述上限** —— `tool-skill.catalogDescriptionMaxLength = 400`。st-* 的
   「Use when …」子句在描述**末尾**（最长 349 字符），再紧的上限会把路由信号切掉。
3. **轮次收尾守卫** —— 追加一行 `stack-loop`。它与可达性守卫并存：那个在工具执行中拦单次
   调用，这个在回合结束时把「改完没验证」打回继续。
4. **压缩换行** —— 把 `compaction-basic` 换成 `dsh-live-compact`。后者的接管判断依赖一个
   `PRESET_IDS` 允许列表，其中没有任何第三方预设 id，不改名的话长会话会静默退回原生引擎。

## 能力概览

| 能力 | 说明 |
|---|---|
| 对话卡片 | 单选/多选/短文本提问卡，可交互、可回传；卡片等你时输入框上方有提示 |
| 项目卡片 | 按工作区读写 `PROJECT-CARDS.md`，记录设定（R）、功能（F）、需求（Q）与已完成任务 |
| 任务卡 | 把你的目标、约束、验收标准整理成带原话出处的条目，逐条请确认，完成后归档 |
| 深度睡眠 | 无人值守长任务：把提问批量攒起来一次问完，之后自主推进 |
| 侧边面板 | 子代理、后台任务、输出文件、SSH 连接；胶囊可从输入框下方移到工具栏或隐藏 |
| 执行环境 | WSL / Zsh / Bash 可选，执行器接口探测统一在 `mapped-shell` |
| 后台任务 | 可中断的 managed jobs，前台超时自动转后台，结束自动唤醒 |
| 随时插话 | 用户消息在步边界即达，不需要等当前工具跑完 |
| 技能管理 | 逐技能「模型可见」开关，关闭的技能在下一轮前离开模型上下文 |
| 虚拟 DSH | 用第二个 DSH 实例测试插件与预设，不污染当前 profile |

## 技能策略

- 技能**正文永不进上下文**。只注入 29 行摘要（约 1.7k tokens 的固定前缀）。
- 模型调 `skill({ name })` 按需加载**一个**正文。
- 路由：需要 st-* 之外的能力时先走 `st-skill-router`，它把请求映射到唯一模块，
  你只读那个 `GUIDE.md`；新增或合并技能走 `st-skill-governance`。
- 同名技能跨层时 nearest-layer-wins：预设层盖住用户层。本包这 29 个名字不与
  `~/.dsh/skills/` 下已有的（`st-skill-router`、`st-skill-governance`）重叠。

## 预设身份兼容

第三方插件常把预设 id 当**能力开关**（id 决定是否接管压缩、是否点亮界面控件）。
本包注册 `deep-ptc-stack`，它们都没听过这个 id，于是明明看着一个 PTC 组合却保持沉默。

`lib/preset-compat.mjs` 包住宿主的 `agentPresets.composedPreset`，**按调用方**分两层回答：

| 层 | 谁收到 | 回答哪个 id |
|---|---|---|
| 1（原生） | 不限预设名、或自己声明了 `deep-ptc-stack` 的插件 | `deep-ptc-stack` |
| 2（基础） | 在代码里限定预设名、又没声明本包 id 的插件 | 它自己允许列表接受的那个（默认 `ptc`；创造模式那一行拿到 `cordis`） |
| 始终 | 宿主内部：子代理头继承、计划任务、注册表本身 | 精确的 `deep-ptc-stack` |

`ptc` 不是冒名：这个预设确实派生自官方 PTC 组合，只是上面加了人格与几行改写。

- 判定发生在**返回之前**，没有运行时重试。`composedPreset()` 只返回一个字符串，
  宿主不提供拒绝回调，所以漏判就是保持沉默。调用方的包内容只读一次（有界、缓存）。
- 设置项：`presetCompat`（默认开，总开关）、`presetFallback`（默认 `ptc`）、
  `presetSupport`（按包名强制 `native` / `base`）。
- 限制：这是包一个实例方法，依赖 `composedPreset` 保持同步签名——**DSH 升级后要复核**。
  探测包内容属于启发式；在代码里动态拼出来的 id 可能认不出，此时用 `presetSupport`。

## 与已装插件的关系

`node scripts/audit-conflicts.mjs` 把「会不会冲突」变成可复核清单，而不是推断。
本机实测（22 个 bundle）：**无阻断性冲突**。

| 邻近插件 | 关系 | 判定 |
|---|---|---|
| `dsh-live-compact` | 它在根层禁用 `compaction-basic` 并插入 `compaction-spine`；本包把预设内那行换成它 | 不会重复注册——预设内那行在预设自己的 realm（官方 `compaction` 组本就带 `isolate`），根层那行在根 realm，彼此看不见 |
| `@deepseek-harness-tui/dsh-tui` | 它禁用根层 `compaction-basic` / `skill-filesystem` / `tool-skill` | 只动根层；预设是独立的 `EntryTree` |
| `@tt-a1i/archify-dsh` | 自带一个 `skill-filesystem` 实例（`includeDefaultRoots: false`） | 服务允许多实例，各带各的 provider；技能名不重叠 |
| `dsh-stack` | 旧包，预设 id `dsh-stack` | 可共存（id 不同），验证后卸掉旧包 |
| `dsh-deep-ptc-mode` | 旧包，预设 id `deep-ptc` | 同上 |
| `dsh-purge-community` | 注册 `unrestricted` 预设 | id 不同，无冲突 |
| `@michengai/dsh-skills-manager` | 管理用户级技能 | 不碰预设层的技能根 |

## 升级

**必须发到 npm registry。** 插件页判断「有新版」靠 `pnpm view <name> versions`，
而 `updateRefusal` 明确拒绝非 registry 来源（`is not installed from a registry under its own name`）。
git 源或 tarball 源**永远不会**产生更新提示。

```bash
npm version patch && npm publish
```

## 卸载

`lib/uninstall-guard/index.mjs` 在磁盘上查三件事（包还在不在、在不在 bundles、
它那行是否 `disabled: true`），只有**不可用**时才把 `selectedDefault` 回落到
`standard`，并在 profile 里留一个 `.dsh-deep-ptc-stack-guard.json` 作为说明。
重装时如果那个指针仍是回落值，就恢复它；用户中途做过的选择永远不会被覆盖。

正常退出时三者都在，它一个字节都不改。

## 本地开发与验证

```bash
npm install                # 依赖：js-yaml；dev：react / react-test-renderer / schemastery

npm run link:host          # 把已安装宿主的 @deepseek-ai/* 链进本仓库 node_modules
npm test                   # 488 项（487 通过、1 跳过）
npm run check              # 派生自检 + 源码形状
npm run audit:conflicts    # 与已装插件的冲突清单
npm run prepublish:check   # 打包前的 files / exports / 私有路径检查
```

**为什么要 `link:host`**：测试直接 import 宿主的 `@deepseek-ai/*` 包，而插件本身
是通过宿主的模块图解析它们（见 `lib/upstream.mjs`），所以仓库里必须先有链接。
这些链接不能提交，宿主升级后旧链接会全部悬空，测试在跑任何用例之前就以
`ERR_MODULE_NOT_FOUND` 失败——看起来像几十个测试坏了，其实是环境坏了一个。
脚本自动探测安装（`DSH_HOST_ROOT` → 参数 → `~/Applications/DSH Desktop/current` →
各 `*-official` → `/opt/dsh`），按 mtime 取最新，清理断链后重建，幂等。

真实宿主校验（需要宿主自己的 `node_modules`）：

```bash
export PTC_RUNTIME_MODULES="/path/to/resources/app/dsh/node_modules"
node scripts/check-parity.mjs                # 与官方 PTC 逐个工具对齐
node scripts/check-parity.mjs own-row-fails  # 坏行 -> 安全模式回落
node scripts/check-parity.mjs runtime-update # 宿主声明变化 -> 跟随
node scripts/check-preset.cjs                # 每条派生行在真实运行时里可解析
node scripts/check-preset-identity.mjs       # 身份层端到端（两个第三方插件）
npm run check:upstream -- /path/to/ptc.patch.yml  # 内置快照与指定声明比对
```

`NODE_ENV=development` 是必需的：两个 UI 测试用 `react-test-renderer` 的 `act()`，
生产版 React 会抛 `act(...) is not supported in production builds`。

`check-preset.cjs` 的行解析用 `liveCompact: false`：`dsh-live-compact` 是 profile 依赖，
不在宿主的 `node_modules` 里，经宿主模块图解析必然失败；换名本身在同一脚本里单独断言。

> 本机注意：若 `ptc.patch.yml` 被第三方补丁（如 dsh-purge）改过，
> `check:upstream` 会如实报告差异——那是环境差异，不是本包漂移；
> 用官方原件比对，或接受该断言失败。

## 目录结构

| 文件 | 作用 |
|---|---|
| `cordis.patch.yml` | 只有两行：设置行与卸载守卫行，都在 profile 根 |
| `lib/index.mjs` | 读设置与官方声明，派生并注册预设；上游变化在设置变更与会话启动前确认 |
| `lib/model.mjs` | `deriveDeepPtc()` —— 四处融合扩展都在这里 |
| `lib/persona.mjs` | 融合人格的**唯一来源**，C1–C5 冲突逐条改写 |
| `lib/stack-loop.mjs` | 轮次收尾守卫，已适配 PTC 的内层派发事件 |
| `lib/preset-compat.mjs` | 会话级预设身份：外部插件按 id 设闸时，回答它认识的那个 |
| `lib/freshness.mjs` | 会话创建/恢复前确认一次上游声明，不做轮询 |
| `lib/preset-health.mjs` | 把宿主诊断拆成「失败」与「还在等服务」，只有前者进安全模式 |
| `lib/session-activity.mjs` | 输出文件与 SSH 连接的会话投影，含 `run_code` 内写入的文件 |
| `lib/skill-context.mjs` + `lib/skill-card.mjs` | 技能上下文卡片：逐技能开关，关闭的技能下一轮前离开上下文 |
| `lib/tool-state.mjs` | 工具状态与其重置命令注册在插件根，空闲会话也能读 |
| `lib/mapped-shell.mjs` | WSL/Zsh/Bash 执行器；宿主执行器接口探测统一在这里 |
| `lib/ssh.mjs` | 从 `~/.ssh/config` 读主机名、地址、用户、端口；**从不读密钥** |
| `lib/uninstall-guard/index.mjs` + `lib/guard-lifecycle.mjs` | 收集悬空的预设指针（守卫单独放子目录，保证客户端包只有一个来源） |
| `locale/{zh,en}.json` | 插件页标题与摘要的双语 |
| `scripts/link-host.mjs` | 探测已安装宿主并重建测试所需链接（2.6.6 新增） |
| `skills/` | 29 个 st-*，逐字 |

## 已知限制

- **压缩换行依赖 `dsh-live-compact`。** 机器上没有它时把 `liveCompact` 设置关掉
  （默认 `true`）：那行按模块名点名 `dsh-live-compact`，包缺失时宿主会把**整个预设**
  判为 `broken: never started`，而不是只丢一条告警。
- **没有对 `dsh-live-compact` 的探测。** 它是 profile 依赖、不在本包的模块图里，
  从这里 import 就是 `ERR_MODULE_NOT_FOUND`；它的 peer 也依赖宿主的 `routeLinked`
  peer 拦截，原生 Node 解析同样失败。所以做无条件改名，交给宿主自己的路由去解析。
- **压缩组没有额外 `isolate`。** 官方 PTC 的 `compaction` 组已带
  `isolate: { compaction: true, toolResultPruner: true }`，预设内那行与服务组那行
  按构造就属于两个 realm。
- **技能目录描述上限写死在代码里。** 目前由 `model.mjs` 的派生扩展设置，没有配置入口。
- **上游领先 4 个版本。** 2.6.6–2.6.9 与 dsh-stack 0.3.4 的能力尚未并入，见「上游差距」。

## 维护者与许可

- 维护者：[@byqianye](https://github.com/byqianye)
- 上游作者保留各自部分的版权：@lishize20040802-rgb、@58fly、@AICodeKing
- 许可：MIT，见 [LICENSE](LICENSE)；上游归属与逐文件改动见 [NOTICE.md](NOTICE.md)
- 贡献前先看 [CONTRIBUTING.md](CONTRIBUTING.md)：问题该报给上游还是本仓库，那里有判定

英文版：[README.en.md](README.en.md)
