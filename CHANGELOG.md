# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
From release 0.1.30 onward, versions follow the project's
[step-based version policy](docs/guides/versioning.md).

## [0.1.51] - 2026-12-30

### Changed

- Make `remnote-cli` card Markdown parsing, rendering, frontmatter handling, and CLI
  help/documentation completely content-agnostic and workflow-agnostic:
  - Remove `card_type` from `CardFrontmatter` and `KNOWN_FRONTMATTER_KEYS` while
    continuing to preserve arbitrary user-supplied custom frontmatter keys.
  - Remove hardcoded section-heading and workflow vocabularies from
    `renderCardMarkdown`, using purely structural heading detection and rendering
    2+ consecutive standalone `[label](remnote://rem/<id>)` lines as Markdown list
    items regardless of section name.
  - Replace workflow-specific examples in `card create --help`, the CLI command
    reference, and `skills/remnote/SKILL.md` with generic content-neutral examples.

## [0.1.50] - 2026-12-29

### Changed

- Redesign `remnote-cli card` to expose exactly four CRUD commands (`card create`,
  `card update`, `card query`, `card delete`) and remove `card replace-answers`,
  absorbing full-card Markdown replacement into `card update`.
- Support both direct inline CLI usage and local human-readable `.md` files
  (`--file <path>` / `--markdown --out <path>`) across all four card commands
  using one unified Markdown contract (YAML frontmatter, `# Question`,
  `## Section`, `[label](remnote://rem/<id>)`, `![alt](url)`, and verbatim
  fenced code blocks).
- `card create --file <path>` rejects files already bound to a `rem_id`, falls back
  to frontmatter metadata (`parent_id`, `source_url`, `tag_ids`, `kb_id`), natively
  creates human-readable cards with code blocks, references, images, and tags, and
  atomically writes `kb_id`, `rem_id`, `card_id`, and `parent_id` back to frontmatter.
- `card update [card-rem-id]` accepts four mutually exclusive modes: `--question`,
  `--answer-rem-id` + `--answer`, `--content`, or `--file <path>` (reading `rem_id`
  and `kb_id` fallback from frontmatter when omitted).
- `card query <card-rem-id...>` adds `--markdown` and `--out <path>` to export a
  single card (skipping protected callouts/portals and resolving native references
  and code blocks) to deterministic human-readable Markdown.
- `card delete [card-rem-id]` adds `--file <path>` to resolve `rem_id` from
  frontmatter and atomically clear `rem_id`/`card_id` after real deletion while
  preserving the local `.md` body.

## [0.1.49] - 2026-12-29

### Added

- Add `remnote-cli card replace-answers <card-rem-id>` to replace all managed
  answers of an existing review card in place from a Markdown file or stdin.
  Supports human-readable Markdown (optional YAML frontmatter, `# Question`,
  `## Section` headings, paragraphs, lists, `[label](remnote://rem/<id>)` native
  links, `![alt](url)` images, and verbatim fenced code blocks) as well as
  official card Markdown. Reuses managed answer Rems in place, marks every answer
  `isCardItem=true`, preserves CardID, review history, owner callouts, portals,
  and non-card children, supports `--update-question`, `--expected-text-hash`,
  and `--dry-run`, and verifies the final state by readback.

## [0.1.48] - 2026-12-27

### Fixed

- Reject comma-joined or whitespace-containing `--tag-ids` values before any
  write. Resolve every requested tag in the active knowledge base, fail closed
  with the affected IDs when a tag is missing or cannot be attached, and verify
  every association by readback.
- Protect literal `<`, `>`, `=`, `::` and `→` text in card question and answer
  updates before Markdown parsing, while preserving native references and the
  existing expected-text-hash guard.

## [0.1.47] - 2026-12-21

### Fixed

- Keep exact native references when `card create` writes multiple cards. Patch
  each created rich-text tree directly instead of applying stateful SDK
  replacements across the full batch, which could reuse a prior target and
  leave a numeric placeholder suffix on later cards.

## [0.1.46] - 2026-12-02

### Changed

- Remove standalone article Markdown detection from `card create`; the command
  accepts only the official `- <question> >>>` card Markdown contract.
- Keep H1-H3 answer-marker normalization and literal-character restoration for
  that single input path.

## [0.1.45] - 2026-12-02

### Added

- Accept one standalone Markdown document as `card create --content`: a unique
  H1 becomes the verbatim-card question, H2/H3 become flat heading answers, and
  `--source-url` attaches the verified native web-link Source.
- Treat multiline-card answer bullets beginning with `#`, `##` or `###` as
  Markdown H1-H3 headings: create flat answer Rems, remove the marker and
  verify the native font size before success.

### Fixed

- Reject H4-H6 headings before any write while preserving `#topic`, `C#` and
  other non-heading hash text literally.

## [0.1.44] - 2026-12-02

### Fixed

- Protect literal `<`, `>`, `=`, `::` and `→` characters inside multiline-card
  answers from the native card parser, then restore their exact rich text.
- Cover comparison and descriptor-like text such as `>10`, `left == right` and
  `Term :: Definition` with card-fidelity regression tests.

## [0.1.43] - 2026-11-30

### Added

- Add project-local `.agents/skills/verify-*` Skills for every top-level
  command family and a router that maps changes to the narrowest formal
  verification.
- Add an executable command-surface oracle that builds the real CLI and
  compares root help, contract, schema, help, completion, risk, Bridge and
  destructive authorization metadata across the complete command tree.
- Verify all offline SDK facts and navigation commands independently, including
  the catalog hash and all 286 capability routes.

### Changed

- Move the existing `verify-remnote-cli` driver from `.cursor/skills/` to the
  tracked `.agents/skills/` project location.

### Tests

- Cover a coherent command family plus missing-action, help/schema mismatch and
  risk/Bridge metadata drift with deterministic fixtures.

## [0.1.42] - 2026-11-30

### Added

- Return structured `cards[]` creation receipts with root, ordered answer, child
  and Card IDs so callers can apply formatting and verify structure without
  matching display titles.

### Fixed

- Protect literal `->` and `→` text inside multiline-card answers during native
  parsing, then restore the exact characters and verify their removal tokens.

## [0.1.41] - 2026-11-30

### Added

- Add `ref create` for replacing one literal label with a native alias reference
  to a card. Reuse alias IDs already present in native references, verify the
  target card and one-write readback, and allow an exact `--alias-id` when the
  SDK cannot recover an unused alias ID.

## [0.1.40] - 2026-11-29

### Added

- Add `rem alias list` and idempotent `rem alias ensure` commands for short
  native aliases. Alias text can then be referenced from `rem update` or
  `card update` content with `[[Alias]]`, while the existing exact-ID
  `[[id:<remId>]]` form remains unchanged and should be used when a reference
  must expose the target card's content instead of the alias text. For a long
  question, target its concise answer or definition Rem directly.

## [0.1.39] - 2026-11-29

- Remove transaction-dependent high-level writes and duplicate state verification commands.
- Make command schemas expose constraints, enum choices, and destructive authorization.
- Return text hashes in inspection and card queries. Verify Tag updates and journal direct tag changes.

## [0.1.38] - 2026-11-29

### Added

- Add a top-level `tag` command group with `create`, `delete`, `update`, and
  `query` actions for the Tag lifecycle and exact-ID inspection.
- Add `card delete`, `card update`, and `card query` alongside `card create`.
  Card updates preserve native card identity and use exact question or answer targets.

### Changed

- Replace `rem search-by-tag` with `tag query`. Tag association changes remain
  under `rem tags update`; no aliases or compatibility shims are kept.
- Replace `rem update-answer` with `card update`.

## [0.1.37] - 2026-11-28

### Changed

- Make `rem delete <rem-id>` delete immediately. Preview now requires explicit
  `--dry-run`, and the command no longer requires `--allow-destructive`, `--apply`,
  or `--expected-title`.

## [0.1.36] - 2026-11-28

### Changed

- Delete descendants leaf-first before the target so RemNote does not stop on a
  native non-empty subtree confirmation. Verify each exact Rem ID and journal the
  complete subtree before the first removal.

## [0.1.35] - 2026-11-28

### Fixed

