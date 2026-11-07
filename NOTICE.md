# NOTICE — 上游来源与改动

本包是**两个 MIT 项目的融合**，不是任一方的 fork 分支。

| 上游 | 版本 | 版权 | 在本包里的角色 |
|---|---|---|---|
| [lishize20040802-rgb/dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) | 1.7.4 | Copyright (c) 2026 lishize20040802-rgb | **骨架**：`lib/` 的大部分（派生引擎、执行环境、工具协作层、可达性守卫） |
| [58fly/dsh-stack](https://github.com/58fly/dsh-stack) | 0.3.3 | MIT | `skills/` 的 29 个技能、`lib/stack-loop.mjs`、`lib/guard-lifecycle.mjs`、`lib/uninstall-guard.mjs` |
| [aicodeking/deepseek-stack](https://github.com/aicodeking/deepseek-stack) | — | Copyright (c) 2026 AICodeKing | 上面那 29 个技能的最初来源（经 dsh-stack 中转） |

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
| `lib/model.mjs` `deriveDeepPtc` | 只做环境/守卫/包装 | **加四处**：技能根、目录上限、收尾守卫、压缩换行 | 见 README「四处融合扩展」 |
| `lib/stack-loop.mjs` `analyzeTurn` | 只读 `tool/call` + `tool/result` | **加 `tool/ptc-dispatch[-start]` 分支**，按根层计数，按 `event.seq` 排序 | PTC 下模型只调 `run_code`，不适配则两条规则静默失效 |
| `lib/stack-loop.mjs` `targetsOf` | 只接受 JSON 字符串 | 同时接受已解析对象 | `tool/ptc-dispatch` 的 `arguments` 是对象，`tool/call` 是字符串 |
| `cordis.patch.yml` | deep-ptc 只有 settings 行 | 加卸载守卫行 | deep-ptc 原本没有这个守卫，停用插件会让整个应用新建不了会话 |
| `lib/uninstall-guard.mjs` | `presetId: 'dsh-stack'` | `'deep-ptc-stack'` | 同上，常量不换会去收别人的指针 |
| `scripts/audit-conflicts.mjs` | — | **新文件** | 把「不与已装插件冲突」变成可复核清单 |
| `test/fusion.test.mjs` `test/stack-loop.test.mjs` `test/uninstall-guard.test.mjs` | — | **新文件** | 锁住上面每一条改动 |

## 为什么不做成 GitHub fork

与 dsh-stack 的 `docs/decisions/01-独立仓库非 GitHub-fork.md` 同一理由：本包
注册的是**自己的预设 id**，与两边都不是「同一项目的后续版本」。做成 fork 会让
「向哪个上游提 PR」变得含糊，而这里的改动本来就不打算回到任一上游
（两边的设计目标不同，本包是二者的交集而非任一方的演进）。

## 上游跟进

- **deep-ptc 侧**：`lib/` 的大部分可以整体 `rsync` 覆盖回来，只需重跑**一次**改名
  （`dsh-deep-ptc-mode` → `dsh-deep-ptc-stack`）并保留本包的 `persona.mjs`、
  `stack-loop.mjs`、四处扩展与卸载守卫。四处扩展在 `model.mjs` 里是独立代码块，
  带 `── ①② ... ──` 与 `── ④ ... ──` 注释分隔，覆盖后 grep 这两处即可确认还在。
- **dsh-stack 侧**：`skills/` 与三个守卫文件都是逐字搬迁，`rsync` 覆盖即可；
  唯一必须重做的是 `stack-loop.mjs` 的 `analyzeTurn` 改动（同样带注释块标记）。
- 上游若改了 `skills/` 的技能名，本包需要同步——否则与 dsh-stack 并装时
  nearest-layer-wins 会让其中一边的版本被盖掉。
