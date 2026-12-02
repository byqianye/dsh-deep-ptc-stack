# CHANGELOG

## 2.6.9 — 2026-12-02

**同步上游：骨架 deep-ptc-mode 2.6.5 → 2.6.9，技能 dsh-stack 0.3.3 → 0.3.4。**
四处融合扩展全部重新落地，本地定制与两处真实修复逐项保留。

### 新增（并入上游）

- **深度创造模式改为按会话独立**：开关从 profile 配置搬到会话投影，只改当前会话、
  立即生效、不重建预设树；两个会话可一开一关，子代理会话不显示开关。工具仍随预设常驻，
  未开启的会话在模型可见目录里看不到 `cordis_*`，直接调用由工具守卫拒绝
  （`lib/creative-state.mjs`、`lib/creative-tool.mjs`）。
- **项目卡作用范围跨工作区**：侧栏可勾选父/同级/子/更上层文件夹的卡片以只读进入上下文，
  作用域按折线树显示（`lib/project-access.mjs`）。
- **先建卡再动手**：任务卡提示要求在第一次调用其他工具之前先 `task_brief`，
  一句话的小任务也算任务（`lib/brief-work.mjs`）。
- **等待回答提示点**：镜像提问让会话列表显示「等待回答」而非运行中转圈。
- **运行时状态审计**：任务卡、深睡、会话卡、技能卡、工具状态、创造模式均有会话投影。

### 修复（并入上游）

- 任务卡投影注册改为最多 4 次递增重试，一次瞬时失败不再让整个进程永久失去任务卡。
- 完成归档遇到同工作区并发写冲突时重读再追加一次，任务仍能关闭。
- 卡片弹出进程连续失败 3 次后进入冷却再重试。
- `st-help` 的技能描述恢复为来源原文（上游 dsh-stack 0.3.4 修正）。

### 变更

- `lib/` 整体换成上游 2.6.9 并重新改名 `dsh-deep-ptc-mode` → `dsh-deep-ptc-stack`；
  内部命名空间前缀 `deep-ptc:` 保持不变，与本地既有约定一致。
- `skills/` 整体换成 dsh-stack 0.3.4；其余 28 个技能正文逐字不变。
- `scripts/` 换成上游 2.6.9，并保留本包自建的 `link-host` / `audit-conflicts` /
  `prepublish-check` / `check-preset-identity`。
- `test/` 换成上游 2.6.9 的用例，并保留本包的 `fusion.test.mjs`；
  因融合而必须改的断言（预设显示名、compaction 行、skipped 计数、rc.5 快照对齐）逐条注明理由。
- `lib/preset.json` 与 `lib/base-snapshot.json` 用 pinned fixture（rc.5）重新生成。

### 保留（覆盖上游时逐项确认仍在）

- `PRESET_META`：id `deep-ptc-stack`、显示名「深度PTC模式 (Stack)」、`order: 7`。
- `lib/persona.mjs` 融合人格；四处融合扩展（技能根、目录描述上限、轮次收尾守卫、压缩换行）。
- `lib/stack-loop.mjs` 的 PTC 适配：内层派发事件、已解析对象参数、check 列表含 `zsh`。
- `lib/approval-jobs.mjs` 的 watcher 按 `ctx` 绑定修复（`WeakSet`）。
- 卸载守卫常量改为 `deep-ptc-stack`。

### 验证（本机实测）

- `npm run check` 通过：2.6.9 / rc.5 / 24 顶层行 / 10 种环境 / 2 个 peer 包。
- `npm test`：509 项，508 通过、1 跳过、0 失败。
- `node scripts/check-preset.cjs`（带 `PTC_RUNTIME_MODULES`）通过，含 compaction 换行断言。
- `node scripts/check-degrade.cjs`、`audit-conflicts.mjs`、`prepublish-check.mjs` 通过。
- `check-parity.mjs` / `check-preset-identity.mjs` 报 `tool-cordis: waiting for cordisInspect`，
  **上游 2.6.9 在 rc.5 上有同样表现**（已实测对照），不是本包漂移。
- `check-host.cjs` 是 Windows 专用冒烟脚本，Linux 上按设计拒绝运行。

## 2.6.6 — 2026-12-02