- Distinguish a native delete confirmation or no-op from a partial subtree
  deletion. Preserve the specific `unknown_outcome` subtype and recovery details
  through the CLI boundary so callers do not mistake an unchanged target for a
  successful delete.

## [0.1.34] - 2026-11-25

### Changed

- Make the explicit empty answer bullet (`  -`) the canonical multiline-card
  separator. Keep accepting a single blank line as convenience, normalize it to
  one explicit separator, and remove blank lines around an explicit bullet.

## [0.1.33] - 2026-11-25

### Fixed

- Make empty section separators in multiline cards native answer items and verify
  their empty text, parent, card-item status and card identity before success.
  An unverified creation returns a non-retryable unknown outcome and recovery IDs.

## [0.1.32] - 2026-11-25

### Changed

- Accept ordinary Markdown in `card create --content`: real newlines and a blank
  line between answer bullets now produce readable section spacing.
- Convert section blank lines to RemNote's empty answer items, collapse repeated
  blanks, and remove leading, trailing and between-card blanks. Generic `rem
  create` behavior remains unchanged.

## [0.1.31] - 2026-11-25

### Fixed

- Accept the exact official marketplace WebSocket Origin
  `https://www.remnoteplugins.com` alongside RemNote's sandboxed-plugin Origin
  `null`. Continue rejecting missing, lookalike and unrelated Origins with HTTP 403.

## [0.1.30] - 2026-11-23

### Added

- Add `rem update --content <text|-> --expected-text-hash <sha256>` for own-text
  replacement without replacing children.
- Add `rem update-answer` with an exact parent card Rem ID, content, and current
  raw text hash. It requires an existing direct card-item child.
- Verify text, parent, children, card-item, CardIDs, creation time, scheduling,
  and available history after one text write. Report unverified writes as unknown
  outcomes without replay. Reuse the existing `rem inspect --fields cards,rawCards`
  facts and shared card snapshot. Keep metadata updates intact.

### Changed

- Adopt `0.<minor>.<step>` releases with steps from `1` through `100`;
  `0.1.100` advances to `0.2.1`.
- Reset the current release line to `0.1.30` across the package, lockfile,
  changelog and executable.

### Removed

- Remove the public `card` group, card plan apply, standalone review statistics,
  task-plan schemas, and task-only executor and capability preflight.
- Remove plan schema discovery from `contract` and the old task-plan integration
  harness. Use `rem create`, `rem update`, `rem update-answer`, and
  `rem inspect --fields cards,rawCards`. Keep low-level `sdk card` inspection.

### Fixed

- Reject `rem update --content` combined with title or alias changes before any
  Bridge execution. Run separate commands for text and metadata updates.

### Versioning

Historical headings below use an earlier version sequence. Their entries are
retained verbatim; their numeric order does not describe the current increment
policy.

## [0.30.1] - 2026-11-23

### Fixed

- Require an exact root for `todo list`. The all-Rem SDK call exceeds the
  Bridge serializer limit on large knowledge bases.
- Report read-only Bridge failures as read failures instead of unknown write
  outcomes.

## [0.30.0] - 2026-11-22

### Changed

- Make `todo list`, `todo complete`, and `todo reopen` use native RemNote
  `isTodo`, `getTodoStatus`, and `setTodoStatus`. TODO tags and TODO text no
  longer identify or update a native TODO.
- Reduce the offline contract to the flashcard task schema.

### Removed

- Remove the `wiki` command and Wiki task plan.
- Remove the Markdown workspace `sync` command and its implementation.

## [0.29.0] - 2026-11-22

### Changed

- Replace flat business commands with stable resource groups: `rem`, `card`, `wiki`, `table`, `todo`, `media`, `journal`, `sync`, diagnostics and `sdk`.
- Move `--kb-id` and `--allow-destructive` from the root parser to the live or destructive leaf commands that use them.
- Rename batch inner-command argv examples and all CLI docs to the new paths without executable legacy aliases.

### Added

- Add guarded `rem delete` with preview, exact-title guard, destructive authorization, durable journal and absence readback.

### Removed

- Old flat paths now fail as unknown commands and include a canonical replacement suggestion where one exists.

## [0.28.4] - 2026-11-22

### Added

- Register all 286 generated SDK methods as real catalog actions so help, schema, contract and completion share one path.
- Add hierarchical `schema --tree`, dotted path resolution and hidden `completion` candidates.

## [0.28.3] - 2026-11-22

### Changed

- Make every command group show help when invoked without a subcommand.
- Return `unknown_subcommand`, `missing_subcommand` and `unknown_group_flag` usage errors with command path, usage and machine-readable suggestions.
- Group root help into Knowledge, Workflow, Diagnostics and Raw SDK sections.

## [0.28.2] - 2026-11-22

### Added

- Generate the SDK method tree offline from versioned Bridge facts. `sdk GROUP --help` and method help no longer require RemNote to be running.
- Add `sdk call <capability-id>` as a raw escape hatch for one supported live capability. The command still enforces the live catalog hash, allowlist, target and destructive rules.

### Changed

- Derive SDK group and command names in the CLI instead of consuming navigation fields from the Bridge.

## [0.28.1] - 2026-11-22

### Changed

- Replace the separate command-policy path map with `CommandCatalog`. Every Commander command registers its path and execution metadata through one entry, and undeclared paths now fail schema generation.
- Distinguish navigation groups from executable actions in command schema and contract output. Groups no longer carry misleading risk or Bridge policy.
- Bump command schema and contract versions to 2 while retaining the version 2 output envelope.

## [0.27.0] - 2026-11-22

### Changed

- Remove artificial flashcard and Wiki task caps on cards, answer lines, patches,
  pages, nodes, aliases, receipts and plan-file size. Large flashcard scaffolds are
  partitioned internally without exposing a user-facing count limit.
- Queue SDK requests when the 32-request in-flight window is full instead of
  rejecting a legitimate burst. Batch exact-ID reads with `findMany`.
- Separate scaffold creation from later binding and content writes. Durably saved
  scaffold IDs become `applied`; a later failure is `partial` and can resume under
  the same idempotency key. Reconcile an unknown scaffold when all exact IDs are
  present and their structure still matches.
- Remove the fixed 45-second command-wide task deadline. Individual SDK calls retain
  their 15-second deadline while long tasks remain durable and resumable.

## [0.26.5] - 2026-11-22

### Added

- Add the offline `contract` command and generated JSON contract for protocol 2, the three Bridge actions, flashcard/Wiki/workspace schemas, required capabilities, receipt statuses, and exit codes. Codex plugins can inspect this contract without RemNote running.

## [0.26.4] - 2026-11-22

### Changed

- Extract shared mutation preconditions, durable started/verified/unknown transitions, and failure classification into `OperationKernel`. Flashcard journals and workspace sync journals now share the same unknown-outcome policy, while retaining their existing publication and verification logic.

## [0.26.3] - 2026-11-22

### Added

- Add a command-local read session for `context` and `inspect`. It de-duplicates exact Rem loads and method/field reads, preserves input order under bounded concurrency, and is cleared after mutations so later commands cannot reuse stale data.

## [0.26.2] - 2026-11-22

### Changed

- Normalize flashcard plans at the schema boundary into unambiguous `create`, `patch`, `reuse`, or explicit `mixed` variants. Irrelevant fields are removed instead of being revalidated in the executor.
- Declare the required official SDK capabilities per plan variant and reject a missing capability before preview reads or the first mutation.

## [0.26.1] - 2026-11-22

### Changed

- Replace string-based Bridge action forwarding with a fixed `get_status`, `get_sdk_capabilities`, and `sdk_call` type registry. Each action binds its payload schema and handler; unknown or malformed requests fail before opening a listener.

## [0.26.0] - 2026-11-22

### Changed

