# Deep PTC Stack

DeepSeek Harness 的深度 PTC 模式。选择 `deep-ptc-stack` 后，工作规划、工具执行、长对话压缩、技能和协作都在同一个预设里运行。

[English overview](README.en.md) · [更新记录](CHANGELOG.md) · [兼容性](COMPATIBILITY.md) · [问题反馈](https://github.com/byqianye/dsh-deep-ptc-stack/issues)

## 当前版本

`dsh-deep-ptc-stack@3.0.3` 与 `dsh-deep-ptc-tui@3.0.3-tui` 已同步 `dsh-deep-ptc-mode@3.0.1`（上游提交 `5c5445084b5e43ac7f8df6405c0f673acf7340b9`）。本次更新恢复 Deep Group 对 Codex、Claude Code 和 Antigravity 的桌面 CLI 检测，支持完整文件名、安装目录和 `bin` 子目录的自定义路径，更新 Codex runner 的团队工具权限与 MCP 状态处理，加入深睡任务锁定和任务取消路径，并重新生成客户端构建产物。

已在本工作树运行上游锁定重放、语法检查和项目回归。当前发布门禁覆盖 DSH `0.3.0-rc.3` 与 `0.3.0-rc.4` 隔离宿主。真实桌面 GUI、活动 profile、真实账号、真实模型请求和完整 TUI 交互仍需在目标机器上人工复核。

## 🧩 模块

| 模块 | 在哪里用 | 能做什么 |
| --- | --- | --- |
| 🧠 **Deep PTC 内核** | 会话预设 | 从当前宿主的官方 PTC 预设生成深度模式，按需展示工具。后台 job 可运行长任务，用户可以在对话中继续插话。 |
| 🗜️ **Live Compact** | 长对话、上下文归档 | 压缩上下文并保留可检索的归档。会话实际使用内置引擎时，才能调用 `live_compact_context`。 |
| 🧰 **pstack 技能** | 技能面板、DSH `skill` 工具 | 提供调研、架构、实现、排障和审查流程。当前会话能加载包内 `poteto-mode` 时，系统提示会引导模型使用它。 |
| 📋 **Deep 任务与卡片** | 任务卡、对话区、侧栏 | 确认任务、逐条调整范围、暂停、恢复和交工验收。用项目卡保存工作区约定。 |
| 👥 **Deep Group** | 对话顶栏、成员页签 | 组织子代理和已安装的外部 CLI，支持分派、求助审批与复核。参见 [Deep Group 使用指南](docs/deep-group-team.zh.md) 和 [Group System](docs/group-system/README.md)。 |
| 🖥️ **执行环境** | 设置 → 深度 PTC | 选择 Bash、Zsh、PowerShell 或 WSL。需要时可配置 SSH 执行环境和工具偏好。 |
| 🧪 **深度创造与预览** | 网页或桌面侧栏 | 按会话启用创造工具，使用隔离的 DSH 实例预览开发包。 |
| 🔔 **通知与状态** | 桌面或网页 | 提示待回答卡片和任务结果，在面板查看任务、技能与工作状态。 |
| ⌨️ **TUI** | dsh-TUI | 通过终端侧栏、快捷键和原生对话框处理任务与卡片。参见 [终端版](https://github.com/byqianye/dsh-deep-ptc-stack/blob/main/tui/README.md)。 |

## 📦 安装

1. 使用 DSH 插件管理器安装 `dsh-deep-ptc-stack` 已发布版本、构建后的 `.tgz` 或源码目录。启用前，先在同一 profile 停用单独安装的 `dsh-live-compact`，避免重复注册 `compaction-spine`。
2. 重新加载插件或重启 DSH。新建会话，选择 **深度 PTC 模式**（`deep-ptc-stack`）。
3. 在 **设置 → 深度 PTC** 选择执行环境。终端使用与内核版本配套的 `dsh-deep-ptc-tui` 作为该 profile 的入口。

升级已经安装的 bundle 时，先停用同 profile 中单独的 `dsh-live-compact`，安装 `3.0.3` 后重新加载插件或重启 DSH，再重新打开已有的深度 PTC 会话。使用源码目录时可以直接指定 checkout，使用归档时先执行 `npm pack`，随后在 DSH plugin manager 中安装生成的 `.tgz`。TUI profile 同步安装 `dsh-deep-ptc-tui@3.0.3-tui`，它会精确依赖 `dsh-deep-ptc-stack@3.0.3`。

| 设置 | 默认 | 关闭后的行为 |
| --- | --- | --- |
| `liveCompact` | 开启 | 新装配的 Deep PTC 会话保留官方压缩引擎，归档工具随实际引擎判定。 |
| `pstackSkills` | 开启 | 移除内置 pstack 技能根和默认模式提示。个人、项目和 Deep Group member 技能仍由各自来源提供。 |

开关以新装配的预设为准。已经绑定旧预设的会话可重新打开，使宿主使用新一代配置。可在宿主日志搜索 `Deep PTC fusion`，查看计划、实际压缩引擎、归档工具状态和默认模式提示状态。

## 🔧 开发与融合更新

```sh
npm install --no-package-lock
npm run check
npm test
npm run check:tui
npm run test:tui
npm run upstream:verify
```

本次上游更新的最小核验顺序是 `npm run upstream:verify`、`npm test`、`npm run check`、`npm run test:tui`、`npm run check:tui`、`npm run prepublish:check`、`npm run audit:conflicts` 和 `npm run check:release`。发布说明和实际结果分别见 [CHANGELOG.md](CHANGELOG.md) 与 [TEST_REPORT.md](TEST_REPORT.md)。

[融合架构](docs/fusion-architecture.md) 说明预设、技能、压缩和客户端由谁注册。[上游锁定清单](upstreams.lock.json) 记录 Deep PTC、Live Compact 和 pstack 的提交、分发范围和补丁。[上游同步指南](docs/upstream-sync.md) 包含候选试算、冲突处理、重放和回滚命令。

运行 `npm run check:release`，校验锁定上游的重放结果，再以同一份 npm 归档运行 DSH rc.3 和 rc.4 宿主测试。测试覆盖四种开关组合、技能来源、归档工具、旧会话升级与回滚。宿主使用隔离的 Web profile 和记录模型适配器。版本要求、手工检查和证据见 [测试报告](TEST_REPORT.md) 与 [兼容性记录](COMPATIBILITY.md)。

## 📄 许可与来源

由 [byqianye](https://github.com/byqianye) 维护。主包采用 [MIT](LICENSE) 许可。Deep PTC、Live Compact、Penro Loop 和 pstack 的来源及许可见 [NOTICE](NOTICE.md)。
