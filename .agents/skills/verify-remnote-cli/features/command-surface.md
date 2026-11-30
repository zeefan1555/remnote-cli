# 命令表面

用户看到的命令必须同时出现在根帮助和机器可读发现入口中，并带有相同安全元数据。

## Sub-features

- `surface-contract` `contract` 输出的命令清单与提交的 `cli-contract.generated.json` 完全一致。
- `surface-schema` 普通 schema 汇总、单命令 schema 和 schema 树描述同一组路径。
- `surface-help` 根帮助、group help 和 action help 对路径及 usage 的描述一致。
- `surface-completion` 隐藏补全入口返回同一父路径下的直接非隐藏子命令。
- `surface-policy` 每条 action 的 `risk`、`bridge` 和 `destructiveAuthorization` 与维护快照一致。

## Driving it

```bash
node .agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --all
```

维护快照在 `command-surface.json`。它是有意的独立 oracle；新增、删除或改变命令安全元数据时，必须审阅相应差异并更新该快照。

## Failure reading

- 缺命令：注册、contract 生成或 help/补全边界漏项。
- usage 不一致：schema 与 Commander 的 action 边界漂移。
- risk/bridge/destructiveAuthorization 不一致：安全策略漂移，先检查是否会绕过写入或破坏性保护。
- 生成 contract 不一致：运行 `npm run generate:cli-contract` 后重新审阅，不手工改生成文件。

## Bound

验证不连接 Bridge，不执行需要真实 RemNote 的 action；它只证明当前构建和 SDK facts 下公布表面的可达性与元数据一致性。