**维护性发布：无运行时行为变更。修复测试环境的宿主依赖链接，补齐元数据与文档。**
上游同步状态不变（骨架对齐 `dsh-deep-ptc-mode` 2.6.5，技能对齐 `dsh-stack` 0.3.3），
与上游最新版本之间的差距见 [NOTICE.md](NOTICE.md#版本差距266-发布时)。

### 修复

- **测试环境的宿主依赖链接会随宿主升级全部悬空。** 测试直接 import 宿主的
  `@deepseek-ai/*` 包，这些包靠手工建的软链指进本仓库 `node_modules`；链接固定指向
  某一个安装目录，宿主升级后 15 个链接全部断开，`node --test` 在跑任何用例之前就以
  `ERR_MODULE_NOT_FOUND: @deepseek-ai/schemastery` 失败，表现为 21 个测试文件「失败」
  而实际用例一条没跑。
  新增 `scripts/link-host.mjs` 与 `npm run link:host`：自动探测已安装宿主
  （`DSH_HOST_ROOT` → 显式参数 → `~/Applications/DSH Desktop/current` → 各 `*-official`
  安装 → `/opt/dsh`），按 mtime 取最新安装，清理断链与非本宿主链接后重建。幂等，
  只动 `node_modules/@deepseek-ai`，不进入版本控制，不影响运行时。

### 基准

- **`lib/base-snapshot.json` 的 `verifiedUpstream` 从 0.2.2-rc.1 对齐到 0.2.2-rc.5。**
  执行器快照（`dsh-bash-sandbox` + `timeoutMs: 60000`、`dsh-pwsh-sandbox`）已用 rc.5 的
  `@deepseek-ai/dsh-base/cordis.patch.yml` 重新解析核对，内容完全一致，因此只改基准
  版本号，不改快照内容。

### 元数据与文档

- **作者归属**：`package.json` 的 `author` 改为本仓库维护者 @byqianye；三位上游作者
  移入 `contributors` 并标注各自贡献范围。仓库地址、homepage、issues 均指向本仓库。
- **LICENSE**：改为标准 MIT 模板（多行 `Copyright (c)` 覆盖三方上游与本仓库），
  便于 GitHub 识别为 MIT 而非 `Other`。
- **NOTICE.md**：全面重写。上游参考表新增「本包采用版本 / 上游当前最新」两列，
  记录 `dsh-deep-ptc-mode` 2.6.5（最新 2.6.9）与 `dsh-stack` 0.3.3（最新 0.3.4）；
  新增版本差距表、维护者与「问题该报给谁」。
- **README**：中文为主 `README.md`，英文 `README.en.md`；上游参考放在首屏；
  验证口径按实测更新为 488 项（旧文写 141 项，早已过时）。原 `README.zh.md`
  内容并入中文 README 后删除，避免三份漂移。
- **locale**：`locale/zh.json` 的 `detail` 指向新的中文 README。

### 验证（全部实测，宿主 0.2.2-rc.5）

- `npm run link:host`：340 个包链接；连跑两次第二次 0 新建 / 340 已正确 / 0 替换
- `node --test`：488 项（487 通过、1 跳过、0 失败）
- `node scripts/check.mjs`：通过
- `check-parity`：36 个共享工具同名同参数（除提问卡替换的 `ask_user_question`）
- `check-preset.cjs`：派生行全部在安装的运行时里可解析
- `check-preset-identity.mjs`：6 项全过
- `prepublish-check`：通过（1 条提醒：`package-lock.json` 已被 `.gitignore` 忽略）

## 2.6.5 — 2026-12-01

**上游同步：`dsh-deep-ptc-mode` 2.3.0 → 2.6.5；宿主基准保持 0.2.2-rc.5**

整包 rebase 到 2.6.5，再重新落地四处融合扩展。上游这一段跨 34 个提交、120 个文件
（+13470/−1323），新增 32 个模块：深睡模式（`deep-sleep*`、`sleep-virtual-quota`）、
skill 管理（`skill-manager` / `skill-catalog*` / `skill-store` / `skill-routes` /
`skill-render` / `plugin-skills`）、提示音（`sound-store` / `sound-routes`）、
移动端镜像与视图（`mobile-mirror` / `mobile-view`）、项目工作区隔离
（`project-workspace`）、直接对子代理说话（`subagent-direct` / `subagent-interaction`）、
提醒（`notify` / `attention`）、卡片等待与批量（`card-wait` / `card-batch`）、
评审版本（`review-versions`）与虚拟收件箱（`virtual-inbox` / `virtual-home` / `virtual-ui`）。

### 随 rebase 获得的上游能力

- **深睡模式**：无人值守跑长任务时，把提问批量攒起来一次问完，避免每步都停下等人。
- **skill 管理页**：逐项「模型可见」开关；官方 `tool-skill` 行保留但置 disabled，
  由 `skill-manager` 接管目录与加载器，隐藏列表因此对目录和 `skill` 工具同时生效。
- **提示音与通知**：卡片等待、任务结束各有提示音，可调音量、上传自己的音频并选段。
- **项目卡片按工作区隔离**：不再从会话目录逐级向上找 `PROJECT-CARDS.md`，
  嵌套工作区不会读到父工作区的卡片。
- **设置页三段切换**：基础设置 / skill 管理 / 卡片功能管理。

### 四处融合扩展在 2.6.5 上重新落地

仍然**只改官方已有行，不新增复制行**：

1. **技能根** — `skill-filesystem.customSkillDirs` 追加本包 `skills/`。2.6.x 起官方
   `tool-skill` 行被 `skill-manager` 接管并 disable，但技能本身仍由 `skill-filesystem`
   提供 `ctx.skills`，st-* 技能根挂在这一行上才对 skill-manager 生效。
2. **目录描述上限** — `tool-skill.catalogDescriptionMaxLength = 400`（该行此时已 disabled，
   配置仍保留以便关闭 skill-manager 时生效）。
3. **轮次收尾守卫** — 追加 `stack-loop` 行（与 reachability guard 并存，时机不同）。
4. **压缩换行** — `compaction-basic` → `dsh-live-compact`，受设置 `liveCompact`（默认开）控制。

### 本次 rebase 修的问题

- **预设身份**：`PRESET_META` 保持融合包定制（id `deep-ptc-stack`、名 `深度PTC模式 (Stack)`、
  order 7），整包覆盖后曾被上游的 `deep-ptc` 替换。
- **快照基准**：铺上游代码时 `lib/preset.json` 与 `compatibility.json` 一度降回 rc.1，
  已恢复 rc.5（24 行），与宿主实际声明一致。
- **测试基准随 `compatibility.json` 走**：`upstream.test` 的 `current()` 改为读
  `verifiedUpstream`，不再硬编码 rc.1。
- **parity 隔离环境**：`dsh-live-compact` 是 profile 依赖，隔离环境里换名会让整行加载失败
  并触发 safe mode；parity 与 check-preset 因此按 `liveCompact: false` 跑行解析，
  换名本身单独断言。`skill` 工具由 skill-manager 重写，参数差异列为设计内差异。
- **包名统一**：`dsh-deep-ptc-mode/*` → `dsh-deep-ptc-stack/*`，含 lib / scripts / test /
  locale / client slot 与 storage 键；`preset-compat` 的兼容列表同时保留上游 id。

### 验证（全部实测，宿主 0.2.2-rc.5）

- `node --test`：478 项（477 通过、1 跳过）
- `npm run check`：24 官方行、10 组环境、人格 1924 词
- `check-parity`：36 个共享工具同名同参数（除提问卡替换的 `ask_user_question`）
- `check-preset.cjs`：派生行全部在安装的运行时里可解析
- `check-preset-identity.mjs` / `audit-conflicts` / `prepublish-check`：全过

## 1.4.0 — 2026-11-21

**上游同步：`dsh-deep-ptc-mode` 2.0.0 → 2.3.0；宿主基准 0.2.2-rc.3 → 0.2.2-rc.5**

整包 rebase 到 2.3.0，再重新落地四处融合扩展。上游这一段新增 28 个文件：
任务卡（`task-brief` / `brief-tool` / `brief-context`）、提问卡（`card-questions` /
`question-tool` / `card-state` / `model-view`）、虚拟 DSH（`virtual-dsh` /
`virtual-dsh-tool` / `virtual-client` / `preview`）、审批任务（`approval-jobs`）、
项目卡润色（`project-polish`）与 10 个内置 Skill（`bundled-skills`）。

### 随 rebase 获得的上游能力

- **任务卡「本次任务」**：模型把用户消息整理成目标、约束、验收、背景与待确认条目，
  复述条带经过核对的原话引文；确认后原话在上下文里换成替身，原事件仍可在聊天中读回。
- **提问卡结构化送达**：`ask_user` 的回答与按钮选择由服务端以结构化格式送模型
  （卡片 id、问题 id、选项值与用户看到的文字），旧客户端回退文字回复。
- **深度创造模式 + 虚拟 DSH**：一键启动与当前宿主版本、插件、Skill、设置一致的全新 DSH，
  不含会话/工作区/记忆；`virtual_dsh` 工具可启动、重启、停止、看日志、增删插件、
  读写 `cordis.patch.yml`，并在其中对话读回每轮回复与工具调用。
- **内置 Skill 增至 10 个**：新增 `windows-wsl` / `dsh-plugin-dev` / `virtual-dsh-testing` /
  `tool-evaluation`，`dsh-operations` 补充卡片等待、审批、失效工具与常见误用。

### 四处融合扩展在 2.3.0 上重新落地（`lib/model.mjs`）

仍然**只改官方已有行，不新增复制行**：

1. **技能根** — `skill-filesystem.customSkillDirs` 追加本包 `skills/`（与上游 10 个内置
   Skill 两套并存：上游走 `bundled-skills` 行，本包 29 个 st-* 走自定义技能根）。
2. **目录描述上限** — `tool-skill.catalogDescriptionMaxLength = 400`。
3. **轮次收尾守卫** — 追加 `stack-loop` 行（与 reachability guard 并存，时机不同）。
4. **压缩换行** — `compaction-basic` → `dsh-live-compact`，受设置 `liveCompact`（默认开）控制。

### 本次 rebase 修的三个真问题

- **预设身份被覆盖**：`PRESET_META` 是融合包定制（id `deep-ptc-stack`、名
  `深度PTC模式 (Stack)`、order 7），整包覆盖后被上游的 `deep-ptc` 替换，导致 9 个测试
  失败且预设与 `cordis.patch.yml` 注册的 `presetId` 不一致。已恢复并加注释说明不可复用上游 id。
- **源预设 id 比较残留**：上游有 4 处拿 `'deep-ptc'` 做判定（safe-mode 探针、tool-state 面板、
  设置卡及其 locale 命名空间），在本包里永远匹配不上 → 静默失效。全量改为本包 id，
  涉及 `index.mjs` / `client.js` / `freshness.mjs` / `preset-compat.mjs` / `session-preset.mjs` /
  `skill-card.mjs` / `project-guide.mjs` / `project-polish.mjs` 与 `lib/preset.json`。
- **`preset-compat` 的 `ctx.get` 回退丢失**：只暴露 `get()` 的上下文会「装上了但什么都没做」。
  已恢复（1.3.0 记过的本地修正，整包覆盖时丢了）。

### 验证（全部实测）

- `NODE_ENV=development node --test`：**141/141 通过**。
- `scripts/check.mjs`：24 条官方顶层行、9 组环境、persona 1924 词、版本 1.4.0。
- `check-parity.mjs`：真实宿主 36 个官方工具逐一对齐，SDK 35 个全在；差异只有
  `ask_user_question`（2.1.0 起由提问卡取代，官方行置 disabled，按设计缺席）。
- `check-preset-identity.mjs`：6 项全过；`check-preset.cjs`：派生行全部可解析。
- `audit-conflicts.mjs`：desktop / headless 两个 profile 均无阻塞冲突。
- `prepublish-check.mjs`：可以发布；`check-degrade.cjs`：3 项降级全过；
  `check-compatibility.cjs`：PTC SDK 与 DSH 管线全过。
- **真实宿主 roster（rc.5）**：`deep-ptc-stack: broken=(无)`，七个预设全部正常。
- `check-host.cjs` 未跑：该脚本是 Windows WSL/PowerShell 专用烟测，在 Linux 上按设计拒绝执行。

### 已知限制（未变）

- `dsh-live-compact` 不在本包模块图里；没装它的机器请把 `liveCompact` 关掉，
  否则整行解析失败会把预设拖成 `broken`。
- 上游 2.3.0 的虚拟 DSH 需要宿主具备创造模式与 profile 写权限；本包只做接线，不代管其生命周期。

## 1.3.0 — 2026-11-18

**上游同步：`dsh-deep-ptc-mode` 1.9.3 → 2.0.0（跨 7 个版本）**

整包 rebase 到 2.0.0，再重新落地四处融合扩展。上游这一段新增 12 个模块：
对话卡片（`cards` / `card-blocks` / `card-runner` / `card-skill` / `cards-context`）、
项目卡片（`project-cards` / `project-context` / `project-guide` / `project-store` / `project-tool`）、
工具覆盖（`tool-overrides`）与进度提示（`progress`）。

### 随 rebase 获得的上游能力

- 对话卡片升级为可组合接口：页头 + 最多 6 块 + 脚注 + 最多 4 个按钮；
  按钮可执行真实动作（删除定时任务、运行命令）或把选择回传模型。
- 项目卡片：工作区 `PROJECT-CARDS.md` 保存用户设定 R、已实现功能 F、用户要求 Q；
  设置页支持编辑、润色、审批、历史与回滚。
- `toolOverrides`：在当前预设停用指定工具行、屏蔽继承的同名工具并声明替代项。
- 安全模式只保留「执行环境行之外的故障」时才回落官方 shell；执行环境仍在时保留所选 shell。
- 侧边面板区块可拖动排序；跟随 DSH 语言切换；卡片特效开关移入设置页。

### 四处融合扩展在 2.0.0 上重新落地（`lib/model.mjs`）

仍然**只改官方已有行，不新增复制行**：

1. **技能根** — `skill-filesystem.customSkillDirs` 追加本包 `skills/`。
2. **目录描述上限** — `tool-skill.catalogDescriptionMaxLength = 400`。
3. **轮次收尾守卫** — 追加 `stack-loop` 行（与 reachability guard 并存）。
4. **压缩换行** — `compaction-basic` → `dsh-live-compact`，受设置 `liveCompact`（默认开）控制。

### 本地修正保留

- `preset-compat` 的 `ctx.get('agentPresets')` 回退：只暴露 `get()` 的上下文不再「装上了但什么都没做」。
- `index.mjs` 的 `stackSkillsDir()` 与 `liveCompact` 设置。
- 卸载守卫 `lib/uninstall-guard/` + `lib/guard-lifecycle.mjs` 原样保留。

### 验证（全部实测）

- `NODE_ENV=development node --test`：141/141 通过。
- `scripts/check.mjs`：24 条官方顶层行、9 组环境、人格 2292 词。
- `check-parity.mjs`：真实宿主 36 个官方工具逐一对齐；safe mode、声明变更、第三方工具按需、坏插件四个场景全过。
- `check-preset.cjs`：派生行在真实宿主模块图全部可解析。
- `check-preset-identity.mjs`：6 项全过。
- `audit-conflicts.mjs`：与已装 bundle 无阻塞冲突。
- `prepublish-check.mjs`：可以发布。
- 内置快照按宿主 rc.3 重新生成；`compatibility.json` 的 `verifiedUpstream` 与夹具哈希同步。

### 已知限制（未变）

- `dsh-live-compact` 不在本包模块图里；没装它的机器请把 `liveCompact` 关掉，否则整行解析失败会把预设拖成 `broken`。

## 1.2.0 — 2026-11-13

**上游同步：`dsh-deep-ptc-mode` 1.8.2 → 1.9.3（跨 9 个版本）**

这次不是逐文件打补丁，而是**把整包 rebase 到 1.9.3，再重新应用全部融合差异**。
原因：上游在这一段里新增了 10 个模块、把浏览器客户端从 205 行改写成 1660 行，
逐处手工移植必然会漏。

结构变化：

- `lib/` 换成 1.9.3 的 37 个模块，新增 `freshness.mjs`、`mapped-shell.mjs`、
  `preset-health.mjs`、`session-activity.mjs`、`session-preset.mjs`、`skill-card.mjs`、
  `skill-context.mjs`、`ssh.mjs`、`tool-state.mjs`，以及新增 `locale/{zh,en}.json`。
- 融合自己的三个模块原样保留：`persona.mjs`（人格唯一来源）、`stack-loop.mjs`（轮次收尾守卫）、
  `guard-lifecycle.mjs`（卸载守卫生命周期）。
- `package.json` 的 `exports` 补 `./skill-context` 与 `./locale/*.json`，`files` 补 `locale`。

**四处融合扩展在 1.9.3 上重新落地（`lib/model.mjs`）**

全部仍然**只改官方已有的行，不新增复制行**：

1. **技能根** — `skill-filesystem` 的 `customSkillDirs` 追加本包 `skills/`（叠加，不替换默认根）。
2. **目录描述上限** — `tool-skill.catalogDescriptionMaxLength = 400`。
3. **轮次收尾守卫** — 追加 `stack-loop` 行。
4. **压缩换行** — `compaction-basic` → `dsh-live-compact`；受设置 `liveCompact`（默认开）控制。

**上游新增能力（1.9.x 带来，随 rebase 一并获得）**

- **对话侧边面板**：子代理行（状态点 + 名字 + 用时）、后台任务、输出文件（可点击按会话打开）、
  通用 SSH 连接记录；输入框下方胶囊打开，右侧栏由宿主停靠/浮动/全屏。
- **Skill 上下文卡片**：挂在对话末尾，逐项开关，关闭项在下一轮前从模型上下文移除，
  历史仍完整保留；同时识别直连 `skill` 与 `run_code` 内层加载。
- **输出文件与 SSH 投影**：`deepPtcActivity`，从 `tool/call`、`tool/ptc-dispatch` 与
  `deliverables/presented` 折叠，包含 `run_code` 内写入的文件。
- **工具状态移到插件根部**：`tool-state.mjs` 在根上注册投影与重置指令，闲置会话也能读状态；
  预设层复用，根不可用时才自行注册。
- **安全模式判定更准**（`preset-health.mjs`）：只有**真正启动失败**的行才进安全模式，
  「waiting for <services>」的行仍留在预设里等。
- **上游检测不再 5 秒轮询**（`freshness.mjs`）：改成设置变更时 + 每个深度PTC会话创建/恢复前
  各确认一次，最多等 5 秒。
- **Mapped shell 抽成独立模块**（`mapped-shell.mjs`）：`executable` 显式化，宿主执行器接口探测统一。
- **预设名与人设语言中立**：预设名改为 `深度PTC模式 (Stack)`、描述改为
  `深度PTC模式 (Stack) · <环境>`，客户端按 DSH 语言本地化。
- **人格同步 1.9.0 的新增条款**：遵循用户指令、工作纪律（不认识的词先问用户、不擅自换方案、
  多项请求逐项核对、不虚报验证结果）。
- `ask-user` 与 `sleep-lint` 的上游加固：问题服务形状不符时只告警一次；
  PowerShell `Start-Job`/`Start-ThreadJob` 脚本块不再被误判成前台等待。

**测试与校验**

- 141 项单测全绿（含上游 1.9.x 的新语义：Windows 原生 Bash 需显式 `bash.exe`、
  工具缺陷按 strikes 计数、host caller 必须落在 `@deepseek-ai/` 作用域下）。
- `scripts/check.mjs` 通过：24 个官方行、9 组环境、人格 2292 词。
- `scripts/check-parity.mjs`：真实宿主 35 个官方工具逐一对齐。
- `scripts/check-preset-identity.mjs`：门控插件拿到 `ptc`、普通插件拿到 `deep-ptc-stack`、
  宿主内部保持精确 id。
- `scripts/check-preset.cjs`：派生行在真实运行时全部可解析。
- `scripts/audit-conflicts.mjs`：与已装 22 个 bundle 无阻塞冲突。
- 内置快照按 **rc.2** 重新生成（官方 PTC 24 行，rc.1 是 23 行），
  `compatibility.json` 的 `verifiedUpstream` 与夹具哈希同步更新。

**已知限制（未变）**

- `dsh-live-compact` 不在本包模块图里，换行后由宿主路由解析；未安装它的机器请把
  `liveCompact` 关掉，否则整行解析失败会把预设拖成 `broken`。
- 内置快照的 persona 必须与 `lib/persona.mjs` 保持一致：`npm run sync:snapshot` 会从
  `personaFrom()` 重新写入。

**历史：输入框下方那颗常驻「重载所有工具状态」按钮**

1.1.0 时期它挂在 `conversation.composer.dock`（order 90），只要预设是 `deep-ptc-stack`
就无条件渲染。1.2.0 把工具状态整体并入对话侧边面板之后，这条 dock 已改由胶囊承担，
重置仍走 `/deep-ptc-reset-tools` 指令；这里保留原文以说明演进，不再代表当前实现。

## 1.1.0

**上游同步：dsh-deep-ptc-mode 1.7.4 → 1.8.2 的会话级 preset 身份兼容层**

- 新模块 `lib/preset-compat.mjs`，随插件启动安装在 live registry 的
  `composedPreset` 上。外部插件常把 agent preset id 当能力开关；本包注册的
  `deep-ptc-stack` 它们都不认识，于是会出现「插件装了却静默不动」。
  现在按调用方分两层回答：
  - **第一层（原生）**：调用方不限制预设名，或它自己声明了 `deep-ptc-stack` →
    拿原生 id；
  - **第二层（基座）**：调用方在代码里限制预设名、且没声明原生 id → 拿它自己
    白名单里真正接受的那个 id（默认 `ptc`，创造模式行用 `cordis`）。
- 宿主内部（子代理 header 继承、定时任务创建、注册表自身）始终拿精确
  `deep-ptc-stack`，继承与调度不受影响；官方工具永不被误判。
- 判定在返回前完成，不做运行时重试：`composedPreset()` 只返回一个字符串，
  宿主没有拒绝回调，所以按调用方包内容（有界、带缓存）一次决定。
- 新设置（均为 volatile，即改即生效）：`presetCompat`（默认开）、
  `presetFallback`（默认 `ptc`）、`presetSupport`（按包名覆盖
  `native` / `base`）。
- 相对上游 1.8.0 的三处适配：
  1. 原生 id 改成 `deep-ptc-stack`，不硬编码上游的 `deep-ptc`；
  2. 诊断日志从上游写死的 Windows 路径改成 `~/.dsh/tmp/deep-ptc-stack-preset-compat.log`
     （可用 `DSH_DEEP_PTC_COMPAT_LOG` 覆盖）——不落进包目录，不会被打进发布物；
  3. registry 除了 `ctx.agentPresets` 也认 `ctx.get('agentPresets')`，
     否则在只暴露 `get()` 的上下文里会「装上了但什么都没做」。
- 回归测试：`test/preset-compat.test.mjs` 11 项，覆盖两层判定、按包覆盖、
  kill switch、Cordis 服务代理帧跳过、宿主内部调用保持精确 id、幂等安装与
  dispose 还原、registry 两种取法、`composedPreset` 非函数时不乱动。

**修复：五处 preset id 还写着上游的 `deep-ptc`，对应功能一直是死的**

从上游搬代码时只改了包名与行名，preset id 留在了上游值。本包注册的是
`deep-ptc-stack`，于是这些比较永远不成立：

| 位置 | 症状 | 修法 |
|---|---|---|
| `lib/index.mjs` 的 `verify()` | `compositionInventory()` 找不到行 → `row` 为 `undefined` → **safe mode 兜底从未触发**：预设挂载失败时不会退到「官方组合 + 人格」，而是继续拿着坏预设 | 查 `deep-ptc-stack` |
| `lib/client.js` 工具状态卡 | `preset !== 'deep-ptc'` 恒真 → **卡片从不渲染**，隔离提示与「重载所有工具状态」按钮永远不出现 | 同上 |
| `lib/client.js` 设置卡 | locale 命名空间与 `plugins.item` 的 `id` 用了 `deep-ptc` → 插件页设置项的归属与文案键与包不一致 | 同上 |
| `scripts/check-preset.cjs` | 断言 `derived.preset.id === 'deep-ptc'`，跑就红（该脚本未被 npm scripts 调用，所以没被发现） | 同上 |
| `scripts/check-parity.mjs` | `inventoryOf('deep-ptc').broken` 抛 TypeError，**从来没跑通过** | 同上 |

回归测试：`test/fusion.test.mjs` 新增「every preset-id comparison in the shipped code
names THIS bundle」——扫 `lib/index.mjs`、`lib/client.js`、`scripts/check-preset.cjs`，
出现裸 `'deep-ptc'` 即红。

**新增：`liveCompact` 开关，没装 dsh-live-compact 的机器不再被判 broken**

- 压缩行按名字换成 `dsh-live-compact`。该包不在本包模块图里（故意的，见下），
  所以在**没有装它**的机器上这一行解析失败，整个预设被宿主判成 `broken: never started`。
- 新设置 `liveCompact`（默认 `true`，即保持本机现状）：关掉后压缩行保留官方
  `@deepseek-ai/dsh-compaction-basic`。
- 发现方式：`scripts/check-parity.mjs` 在临时 home 里跑真实宿主组合时撞出来的——
  这正是该脚本存在的意义，它修好之前一直被上面的 preset id 问题挡在前面。

**新增：`scripts/check-preset-identity.mjs`（真实宿主端到端验证身份兼容层）**

在临时 home 里 boot 真实宿主组合，挂两个第三方插件（一个按 preset id 门控、一个
不看 preset id），从**插件自己的包内**调用 `composedPreset()`，断言：

- 门控插件拿到 `ptc`，且它自己的模式查表命中（`{preset:"ptc",mode:"ptc"}`）；
- 不看 preset id 的插件仍拿到 `deep-ptc-stack`；
- 宿主内部调用（`dsh-subagent` / `dsh-tool-schedule` / registry）保持精确 id；
- kill switch（`presetCompat: false`）让所有调用方都拿到原生 id；
- 打补丁后的方法对宿主透明。

## 1.1.0 之后随 1.2.0 一并发布的修复

**修复：装进桌面端后整个应用起不来（client-modules 判同一包有两个来源）**

- 现象：`dsh: startup failed: 1 required plugin did not activate`，根因行是
  `client-modules: package dsh-deep-ptc-stack resolves from multiple active Loader sources:
  "dsh-deep-ptc-stack" from <profile>/, "<profile>/node_modules/dsh-deep-ptc-stack/lib/uninstall-guard.mjs" from <profile>/`。
- 原因：`@deepseek-ai/dsh-client-modules` 按 **Loader 行**解析最近的 package.json
  （`lib/index.js:815-862`），本包声明了 `dsh.client`（浏览器半边），而补丁里有两行
  指向包内（`dsh-deep-ptc-stack` 与 `./lib/uninstall-guard.mjs`）→ 同一客户端包出现两个
  来源，`reconcilePackage` 直接 throw（`:946-951`），modules 判定启动失败。
- 修法：守卫挪到 `lib/uninstall-guard/index.mjs`，并给它配一个**不带 `dsh.client`** 的
  `lib/uninstall-guard/package.json`。最近的 manifest 换人后，该行不再是客户端来源。
  补丁行、`exports["./uninstall-guard"]` 同步改路径。
- 回归测试：`test/fusion.test.mjs` 新增「the guard row resolves outside the client-declaring
  manifest (one client source)」——按宿主同一套「最近 package.json」规则断言，删掉子目录
  manifest 或把路径挪回 `lib/` 顶层都会红。

## 1.0.0

首个版本：把 `dsh-deep-ptc-mode` 与 `dsh-stack` 融合成一个包、一个预设。

**预设**

- 新 preset id `deep-ptc-stack`，显示名「深度PTC模式 (Stack)」，order 7。
- 骨架取自 deep-ptc 的运行时派生引擎：读已安装宿主的官方 `ptc.patch.yml`，
  逐行改写后注册。宿主升级 → 预设跟着变；读不到时回落 `lib/preset.json` 快照，
  再不行进 safe mode（官方组合 + 人格）。

**人格（C1–C5 显式改写）**

两份人格不能叠加（`prefix` 是覆盖语义），合并成 `lib/persona.mjs` 一份：

| # | 冲突 | 裁决 |
|---|---|---|
| C1 | 「5 分钟内不写计划消息」vs「超过两步写编号计划」 | 按 PTC 分档决定**要不要发计划消息**；todo 始终用 |
| C2 | 「run_code 编排」vs「直接调 read/edit/bash」 | PTC 下走 run_code；内层调用受同一套规则约束，守卫也认内层工具名 |
| C3 | 「意图不清先问」vs「先复述、可逆直接干」 | 可逆直接做；只有用户拥有的信息才问，可查的事实自己查 |
| C4 | 「无限预算」vs「上下文要省」 | 两边一致，合并成一段（无限预算 ≠ 无限啰嗦） |
| C5 | todo 与计划消息 | 明确拆开：track 与 announce 是两件事 |

**技能**

- 29 个 st-* 原样随包，挂到官方 `skill-filesystem` 行的 `customSkillDirs`
  （rank 300，叠加语义，不碰部署默认根）。
- 策略未变：只注入目录摘要，正文按需 `skill` 工具加载；路由走 `st-skill-router`。
- `tool-skill.catalogDescriptionMaxLength` 提到 400，避免截掉描述末尾的「Use when …」。

**守卫**

- 新增 `lib/stack-loop.mjs`（轮次收尾守卫），与 reachability guard 并存。
- **事件源适配**：原版只读 `tool/call` + `tool/result`，PTC 下模型只调 `run_code`，
  内层派发产生的是 `tool/ptc-dispatch-start` / `tool/ptc-dispatch`。不适配则两条
  规则全部静默失效。
- **嵌套处理**：`subCallId` 生成式是 `<parent>:ptc:<n>`，任意深度不撞键；
  但 `failStreak` 只数根层，否则外层失败 + 内层失败会被算成两次，提前触发 unstick。
- **排序**：dispatch 事件是异步 append 的，按 `event.seq` 排，不用数组下标。

**压缩**

- `compaction-basic` 无条件换成 `dsh-live-compact`。它的 gate 用 `PRESET_IDS`
  白名单判定接管，白名单无第三方预设 id，不改名则长会话静默退回原版压缩。
- 不双注册：预设内行落在预设自己的 realm（官方 `compaction` 组本就带 `isolate`）。
- 不做探测：`dsh-live-compact` 是 profile 的依赖，包内 import 与 Node 原生 peer
  解析都会失败，靠宿主 `routeLinked` 的 peer interception 路由。

**生命周期**

- 卸载守卫：包不在 / bundles 没有 / 行被 disabled 时把 `selectedDefault`
  回落到 `standard`，留备忘并在重装后自动恢复（用户另选过则不覆盖）。

**工具**

- `scripts/audit-conflicts.mjs`：preset id、根层 row id、技能名、关键行 disabled
  四类冲突的可复核清单。
- 126 项测试。跑测试需 `NODE_ENV=development`（UI 测试用 `act()`）。
