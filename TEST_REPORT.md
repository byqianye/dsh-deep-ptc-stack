# 实测汇总

日期：2026-11-18。宿主 DSH 0.2.2-rc.3，Node v26.13.1，Linux（Arch/CachyOS 系，niri 桌面）。

## 中文

本包把 `dsh-deep-ptc-mode` **2.0.0** 与 `dsh-stack` 0.3.3 融合成一个预设
（id `deep-ptc-stack`，显示名「深度PTC模式 (Stack)」）。骨架取自前者的运行时
派生引擎，后者的 29 个 st-* 技能与轮次收尾守卫作为普通 plugin 行并入。

1.3.0 的同步方式是**整包 rebase 到 2.0.0 后重新应用融合差异**：上游新增 12 个模块
（对话卡片、项目卡片、工具覆盖、进度提示等），逐文件移植必漏。

| 检查 | 汇总结果 |
| --- | --- |
| 自动化回归 | **141 项全通过**（`npm test`，需 `NODE_ENV=development`） |
| 派生自检 | 通过：24 条官方顶层行 → 26 行；9 种环境组合；persona 2292 词 |
| 冲突审计 | 本机 22 个 bundle **无阻塞冲突**：preset id / 根层 row id / 技能名三类均无撞车 |
| 身份兼容层 | 11 项单元 + 端到端实测：门控插件拿 `ptc` 且自己的模式表命中，不看 id 的插件仍拿 `deep-ptc-stack` |
| 真实宿主对齐 | `check-parity`：36 个官方工具逐一对齐，SDK 全含，仅人格两段 prompt 不同；四个场景（safe mode / 声明变更 / 第三方工具按需 / 坏插件）全过 |
| 派生行解析 | `check-preset.cjs`：派生预设的每一行都能在真实宿主模块图里解析 |
| 入口加载 | 从 profile 上下文 import 包入口成功；16 个设置键齐全（含 `liveCompact`、`sshClient`/`sshHosts`） |
| 内置快照 | 按 rc.3 重新生成（官方 PTC 24 行）；`compatibility.json` 的 `verifiedUpstream` 与夹具哈希同步 |

### 相对 rc.1 的上游变化（本包自动继承）

- 官方 PTC 新增 `tool-office` 行，`tool-subagent-control` 增加 `interrupt: false`。
- 基座新增 `dsh-agent-team` / `dsh-tool-agent-team`，账号包从
  `dsh-deepseek-account-platform` 改名 `dsh-deepseek-account`。

## 关键改动（相对两个上游）

### 一、`st-loop.mjs` 的事件源适配（最重要）

原版 `analyzeTurn` 只读 `tool/call` + `tool/result`。PTC 预设下模型只调
`run_code`，内层派发产生的是 `tool/ptc-dispatch-start` / `tool/ptc-dispatch`
（`dsh-tool-executor-ptc/lib/index.js:533,557`）。**不适配则两条守卫规则全部
静默失效**——看起来装了，实际不工作。

三处处理：

1. **`subCallId` 不会撞键**：生成式 `brandString(\`${exec.callId}:ptc:${n}\`)`
   （同文件 `:500`），内层是 `<outer>:ptc:1:ptc:1`，前缀天然区分，任意深度唯一。
2. **`failStreak` 只数根层**：`depth = parentCallId === rootCallId ? 1 : 2`。
   否则外层 `run_code` 失败 + 内层 `bash` 失败被算成 2，提前触发 unstick。
   同理，内层的成功 `bash` 不能当作外层 `edit` 的证据。
3. **按 `event.seq` 排序**：dispatch 事件是异步 append 的（`logWork` 那套
   `Promise.allSettled`），数组顺序 ≠ 执行顺序。

另外 `targetsOf` 同时接受 JSON 字符串（`tool/call`）与已解析对象
（`tool/ptc-dispatch`），且优先读 dispatch 自带的 `arguments`。

9 项单测锁住以上每一条，含「两层嵌套失败只算一次」与「内层成功不证明外层改动」。

### 二、压缩换行到 `dsh-live-compact`

`dsh-live-compact` 的 `gate.js` 用 `PRESET_IDS` 硬编码白名单判定接管，白名单只含
8 个官方 id，无扩展入口。融合预设不在表里 → 长会话**静默退回原版压缩**。
所以在派生产物里直接把 `compaction-basic` 换成 `dsh-live-compact`，绕开 gate 判定。

- **不双注册**：`isolate` 在 Cordis 里按 Symbol 分 realm
  （`cordis/lib/index.js:45,597,1397`），官方 `compaction` 组本就带
  `isolate.compaction`（`ptc.patch.yml:72-74`），预设内行落预设 realm，
  根层 `compaction-spine` 落 root realm，互不可见。**不需要额外加 isolate**。
