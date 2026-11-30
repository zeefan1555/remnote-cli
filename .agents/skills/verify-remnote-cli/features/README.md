# remnote-cli 验证地图

本目录是验证 remnote-cli 用户可见行为的维护源。先读本索引，再按 feature 文件操作。插件仓库是 [remnote-cli-bridge](https://github.com/zeefan1555/remnote-cli-bridge)。

## 基线

- 仓库根运行 `.agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --all` 检查完整命令表面。
- 构建、单测、代表性 CLI 和离线 doctor 运行 `.agents/skills/verify-remnote-cli/scripts/verify.sh all`；node ≥ 22.13。
- 临时 `REMNOTE_CLI_STATE_HOME`，不碰真实状态目录和已安装的 remnote-cli。
- 用 `dist/remnote-cli/index.js` 驱动。

## 证明与跳过

- 记录命令、输出（token 打码）、退出码。
- 需要 RemNote 插件的读写路径记 not-run，不以单测冒充。

## Features

- [CLI 表面](./cli-surface.md)：构建、单测、版本和代表性帮助。
- [命令表面](./command-surface.md)：contract、schema、help、补全和风险元数据的一致性。
- [SDK 目录](./sdk-catalog.md)：SDK facts、哈希与 286 个低层导航入口。
- [连接状态](./connection-status.md)：`doctor --offline` 的离线边界。
- [Rem 卡片文本与检查](./rem-card-text.md)：原生文本创建、题面和答案更新、复习事实回读。
