# 融合架构与验证

## 资源所有权

| 资源 | 所有者 | 合约 |
| --- | --- | --- |
| Profile 配置 | `deep-ptc-settings` | `liveCompact` 和 `pstackSkills` 一起进入预设派生。配置与宿主声明变化触发新一代预设，现有会话继续使用已绑定的组合。 |
| Deep PTC 压缩行 | `lib/preset/model.mjs` | 边界在预设作用域。开启时替换已识别的官方压缩行，关闭时保留官方引擎。根接管的旧布尔值 `takeoverPresets: true` 也受官方预设范围约束。 |
| 压缩服务与归档 | DSH 预设注册表、`lib/core/preset-service.mjs` | 优先读取当前会话已绑定的服务。归档工具的发现和调用使用同一服务判断。 |
| 基础角色与默认模式 | `lib/preset/model.mjs`、`lib/skill/skill-manager.mjs` | 基础提示剥离过去附加的重复模式段。由会话作用域的提示组装检查实际绑定的技能工具和包内技能来源，符合条件时加入一次模式提示。 |
| 技能目录 | DSH 文件系统技能提供者 | Deep Group member、pstack 和个人或项目技能各自保留来源。包内模式被遮蔽、隐藏或无法加载时，省略默认模式提示。 |
| Web 客户端 | 主包 manifest | `lib/client.js` 由 `src/client/` 生成。内置 Live Compact 共享主包的客户端装载。 |
| 兼容快照 | `scripts/sync-snapshot.mjs` | 预设与执行器两份输入一起验证，再统一写入。写入错误可恢复已改文件，无法恢复时保留恢复记录。 |

## 诊断

在宿主日志搜索 `Deep PTC fusion`。`phase: plan` 记录代数、请求开关、派生计划和宿主声明来源。`phase: session` 记录生效的压缩引擎、归档工具和默认模式状态。排查开关时，对照同一代的两条记录。若会话仍绑定旧代，重新打开会话查看新代结果。若 `defaultMode` 显示 `shadowed`、`hidden` 或 `missing-skill`，检查对应会话的技能目录与偏好。

## 发布门禁

在源码根目录运行 `npm run check:release`。准备清单要求的 Node.js、Git 2.43 或以上和 `tar`。门禁重放三路补丁，运行主包与 TUI 检查，核对真实 npm 归档内容，再启动 `compatibility.json` 列出的两版 DSH。默认从 npm 获取固定版本的宿主，从 Git 获取锁定提交和旧版归档的源码。可传入现成的镜像和宿主模块：

```sh
npm run check:release -- \
  --sources /path/to/component-git-caches \
  --host-modules 0.3.0-rc.3=/path/to/rc3/node_modules \
  --host-modules 0.3.0-rc.4=/path/to/rc4/node_modules
```

`--legacy-package /path/to/baseline.tgz` 可指定旧版归档。默认旧版来自本仓库的固定 Git 提交。发布前本地执行 `prepublishOnly` 同一门禁。GitHub Actions 在 PR、`main` 及版本标签上运行门禁，定期试算上游候选。候选冲突由维护者审查处理。宿主测试使用临时 profile、真实会话存储和离线录制模型，检查旧事件可读、任务状态可恢复以及坏版本启动失败后重装旧包的结果。
