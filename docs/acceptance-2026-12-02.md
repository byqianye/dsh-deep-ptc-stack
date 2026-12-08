# 验收报告：P1 确定性缺陷修复 + P2 文档口径对齐

- 时间：2026-12-02
- 仓库：`dsh-deep-ptc-stack`，起点 `8a0138f14447f2dab03ff2e2a591282756a6ff6f`（= `origin/main`）
- 范围：P1 轮次守卫结果判定、技能目录截断标识；P2 README.md / README.en.md / NOTICE.md 口径
- 未做：commit、推送、发版、切换当前 profile、改版本号

## 一、结论

四项验收全部通过，均有实测证据。修复前有 7 条新增测试失败、修复后 24/24 通过，属真实的
反例对照，不是把检查改宽。全量测试 530 项（529 通过、1 跳过、0 失败），`node scripts/check.mjs`
退出 0。P0 的宿主挂载与压缩三态联调仍未做，缺口在第六节列明。

## 二、P1 轮次守卫：改了什么

文件：`lib/stack-loop.mjs`

| # | 缺陷 | 根因 | 修法 |
|---|---|---|---|
| 1 | 带空格的 `[exit code: 0]` 被判成失败 | `exit code:\s*(?!0\])` 的 `\s*` 可回退到零个空格，lookahead 先失败后成功 | 改成 `\[exit code:\s*(-?\d+)\]` 捕获组取数字再比对 |
| 2 | 结构化非零退出被当作通过 | 只读 `isError`，不看结果体 | `structuredNotProof()`：只有显式 `exitCode === 0` 才算通过 |
| 3 | `promoted` / 后台任务被当作通过 | 同上 | `kind: 'promoted' \| 'background'` 一律不算通过 |
| 4 | 缺状态被当作通过 | 同上 | `exitCode` 缺失视为未知，不算通过 |
| 5 | 超时 / 取消 / 信号 / 沙箱拒绝被当作通过 | 同上 | `timedOut` / `aborted` / `stopped` / `signal` / `sandbox.denied` 逐项拦 |
| 6 | `dispatch-start` 只存名和路径，`run_in_background` 丢失 | 起始事件未保存 arguments | start 事件也写 `callArguments`；结算不带参数时回落 |
| 7 | 无关失败被说成「同一修法」 | 只数末尾连续失败 | 新增 `repeatedIdea`：工具+命令+目标全同才归因同一修法 |

保留的不变行为：根层去重（只 depth 1 进时间轴）、前轮隔离、纯文档编辑豁免、
每轮最多两次提醒、`maxSteersPerTurn` 语义。

## 三、P1 技能目录：改了什么

文件：`lib/skill-catalog.mjs`、`lib/skill-manager.mjs`、`lib/skill-catalog-history.mjs`

- 新增 `catalogSelection()`，返回 `{ entries, total, truncated }`；`catalogEntries()` 保留为薄封装。
- `truncated` 一路上传：`catalogText()` 的更新头不再写 `This complete catalog`，
  并追加一行 `Only the first 500 of N matching skills are listed here. The catalog is capped…`。
- `catalogSource()` 与 `readCatalogSource()` 承载 `truncated`；`catalogDigest()` 把它作为盐，
  所以「被截断的 500 条」与「恰好 500 条」是两个不同目录。
- `incomplete`（发现失败）与 `truncated`（条数上限）保持两个独立事实，互不掩盖。

## 四、实测证据

### 4.1 反例对照（同一份测试，两个实现）

```
# 修复前（git show HEAD:lib/stack-loop.mjs）
ℹ tests 24   ℹ pass 17   ℹ fail 7

# 修复后
ℹ tests 24   ℹ pass 24   ℹ fail 0
```

修复前失败的 7 条正是缺陷 1、2、3、4、6、7 与 JSON 文本块形态，说明测试打在了真问题上。

### 4.2 技能目录三档

`test/skill-catalog-truncation.test.mjs` 8 项：

- 499 → 499 条、`truncated=false`
- 500 → 500 条、`truncated=false`、消息仍写 `This complete catalog`
- 501 → 500 条、`truncated=true`、消息写 `Only the first 500 of 501`，不再自称完整

另有 2 项 manager 级集成测试确认 501 个技能经 `agent/pre-step` 发布时 source 带 `truncated: true`。

### 4.3 全量与派生自检

```
npm test          → tests 530, pass 529, fail 0, skipped 1
node scripts/check.mjs → exit 0
  officialTopLevelRows 24 / environmentsChecked 10 / peerPackages 2
```

### 4.4 打包与隔离宿主

```
npm pack                → dsh-deep-ptc-stack-2.6.9.tgz
  total files 166 / package size 608.6 kB / shasum 7a0c2fc219a9aeb77f66dc1bbb7a86ca306650fc
```

隔离宿主（`lib/preview.mjs`，`/tmp/deep-ptc-preview-WnAyFa`）：

