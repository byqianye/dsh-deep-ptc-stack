# 检查和同步内置上游

准备 Node.js、Git 2.43 或更新版本。同步脚本使用 Git 的 `merge-tree --write-tree --merge-base`。命令在仓库根目录运行。以下三路来源各自锁定提交和版本。

| 组件 | 同步范围 |
|---|---|
| `deep-ptc` | `lib/`、`src/client/`、`locale/`、`skills/`、`cordis.patch.yml` 及锁文件中的宿主检查脚本 |
| `pstack` | `pstack-skills/` 和 `LICENSE-PSTACK` |
| `live-compact` | `live-compact/` 中的引擎、入口和许可文件 |

## 核对锁定版本

GitHub Actions 的 **Upstream update** 工作流每周一检查三个上游。也可以在 `main` 上手动运行，`component` 默认为 `all`。选择 `deep-ptc`、`pstack` 或 `live-compact` 时，只检查指定上游。

手动运行单组件时，可填写该上游已经发布的 `upstream_tag`，例如 `v1.4.0`。留空时从上游默认分支取候选。两种方式都会将候选的精确提交写入锁文件。

工作流把候选同步与 PR 创建分在两个 job 中。只读的同步 job 在发布门禁运行前上传包含候选补丁与提交信息的不可变 artifact。PR job 仅在门禁通过后启动，核对 artifact 摘要、来源运行和上游管理路径，再应用补丁并创建 PR。

`all` 使用 `automation/upstream-update` 创建或更新指向 `main` 的 PR。单组件使用 `automation/upstream-update-<component>`，每个组件有独立的 PR 分支。运行摘要显示 PR 操作和编号。没有候选更新时，同步 job 摘要说明当前组件没有更新。三路合并有冲突或发布门禁失败时，工作流失败并保留日志。

工作流权限在 GitHub 仓库的 Actions 设置中保持默认的 `Workflow permissions: Read repository contents and packages permissions`。要用 `GITHUB_TOKEN` 创建或更新 PR，还需启用 `Allow GitHub Actions to create and approve pull requests`；这是与默认只读工作流权限分开的开关。关闭该开关时，PR 创建动作会失败。

执行离线漂移检查或从锁定提交重建。重建目标须为未创建的目录。

```bash
node scripts/upstream.mjs verify
node scripts/upstream.mjs rebuild --out /tmp/ptc-upstream-build
```

`verify` 比对受管文件的内容、执行位和补丁摘要。`rebuild` 取回精确提交，应用补丁并验证同一份清单。`lib/client.js` 在重放时由 `scripts/build-client.mjs` 构建。Live Compact 根据上游版本生成内层清单，客户端由融合包统一注册。pstack 检查 catalog 名称、别名和指向 Markdown 文件的相对链接。

`--sources DIR` 从本地 Git 仓库取对象。按组件名存放 `deep-ptc.git`、`pstack.git`、`live-compact.git`。普通检出和裸仓库都可用。候选和锁定提交必须都在仓库里。`verify --sources DIR` 同时核对工作区和实际补丁重放。其它读取上游的命令在省略该选项时使用锁定的 GitHub 仓库。

## 检查候选并在隔离检出更新

1. 执行 `node scripts/upstream.mjs check` 查看远端默认分支。可以选一个组件，使用 `--ref REF` 检查特定版本。读取本地裸仓库时，如果它没有 `HEAD` 提交，传入显式引用。
2. 执行 `node scripts/upstream.mjs diff pstack --ref COMMIT` 试算候选。输出分别列出上游变化、本地定制和合并后的变化。出现冲突时查看输出中的文件及变更类型。
3. 在隔离的干净检出中执行 `node scripts/upstream.mjs sync pstack --ref COMMIT`。换用其它组件时传入表中的名称。同步会拒绝覆盖受管范围内的未提交修改，成功时更新组件文件、补丁和锁文件。用 `git diff --stat` 与 `git status --short` 审查输出和新增文件。
4. 运行项目的构建、测试和发布检查。在隔离 DSH 会话中核对预设和运行时行为。检查候选组件的依赖、许可证和 `NOTICE.md`，确认发布说明与候选一致。

## 恢复同步前的版本

同一 Git 工作区内执行 `node scripts/upstream.mjs rollback`。它将当前锁摘要与 Git 元数据目录中的备份配对，检查所有待还原文件后再写入。回滚前先另存待还原文件上的后续修改，并取消对这些文件的暂存。回滚后执行 `node scripts/upstream.mjs verify`。

文件替换出错时，脚本恢复已写入的文件。如果恢复失败或写入过程中进程被强制终止，工作区根目录可能保留 `.upstream-write/`。结束写入进程后，按其中的 `paths.json` 检查路径和编号对应关系，从 0 开始对应 `<number>.old` 备份。若某条记录的 `existed` 为 `false`，该路径是本次新增文件。若为 `true` 且相应备份已移走，核对脚本是否已经恢复原文件。完成恢复并核对工作区后，将该目录移到工作区之外。

## 记录有意的本地修改

审查改动后，执行 `node scripts/upstream.mjs refresh --sources DIR --accept-local` 更新现有提交上的补丁和文件清单。可在 `refresh` 后加指定组件。刷新会从锁定上游重新生成补丁，再重放一次并比对文件。审查 `upstreams.lock.json` 和 `patches/upstream/` 一起产生的变化。对于客户端模块改动，先运行 `npm run build:client`。
