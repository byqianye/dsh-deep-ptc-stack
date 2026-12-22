# 3.0.0 三合一融合说明

3.0.0 把一个预设（deep-ptc-stack）、一个压缩引擎（Live Compact 1.2.0）和一套工作流技能（pstack）收进**同一个 npm 包、同一个安装入口**。三者仍然是各自独立的子系统，不共享状态，也没有把代码改写成另一套实现。

## 融合前后对照

| 来源 | 融合前 | 融合后在本包里的位置 | 生效方式 |
|---|---|---|---|
| `byqianye/dsh-deep-ptc-stack` 2.9.9 | 主包 | `lib/`、`skills/`、`src/client/`、`tui/` | 与 2.9.9 相同，预设 ID 仍是 `deep-ptc-stack` |
| `Tranquillitatis-Lab/dsh-live-compact` 1.2.0 | 另装一个插件（profile 依赖） | `live-compact/`（自带不含 `dsh.client` 的 `package.json`） | 根 patch 插入 `compaction-spine` 行（管官方预设）；派生预设的 `compaction-basic` 行直接改名为 `dsh-deep-ptc-stack/live-compact`（管 Deep PTC 会话） |
| `michael-denyer/pstack-claude` 的 `plugins/pstack/skills/` | `~/.agents/skills/` 逐个软链（skills-only 安装） | `pstack-skills/`（69 个技能原样复制） | 作为第二个 `customSkillDirs` 根挂到 `skill-filesystem`，目录描述上限从 400 提到 480 |

## 改了哪些文件

### Live Compact（融合扩展 ④）

- 复制运行时：`shell.js`、`index.js`、`gate.js`、`adapter.js`、`settings.js`、`plan.js`、`raw.js`、`shadow*.js`、`cooldown.js`、`thunder.js`、`penro-*.js`、`repair-v4.js`、`client.js`、`bin/`，以及 `LICENSE`、`LICENSE-PENRO`、`NOTICE`。
- `live-compact/gate.js` 只改两处：
  - `OURS` 从 `"dsh-live-compact"` 改为 `"dsh-deep-ptc-stack/live-compact"`：接管官方预设时写进 preset 行的模块名指向主包的子路径导出。
  - `packageLoadable()` 默认改为检查同目录 `shell.js` 是否存在。原因：子目录自带的 `package.json` 会遮住父包作用域，原生 `require.resolve("dsh-deep-ptc-stack/live-compact")` 在子目录里解析不到父包自引用；宿主加载 preset 行时由宿主模块路由解析该子路径导出，原生 Node 探测只用来回答「引擎在不在」。
- `live-compact/package.json` 故意不带 `dsh` / `client` 字段：宿主 `@deepseek-ai/dsh-client-modules` 会把每一行解析到最近的 `package.json`，同一个带 `dsh.client` 的包被第二行引用会抛 `resolves from multiple active Loader sources` 并让整个桌面端启动失败（与 `lib/uninstall-guard/package.json` 同一个处理）。
- 根 `cordis.patch.yml` 新增 `id: compaction-spine`、`name: "./live-compact/shell.js"`、`config.takeoverPresets: true`。默认值不写进 patch，保留「显式设置 > `SPINE_*` 环境变量 > 1.2.0 内置默认」的取值顺序。
- `lib/preset/model.mjs`：`LIVE_COMPACT_ENGINE = 'dsh-deep-ptc-stack/live-compact'`，派生预设的压缩行改用它；`liveCompact: false` 仍然退回官方 `@deepseek-ai/dsh-compaction-basic`。
- `package.json`：新增导出 `"./live-compact": "./live-compact/shell.js"`，`files` 加入 `live-compact`；补齐 Live Compact 的 `peerDependencies`（`@deepseek-ai/dsh-compaction`、`@deepseek-ai/dsh-compaction-basic`、`react`，均标 optional）。
- 客户端：新增 `src/client/live-compact-settings.js`，在「设置 → 实时压缩（Live Compact）」注册独立分区（`settings.section` id `compaction-spine`，order 25），通过 `configForms.get('compaction-spine')` 读写三模式开关与主要阈值；文案键统一加 `lc_` 前缀合入主字典，避免覆盖原有 `save` / `saved` 等键。

