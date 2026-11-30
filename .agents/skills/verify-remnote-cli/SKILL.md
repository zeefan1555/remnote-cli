---
name: verify-remnote-cli
description: 验证 remnote-cli 仓库、总路由各 verify-* 命令族 Skill，并用真实构建产物正式检查 contract、schema、help、补全和 SDK 目录的一致性；改本仓库后或提 PR 前使用。
---

# 验证 remnote-cli

用户界面是 `remnote-cli` 命令行：CLI 在本机回环端口开 WebSocket，RemNote 桌面端里的 [RemNote CLI Bridge](https://github.com/zeefan1555/remnote-cli-bridge) 连上来后才能读写知识库。本 Skill 负责总路由和端到端门禁；每个顶层命令族有独立 Skill，改动落在哪个命令族就运行哪一个。

## 命令路由

| 改动范围 | Skill |
|---|---|
| `batch` | `verify-batch` |
| `card` | `verify-card` |
| 隐藏的 `completion` | `verify-completion` |
| `contract` 或生成契约 | `verify-contract` |
| `doctor` | `verify-doctor` |
| `journal` | `verify-journal` |
| `media` | `verify-media` |
| `ref` | `verify-ref` |
| `rem` 及其子组 | `verify-rem` |
| `schema` | `verify-schema` |
| `sdk`、SDK facts 或导航 | `verify-sdk` |
| `status` | `verify-status` |
| `table` | `verify-table` |
| `tag` | `verify-tag` |
| `todo` | `verify-todo` |
| 根命令边界、多个命令族或发布前 | 本 Skill 的全表面检查 |

## 全表面检查

在仓库根执行：

```bash
node .agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --all
```

脚本会先构建当前 worktree，然后只读驱动构建出的 `dist/remnote-cli/index.js`。它使用临时 `REMNOTE_CLI_STATE_HOME`，不碰真实 journal、snapshot 或连接状态，也不需要已登录的 RemNote。

检查的全部属性是：根帮助、contract、普通 schema 汇总、单命令 schema、schema 树、group help、action help 和隐藏补全入口对同一条命令给出相同路径、类型、风险、Bridge 需求和破坏性授权；SDK facts 的哈希与 286 个 capability 导航也必须逐一对应。

## 构建与运行门禁

更严格的代码门禁仍按仓库约定执行：

```bash
npm run quality
npm run build
npm run test:bin
```

现有离线驱动仍可用于构建、单测、代表性 CLI 和 `doctor --offline`：

```bash
.agents/skills/verify-remnote-cli/scripts/verify.sh all
```

## 证据

命令表面验证器可直接记录回执：

```bash
node .agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --all --evidence /tmp/remnote-cli-surface
```

`manifest.json` 记录当前 head、Node、覆盖命令数和通过状态。PR 报 `outcome=passed`、覆盖数量、验证提交和证据路径。

## 边界

这里证明的是给定提交与 SDK facts 下所有公开命令表面的一致性，不证明真实 RemNote 持久化、Bridge 实时目录、权限和业务结果。需要 Bridge 的读写不由本验证器执行；真机验收使用仓库根的集成测试入口并记录 not-run 或实际证据。

同步提交：`1601505fe66375d9cc0d1bc14239e9b8d0d6214f`。只有当新提交的覆盖代码仍与验证描述一致时，才把它前移。
