# CLI 表面

用户安装后能看到版本、全部命令和各 action 帮助；构建与单测是任何改动的基线。

## Sub-features

- `cli-build` `npm run build` 产出可执行入口。
- `cli-unit` vitest 全部通过。
- `cli-help` `--version`、`--help` 和全部已公布 action 的 `--help` 正常输出。

## How to get to it (user POV)

- `remnote-cli --version`、`remnote-cli --help`、`remnote-cli card create --help`、`remnote-cli card update --help`、`remnote-cli rem create --help`、`remnote-cli rem update --help`、`remnote-cli rem inspect --help`、`remnote-cli schema rem.search`、`remnote-cli sdk card --help`

## Driving it with verify.sh

Preconditions:

- node ≥ 22.13。

- **构建。** `verify.sh build`，日志末尾 tsc 无错误、退出码 0。
- **单测。** `verify.sh unit`，日志含 `Test Files  N passed`。
- **帮助。** `verify.sh cli` 做代表性检查；`verify-command-groups.mjs --all` 枚举全部 action 的 help、单命令 schema 和分组补全。旧 apply 工作流返回 `unknown_subcommand` 和 exit 2。

## Gotchas

- node 20 能编译但不满足 engines；单测和运行用 node ≥ 22.13。