| 检查 | 结果 |
|---|---|
| 插件安装 | `dsh-deep-ptc-stack` 出现在 profile 依赖里并被 `node_modules` 链接 |
| 技能资产 | `skills/` 29 个目录就位 |
| 预设注册 | `agent-preset-registry.selectedDefault: deep-ptc-stack` |
| 卸载守卫 | `id: deep-ptc-stack-uninstall-guard`、`presetId: deep-ptc-stack` 均进入合成树 |
| Web 服务 | `--dump-config` 退出 0；`dsh web` 起在 127.0.0.1:35827 |

宿主运行时下直接加载修复后的模块（Electron Node **24.21.0** / Electron **44.7.0**）：

```
{"evidenceMissing":false,"entries":500,"total":501,"truncated":true,"maxEntries":500}
```

即：带空格的 `[exit code: 0]` 判为成功；501 项目录被截断且 `truncated` 为真。

**注意**：派生预设由 `deriveDeepPtc()` 在运行时注册，`--dump-config` 的静态树里只列官方
四个预设（standard / ptc / minimal / cordis），看不到 `preset-deep-ptc-stack`。这不是失败，
是派生机制本身，截图式的「dump 里没有」不能当作未注册的证据。

## 五、P2 文档：改了什么

| 文件 | 原文 | 问题 | 改后 |
|---|---|---|---|
| README.md / README.en.md | `target: "dsh-deep-ptc-stack"` | 公开 npm 返回 404，按包名装必然失败 | 改为本地目录与 `npm pack` 产物两条实走路径，并写明未发布 |
| README.md / README.en.md | 「每一件都改已有行，不新增复制行」 | 收尾守卫是新增行 | 改为「前三件改已有行，第四件新增一行」 |
| README.md / README.en.md | 「目录描述上限 = 400」 | 400 配在被禁用的官方行上，实际是 500 | 写明官方行已禁用、实际上限 500，并补条目上限与截断提示 |
| README.md / README.en.md | 「技能正文永不进上下文」 | 与「按需加载正文」自相矛盾 | 改为「未被加载前不进上下文，目录只注入摘要」 |
| README.md / README.en.md | 509 项（508 通过） | 数字过时 | 530 项（529 通过、1 跳过） |
| README.en.md | 「no runtime behavior change」 | 本轮明确改了运行时行为 | 改为明确说明本轮改了守卫判定与目录截断 |
| NOTICE.md | `lib/model.mjs` 四处扩展出现两次 | 重复行 | 删除重复 |
| NOTICE.md | `lib/uninstall-guard.mjs` | 实际路径是子目录 | 改为 `lib/uninstall-guard/index.mjs` |
| NOTICE.md | 同步步骤只提注释标记 | 漏列客户端、审批 watcher、技能目录、卸载守卫 | 重写为「保留清单 + 逐项确认方法 + 验收三步」 |

自查：`grep` 三份文档已无 `508 通过 / 509 项 / 每一件都改已有行 / 永不进上下文 / no runtime behavior change`。

## 六、未验证与限制（如实记录）

1. **P0 宿主联调未做。** 隔离宿主只验证到「插件装得上、预设注册得了、Web 起得来、模块能加载」，
   没有跑「每个组合连续 3 次新建并完成首轮」，也没有做压缩插件 `未装 / 已装 / 显式关闭` 三态。
   `dsh-live-compact` 缺包时宿主是告警降级、持续等待还是触发恢复，仍未实测。
   本机 `bin/dsh` 包装脚本指向 `../MacOS/DeepSeek Harness`（macOS 布局遗留），Linux 上直接用会报
   「没有那个文件或目录」；本轮用等价的 `ELECTRON_RUN_AS_NODE=1 <资源目录>/deepseek-harness --expose-internals
   .../dsh-desktop-host/lib/cli.js` 替代，该包装脚本本身未修。
2. **`--upstream` 严格比较仍会失败。** 本机 `ptc.patch.yml` 与固定样本有 `plan-mode.config.section`
   差异，属环境差异，本轮未改该判定逻辑（不在 P1/P2 范围）。
3. **`st-skill-router` / `st-skill-governance` 不在发行源码里，但人格要求先用。** 本轮只记录，
   未改人格，也未引入这两个技能。
4. **任务卡「每个任务先登记」与只读/仅计划场景的冲突未处理。** 属 P1 第三项，本轮未纳入。
5. 真实 Bash / PowerShell / Zsh 的三种结果形态只在内存重放与真实会话日志片段上验证；
   Windows 路径未验证。

## 七、改动文件

```
lib/stack-loop.mjs                      结果判定、派发参数留存、失败归因
lib/skill-catalog.mjs                   截断事实、消息、source、digest
lib/skill-manager.mjs                   接入 catalogSelection
lib/skill-catalog-history.mjs           digest 带截断盐
test/stack-loop.test.mjs                13 → 24 项
test/skill-catalog-truncation.test.mjs  新增 8 项
test/skill-manager.test.mjs             新增 2 项
README.md / README.en.md / NOTICE.md    口径
```
