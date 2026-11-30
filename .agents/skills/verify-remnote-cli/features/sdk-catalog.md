# SDK 目录

`sdk` 把版本固定的 RemNote Plugin SDK facts 暴露成低层命令。用户必须能从离线 help 看到与当前 facts 完全对应的命令，且在调用前知道模式和风险。

## Sub-features

- `sdk-facts-hash` `sdkCatalogHash` 必须等于 catalog schema、版本和全部 capabilities 的 SHA-256。
- `sdk-navigation` 286 个 capability ID 必须生成 286 个唯一 CLI 路径。
- `sdk-metadata` capability mode 映射为 read/write/destructive，所有低层命令都要求 Bridge。
- `sdk-help` 每个导航 action 的 help 必须包含 capability ID、status、mode 和 SDK 签名。

## Driving it

```bash
node .agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --group sdk
```

验证器独立从 `src/remnote-cli/spec/sdk-facts.generated.json` 推导导航路径，不复用产品生成函数，因此可以抓住产品导航漏项。

## Bound

离线验证不证明 Bridge 的实时 catalog 与本地 facts 相同，也不执行 286 个真实 SDK 调用。连接后的 catalog mismatch 仍由 `status`、`doctor` 和集成测试处理。
