---
name: verify-rem
description: 正式验证 remnote-cli 的 rem 命令族及其 help、schema、contract 和安全元数据；改动该入口或提 PR 前使用。
---

# rem 命令族

本 Skill 校验 普通 Rem（nested read/write/destructive）。它从冷启动开始，使用仓库源码构建真实 CLI 后，只读枚举该命令族；不需要 RemNote Bridge，不连接真实知识库。

## 性质

`rem` 在根帮助、contract、schema 树、命令 help 和补全中必须具有完全相同的路径、类型、风险、Bridge 需求和破坏性授权，并且每个公布的 action 都必须可解析。

## 用户危害

若该命令族只被公布却无法解析，Agent 会误判操作不存在；若风险或授权元数据不一致，Agent 可能在缺少必要保护时执行写操作或破坏性操作。

## 运行

在仓库根执行：

```bash
node .agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --group rem
```

脚本会构建当前 worktree、使用临时 `REMNOTE_CLI_STATE_HOME`，退出码 0 才表示通过。

## 覆盖

本组共 26 个公布条目：

- `rem`
- `rem alias`
- `rem alias ensure`
- `rem alias list`
- `rem children`
- `rem children insert`
- `rem children list`
- `rem context`
- `rem create`
- `rem delete`
- `rem document`
- `rem document status`
- `rem inspect`
- `rem move`
- `rem outline`
- `rem outline collapse`
- `rem outline expand`
- `rem powerup`
- `rem powerup get`
- `rem read`
- `rem search`
- `rem tags`
- `rem tags update`
- `rem update`
- `rem verify`
- `rem verify scope`

脚本还检查根帮助位置、单命令 schema、schema 树、直接子命令 help 和补全候选。

同步提交：`1601505fe66375d9cc0d1bc14239e9b8d0d6214f`。

## 边界

这里证明的是测试提交和当前 SDK facts 下的完整命令表面一致性，不证明真实 RemNote 持久化、权限或每个运行参数的业务结果。真机读写仍由集成测试或人工验收证明。

## 失败时

先读第一个错误：缺路径表示注册或生成漏项；usage/help 不一致表示命令边界失真；risk、bridge、destructiveAuthorization 不一致表示安全契约漂移。修复命令实现或预期的有意变更后重跑本 Skill，并把同步提交更新为已经确认的新代码提交。
