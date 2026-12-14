# 协作约定

## 分支策略：只有 `main`

本仓库**只保留 `main` 一个分支**，不创建任何其他分支。

- 不开 `dev` / `develop` / `next` / `release/*` / `feature/*` 之类的长期或临时分支。
- 改动直接提交到 `main`，小步提交，一个提交一件事。
- 不建 PR 分支流程。需要评审就在提交信息里写清动机与验证，事后可回溯。
- 不建 tag 之外的发版分支：发版靠 `npm version` 改 `package.json` 的版本号，
  版本历史看 [CHANGELOG.md](CHANGELOG.md)。

这条约定是**刻意的**，不是省事：本包每个版本都要能对着某个确定的 `main` 提交
复现，派生引擎依赖宿主已装的 `ptc.patch.yml`，多一条并行分支就多一份
「这个改动是相对哪个宿主版本验证的」的歧义。

### 这条约定由 hook 强制，不只是文档

GitHub 的分支保护对 **private** 仓库要 Pro 订阅（REST 会返回
`Upgrade to GitHub Pro or make this repository public`）；本仓库已转公开，可以在仓库设置里
开启 main 的分支保护。无论如何，拒绝点仍放在推送前：

```bash
git config core.hooksPath hooks     # 本仓库已设；clone 后需自己执行一次
```

`hooks/pre-push` 遇到任何非 `main` 的分支引用（含删除 `main`）都会拒绝并打印
原因。实测有效：建一个 `test-should-be-blocked` 分支推送会被拦下。

它只是本地闸——`--no-verify` 能绕过，所以这是**约定 + 提醒**，不是安全边界。
真正的保证是你我都遵守这条规则。

## 提交信息

第一行说清「改了什么、为什么」，正文列验证方式。不要写「fix bug」「update」。

## 发版

```bash
npm run prepublish:check   # files / exports / 本地路径发布自检
npm version patch          # 或 minor / major
npm publish                # npm 的 prepack 会跑 check + 完整测试
git push                   # 只推 main
```

`prepublish:check` 是显式执行的发布前检查，不是 npm 自动触发的 lifecycle hook；发布前应单独运行。`npm publish` 会触发 `prepack`，其中执行 `scripts/build-client.mjs --check`、合约/源代码检查和 `node --test`。

## 开发环境

测试直接 import 宿主的 `@deepseek-ai/*` 包，所以先建链：

```bash
npm run link:host          # 自动探测已安装宿主并重建 node_modules/@deepseek-ai 链接
npm test                   # NODE_ENV=development，运行当前完整测试套件
```

宿主升级后旧链接会悬空，重新跑一次 `link:host` 即可。

## 报告问题

本包融合了三个上游 MIT 项目，先看 [NOTICE.md](NOTICE.md) 判断问题该报给谁：

- 派生引擎、运行环境、reachability guard 的问题 → 上游 `lishize20040802-rgb/dsh-deep-ptc-mode`
- `st-*` 技能正文的问题 → 上游 `aicodeking/deepseek-stack`
- 融合本身的接线问题（事件适配、技能根、压缩换行、人格合并）→ 本仓库