- Replace protocol 1 pairing with protocol 2 zero-configuration startup. The CLI sends `hello` and consumes the Bridge's live `ready` identity containing plugin/SDK versions, catalog hash and active knowledge-base identity.
- Listen only on `127.0.0.1:3002`. Remove the `pair` command, `--port`, token schema, pairing file and persistent connection configuration.
- Accept only the observed RemNote WebSocket Origin `null`; reject missing and unknown Origins with HTTP 403.
- Use canonical increasing request IDs and the Bridge-returned active KB. `--kb-id` is optional explicit validation and never selects a different KB.
- Store metadata-only journals and sync state under `$XDG_STATE_HOME/remnote-cli` or `~/.local/state/remnote-cli`; tests use `REMNOTE_CLI_STATE_HOME`.
- Treat official RemNote scopes as the native permission boundary. CLI `--allow-destructive` remains explicit for destructive operations; Bridge write/destructive settings are gone.

### Removed

- Pairing imports, HMAC challenge code, old plugin-id compatibility, product-version matching, and connection-file settings.

## [0.28.0] - 2026-11-22

### Added

- Add a version 2 command output envelope, structured error types, stable exit
  codes and a dedicated `unknown_outcome` exit. JSON errors go to stderr and
  text output strips terminal control characters.
- Add offline `schema` command discovery. Every Commander path must have one
  risk and Bridge policy, and the generated contract now includes the command
  summary.
- Add read-only `doctor` diagnostics for Node, CLI policy, state directories,
  Bridge identity, protocol, knowledge base, SDK catalog, required capabilities
  and local journal health. `--offline` never opens a socket.
- Add bounded automatic pagination to `search`, `search-by-tag` and
  single-parent `list-children`. Results report completeness, page count, item
  count and the next cursor, while missing or repeated cursors fail as conflicts.

### Changed

- Finalize the source-only distribution path. Remove dead npm publish metadata
  and scripts, add a built-executable smoke gate, and release version 0.28.0.
- Align the repository Agent Skill with the version 2 envelope, structured
  error types, offline doctor, command schema and complete pagination metadata.
- Route every command through one injected CLI runtime so batch no longer replaces
  global console state. Batch returns structured per-command errors and supports
  detection of unsafe unknown write outcomes.
- Rewrite the README as a task-based usage guide covering Bridge and CLI setup,
  connection checks, representative read and task commands, preview/apply and
  unknown-write rules, knowledge-base binding, sync boundaries, and troubleshooting.

### Removed

- Remove npm publish-only metadata and the prepublishOnly hook. The package stays
  private and is installed from source with link-cli.sh.

### Added

- Offline `sync relocate OLD NEW` moves a private vault and rebinds its authoritative
  manifest without touching notes, identities, history or native RemNote. Exact
  inode-bound receipts preserve recoverability through local failure windows;
  unknown locks, pending writes/publication, nested paths, stale destination
  authorities and cross-filesystem moves fail closed. The owned guide path is
  now `.agents/skills/remnote-obsidian/SKILL.md`; the retired name is not an alias.
- Explicit `sync resume DIR --plan-hash HASH` reconstructs the original
  outgoing-only plan, verifies its ordered journal prefix and exact native IDs,
  reuses known created Rems and continues only unattempted steps. Uncertain
  writes are recognized only at their exact after-state, never replayed.
  Missing IDs, changed evidence, incoming/LWW/deletion and unproven effects fail
  closed. Optional SDK tag collection checks created Rems; receipts distinguish
  original-card protection from new Card identities first observed at resume.
  Repeated completion and local publication recovery perform no native writes.
  Empty plain constructors use the native `text: []` default without conflating
  it with `backText: null`; rejected shapes name fields without exposing values.
- Human-readable sync Markdown uses one hidden document-root binding and short
  stable block anchors; ordinary new bullets need no anchor or YAML. Optional
  sparse attributes accept display `title`/`aliases`/`tags` and explicit new
  `text`/`multiline` kinds. Native facts and Card history stay in sealed records,
  with a tracked `.remnote/identity.json` mapping checked against the CLI manifest.
  Missing existing identities fail before connection; moving a file is only layout.
- Offline `sync format DIR` converts a clean, complete, sealed legacy publication
  to the human protocol with no native/backend calls. It preserves original/raw
  bytes and retains displaced source files; edited sources, pending outcomes and
  forged identities are refused. Daily sync has no legacy-format fallback.
- Clean already-human `sync format DIR` may canonically re-render source while
  preserving stable identities, attributes, native/original bytes and clocks.
  Empty plain Rems render as hidden block anchors without an HTML space entity
  or visible placeholder. `already-formatted` now requires an actual no-op.
- Verified multiline answer items stay editable beside read-only reference portals.
  Fresh public SDK portal subtype/membership facts retain unknown/null values;
  compact reference projections preserve all native identities and structural order.
  Proven empty wrappers may be folded, but native reference targets retain visible
  anchors. Search portals are not labeled as automatic backlinks or dynamic queries.
- `sync` is a pure command group. `sync plan DIR` previews and `sync apply DIR`
  plans, validates, applies and verifies in one invocation, with optional exact
  `--plan-hash`. Both select `--scope changed|all` (default `changed`) and repeatable
  exact file/directory `--path` selectors. Root actions and misplaced write flags
  are rejected, not retained as aliases. Explicit deletion is isolated in
  `sync delete DIR --id ID --scope-root ID`, requiring `--apply --plan-hash` and
  existing destructive/live gates for execution.
- Incremental synchronization separates selected outgoing changes, reconciliation
  candidates and verification-only dependencies. Only candidates and actual
  parent-child mutations advance the native baseline; unselected source bytes,
  new unanchored bullets, identity and clocks remain untouched. Whole-vault lint
  and byte freezes still apply. Clean changed/empty selections perform no native
  reads; selected layout-only changes publish offline without consuming another
  pending native plan. Receipts report exact checked IDs/count and mutation steps,
  not an inferred SDK call count. Unknown journals never replay.
- Operation-local source/AST reuse and bounded, ordered read pools remove repeated
  baseline YAML roundtrips and serial file/batch reads. Write and publication
  boundaries still read fresh content hashes, with state checks before replacing
  the authoritative manifest or its mirror. Native writes remain serial.

- `sync plan|apply` and `sync import|status|lint|diff|recover` for a private,
  exact-KB-bound Obsidian vault. The updated design permits edits in both RemNote
  and the shared Markdown files, using a common baseline and per-Rem
  semantic three-way merge. Preview/apply reports incoming, outgoing, converged
  and metadata-only changes; native acceptance remains separate from offline tests.
- Offline `sync read|save` binds guarded local edits to per-Rem content hashes and
  save timestamps without advancing the native baseline. Staged recovery retains
  the original clock; no-op/direct-file edits cannot be retroactively stamped.
- Whole-Rem `version-time-lww` selects the later comparable, hash-bound local/native
  version after archiving both versions immutably. Same-content metadata/review
  drift does not retime observed content; explicit/observed reverts remain new
  versions until publication. Missing/equal/invalid clocks preserve both versions
  as `untrusted-edit-order`. Native `updatedAt` is not a text-only chronology, and
  file mtime is never an ordering signal. Edits to different Rems merge.
  Review history/scheduling remain RemNote-owned, and local snapshots never write
  them back. Absence on either side never implies automatic deletion.
- Stable Obsidian block-ID to Rem-ID mapping and full-path wikilinks, preserving
  native identity across local renames. Sparse attributes are edited in Source mode;
  display aliases/tags and embeds are distinct from native Rem relationships.
  Unsupported or unverified structures, including Portals, remain lossless and read-only.
- Whole-sync offline lint, frozen-plan apply, explicit bounded deletion, preserved
  Rem/card identity and review-history guards. Missing files never imply movement
  or deletion. Obsidian configuration/trash are excluded from content scans and
  frozen plans; normal Obsidian Markdown permissions are supported in a private vault.
- Durable staged snapshot publication with local-only recovery after verified
  writes. Unknown mutation outcomes remain blocked for exact-ID reconciliation,
  without automatic remote replay or an atomicity guarantee.
- Continuous discovery explicitly covers bound IDs only, in public-read batches
  of at most 50, with `globalDiscoveryComplete: false`. Unknown children, missing
  Rems and reparenting are rejected or conflicted; new top-level roots are outside
  scope. Client pre/post revision checks are not server-side atomic CAS.
