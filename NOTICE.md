# NOTICE — 上游来源、版权与改动

本仓库 `dsh-deep-ptc-stack`（预设显示名「深度PTC模式 (Stack)」）是把两个 MIT 项目
融合成的**独立包**，不是任一上游的 fork 分支。它注册自己的预设 id `deep-ptc-stack`，
与 `deep-ptc`、`dsh-stack` 可以同时安装。

## 上游参考

| 上游仓库 | 本包采用的版本 | 上游当前最新 | 版权 | 在本包里的角色 |
|---|---|---|---|---|
| [lishize20040802-rgb/dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) | **2.9.9** | 2.9.9 | Copyright (c) 2026 lishize20040802-rgb | **骨架**：`lib/` 的大部分——运行时派生引擎、执行环境、工具协作层、可达性守卫、对话卡片、项目卡片、侧边面板 |
| [58fly/dsh-stack](https://github.com/58fly/dsh-stack) | **0.4.0** | 0.4.0 | Copyright (c) 2026 sunjingzhi | `skills/` 的 29 个 st-* 技能正文、技能描述本地化、`lib/stack-loop.mjs`、`lib/guard-lifecycle.mjs`、卸载守卫 |
| [aicodeking/deepseek-stack](https://github.com/aicodeking/deepseek-stack) | 最初来源 | — | Copyright (c) 2026 AICodeKing | 上述 29 个技能正文的最初来源（经 dsh-stack 中转） |
| [Tranquillitatis-Lab/dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact) | **1.2.0** | 1.2.0 | Copyright (c) 2026 Merkyor；Penro Loop 部分 Copyright (c) 2026 Xiangjin Xie（Apache-2.0） | **`live-compact/`**：压缩引擎运行时，随包内置（融合扩展 ④） |
| [michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) | **1.0.1**（`plugins/pstack/skills/`） | 1.0.1 | Copyright (c) 2026 Lauren Tan；Copyright (c) 2026 Michael Denyer | **`pstack-skills/`**：69 个技能原样复制（融合扩展 ⑤） |

上述上游均为 MIT License；Live Compact 中改编自 Penro Loop 1.1.0 的部分按 Apache License 2.0 分发，见 `live-compact/LICENSE`、`live-compact/NOTICE`、`live-compact/LICENSE-PENRO`；pstack 的上游 MIT 文本见 `LICENSE-PSTACK`。本包自己的修改同样以 MIT 发布，完整文本见 [LICENSE](LICENSE)。

### 3.0.0 新增的两份内置源码的改动

- **`live-compact/`**：运行时文件逐字节复制自 dsh-live-compact 1.2.0；只改 `live-compact/gate.js` 两处（`OURS` 常量改为 `dsh-deep-ptc-stack/live-compact`；`packageLoadable()` 默认改为探测同目录 `shell.js`），并新增不含 `dsh.client` 的 `live-compact/package.json`。`client.js` 仅随源码保留，客户端设置页已重写到 `src/client/live-compact-settings.js`。
- **`pstack-skills/`**：逐字复制自 pstack-claude 的 `plugins/pstack/skills/`，一个字节未改；`LICENSE-PSTACK` 为其 MIT 原文。

## 版本状态（2.9.9 · 2026-12-21）

本包骨架与 29 个 `st-*` 技能目录分别对齐 dsh-deep-ptc-mode **2.9.9** 与 dsh-stack **0.4.0**，并已按 DSH **0.3.0-rc.4** 完成移植验证。
本轮 dsh-stack 0.4.0 增加了随宿主语言变化的技能描述。融合包适配了该运行时行为，保留英文 `SKILL.md` 正文不变，stack-loop、卸载守卫和技能正文继续按融合层规则维护。

| 上游版本 | 内容 | 本包状态 |
|---|---|---|
| deep-ptc-mode 2.7.0–2.7.4 | 结构重构按职责拆分模块、契约快照校验、历史版本引用读取 | 已并入 |
| deep-ptc-mode 2.7.5 | 提示词与卡片只在末尾追加、压缩时才重排，前缀缓存不再因改写失效 | 已并入 |
| deep-ptc-mode 2.7.6–2.7.9 | 已确认任务的撤销/替换确认卡、直接消息结算卡片、深睡门禁与目标吊销 | 已并入 |
| deep-ptc-mode 2.9.0–2.9.1 | RC 0.3.0 迁移、任务暂停/取消、Deep Group 团队交接与前端任务卡更新 | 已并入 |
| deep-ptc-mode 2.9.2–2.9.9 | Deep Group、任务卡修订、桌面通知与多题交互、卡片草稿结算修复 | 已并入 |
| deep-ptc-mode `tui/` | 独立的 `dsh-deep-ptc-tui` 终端包（2.9.9-tui），与本包同源不同壳 | 随仓库保留，主包不发布 |
| dsh-stack 0.4.0 | 29 个技能描述按宿主语言切换；此前的 asar 发现/校验脚本继续保留在上游 | 已适配 `skill-i18n` 并通过 12 项回归 |

同步方式见文末「上游跟进」。逐项改动与实测结果见 [CHANGELOG.md](CHANGELOG.md) 的 2.9.9 条目。

## 逐字未改的部分

- **`skills/` 的 29 个技能目录**：正文与 frontmatter 逐字保留，一个字节没动。
  技能名仍是 `st-*`（dsh-stack 做的改名，本包沿用，不再改一次——改了会与
  dsh-stack 的技能名冲突，破坏两个预设共存的可能）。
- **`lib/stack-loop.mjs` 的守卫语义**：两条规则（改完必须验证、同一修法连错两次就停）、
  `maxSteersPerTurn` 上限、`mutatedFiles` 的时间轴判定，全部照搬。
- **`lib/guard-lifecycle.mjs`**：整个文件从 dsh-stack 原样搬来，只改了常量
  （`PRESET_ID` / `PACKAGE_NAME` / `GUARD_MEMO`）。

## 有改动

| 位置 | 上游 | 本包 | 原因 |
|---|---|---|---|
| `lib/model.mjs` `PRESET_META` | `id: 'deep-ptc'`，名字取快照 | `id: 'deep-ptc-stack'`，`name: '深度PTC模式 (Stack)'`，`order: 7` | 融合后是第三个预设，复用任一 id 会让宿主按 `Duplicate agent preset` 拒绝 |
| `lib/persona.mjs` | 两包各有一份人格 | **新文件**，C1–C5 显式改写 | `persona.prefix` 是覆盖语义，两份不能叠加；语义冲突必须改写，不能只排序 |
| `lib/model.mjs` `deriveDeepPtc` | 只做环境/守卫/包装 | **加四处**：技能根、目录上限、收尾守卫（新增一行）、压缩换行 | 见 README「四处融合扩展」。前三处改已有行，收尾守卫是新增行；官方 `tool-skill` 行的 400 因该行被禁用而不生效，实际上限在 `lib/skill-catalog.mjs` |
| `lib/stack-loop.mjs` `analyzeTurn` | 只读 `tool/call` + `tool/result` | **加 `tool/ptc-dispatch[-start]` 分支**，按根层计数，按 `event.seq` 排序 | PTC 下模型只调 `run_code`，不适配则两条规则静默失效 |
| `lib/stack-loop.mjs` `targetsOf` | 只接受 JSON 字符串 | 同时接受已解析对象 | `tool/ptc-dispatch` 的 `arguments` 是对象，`tool/call` 是字符串 |
| `lib/stack-loop.mjs` 结果判定 | `exit code:\s*(?!0\])` 的 lookahead 可回退；结构化结果只按 `isError` 判断 | **退出码改为捕获组比对**；结构化结果按 `exitCode`/`kind`/`timedOut`/`aborted`/`stopped`/`signal` 判定，**缺状态视为未知而非通过**；`dispatch-start` 也保存 `arguments`，结算不带参数时回落 | 带空格的 `[exit code: 0]` 曾被判成失败；`promoted`、后台任务与非零退出曾被当作验证通过 |
| `lib/stack-loop.mjs` 失败归因 | 只数末尾连续失败就提示「同一修法」 | 追加 `repeatedIdea`：工具、命令与目标全同才说同一修法，否则只说连续失败 | 两个互不相关的失败曾被归到同一个修法上 |
| `cordis.patch.yml` | deep-ptc 只有 settings 行 | 加卸载守卫行 | deep-ptc 原本没有这个守卫，停用插件会让整个应用新建不了会话 |
| `lib/uninstall-guard/index.mjs` | `presetId: 'dsh-stack'` | `'deep-ptc-stack'` | 同上，常量不换会去收别人的指针。守卫单独放子目录，保证客户端包只有一个来源 |
| `scripts/audit-conflicts.mjs` | — | **新文件** | 把「不与已装插件冲突」变成可复核清单 |
| `scripts/link-host.mjs` | — | **新文件**（2.6.6） | 测试需要把宿主 `@deepseek-ai/*` 链进本仓库；手工链接在宿主升级后会全部悬空 |
| `lib/approval-jobs.mjs` `watch()` | `let watching = false` | **`WeakSet` 按 ctx 绑定** | 宿主重挂上下文后旧的 `on` 已失效，单靠布尔会让新上下文永远不再订阅 |
| `lib/creative-state.mjs` `lib/project-access.mjs` | — | 上游 2.6.9 新增，本包原样保留 | 会话级创造模式与项目卡作用范围 |
| `test/fusion.test.mjs` `test/stack-loop.test.mjs` `test/uninstall-guard.test.mjs` `test/skill-catalog-truncation.test.mjs` | — | **新文件** | 锁住上面每一条改动。`stack-loop` 共 24 项（新增 11 条结果判定与归因反例）；`skill-catalog-truncation` 覆盖 499/500/501 三档 |

## 为什么不做 GitHub fork

与 dsh-stack 的 `docs/decisions/01-独立仓库非 GitHub-fork.md` 同一理由：本包
注册的是**自己的预设 id**，与两边都不是「同一项目的后续版本」。做成 fork 会让
「向哪个上游提 PR」变得含糊，而这里的改动本来就不打算回到任一上游
（两边的设计目标不同，本包是二者的交集而非任一方的演进）。

## 上游跟进

覆盖式同步只有一句要求：**先列保留清单，再 `rsync`，最后逐项确认还在**。注释标记能
查到的部分靠 grep；查不到的（客户端包、审批 watcher、技能目录、卸载守卫）必须单独核对，
否则一次「看起来干净」的覆盖会静默丢掉这些改动。

### deep-ptc 侧（`lib/` 大部分）

`rsync` 覆盖回来后要逐项确认的完整清单：

| 项 | 位置 | 覆盖后的表现 | 确认方法 |
|---|---|---|---|
| 改名 | 全仓库 | 回到上游包名与新预设名 | `grep -rn 'dsh-deep-ptc-mode' lib scripts cordis.patch.yml`，只应剩来源说明 |
| 预设元数据 | `lib/model.mjs` `PRESET_META` | 预设 id、显示名、`order` 复位 | `npm run check` 的预设身份断言 |
| 融合人格 | `lib/persona.mjs` | C1–C5 改写丢失 | `node --test test/fusion.test.mjs` |
| 技能根与目录上限 | `lib/model.mjs` 第 470 行 `── ①② ──` 代码块 | 两处一并丢失 | `grep -n '── ①②' lib/model.mjs` |
| 压缩换行 | `lib/model.mjs` 第 500 行 `── ④ ──` 代码块 | 退回 `compaction-basic` | `grep -n '── ④' lib/model.mjs` |
| 收尾守卫行 | `lib/model.mjs` `options.stackLoop` 分支（新增行，无注释块） | 派生结果里不再追加 `stack-loop` | `grep -n 'stack-loop' lib/model.mjs` |
| 轮次守卫 | `lib/stack-loop.mjs` | 派发适配、结果判定、失败归因全丢 | `node --test test/stack-loop.test.mjs`（24 项） |
| 技能目录 | `lib/skill-catalog.mjs`、`lib/skill-manager.mjs`、`lib/skill-catalog-history.mjs` | 截断标识与 digest 盐丢失 | `node --test test/skill-catalog-truncation.test.mjs` |
| 审批 watcher | `lib/approval-jobs.mjs` | `WeakSet` 按 ctx 绑定退回布尔 | `node --test test/approval-jobs.test.mjs` |
| 预设身份兼容 | `lib/preset-compat.mjs` | 外部插件按 id 设闸时失明 | `node scripts/check-preset-identity.mjs` |
| 卸载守卫 | `lib/uninstall-guard/index.mjs`、`lib/guard-lifecycle.mjs` | 常量回到上游，去收别人的指针 | `node --test test/uninstall-guard.test.mjs`；路径是子目录，不是 `lib/uninstall-guard.mjs` |
| 本包自建工具 | `scripts/link-host.mjs`、`scripts/audit-conflicts.mjs`、`scripts/prepublish-check.mjs`、`scripts/check-preset-identity.mjs` | 文件消失 | `ls scripts/` 逐项点名 |
| 客户端半边 | `src/client/*.js` → `lib/client.js` | 上游没有这半边 | `node scripts/build-client.mjs --check` |

### dsh-stack 侧（`skills/` 与守卫）

- `skills/` 的 29 个目录逐字搬迁，`rsync` 覆盖即可。
- `lib/guard-lifecycle.mjs` 只改常量，覆盖后重跑 `test/uninstall-guard.test.mjs`。
- `lib/stack-loop.mjs` **不能直接覆盖**：`analyzeTurn` 的派发适配、结果判定与失败归因
  都是本包的，覆盖前先留存，覆盖后按上表重新应用并用 24 项回归确认。
- 上游若改了 `skills/` 的技能名，本包需要同步——否则与 dsh-stack 并装时
  nearest-layer-wins 会让其中一边的版本被盖掉。

### 每轮同步的验收

1. `npm run check` —— 派生结果与 pinned fixture 一致。
2. `npm test` —— 530 项，529 通过、1 跳过、0 失败。
3. `npm run prepublish:check` —— `files` / `exports` / 私有路径 / 技能目录形状。
4. 更新本文件的版本表、`compatibility.json` 与 `CHANGELOG.md`。

## 维护者与贡献

- 维护者：[@byqianye](https://github.com/byqianye)（本仓库的融合、扩展与发布）
- 上游作者保留各自部分的版权：@lishize20040802-rgb、@58fly、@AICodeKing
- 问题该报给谁：派生引擎 / 执行环境 / 可达性守卫 → 上游 dsh-deep-ptc-mode；
  `st-*` 技能正文 → 上游 deepseek-stack（经 dsh-stack）；本包的融合层与四处扩展 → 本仓库