- **不做探测**：`dsh-live-compact` 只有 peerDeps，是 profile 的依赖、不在本包
  模块图里；包内 import 得 `ERR_MODULE_NOT_FOUND`，Node 原生 peer 解析同样失败
  （靠宿主 `routeLinked` 的 peer interception，`dsh-app-boot/lib/index.js:2133-2140`）。
  所以无条件换名，让宿主路由去解析；`shell.js` 是薄入口 + 可见降级设计，
  失败会打「spine: 本会话未接管」告警而非静默。

### 三、人格合并（C1–C5 显式改写）

`persona.prefix` 是覆盖语义，两包各有一份，不能叠加。冲突项必须改写，
不能只做去重排序：

| # | 冲突 | 裁决 |
|---|---|---|
| C1 | 「5 分钟内不写计划消息」vs「超过两步写编号计划」 | 按 PTC 分档决定**要不要发计划消息**；todo 始终用 |
| C2 | 「run_code 编排」vs「直接调 read/edit/bash」 | PTC 下走 run_code；内层调用受同一套规则约束，守卫也认内层工具名 |
| C3 | 「意图不清先问」vs「先复述、可逆直接干」 | 可逆直接做；只有用户拥有的信息才问，可查的事实自己查 |
| C4 | 「无限预算」vs「上下文要省」 | 两边一致，合并（无限预算 ≠ 无限啰嗦） |
| C5 | todo 与计划消息 | 明确拆开：track 与 announce 是两件事 |

### 四、四处派生扩展

`deriveDeepPtc` 在官方组合上做四件事，**每件都只改已有行，不新增**：

1. 技能根 → 追加到官方 `skill-filesystem.customSkillDirs`（rank 300，叠加语义；
   官方行缺失时**只 warn 不 push**，push 会带默认 `includeDefaultRoots: true`
   与宿主默认 `bundledSkillDir`，凭空多挂一个部署默认根）
2. `tool-skill.catalogDescriptionMaxLength = 400`（st-* 的「Use when …」在描述
   尾部，最长 349 字符，更紧会截掉路由信号）
3. 追加 `stack-loop` 行（与 reachability guard 并存，钩子不同、时机不同）
4. `compaction-basic` → `dsh-live-compact`

## 与已装插件的冲突排查

`node scripts/audit-conflicts.mjs` 把这件事做成可复核清单。本机 22 个 bundle
实测**无阻塞冲突**：

| 相邻插件 | 关系 | 结论 |
|---|---|---|
| `dsh-live-compact` | 根层 disabled 了 `compaction-basic` 并 insert `compaction-spine` | 不双注册（realm 隔离），见上 |
| `@deepseek-harness-tui/dsh-tui` | 根层 disabled 了 `compaction-basic` / `skill-filesystem` / `tool-skill` | 只影响根层；预设内是独立 `EntryTree` / `PresetTree`（`dsh-agent-preset-registry/lib/index.js:219-237,513`） |
| `@tt-a1i/archify-dsh` | 自带一个 `skill-filesystem` 实例（`includeDefaultRoots: false`） | 服务多实例各自 provider；技能名不重叠 |
| `dsh-stack` | 旧包，preset id `dsh-stack` | 可共存（id 不同） |
| `dsh-deep-ptc-mode` | 旧包，preset id `deep-ptc` | 同上 |
| `dsh-purge-community` | 注册 `unrestricted` 预设 | id 不同 |

**preset id 全集**：标准 `standard` / `ptc` / `minimal` / `cordis`，
第三方 `dsh-stack`、`unrestricted`，本包 `deep-ptc-stack`。

## 技能策略（未改变）

- 29 个 st-* 正文**不预加载**，只注入一行摘要（约 1.7k token 固定前缀），
  模型按需 `skill({ name })` 加载**一个**。
- 路由走 `st-skill-router` → 唯一目标 `modules/<domain>/GUIDE.md`，一次只读一个；
  新增/合并走 `st-skill-governance`。
- **跨层同名技能 nearest layer wins**（`dsh-skill/lib/index.js:113-117`），
  预设层会盖掉用户层。本包 29 个技能名与 `~/.dsh/skills/` 下的
  `st-skill-router`、`st-skill-governance` **不重叠**。

## 未完成

- **没有真实对话端到端**。headless profile 无 API key
  （`MISSING_CREDENTIAL: llm-deepseek`），desktop profile 被 Electron 独占
  （`dsh --profile desktop` 报 `managed exclusively by the Electron application`）
  且正是当前会话所在实例、无法自行重启。
  已用替代手段验证：`--dump-config` 确认两行进入组合树并被重写成 file URL；
  从 profile 上下文真实 import 包入口与全部子路径；派生结果通过
  `entryListProblem` / exports / 可序列化三项检查。
  **待重启后在真实会话里确认**：改文件不跑验证就收尾应看到 `st-stack checkpoint — …`。
- **未发布 npm**。本机 `npm whoami` 报 ENEEDAUTH，需先 `npm login`。
  未发布意味着插件页暂时拿不到更新提示（`updateRefusal` 要求 registry 源）。
