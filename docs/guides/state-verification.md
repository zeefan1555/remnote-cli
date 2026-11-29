# State verification

`rem inspect` reads generic Rem state. `rem verify scope` is the verification action.
Neither command reads RemNote's local database.

## Read current state

```bash
remnote-cli rem inspect REM_ID --descendants 1
remnote-cli rem inspect REM_ID --fields textHash,cards,rawCards
```

`textHash` is the SHA-256 of current raw rich text. Use it as the
`--expected-text-hash` guard for `rem update` or `card update`.
`cards[].hash` covers card identity and history, not text.
`--fields` limits SDK calls and output. `--summary` omits raw text and Markdown
but retains hashes. Check `complete` and `errors` before relying on an inspection.

Code blocks are rich-text elements with `code:true`, not `rem.isCode`.
Tag ancestors are root-first and exclude the tag itself. Portal queries use slot
`q` and filters use slot `f`. Unclassified types retain `portalTypeRaw`.

## Verify a scope

Save exact IDs and expectations in JSON:

```json
{
  "schemaVersion": 1,
  "inspect": { "schemaVersion": 1, "remIds": ["REM_ID"] },
  "expectations": [
    { "kind": "parent", "remId": "REM_ID", "value": "PARENT_ID" },
    { "kind": "children", "remId": "REM_ID", "value": ["CHILD_ID"], "exact": true }
  ]
}
```

```bash
remnote-cli rem verify scope --expect expectations.json
```

Supported expectations cover parent, type, tags, powerups, references, children,
ancestors, card Rem IDs, and zero cards. Mismatches and incomplete receipts fail
the command. See [read receipts](read-receipts.md) for bounds and receipt fields.
Live reads prove native persistence. Offline mocks do not establish that proof.
