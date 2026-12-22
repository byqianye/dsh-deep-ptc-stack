# 3.0.0 单一预设融合说明

3.0.0 在现有 Deep PTC runtime 中内置 pstack 技能和 Live Compact 上下文压缩引擎。包仍注册一个 DSH preset，ID 为 `deep-ptc-stack`，显示名为「深度PTC模式」。该 preset 的 persona 默认要求模型先加载 `poteto-mode`。DSH profile 的 selected default preset 仍由用户现有的 profile 选择管理。

## 组件与生效方式

| 组件 | 包内位置 | 生效方式 |
|---|---|---|
| Deep PTC runtime | `lib/`、`src/client/`、`tui/` | 从运行中的 DSH PTC 声明派生唯一的 `deep-ptc-stack` preset |
| pstack | `pstack-skills/` | 把技能根附加到官方 `skill-filesystem` 行的 `customSkillDirs`，通过 DSH `skill` 工具按需加载 |
| Deep Group member skill | `skills/deep-group-member/` | 保留在单独的项目技能根中，与 pstack 开关无关 |
| Live Compact 1.2.0 | `live-compact/` | 根 patch 为官方 preset 注册引擎，Deep PTC preset 的压缩行引用本包 `./live-compact` 导出 |

### 默认使用 poteto-mode

`lib/preset/model.mjs` 在现有 persona suffix 后追加默认工作模式说明。模型按 DSH skill catalog 名称 `poteto-mode` 调用 `skill` 工具加载正文。DSH 支持以 `/name` 引用 user-invocable skill，用户可输入 `/poteto-mode`。该集成沿用现有 Deep PTC preset，并把 pstack mode 设为其默认工作模式。

### pstack 技能

- `pstack-skills/` 包含 pstack-claude `plugins/pstack/skills/` 的 69 个技能，保留各自的 `references/`、`scripts/` 和其他相对路径。由于 DSH 的 custom skill roots 排在用户根之前，`reflect`、`teach`、`poteto-help` 三个 catalog 名称适配为 `pstack-reflect`、`pstack-teach`、`pstack-poteto-help`，避免遮蔽用户定义。对指定的默认工作模式 `poteto-mode`，本包版本会优先于用户根的同名版本。
- `lib/core/settings.mjs` 为 Deep Group 和 pstack 分别提供技能目录。`pstackSkills: false` 只关闭 pstack 根。
- 目录描述限制为 480 字符，覆盖最长 464 字符的 pstack 描述。

### Live Compact

- 根 `cordis.patch.yml` 注册 `./live-compact/shell.js`，供官方 preset 使用。Deep PTC 派生 preset 的 compaction 行使用 `dsh-deep-ptc-stack/live-compact`。
- `live-compact/package.json` 不带 `dsh.client`，避免宿主将其解析为第二个客户端来源。
- `live-compact/gate.js` 将 `OURS` 指向本包导出，并通过同目录 `shell.js` 检查子目录内的模块可用性。
- `liveCompact: false` 让 Deep PTC preset 使用官方压缩引擎。单独安装的 `dsh-live-compact` 应先停用，避免重复注册根级 `compaction-spine` 行。

## 移除 Stack 模式实现

本次从运行时和技能目录移除 29 个 `st-*` 技能、`lib/stack-loop.mjs` 和 `skill-i18n` 模块。包名 `dsh-deep-ptc-stack` 及 preset ID `deep-ptc-stack` 保留为已链接 profile 使用的集成标识。`lib/guard-lifecycle.mjs` 和卸载守卫保留，供停用或移除 bundle 时清理该 preset 的失效默认指针。

## DSH 与 Linux Desktop 兼容边界

原版 DSH 的 skill filesystem 使用 `customSkillDirs` 接受附加技能根，preset registry 独立处理 profile 的 preset 选择与 persona 文本。Linux Desktop 移植项目按包名和 preset ID 解析链接插件。本包沿用这两个标识，并在已有的官方 skill-filesystem 行上追加目录。测试覆盖 preset 行、导出路径、skill roots 和卸载生命周期契约。

自动化检查由 Node.js 启动隔离 DSH 宿主，并使用已安装 DSH Desktop 0.3.0-rc.4 随包模块验证模块装载、preset 路由、默认 `poteto-mode` 和 `live_compact_context` 绑定。Linux Desktop 移植仓库的 117 项 unittest 也使用该安装包中的 rc.4 `main.js` 通过。活动 profile 的设置页、人工 GUI、真实账号和真实模型请求仍需人工验收。

## 迁移与验证

1. 停用当前 profile 中独立安装的 `dsh-live-compact`，再启用融合包。
2. 重启或重新加载 DSH plugin，使唯一的 Deep PTC preset 重新派生。
3. 检查新建的 Deep PTC 会话加载 `poteto-mode`，并确认 Live Compact 设置页可用。

仓库验证结果不替代真实 DSH 和 Linux Desktop 宿主安装验证。
