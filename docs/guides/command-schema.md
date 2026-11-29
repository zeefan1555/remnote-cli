# Command schema

`remnote-cli schema` is the offline source for command discovery.

Every command registers through `CommandCatalog`. The catalog records each path once
and separates navigation groups from executable actions. Positional arguments,
options and defaults are read from the Commander command created by that same
registration, so help and schema cannot drift.

## List commands

```bash
remnote-cli schema
```

Each summary contains the exact command path and its `group` or `action` kind.
Every row also includes its root `helpSection`. Actions include risk, Bridge
requirement, dynamic SDK marker and cursor pagination metadata when applicable.

## Inspect one command

```bash
remnote-cli schema rem.search
remnote-cli schema rem.powerup.get
remnote-cli schema sdk rem
remnote-cli schema sdk.rem.object-get-children-rem
remnote-cli schema sdk.rem --tree
```

The result includes usage, an object-shaped CLI input schema, required fields,
global options, output streams and the command risk policy.

Input constraints use `exactly-one-of` or `at-least-one-of` with groups of
property names. Every property in a selected group is required. The command
registration supplies these constraints and validates them before execution.
Commander enum choices appear in each property as `enum`.

Destructive actions declare `destructiveAuthorization`. The default `flag`
mode exposes `--allow-destructive`. Exact-target Rem, card, and Tag deletion
use `exact-target`, require no authorization flag, and retain destructive risk.

Dots and spaces are equivalent. `--tree` renders the command hierarchy beneath
the selected group. The default tree omits raw SDK commands. Use
`schema sdk --tree` for that subtree.

## Completion candidates

`completion` is a hidden machine command backed by the same catalog. It accepts
the same dotted or space-separated path and returns direct child candidates:

```bash
remnote-cli completion sdk
remnote-cli completion sdk rem object-get
remnote-cli --text completion sdk rem object-get
```

Shell adapters can consume the text mode. The catalog data model does not change
if another shell integration is added later.

## Contract relationship

`remnote-cli contract` includes the command summary. The complete per-command
input schema stays available through `remnote-cli schema PATH`.

The checked-in generated contract test fails when a Commander command bypasses the
catalog, when an action lacks policy, or when generated output is stale.

## Generated SDK commands

Every SDK method is a concrete action generated from the versioned SDK facts shipped
with the CLI. Its risk comes from the SDK mode, and Rem or Card object methods require
`--target-id`. Group and method help works offline. Execution checks the live catalog
hash, target requirements and supported status exposed by the active SDK.

`sdk call <capability-id>` accepts one supported capability from the live catalog.
It does not bypass the Bridge allowlist, destructive approval or target-ID rules.
