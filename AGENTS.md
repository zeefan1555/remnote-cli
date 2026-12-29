# Agent Map

This repository is `remnote-cli`. The companion plugin is
[RemNote CLI Bridge](https://github.com/zeefan1555/remnote-cli-bridge)
(manifest id `remnote-cli-bridge`).

```text
CLI commands <-> protocol 2 loopback WebSocket <-> RemNote CLI Bridge <-> SDK
```

## Design principle

The plugin exposes only atomic RemNote SDK capabilities (one SDK method per bridge call, args passed through). All composition, argument normalization, verification and workflow logic lives in this CLI. CLI commands stay generic (no flashcard/workflow-specific concepts).

The bridge must not contain composition, translation, workarounds or business logic, and should rarely change. The CLI composes multiple atomic plugin calls.

## Ownership And Contracts

- `src/remnote-cli/`: command parsing, output, connection and private state.
- `src/business/`: composition, inspection, write journals and recovery.
- `src/schemas/`: Zod input/output contracts.
- [RemNote CLI Bridge](https://github.com/zeefan1555/remnote-cli-bridge): generated official SDK allowlist, serialization, live permissions and exact KB binding. Native transactions are disabled by ADR 0003.
- [Architecture](docs/architecture.md) and [approved ADR](docs/adr/0001-direct-cli.md).

Business changes belong in the CLI and must not require a plugin update when the
needed SDK capability already exists. No MCP transport, proxy, daemon, remote
endpoint, compatibility shim or product-version matching is maintained.
Callbacks, private SDK methods and persistent SDK object handles are not supported.

The CLI binds fixed `127.0.0.1:3002`, accepts the exact WebSocket Origins `null`
and `https://www.remnoteplugins.com`, sends protocol 2 `hello`, and consumes the
Bridge's live `ready` identity.
There is no pairing command, token file, endpoint setting, port setting, persistent
connection config, or Bridge write gate. Compatibility is protocol 2 plus the SDK
catalog, not matching product versions. `--kb-id` is validation only.

The trust boundary is the current operating-system user. Exact Origin checking
admits RemNote's sandboxed and marketplace plugin hosts while rejecting missing,
lookalike and unrelated browser origins; it does not isolate native local processes
that can forge headers.

`rem alias list|ensure` manages native text aliases without inventing IDs; short
references are written through existing `rem update` or `card update` content as
`[[Alias]]`. `rem create` creates generic Rems; `card create|update|query|delete`
provides the four-command review-card CRUD surface for both inline CLI usage and
local human-readable `.md` files (YAML frontmatter + `# Question` + `## Section` +
`[label](remnote://rem/<id>)` + `![alt](url)` + verbatim fenced code blocks).
`rem update --content` and single-field `card update` require current raw-text hashes
and verify card identity, scheduling, and available history. `rem inspect --fields cards,rawCards` reads
these facts. Generic low-level `sdk card` inspection remains separate.
Unknown write outcomes must not be replayed automatically.
Required proof scopes cannot be narrowed merely to pass.

## Verification

Command-family changes start with the matching project Skill under
`.agents/skills/verify-<command>/SKILL.md`. The router at
`.agents/skills/verify-remnote-cli/SKILL.md` links every top-level family. Run the
full formal surface check with
`node .agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs --all`.
It builds the current checkout, uses isolated state, and verifies the complete
help, contract, schema, completion, risk, Bridge, and SDK navigation surface
without connecting to RemNote.

```bash
npm run typecheck
npm run check:version
npm run check:sdk-constants
./code-quality.sh
npm run build
```
Version changes follow [the versioning policy](docs/guides/versioning.md). Keep
`package.json`, `package-lock.json` and the current `CHANGELOG.md` heading aligned.

If Node is unavailable, first run `source ./node-check.sh`.
SDK constants are generated from the installed official declaration files; do not
hand-edit generated files or load the browser SDK runtime in Node.

Daily operations and installed-command smoke checks invoke `remnote-cli` directly.
Development integration suites require explicit authorization and use this wrapper:

```bash
./run-agent-integration-test.sh --preflight-only
./run-agent-integration-test.sh --yes
./run-agent-integration-test.sh --yes --command status
./run-agent-integration-test.sh --yes --transactions-only
```

Read [integration testing](docs/guides/integration-testing.md) before live actions.
Preflight checks the fixed loopback port before any build or mutation. The wrapper
never stops listeners or starts a daemon. Identify an occupied port before acting;
under explicit full-operation authority, record, stop and later restore only a
confirmed project-owned obsolete companion. Never stop unrelated services.
The maintainer explicitly requested replacing the daily command with this build.
Successful local registration keeps the RemNote CLI Bridge plugin and direct CLI
installed, the old plugin disabled and MCP autostart disabled; installation/smoke
failure restores the recorded prior environment. Native rollback remains failed,
not waived as a test result. Record source/build hashes and restart smoke evidence.

Reload changed plugin code through Computer Use before live verification, subject
to its action-time confirmation rules. Preserve real test IDs and recovery plans.
Stop on partial/unknown writes and reconcile them before another batch. Do not
access the RemNote database directly. Unit mocks are not native persistence proof.

## Documentation And Delivery

Keep this map, the [CLI reference](docs/guides/remnote-cli-command-reference.md),
[read receipts](docs/guides/read-receipts.md), [state verification](docs/guides/state-verification.md)
and [agent skill](skills/remnote/SKILL.md) aligned with behavior. Protocol changes
belong in this repository and in
[remnote-cli-bridge](https://github.com/zeefan1555/remnote-cli-bridge). Record
functional and documentation changes in `CHANGELOG.md`.

Use this repository's quality and build commands and its GitHub Actions CI.
Record release versions according to [the versioning policy](docs/guides/versioning.md).
The original fork adoption workflow is historical guidance for the original forks,
not this repository's delivery contract; do not modify those forks or their PRs.
Commit and push to this repository are authorized. Package publication is not
authorized. Local registration is separately authorized by the ADR amendment;
it does not establish full native acceptance. Preserve dirty work and upstream licenses.
