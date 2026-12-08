# 真实宿主验收（第 2 轮）— 本机定制版实测

**结论先说：矩阵被一个结构性事实阻塞。** 在 headless 组合下，`dsh-deep-ptc-stack` 的派生预设**永远无法注册**，因为插件硬性 `inject: ['agentPresets']`，而 headless 组合根本不提供这个服务。所以 headless 无法作为 A/B/C/D 的验证载体，本轮 12/12 首轮矩阵未达成。已跑通的 3 次首轮用的是**标准预设**，不是 PTC，不能计入 A 组。

本轮范围：Linux rc.5 + Bash，宿主为本机唯一一份 `0.2.2-rc.5-official`（**本机定制版**，结论不外推为干净 rc.5）。

## 1. 冻结输入

| 项 | 值 |
|---|---|
| 仓库 HEAD | `8a0138f14447f2dab03ff2e2a591282756a6ff6f` |
| C0 制品 | `dsh-deep-ptc-stack-2.6.9.tgz` |
| C0 SHA-256 | `ce0086a63b63c930a287cfad658c6ea8e5c6099cadfc9ad9bff01a772178dc2e` |
| C0 SHA-1（npm shasum） | `7a0c2fc219a9aeb77f66dc1bbb7a86ca306650fc` |
| 未提交改动 | 9 个已修改文件 + 2 个新增（`docs/`、`test/skill-catalog-truncation.test.mjs`），未覆盖 |
| 宿主 | `0.2.2-rc.5-official`，Electron 44.7.0 / Node 24.21.0 |

本机 `bin/dsh` 包装脚本指向 `../MacOS/DeepSeek Harness`（macOS 布局遗留），Linux 下不可用。本轮全程用等价入口：
`ELECTRON_RUN_AS_NODE=1 "<app>/deepseek-harness" --expose-internals "<app>/resources/app/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js"`。
这是**宿主发行项**，未修，也未计入融合插件的问题。

## 2. 矩阵结果

| 场景 | 首轮 | 结果 |
|---|---|---|
| A · 官方 `ptc` | 3/3 | **不成立**——见第 3 节，实际跑的是标准预设 |
| B · C0，未装 `dsh-live-compact` | 0/3 | **阻塞**：`deep-ptc-settings` pending，预设未注册 |
| C · C0 + live-compact 1.1.14 | 未测 | 依赖 B 的载体问题先解决 |
| D · `liveCompact: false` | 未测 | 同上 |

### 已跑通的部分（结论仅限标准预设）

3 次独立会话，每次 1 秒内完成标记任务：

```
A,1,exit=0,elapsed=1s,marker=yes,toolResults=1,reply=Tool output contained HOSTPROBE-ALPHA. Done.
A,2,exit=0,elapsed=1s,marker=yes,toolResults=1,reply=Tool output contained HOSTPROBE-ALPHA. Done.
A,3,exit=0,elapsed=1s,marker=yes,toolResults=1,reply=Tool output contained HOSTPROBE-ALPHA. Done.
```

模型确实调用了 bash、拿到标记、并把标记带回最终回复。**但**这三次用的是标准预设：会话事件是 `tool/call` + `tool/result`，没有 `ptc-dispatch`；系统提示与标准预设一致。所以它证明的是「受控模型 + 宿主工具链路 + 60 秒上限」这套装置可用，不是 PTC 可用。

## 3. 阻塞的根本原因（已确证）

```
dsh: warning: 1 entry did not activate
deep-ptc-settings (dsh-deep-ptc-stack): pending (waiting for service: agentPresets)
```

三处独立证据：

1. 插件源码硬性声明 `export const inject = ['agentPresets']`（`lib/index.mjs:66`）。
2. headless 组合的合成配置里 `agent-preset-registry` 出现 **0** 次，`dsh-agent-preset` 行 **0** 行；web 组合里两者都在（`preset-standard` / `preset-ptc` / `preset-minimal` / `preset-cordis`）。
3. headless bundle 的补丁自述「one-shot task mode directly over dsh-base，不挂 Host、HTTP server 或 Web runtime」。

所以这不是缺 `dsh-live-compact` 造成的降级，而是**载体选错**：headless 根本没有预设注册表，PTC 类插件在该模式下注定 pending。这也修正了上一轮计划里「用 headless 跑矩阵」的隐含假设。

## 4. web 组合的进展与剩余阻塞

web 组合方向是对的：C0 装进隔离 web profile 后，`--dump-config` 里出现预设注册表与四个官方预设，启动**没有 pending 警告**，服务起在回环端口。

但要把「会话实际解析到 `deep-ptc-stack`」变成证据，还需要走 web 的会话创建 API。已确认的事实：
- 鉴权：`GET /?token=<token>` 下发 `dsh-auth-*` cookie（HttpOnly, SameSite=Strict），带 cookie 后 API 可访问。
- 前端调用的路由前缀是 `/api/session*`、`/api/remote.mux`、`/api/changes*` 等。

未打通的部分：`/api/sessions`、`/api/presets`、`/api/journal` 等直观路径全部 404；`/api/remote.mux` 需要额外的 mux 协议头，本轮未逆出。**这是本轮唯一的剩余阻塞，也是下一轮的第一件事。**

## 5. 压缩三态

**未测。** 没有 B/C/D 的可用会话载体，就没有「实际引擎」可记录。按约定，无明确证据不判通过——这里直接记为未测，不记为零或通过。

## 6. 守卫反例

**未测。** 同样依赖 PTC 会话载体（守卫只在 PTC 派发事件上工作）。

## 7. 本轮实际得到的事实

1. **headless ≠ PTC 载体**（结构性，非配置问题）。要验证 PTC 类插件，必须走 web。
2. **受控模型装置可用**：本地 OpenAI 兼容假服务 + `openai-completions` provider + `apiKeyEnv`，能驱动真实宿主完成「模型 → 工具 → 结果回传 → 最终回复」全链路，单轮 1 秒。
3. **C0 制品可安装**：`plugin add` 成功，`dsh-deep-ptc-stack 2.6.9` 进 node_modules，卸载守卫行正确挂载（`presetId: deep-ptc-stack`）。
4. **隔离有效**：独立 `DSH_HOME`、独立工作区、独立会话库，全程未触碰 `~/.dsh/profiles/desktop`。

## 8. 下一轮的第一步

拿到 web 的会话创建/预设选择 API，或者退回用浏览器自动化操作 Web UI（本机已有 GUI，端口由成功启动日志给出）。任一方式拿到「会话日志显示 `agentPreset: deep-ptc-stack` + `ptc-dispatch` 事件」后，A/B/C/D 与压缩三态才能开始计数。

## 9. 收尾

- 隔离进程已停；`127.0.0.1:18777`（假模型）为唯一残留监听，收尾时一并停止。
- 原工作树与当前 profile 未改动。
- 未提交、未推送、未发版、未调版本号、未切换 profile。