- A draft opt-in `scripts/sync-agent-acceptance.mjs` driver for serialized, guarded
  live tests in one synthetic subtree, using hidden/tracked identities and incoming /
  mixed-direction, convergence and conflict-preservation checks. Deletion uses
  explicit missing-ID receipts and fresh-root cleanup guards. Its synthetic self-test is offline only; a new native
  run still requires exclusive ownership, a frozen candidate and explicit approval.

- `flashcards apply` plans accept optional `parentRemId`: an existing topic Rem directly under the daily document
  that already carries `tagRemId`. New cards (up to 7 per plan, no title needed) are created as its last direct
  children and get no tag of their own, replacing single-card plans plus `move-note` and tag removal for overflow
  cards. `title` is rejected with it; preflight rejects any other parent before writing; verification checks parent,
  child order, the topic tag and that new cards do not repeat it.

### Fixed

- Flashcard patch-only and reuse-only plans no longer require a daily document,
  HOME root, Term tag, or other new-card creation fields. Existing cards now
  update through exact card/answer identities and text hashes without version or
  daily-location coupling; new-card plans retain the creation-context checks.
- Preserve a successfully returned undefined portal subtype as unclassified `null`,
  while still requiring complete direct membership. Missing or unencoded SDK
  response values fail closed; malformed portal errors expose only the target
  identity and value shapes, not subtype content.
- Remove presentation attributes only for explicitly deleted blocks when publishing
  verified deletions. Pending verified deletions can finish local publication without
  repeating remote mutations; surviving attributes and strict orphan checks remain.
- Keep Obsidian block-ID delimiters literal after trailing native whitespace,
  including line endings and rich-text boundaries. Standard paragraph escaping
  preserves the original whitespace; existing anchors, card types and child order
  remain unchanged.
- Correct the README sync summary to describe guarded local save clocks and
  whole-Rem version-time LWW while retaining conflicts for untrusted ordering;
  no runtime behavior changes.
- Workspace SDK Card history snapshots omit undefined object properties recursively,
  preserving defined JSON values, unknown fields and review order. Only plain or
  null-prototype objects are accepted. Array holes, undefined array elements and
  other non-JSON values still fail validation.
- Workspace aggregate manifests and state mirrors now share bounded 32 MiB
  publication, readback and recovery support; ordinary payloads remain limited
  to 4 MiB. Final serialized sizes, including the publication ledger, are checked
  before staging, and oversized recovery metadata fails before local installation.
- `context`, `inspect --fields markdown` and other reads that render titles no longer fail with
  `richText parameter: Invalid input` on a rendered image. RemNote stores `percent: 0` on images
  after rendering, outside the SDK enum (5/25/50/100; audio 25/50/100). Only the copy passed to
  `richText.toString` / `toMarkdown` drops an invalid `percent` or non-numeric width/height; the
  Rem and the raw `text` in receipts are unchanged.

### Changed

- The agent skill accepts explicit operation-, target- and scope-bound write authorization
  throughout the same task, without a fixed confirmation phrase or routine per-turn reconfirmation.
  Read-only requests, destructive-write gates, status checks, readback and recovery safeguards remain in force.
