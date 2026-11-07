# CHANGELOG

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