### pstack（融合扩展 ⑤）

- `pstack-skills/` 逐字复制上游 `plugins/pstack/skills/` 的 69 个技能（含 `poteto-mode/references/dsh-tools.md`、各技能的 `references/`、`scripts/`、`statechart/` 等）。相对路径结构保持不变，`poteto-mode` 里的 `../<name>/SKILL.md` 仍成立。
- `lib/core/settings.mjs` 新增 `pstackSkillsDir()`；`settingsOf()` 在 `pstackSkills !== false` 时传入目录，关闭时传空串。
- `lib/index.mjs` 新增配置项 `pstackSkills`（默认 `true`，volatile）。
- `lib/preset/model.mjs`：`skill-filesystem` 的 `customSkillDirs` 追加第二个技能根 `pstack-skills/`（顺序：宿主默认根、`skills/`、`pstack-skills/`）；`CATALOG_DESCRIPTION_MAX = 480`（pstack 最长描述 464 字符，原 400 会截断尾部路由句）。
- `LICENSE-PSTACK` 保存上游 MIT 许可（Lauren Tan、Michael Denyer）。

### 未改动的部分

- `skills/` 的 29 个 `st-*` 技能与 `deep-group-member`、`lib/` 其余逻辑、`tui/` 代码除版本号与依赖外均未变。
- `pstack-skills/` 内容与 `live-compact/` 除 `gate.js` 两处与新增 `package.json` 外的所有运行时文件逐字节未改。
- 版本号：主包 `3.0.0`，TUI `3.0.0-tui` 并锁定依赖 `dsh-deep-ptc-stack@3.0.0`。

## 安装与迁移

1. 先卸载/停用单独安装的 `dsh-live-compact`（它自己的 patch 也会插入同 id 的 `compaction-spine` 行）。两个包同时装会出现两条同名根行，行为未验证。
2. 安装本包 3.0.0（桌面在插件设置里安装 `.tgz` 或链接源码；CLI 用对应 profile 的 `dsh plugin add`）。
3. 重启 DSH。已有 Deep PTC 会话重新打开一次，让新的派生预设生效。
4. 若之前在 `~/.agents/skills/` 软链过 pstack 技能，可以移除，避免同一批技能被发现两次。
5. 设置里可分别关闭：`liveCompact`（退回官方压缩引擎）、`pstackSkills`（不挂载 pstack 技能根）。Live Compact 的细分阈值在「设置 → 实时压缩（Live Compact）」里调。

## 验证范围与已知边界

- 在本仓库 Linux 容器（Node.js 24.24.0）运行：`npm test` 仅 1 项既有环境相关失败（`team-git` 的 G03，与本次融合无关，基线同样失败）；`npm run check`、`npm run check:tui`、TUI 14/14、`npm run prepublish:check` 通过。
- 契约快照只保留了本次融合相关差异；录制容器缺少 zsh 与真实宿主 creative 预设导致的两处环境漂移（`discoveredShells`、`published` 的 creative 行）已还原为维护者机器上的原值，因此在本容器跑 `scripts/contract.mjs` 会在这两处报告环境差异，属预期。
- **未做真实 DSH 桌面宿主安装验收**：没有启动 DSH 桌面/网页进程，没有验证 `./live-compact/shell.js` 根行与 `dsh-deep-ptc-stack/live-compact` 预设行在真实宿主模块路由下的加载、官方预设接管和客户端设置页渲染。上线前请按上面「安装与迁移」在真机走一遍，重点看启动日志有无 `resolves from multiple active Loader sources`、`spine: 本会话未接管`，以及设置页是否出现「实时压缩（Live Compact）」。
- pstack 在 DSH 上仍是 skills-only 集成：没有它的 SessionStart 路由钩子、原生子代理扩展或角色表；`poteto-mode` 的 DSH 工具映射见 `pstack-skills/poteto-mode/references/dsh-tools.md`。69 个技能全部进入模型技能目录，约增加 2–3k token 的目录开销；不需要时用 `pstackSkills: false` 关掉。
- 许可证：Live Compact 的 Penro Loop 改编部分为 Apache-2.0（见 `live-compact/LICENSE-PENRO`、`live-compact/NOTICE`）；其余均为 MIT。汇总见 `NOTICE.md`。