- Use `main` for the default branch, GitHub Actions push trigger, and repository documentation.
- This CLI is its own repository. The companion plugin is
  [RemNote CLI Bridge](https://github.com/zeefan1555/remnote-cli-bridge)
  (npm name and manifest id `remnote-cli-bridge`, display name RemNote CLI Bridge,
  version 0.25.0). Handshake accepts that id and name, and still accepts
  `zeefan-remnote-sdk-bridge` / RemNote SDK Bridge during the rename. Plugin
  version 0.25.0 is accepted. Compatibility remains protocol 1 and the SDK catalog.

### Added

- `inspect [ids...]` reads generic Rem state in one bridge session: rich-text element
  features (including `code:true` blocks), markdown, card identity hash, tag and parent
  chains, and search-portal query/filter slots. `--fields` and `--summary` limit the read.
  `assert --file` and `inspect --expect` evaluate a small generic rule language.
  Rule failures exit 0 unless `--strict`.
- `powerup get --rem ID --powerup CODE --slot CODE` reads a slot by code or name.
  The CLI maps a known built-in slot code to the SDK slot name (`f` → `Filter`, `q` → `Query`)
  and calls `getPowerupProperty`. Unknown codes are passed through. The plugin does not translate them.
- `assert` and `inspect --expect` report the read's `complete` flag and read errors.
  `ok` is false when a rule fails, the read is incomplete, or any read error is present.
  `--strict` is what makes that a non-zero exit.
- Rule paths accept `[*]` to map every array element (`rems[*].isCardItem`, `rems[*].tags[*].name`).
- `inspect` measures the JSON size once per Rem and overlaps SDK reads in one session
  (bounded in-flight calls, shared ancestor chains, parallel fields). An unrecognized
  portal type is `portalType: null` plus `portalTypeRaw`, and does not fail the read.
  When `complete` is false, top-level `errors` includes each Rem field error.
- Flashcard answer lines accept one code-block segment, `{"code":"<text>","language":"plaintext"}`.
  `language` is optional and defaults to `plaintext`. Apply stores it as one RichText element
  `{i:"m",code:true,language,text}` and sets `isCardItem` so the line is on the card back.
  Applied flashcard receipts add `answerLines` (`key`, `remId`, `isCardItem`, `hasCardStructure`)
  for each written or patched answer line. Preview receipts stay unchanged.
- `batch --file <path|->` runs a JSON array, `{commands:[{argv}]}` object, or JSONL command list
  on one bridge connection and returns per-command results.
- `read` and `list-children` accept multiple Rem IDs. One ID keeps the previous JSON shape;
  several IDs return `results` keyed by ID, including a per-ID error when one lookup fails.

### Fixed

- `batch` treats subcommand help and usage errors as item results, captures `--help` and `--version`
  inside the JSON envelope, and applies `batch --allow-destructive` to inner `sdk` calls.
- Flashcard answer patches and new-card answers hash card facts before the text write and again after
  `setIsCardItem`. A mismatch is not `verified`. The recorded `answerLines` entry keeps `verified: false`
  and `error` `Card identity or history changed while writing an answer line`.
  Patching a code answer back to plain text keeps `isCardItem` true.
- Multi-id `read` and `list-children` results keep an id of `__proto__`.
- Write `TextSegment[]` flashcard questions as native rich text, reject literal bracket references in plain strings,
  and validate question reference targets before any journal or card write.
- Flashcard apply adds the Card Cluster powerup (`cc`) only when the plan sets
  optional `cardCluster: true`, which still requires a title and at least two new
  cards. Omitted or `false` never adds `cc`, and verification does not require it.

### Bounded Wiki Verification And Summaries

- Verify complete affected Wiki page/index/log subtrees per batch; keep final whole-Wiki
  zero-card proof explicit. Receipts declare `verificationScope:affected_objects`.
- Answer-only patches avoid unrelated Wiki/index/partition scans; preserve all write,
  identity, history, reference and recovery guards. Read sibling aliases once per preflight.
- Add output-only `--summary` for flashcards/wiki apply and verify scope, preserving
  scope, hashes, IDs, failures and existing exit semantics without large success detail.

### Grouped Wiki Index Targets

- Add optional per-page `indexParentRemId` for exact root/section insertion,
  retaining existing entry parents and rejecting conflicts before writes.
- Recheck index ancestry before mutations and verify the exact parent on readback;
  preserve full bounded uniqueness scans, write gates and same-key recovery.
- Document impact-based maintenance and commit/push completion in the repository
  agent map. CLI-only changes keep the deployed SDK plugin unchanged.

### Fixed In 0.24.1

- Accept native alias text values without requiring or journaling fictional Rem
  IDs; preserve the owning Rem ID for failed additive-write recovery.

- Reject unsafe native transactions before executing callbacks. Keep additive
  create/journal/insert commands and flashcard tasks usable without them, saving
  known IDs before follow-up writes and stopping on partial or unknown results.
- Preflight native transaction acceptance before creating a fixture; surface the
  restriction in status and document which atomic commands remain unavailable.

### Added

- Guarded desktop-native transaction abort/commit/readback acceptance and CLI-only
  native-card counting; failures preserve exact test IDs and never retry writes.
- Direct per-command loopback sessions with mutual HMAC authentication, exact knowledge-base binding, protocol
  negotiation and a private pairing file. The CLI now owns business workflows, durable task journals and paging.
- Targeted guarded CLI live validation for two flashcards: preview side effects, native card and cluster readback,
  exact HOME classification, and verified same-key replay with unchanged content and review history.

### Changed

- Register the source-built local `remnote-cli` for direct daily use; retain the
  integration wrapper for development suites and report native rollback separately.
- Move into the former combined repository, with shared repository CI/ADRs and
  independent locked dependencies. Preserve upstream attribution and the failed
  native rollback acceptance gate; no runtime behavior changes in this move.
- Show the independent plugin identity and SDK in status output. Adopt the local
  SDK plugin separately, with explicit scope grants and post-restart checks.
- Call the official SDK through the plugin's generated allowlist; compatibility uses the protocol and SDK catalog,
  not matching product versions. Keep native transaction commit acknowledgement and fail-closed unknown outcomes.
- Replace setup, development, recovery and agent guidance with the direct CLI architecture.

### Removed

- MCP HTTP/stdio endpoints, OAuth provider, daemon, MCPB proxy, server-only dependencies, tests and deployment guides.
- The ignored `search-by-tag --timeout-ms` option; unknown options now fail before a live call.

### Fixed

- Use public npm tarballs and repository/package registry settings; prevent private
  developer registry URLs from breaking clean installs outside that network.
- Preserve SDK 0.0.46's undefined default Rem type in generated CLI constants;
  ordinary native card and Wiki nodes no longer fail the retype guard.
- Document the desktop installer's required `localhost` URL and verify saved
  pairing through a live handshake instead of relying on the displayed input.
- Report unsupported plugin handshakes explicitly instead of exposing an internal schema error; reject them before SDK calls.
- Matching bridge inspection now retains extra SDK entity children while rejecting missing or reordered declared
  children; CLI context and verification preserve the full entity scope instead of failing on a complete superset.
- Document the matching Bridge's separate read-only knowledge-base identity permission for task preview/apply;
  existing installations require explicit approval before continuing.

## [0.25.0] - 2026-10-18

### Added

- `flashcards apply` plans accept optional `tags`, keyed by receipt semantic key (`root` or `card:<key>`), each a
  list of existing tag Rem IDs. With `tags`, `homeRootId` and `tagRemId` must be omitted and no implicit HOME rule
  applies: the root is not tagged automatically, HOME ancestry and exclusivity are not checked, and a `parentRemId`
  topic no longer needs to carry a tag (its structure checks remain). Declared tags are written inside the creation
  step before the created-tag baseline, so same-key replay stays verified, and every created Rem must end with exactly
  its declared tags (none if undeclared), reported as `tags` receipt checks. A single-card root is the card itself, so
  `root` and its `card:<key>` must match. Plans without `tags` behave exactly as before.

## [0.24.0] - 2026-10-01

### Added

- Four bounded composites: `context`, `verify scope`, `flashcards apply`, and `wiki apply`, with matching MCP tools
  and bridge actions; the tool surface is now 27. Read-only context supports explicit scopes/tags and selective raw
  content; fresh verification fails closed on incomplete evidence. Task plans default to preview and use exact IDs,
  hash-guarded patches, conservative receipt budgets and metadata-only idempotency receipts with ids/facts.
- Live SDK catalog identity and format 2 metadata caching with exact endpoint/version/hash keys, payload and official
  catalog digest verification, execution-time hash guards, and no offline/KB-content fallback.

### Changed

- Clarify non-atomic read windows, raw content only for explicit remIds, unchanged required WIKI/full-card proof scopes,
  complete-receipt/nonzero failure output, 60-second bridge and 65-second CLI deadlines.
- Composites never look up dates or create daily documents. Existing dailyRemId receives native dailyDocument
  validation, not calendar-freshness proof; callers revalidate intended dates before new batches/after midnight, and
  replay stays on the original diary. Document live gates immediately before mutations, known-created plain/untagged
  Wiki object guards, full bounded grouped-index traversal and explicit section-targeted fallback before writes.
- Align CLI help/skill, MCP playbook, references and guarded integration coverage; regenerate MCPB metadata.


## [0.23.0] - 2026-09-19

### Fixed

- Accept and display the Bridge `folder` Rem classification in MCP schemas, CLI output, stale-state guards, and docs.

## [0.22.0] - 2026-09-19

### Fixed

- Make `outline collapse|expand --root-id` traverse the complete subtree across nested Documents and Portals without
  wrapping presentation-state writes in a blocking data transaction.

## [0.21.0] - 2026-09-19

### Changed

- Document that high-level create, child insertion/replacement, and journal commands automatically collapse newly
  created non-leaf Rems in their containing document or portal context.

## [0.20.0] - 2026-09-18

### Added

- Add `outline collapse|expand` with `--today` or `--root-id`, preview-by-default behavior, transactional updates, and
  per-Rem verification.
- Add `todo list|complete|reopen` for exact-tag discovery and atomic synchronization of native todo state with
  TODO/DONE tags.
- Add `review-stats --today|--root-id|--tag-id` and `search --cards-only --include-review-stats` for incremental
  learning workflows.

### Changed

- Nest Plugin SDK discovery and all 19 namespaces under the single `remnote-cli sdk` command, replacing the former
  `sdk-capabilities` and `sdk-*` root commands without compatibility aliases.

## [0.19.0] - 2026-09-18

### Added

- Add bridge-advertised RemNote Plugin SDK access through `remnote_get_sdk_capabilities`, `remnote_sdk_call`, and 19
  first-level `remnote-cli sdk-*` command groups whose second-level names map to SDK capabilities. Generated help shows
  SDK signatures, safety modes, unsupported reasons, and bounded JSON argument usage.
- Add `remnote_get_review_stats` and `remnote-cli review-stats` for reading native card repetition history and
  scheduling facts without inventing a separate mastery score.
- Add real RemNote alias writes through `remnote_create_note`, `remnote_update_note`, `remnote-cli create`, and
  `remnote-cli update`, with normalization, idempotency, exact removal, Unicode preservation, and MCP/MCPB/CLI parity.

### Changed

- Use a single-maintainer direct-`main` workflow for requested changes in this fork; open pull requests only when the
  user explicitly asks for one or when evaluating external contributions.
- Allow explicitly authorized full-operation sessions to manage the confirmed project-owned daemon and localhost
  Bridge lifecycle while preserving fail-closed handling for unknown listeners.
- Define synchronized minor releases as the compatibility boundary for new bridge/server protocol features while
  preserving patch-level wire compatibility.
- Clarify and validate across MCP, MCPB, and CLI that `remnote_replace_children` removes only direct content children
  while preserving parent identity, title, aliases, document status, tags, and properties.

### Removed

- Remove the redundant bridge capability list and `media.images.v1` negotiation; matching bridge/server minor versions
  now provide the complete protocol contract.

## [0.17.0] - 2026-07-17

### Added

- Add opt-in image metadata to `remnote_read_note` and capability-gated `remnote_get_media` retrieval for
  RemNote-managed PNG, JPEG, GIF, and WebP images using MCP-native image content. Contributed by Charles
  (`@charleseze356`).
- Add confined media-root discovery/configuration through repeatable `--media-root`, `REMNOTE_MEDIA_ROOTS`, and
  `[server].mediaRoots`, with symlink/traversal checks, unique-match resolution, MIME sniffing, and 5 MiB default /
  10 MiB hard inline limits. Contributed by Charles (`@charleseze356`).
- Add `remnote-cli read --include-media-metadata` and overwrite-safe `remnote-cli get-media --output` parity for
  discovering and saving managed images.
- Add `parentRemId` to `remnote_search` input schema and `--parent-id` option to `remnote-cli search` for scoped
  subtree search. Contributed by Twb06.
- Add exact-ID tag/table property writes through `remnote_set_property` and `remnote-cli set-property`, supporting
  text, Rem-reference/select-option, and clear value payloads.
- Add exact inline Rem reference guidance for `[[id:<remId>]]` in markdown-capable write fields across MCP tools,
  `remnote-cli`, and `remnote_get_playbook`.

### Changed

- Require Node.js `22.13.0` or newer, use Node.js 24 LTS for local development, and validate both Node.js 22 and 24 in
  CI now that Node.js 20 is end-of-life.
- Update `remnote_search` tool docs, CLI reference, agent skill guidance, `remnote_get_playbook`, and smoke-test
  instructions for scoped search with `parentRemId` and document cursor limitations.
- Improve live validation fixture setup and failure reporting for persistent RemNote table, tag, and media fixtures
  across MCP, MCPB, CLI, and smoke tests.
- Link the canonical cross-repo pull request validation and adoption workflow for maintainers and coding agents.

### Fixed

- Make Node.js environment checks reject malformed versions cleanly and report a missing `.nvmrc` without leaking
  shell errors.
- Reject empty `parentRemId` values for `remnote_search` instead of treating them as unscoped search.
- Mark structured content node `children` arrays optional in `remnote_search` and `remnote_read_note` output schemas,
  matching bridge responses that omit `children` for leaf nodes. Contributed by Charles (`@charleseze356`).

### Security

- Validate bridge media locators at runtime and read matched files through bounded handles so symlink replacement,
  stale identity, malformed payloads, and files changing during retrieval fail closed.

## [0.16.0] - 2026-06-05

### Added

- Add document-status support through `remnote_set_document_status`, `remnote-cli set-document-status`,
  `remnote_create_note.asDocument`, and `remnote-cli create --as-document`.
- Add discovery-oriented API support for parent-first `ancestors`, compact/full output `view`, `remnote_list_children`,
  and dry-run-first `remnote_move_note`.
- Add advanced RemNote MCP use-case documentation for knowledge-base discovery, tag design, reviewed exact-ID tag
  writes, and strict audit loops.
- Add cursor paging support to `remnote_search`, `remnote_search_by_tag`, `remnote-cli search`, and
  `remnote-cli search-by-tag`, with `hasMore`, `nextCursor`, and explicit snapshot-cap truncation metadata.
- Add bounded per-call bridge wait timeout support for `remnote_search_by_tag.timeoutMs` and
  `remnote-cli search-by-tag --timeout-ms`.
- Add `inlineRefs` metadata to `remnote_search`, `remnote_search_by_tag`, and `remnote_read_note` output schemas so
  clients can follow inline Rem references by exact target Rem ID.
- Add `remnote_search_by_tag.resultMode` and CLI `search-by-tag --result-mode` for direct tagged Rem results while
  preserving context navigation with `matchedRems`.

### Changed

- Update `remnote_get_playbook`, tool docs, and bundled `remnote-cli` skill guidance for document status, hierarchy
  traversal, cursor paging, direct-tag verification, exact-ID writes, and tag/table retrieval workflows.

### Fixed

- Fix bundled CLI runtime mapping for `list-children` and `move-note`.

## [0.15.0] - 2026-05-15

### Added

- Add split RemNote write tools: `remnote_insert_children`, `remnote_replace_children`, and `remnote_update_tags`, plus
  matching `remnote-cli` commands for ordered child insertion, destructive child replacement, and exact-ID tag mutation.
- Add exact-ID tag assignment to `remnote_append_journal` and `remnote-cli journal --tag-ids`.
- Add `remnote-mcp-server daemon` lifecycle commands for detached background startup, status, logs, graceful shutdown,
  duplicate-start protection, stable log routing, and macOS `launchd` login persistence.
- Add `~/.remnote-mcp-server/config.toml` for persistent server and daemon defaults, including ports, host, log levels,
  file logs, and WebSocket request/response JSON Lines logs.
- Add end-user validation guidance for MCP setup checks, including a zero-config agent validation prompt.

### Changed

- Change `tags` output metadata to preserve exact tag Rem IDs plus names as `{ tagRemId, name }` objects.
- Change `remnote_search_by_tag` and `remnote-cli search-by-tag --tag-id` to search by exact tag Rem ID instead of tag
  name or alias lookup.
- Update `remnote_get_playbook` guidance for the split write tools and exact-ID tag fields without expanding the
  playbook shape.
- Limit `remnote_update_note` and `remnote-cli update` to metadata title updates so child and tag writes use focused
  non-duplicative interfaces.
- Change `remnote_create_note` and `remnote-cli create` to use exact tag Rem IDs via `tagRemIds` / `--tag-ids` instead
  of name-based `tags` / `--tags`.
- Generate MCPB manifest tools and fallback tool metadata from the canonical server tool definitions instead of
  maintaining those copies by hand.
- Add daemon startup, status, log, and macOS persistence pointers to installation, configuration, and troubleshooting
  docs.
- Make daemon lifecycle commands launchd-aware on macOS when the LaunchAgent is installed, and document the shared
  control surface.
- Update agent-assisted live integration safeguards so agents preflight port `3001`, refuse to run when an existing
  server is listening, and use `run-agent-integration-test.sh --preflight-only` for the same guard as real live runs.
- Clarify setup documentation for the official bridge plugin, compatible `remnote-mcp-server` versions, and explicit
  `remnote-mcp-server` versus `remnote-cli` documentation targets.

### Fixed

- Keep advertised MCPB Markdown files covered by Prettier format and format-check scripts.
- Keep generated `dist` and `coverage` output out of Vitest test discovery when integration tests are excluded.
- Prevent TypeScript builds from emitting `dist` artifacts when compilation reports errors.
- Normalize `remnote-cli` endpoints ending in `/mcp/` without appending a duplicate `/mcp` path.
- Normalize `remnote-mcp-stdio` endpoints ending in `/mcp/` without appending a duplicate `/mcp` path.
- Bound `remnote-mcp-server` signal shutdown so failed or stuck cleanup exits instead of hanging silently.
- Fix OpenAI/Codex tool registration compatibility by removing top-level JSON Schema composition keywords from
  advertised MCP tool input schemas while keeping server-side validation strict.
- Align MCPB manifest and fallback tool metadata with the split write tools so local Claude Desktop/MCPB clients no
  longer see stale `remnote_update_note` content/tag fields or name-based create tags.
- Tighten runtime validation for split child insertion and tag updates while keeping advertised MCP JSON schemas
  client-compatible.

## [0.14.2] - 2026-05-08

### Changed

- Reject RemNote bridge WebSocket connections that do not send a compatible bridge `hello.version`, with a clearer
  disconnect reason and server log message pointing users to `MCP/OpenClaw Automation Bridge`.
- Added prominent README troubleshooting guidance for wrong or incompatible RemNote Marketplace plugin installs,
  including the related `quentintou/remnote-mcp-bridge#8` report.
- Updated Claude Desktop / Cowork setup docs to clarify that local MCPB works for Cowork in the Claude Desktop app
  when desktop extensions are enabled, while remote connectors remain required for web/mobile, cloud-hosted clients,
  and managed deployments without local MCPB.

## [0.14.1] - 2026-05-08

### Added

- Added a `remnote-local` MCPB package for Claude Desktop that proxies stdio MCP calls to a locally running
  `remnote-mcp-server` Streamable HTTP endpoint without public HTTPS, including setup docs, screenshots, and official
  MCPB references.
- Added `remnote-mcp-server mcpb-path` to print the bundled Claude Desktop extension path after npm installation.
- Added the `remnote-mcp-stdio` executable for local MCP clients that consume stdio servers, including help/version
  output and smoke-test commands in the configuration guide.
- Added Codex TUI and Codex.app configuration documentation covering Streamable HTTP MCP, `remnote-mcp-stdio`, and
  `remnote-cli` skill setup.
- Added MCP protocol compatibility guidance clarifying that `2025-11-25` initialize requests are supported and separate
  from bridge/server package versions.
- Added clearer stdio proxy prerequisites and cross-links between the generic stdio MCP client section and the Codex
  stdio setup example.

### Changed

- Reordered the README AI client setup list to include Codex and prioritize the local Claude Desktop MCPB path before
  remote connector setup.
- Updated documentation and agent repo maps to reflect that the old standalone `remnote-cli` repository is
  discontinued and the maintained CLI lives in this package.

## [0.14.0] - 2026-05-07

### Added

- Bundled the `remnote-cli` executable into the `remnote-mcp-server` package. The package now provides both
  `remnote-mcp-server` and `remnote-cli`.
- Added local `link-cli.sh` and `unlink-cli.sh` helpers for linking both executables during development.

### Changed

- Consolidated CLI installation guidance around `npm install -g remnote-mcp-server`; the old standalone
  `remnote-cli` package is now treated as a legacy migration path.
- Updated agent-assisted and manual integration workflows so the direct MCP and bundled CLI paths run through the
  unified MCP server, with `--suite mcp|cli|all` for targeted reruns.
- Added server-owned CLI command, troubleshooting, demo, and skill documentation.

## [0.13.1] - 2026-05-06

### Changed

- Increased the RemNote bridge request timeout from 5 seconds to 15 seconds.

## [0.13.0] - 2026-04-24

### Added

- Added optional `tags` metadata to `remnote_search`, `remnote_search_by_tag`, and `remnote_read_note` output
  schemas, including structured child nodes.

## [0.12.0] - 2026-04-09

### Added
- Added OAuth 2.1 support (`LocalhostOAuthProvider`) so MCP clients that proactively initiate OAuth, including
  Claude Code with MCP SDK 1.26 and newer, can connect successfully.
- OAuth client registrations and authorization requests are auto-approved locally, tokens stay in memory only, and
  clients re-authenticate automatically after server restart.

### Changed
- Expanded the Claude Desktop / Cowork configuration guide with remote connector setup steps and aligned the docs
  with the current OAuth flow.

### Fixed
- Returned `structuredContent` for tools with `outputSchema`, so strict MCP clients accept successful tool results.
  Thanks to @gasteigerjo for PR #7, which added this support.

## [0.11.0] - 2026-03-27

### Added
- Added the `remnote_read_table` tool for reading Advanced Table data with pagination and column filtering.
- Added a `companion_info` WebSocket handshake so the bridge sidebar can identify a connected MCP server instance and
  show its version.

### Changed
- Changed `remnote_read_table` input validation to require exactly one explicit identifier: `tableRemId` or
  `tableTitle`.

### Fixed
- Hardened `run-agent-integration-test.sh` to build the MCP server before startup, stop the CLI daemon before MCP
  startup, reuse server-log context on timeouts, and stop the MCP server it started after runs.

## [0.10.0] - 2026-03-18

### Documentation

- Updated `README.md` capability and MCP tool summaries to reflect hierarchical markdown and flashcard creation.
- Pointed server setup/troubleshooting docs to the bridge repo's connection lifecycle guide as the canonical connection reference.

## [0.9.0] - 2026-03-17

### Added
- Enhanced `remnote_create_note` with direct hierarchical tree creation and flashcards via RemNote native markdown syntax.

### Changed
- Updated `remnote_create_note` input schema:
  - Made `title` optional (at least one of `title` or `content` must be provided).
- Updated `remnote_create_note` output schema to return plural `remIds` and `titles` arrays.
- Clarified unified create-note docs and added integration coverage for markdown-tree retrieval.

### Documentation

- Clarified across setup guides that MCP clients must use HTTP transport (`http://localhost:3001/mcp`), not `stdio`.
- Updated the startup flow to reflect automatic bridge startup on plugin activation; opening the Automation Bridge
  sidebar panel is now optional for status and manual reconnect.
- Replaced misleading plugin auto-reconnect wording with the current background retry plus manual-`Reconnect` behavior.

### Attribution

- Most of the cross-repo `create_note` / markdown-tree work in this release was implemented by @Twb06.

## [0.8.0] - 2026-03-04

### Added

- Added `replaceContent` support for `remnote_update_note` in MCP input validation and tool schemas.
- Added schema-level validation that rejects `appendContent` + `replaceContent` in one update request.
- Added `remnote_get_playbook`, a read-only MCP tool that returns navigation defaults, content-mode guidance, and a
  short decision tree for MCP agents.
- Added `outputSchema` metadata for `remnote_create_note`, `remnote_update_note`, `remnote_append_journal`,
  `remnote_status`, and `remnote_get_playbook`.

### Changed

- Updated tool reference docs for `remnote_update_note` to document direct-child replace semantics, empty-string clear
  behavior, and bridge write/replace policy gates.
- Updated `remnote_search`/`remnote_read_note`/`remnote_status` tool descriptions to make status-first preflight and
  ID-first traversal recommendations explicit for non-skill MCP clients.
- Refreshed ChatGPT docs screenshots and flow in `docs/demo.md` and
  `docs/guides/configuration-chatgpt.md` with a status-check + synthesis + diff sequence.

## [0.7.0] - 2026-03-01

### Changed

- `remnote_read_note` now accepts `includeContent: "structured"` in MCP input validation and tool schemas, aligning
  server contracts with bridge/CLI structured read traversal.
- `remnote_read_note` output schema now documents optional `contentStructured` for structured mode.

### Fixed

- Stabilized logger coverage runs in CI by enabling automatic directory creation for file logger destinations and
  hardening logger tests against async transport timing races.
- Added/updated unit and integration coverage for `remnote_read_note` structured mode schema validation and request
  pass-through.

## [0.6.0] - 2026-02-25

### Added

- `remnote_status` now includes `serverVersion` and `version_warning`, powered by bridge `hello` handshake tracking to
  surface bridge/server 0.x minor-version mismatches.
- Added `remnote_search_by_tag` with the same content controls as `remnote_search`
  (`includeContent`, `depth`, `childLimit`, `maxContentLength`).
- `remnote_search` and `remnote_read_note` output schemas now include richer bridge metadata:
  `headline`, `aliases`, `parentRemId`, `parentTitle`, and `contentProperties`.
- `remnote_search` now supports `includeContent: "structured"` and returns `contentStructured` payloads for
  downstream navigation.

### Changed

- **BREAKING**: Search/read `includeContent` changed from boolean to string mode
  (`'none' | 'markdown'`; search also supports `'structured'`).
- **BREAKING**: `remnote_read_note` no longer returns `children`; `content` now returns rendered markdown subtree
  output, and `detail` was removed from search/read schemas.
- Default content/query limits changed: read depth now defaults to 5, plus schema defaults for `childLimit` and
  `maxContentLength`.

### Fixed

- `remnote_status` now reports compatibility warnings for legacy 0.5.x bridge plugins that do not send `hello`, by
  falling back to `pluginVersion` from `get_status`.
- Stabilized websocket startup and logger file handling in automated tests to reduce intermittent
  environment-sensitive failures.

## [0.5.1] - 2026-02-24

### Changed

- Improved invalid MCP session error responses to explicitly indicate session reinitialization is required after
  restart/expiry, with structured error metadata for clients and diagnostics.

### Documentation

- Added troubleshooting guidance for Claude Code `Invalid session ID` errors after restarting `remnote-mcp-server`,
  including restart/refresh steps and log checks.

## [0.5.0] - 2026-02-21

### Added

- Added `outputSchema` metadata for `remnote_search` and `remnote_read_note`, including `detail`, `remType`, and
  `cardDirection` response fields for AI clients.
- Search responses now include `detail`, `remType`, and `cardDirection`.
- Added end-to-end integration test tooling with `npm run test:integration` and a standalone `./run-status-check.sh`
  helper.
- Added ChatGPT setup documentation with screenshots and linked it from quick-start/docs navigation.

### Changed

- Increased search default limit from 20 to 50 and maximum limit from 100 to 150.
- Reorganized setup docs to reduce overlap and centralize remote-access guidance.

### Removed

- Removed `preview` from search responses to align with bridge plugin output.

## [0.4.0] - 2026-02-14

### Added

- Host binding configuration for HTTP and WebSocket servers
- `--http-host` CLI option to control HTTP server binding address
- `REMNOTE_HTTP_HOST` environment variable for HTTP server binding
- Support for binding HTTP server to `0.0.0.0` for remote access (Docker, VPS deployments)
- Host validation in CLI with support for localhost, 127.0.0.1, 0.0.0.0, and valid IPv4 addresses

### Changed

- HTTP server can now bind to configurable host address (default: 127.0.0.1)
- Improved logging to show bound host addresses on startup
- Updated all tests to pass host parameters to server constructors

### Security

- WebSocket server host binding enforced to localhost (127.0.0.1) only - cannot be overridden
- Ensures RemNote plugin connection is never exposed remotely

### Documentation

- Streamlined README.md, created `docs/guides/` with focused guides
- Created dedicated configuration guides for each AI client (Claude Code, Accomplish, Claude Cowork)
- Fixed curl examples to include required `Accept: application/json, text/event-stream` header
- Corrected ngrok documentation: clarified 0.0.0.0 is for Docker/VPS, not needed for ngrok
- Enhanced demo documentation with multi-client examples (Claude Code, Accomplish, Claude Cowork)

### Internal

- Fixed intermittent test failures on GitHub Actions caused by race condition between HTTP server start and connection
  readiness
- Fixed intermittent logger test failures on GitHub Actions caused by missing directory creation before file logger
  instantiation

## [0.3.1] - 2026-02-12

### Fixed

- Fixed crash on global installation when `pino-pretty` (devDependency) is unavailable
  - Added graceful fallback to JSON logging when pretty transport initialization fails
  - Logs warning to console when pretty logging unavailable but requested
  - Maintains development experience while ensuring production robustness

## [0.3.0] - 2026-02-12

### Added

- Comprehensive logging infrastructure with Pino logger
- CLI argument parsing with Commander for server configuration
- Configurable log levels (debug, info, warn, error) for console and file output
- Optional file logging with separate log level control
- Optional request/response logging to JSON Lines files for debugging
- Verbose mode (`--verbose`) for quick debug logging enablement
- CLI flags for port configuration (`--ws-port`, `--http-port`)
- Structured logging throughout the application with contextual information
- Debug-level logging for detailed troubleshooting
- Request timing and duration tracking in logs
- Graceful error handling with comprehensive error logging

### Changed

- Startup message now includes version number and port information
- All console.error calls replaced with structured Pino logging
- Server startup sequence now validates configuration before starting services
- Environment variable configuration now validated with better error messages
- Port validation moved earlier in startup process for faster failure feedback

### Dependencies

- Added `pino@^9.6.0` for structured logging
- Added `commander@^13.0.0` for CLI argument parsing
- Added `pino-pretty@^11.0.0` (dev) for human-readable development logs

## [0.2.1] - 2026-02-11

### Added

- `publish-to-npm.sh` script to automate npm publishing workflow with proper error checking
  - Pre-flight checks: git clean, npm authentication, package.json validation
  - Automatic code quality verification via `./code-quality.sh`
  - Package contents verification with `npm pack --dry-run`
  - User confirmation required before actual publish
  - Post-publication git tag creation and push
  - Success summary with next-step reminders (GitHub release, CHANGELOG update)

## [0.2.0] - 2026-02-11

### Changed

- **BREAKING**: Transport refactored from stdio to Streamable HTTP (SSE)
  - Users must start server independently with `npm start` or `npm run dev`
  - Server runs as long-running process on port 3001 (HTTP) and 3002 (WebSocket)
  - Claude Code configuration must use `http` transport type instead of `stdio`
  - Multiple Claude Code sessions can now connect to a single server instance
- TypeScript module resolution changed from "node" to "Node16" for SDK deep imports compatibility
- README.md "Claude Code CLI" section now includes complete `claude mcp` command examples
  - Shows `claude mcp add` command with expected output
  - Shows `claude mcp list` for verifying connection health
  - Shows `claude mcp remove` for unregistering the server
  - Positioned before manual configuration section as recommended approach

### Added

- Multi-agent support: Multiple AI agents can now connect to the same RemNote knowledge base simultaneously
- HTTP MCP server with Streamable HTTP (SSE) transport for session management
- New `REMNOTE_HTTP_PORT` environment variable (default: 3001)
- Express-based HTTP server with JSON parsing middleware
- Session lifecycle management: multiple concurrent MCP sessions with independent state
- Comprehensive HTTP server test suite (15 tests covering initialization, session management, SSE streams, and error
  cases)
- "Two-Component Architecture" section in README.md for consistency with RemNote MCP Bridge documentation

### Dependencies

- Added `express` ^5.2.0 for HTTP server
- Added `@types/express` ^5.0.0 for TypeScript support

### Fixed

- Fixed `remnote_status` tool action name mismatch (server sent 'status', plugin expected 'get_status')

## [0.1.3] - 2026-02-07

### Added

- Demo documentation with screenshot showing Claude Code searching RemNote via MCP Bridge & Server
  - New `docs/demo.md` with visual demonstration
  - Demo section in README.md with preview image
  - Screenshot file: `docs/remnote-mcp-server-demo.jpg`
- npm package badge in README.md linking to npm registry page
- npm installation instructions as recommended installation method in README.md
  - Global installation via `npm install -g remnote-mcp-server`
  - Uninstall instructions for both npm and source installations
- Enhanced troubleshooting section covering both npm and source installation methods

## [0.1.2] - 2026-02-07

### Added

- Documentation of multi-agent limitations in README.md
  - Explains 1:1:1 architecture constraint (one AI agent ↔ one server ↔ one RemNote connection)
  - Details three architectural constraints: stdio point-to-point transport, single-client WebSocket, port binding
  - Provides practical implications and alternative approaches for users needing multiple agents
  - Notes planned migration to HTTP transport (SSE) which would enable multi-agent support
- Comprehensive testing infrastructure with Vitest (95 tests)
  - Unit tests for WebSocketServer, tools, schemas
  - Coverage thresholds enforced (80% lines/functions/statements, 75% branches)
- Code quality tools
  - ESLint with TypeScript-specific rules
  - Prettier for consistent code formatting
  - `./code-quality.sh` script for unified quality checks
- CI/CD integration
  - GitHub Actions workflow running all quality checks on push/PR
  - CI status badge in README
- npm scripts for testing, linting, and formatting
- Test helpers and mock implementations for isolated testing

### Changed

- MCP server version is now dynamically read from package.json instead of being hardcoded in src/index.ts

## [0.1.1] - 2026-02-07

### Added

- README.md now includes explanation of stdio transport architecture and its implications (lifecycle management, message
  protocol, logging constraints)
- AGENTS.md now references `.agents/dev-documentation.md` for documentation guidelines
- AGENTS.md now includes critical reminder to read `.agents/dev-workflow.md` before writing code or docs
- README.md now includes inline verification step for `npm link` using `which` command with concise explanation of what
  npm link creates
- README.md now explains Node.js environment requirement for Claude Code CLI to execute the `remnote-mcp-server` command
- LICENSE file (MIT License)
- Repository, homepage, and bugs fields in package.json for npm registry
- Files field in package.json to explicitly control published files
- prepublishOnly script to ensure build before publishing
- Additional keywords for improved npm discoverability
- Publishing documentation in docs/publishing.md for maintainers

### Fixed

- Version mismatch between package.json (0.1.0) and MCP server declaration (was 1.0.0)
- Corrected critical configuration error in all documentation files that would prevent users from successfully setting
  up the server

### Changed

- **BREAKING**: Documentation now shows correct Claude Code configuration format using `~/.claude.json` with
  `mcpServers` key instead of deprecated `~/.claude/.mcp.json` format
- Completely rewrote README.md for better user experience with comprehensive installation, verification,
  troubleshooting, and usage examples
- Updated AGENTS.md with correct configuration format and deprecation notices
- Updated IMPLEMENTATION.md with correct configuration examples

### Removed

- Deleted CLAUDE_CODE_CONFIG.md (content consolidated into README.md and AGENTS.md to eliminate redundancy)

## [0.1.0] - 2026-02-06

### Added

- Initial release: RemNote MCP Server
- WebSocket server for RemNote plugin bridge
- MCP stdio transport for Claude Code integration
- Six RemNote tools: create_note, search, read_note, update_note, append_journal, status
- Request/response correlation with UUID tracking
- 5-second request timeout handling
- Heartbeat support (ping/pong)
- Single-client connection model
- Graceful shutdown handling (SIGINT/SIGTERM)
- Zod schema validation for all tool parameters
- TypeScript strict mode compilation
- Development mode with hot reload
- Global npm linking support
