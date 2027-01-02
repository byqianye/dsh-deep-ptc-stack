# NOTICE — 上游来源、版权与改动

本仓库保留一个 DSH preset，ID 为 `deep-ptc-stack`。包内有 Deep PTC 3.9.0 runtime、pstack 1.0.4 的 69 个技能和 Live Compact 1.4.4。Stack 的技能目录、回合守卫和技能本地化 runtime 已从当前实现移除。

## 上游来源

| 上游项目 | 采用内容 | 版权与许可 |
|---|---|---|
| [lishize20040802-rgb/dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode/tree/v3.9.0) 3.9.0 | Deep PTC runtime 和预设派生 | Copyright (c) 2026 lishize20040802-rgb，MIT |
| [michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude/tree/v1.0.4) 1.0.4 | `plugins/pstack/skills/` 下的 69 个技能 | Copyright (c) 2026 Lauren Tan；Copyright (c) 2026 Michael Denyer，MIT，原文见 `LICENSE-PSTACK` |
| [Tranquillitatis-Lab/dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact/tree/v1.4.4) 1.4.4 | `live-compact/` 上下文压缩引擎 | Copyright (c) 2026 Merkyor，MIT；Penro Loop 改编部分 Copyright (c) 2026 Xiangjin Xie，Apache-2.0 |
| [58fly/dsh-stack](https://github.com/58fly/dsh-stack) 0.4.0 | `lib/guard-lifecycle.mjs` 卸载生命周期清理 helper 及适配后的卸载守卫 | Copyright (c) 2026 sunjingzhi，MIT |

本包自身修改以 MIT 发布，完整文本见 [LICENSE](LICENSE)。Live Compact 组件的许可文件见 `live-compact/LICENSE`、`live-compact/LICENSE-PENRO` 和 `live-compact/NOTICE`。

## 当前融合实现

- pstack 的 69 个技能保留上游目录结构，位于 `pstack-skills/`。为避免与 DSH 用户技能重名，三个 catalog 名称改为 `pstack-reflect`、`pstack-teach` 和 `pstack-poteto-help`。会话提示根据实际可加载的 `poteto-mode` 来源动态生成，模型通过 DSH `skill` 工具按 catalog 名称加载它。
- `deep-group-member` 是本项目的外部成员技能，独立留在 `skills/`。`lib/core/settings.mjs` 分别提供这两个技能根，关闭 pstack 不会关闭 Deep Group 技能。
- Live Compact 运行时位于 `live-compact/`。为适配主包子路径，`live-compact/gate.js` 的 `OURS` 改为 `dsh-deep-ptc-stack/live-compact`，可加载性检查使用同目录的 `shell.js`。`live-compact/package.json` 不声明 `dsh.client`，避免它成为第二个 DSH 客户端来源。
- `lib/guard-lifecycle.mjs` 只为禁用或卸载本包时清理 preset 指针。它不注册工作模式、工具回合守卫或 Stack 技能。包名和 preset ID 保持 `dsh-deep-ptc-stack` / `deep-ptc-stack`，以兼容已有 DSH Desktop profile。

## 上游同步

同步 DSH runtime 时，以运行中的官方 PTC 声明和 `compatibility.json` 为准，并检查测试快照、TUI manifest、客户端构建及包导出。同步 pstack 或 Live Compact 时，核对上游版本、许可文件和相对路径，再更新 `CHANGELOG.md` 与本文件。对 `lib/guard-lifecycle.mjs` 或卸载守卫的更改需运行卸载生命周期测试。

问题归属如下，Deep PTC runtime 与宿主兼容问题提交到 dsh-deep-ptc-mode 上游，pstack 技能提交到 pstack-claude 上游，Live Compact 引擎问题提交到 dsh-live-compact 上游。preset 融合、打包和 DSH Desktop 集成问题提交到本仓库。
