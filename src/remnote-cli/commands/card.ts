import { Command } from 'commander';
import type { CommandCatalog } from '../spec/command-spec.js';
import { validateNotFlag, validateTagIdOptions } from './arg-utils.js';
import type { CreateCommandInput } from './create.js';
import { createCommandClient } from '../client/command-client.js';
import { emit } from '../output/runtime.js';
import { CliFailure } from '../output/errors.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import { readContentFileOrStdin } from './content-input.js';
import { CardInputError, prepareCardMarkdown } from '../../business/card-input.js';
import {
  isOfficialCardMarkdown,
  parseCardMarkdown,
  splitCardMarkdown,
  updateCardFileFrontmatter,
  writeFileAtomically,
  type CardFrontmatter,
} from '../../business/card-markdown.js';
import type { CreateCardResult, QueryCardMarkdownResult } from '../../business/rem-adapter.js';

const createHelpText = `
Supports both human-readable card Markdown (--file <path> or --content) and
RemNote's official card text syntax (- Question >>> / two-space answer bullets).
remnote-cli is content-agnostic and imposes no card type or section-name
restrictions: write free-form paragraphs, lists, arbitrary ## headings,
[label](remnote://rem/<id>) links, ![alt](url) images, or fenced code blocks.

Human-readable .md example:

---
parent_id: <PARENT_REM_ID>
source_url: https://example.com/article
tag_ids:
  - <TAG_REM_ID>
---

# Question

## Summary

Concise answer with [reference](remnote://rem/<TARGET_REM_ID>).

## Notes

1. First point
2. Second point

\`\`\`text
verbatim code block (preserves leading spaces)
\`\`\`

When --file <path> is used (not "-"):
- Fails closed if frontmatter rem_id is already set (use \`card update --file <path>\`).
- Falls back to frontmatter parent_id, source_url, tag_ids, and kb_id when CLI flags are omitted.
- After verified creation, atomically writes kb_id, rem_id, card_id, and parent_id back to frontmatter.

Official card text example:

remnote-cli card create \\
  --content '- Question >>>
  - Summary
  - Key point
  -
  - Notes
  - Supporting detail' \\
  --parent-id <PARENT_REM_ID>

Use one empty answer bullet (two spaces followed by a hyphen) between answer
groups in official syntax. A single blank line between answer bullets is
normalized to one separator. Literal <, >, =, :: and → text inside answers is
protected and restored. Answer bullets beginning with #, ## or ### plus a space
are flattened and styled as H1, H2 or H3.

JSON success data includes cards[] with each card root/question, ordered answer
IDs, answer text hashes, child and Card IDs, and non-card child IDs.

Official syntax: https://help.remnote.com/en/articles/9252072-how-to-import-flashcards-from-text`;

function countOfficialCards(normalizedOfficialMarkdown: string): number {
  return normalizedOfficialMarkdown.split('\n').filter((line) => /^- .+ >>>\s*$/.test(line)).length;
}

function prepareCardCreateContent(raw: string, singleCardFilePath?: string): string {
  try {
    if (isOfficialCardMarkdown(raw)) {
      const prepared = prepareCardMarkdown(splitCardMarkdown(raw).body);
      if (singleCardFilePath !== undefined) {
        const cardCount = countOfficialCards(prepared);
        if (cardCount > 1) {
          throw new CliFailure(
            'usage',
            'single_card_file_required',
            `Card file "${singleCardFilePath}" contains ${cardCount} cards; --file <path> supports one card per file (use --content or --file - for multi-card official syntax)`
          );
        }
      }
      return prepared;
    }
    const parsed = parseCardMarkdown(raw);
    if (!parsed.question || !parsed.question.trim()) {
      throw new CardInputError(
        'Human-readable card Markdown requires a top-level "# Question" heading'
      );
    }
    return splitCardMarkdown(raw).body;
  } catch (error) {
    if (error instanceof CardInputError) {
      throw new CliFailure('usage', 'invalid_card_markdown', error.message);
    }
    throw error;
  }
}

export function registerCardCommands(
  program: Command,
  catalog: CommandCatalog,
  parent: Command
): void {
  const createCmd = catalog.action(parent, 'create', {
    description: 'Create review cards from Markdown text or a local .md file',
    constraints: [{ type: 'exactly-one-of', groups: [['content'], ['file']] }],
    risk: 'write',
    bridge: 'required',
  });
  const validateCreate = (value: string) => validateNotFlag(value, createCmd);

  createCmd
    .option(
      '--content <text>',
      'Card Markdown (human-readable or official RemNote card text)',
      validateCreate
    )
    .option(
      '--file <path>',
      'Read card Markdown from a local .md file ("-" for stdin)',
      validateCreate
    )
    .option('--source-url <url>', 'Attach this native web-link Source to every created card')
    .option('--title <text>', 'Optional title for a parent Rem', validateCreate)
    .option('--parent-id <id>', 'Parent Rem ID', validateCreate)
    .option('--tag-ids <tagRemIds...>', 'Exact tag Rem IDs to add')
    .addHelpText('after', createHelpText)
    .action(
      async (opts: {
        content?: string;
        file?: string;
        sourceUrl?: string;
        title?: string;
        parentId?: string;
        tagIds?: string[];
      }) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';
        const cliTagRemIds = validateTagIdOptions(opts.tagIds);

        let rawContent: string;
        let frontmatter: CardFrontmatter;
        if (opts.file !== undefined) {
          rawContent = await readContentFileOrStdin(opts.file);
          frontmatter = splitCardMarkdown(rawContent).frontmatter;
          if (opts.file !== '-' && frontmatter.rem_id) {
            throw new CliFailure(
              'usage',
              'card_already_bound',
              `Card file "${opts.file}" already has rem_id "${frontmatter.rem_id}"; use \`remnote-cli card update --file ${opts.file}\` instead`
            );
          }
        } else {
          rawContent = opts.content as string;
          frontmatter = splitCardMarkdown(rawContent).frontmatter;
        }

        const singleCardFilePath =
          opts.file !== undefined && opts.file !== '-' ? opts.file : undefined;
        const preparedContent = prepareCardCreateContent(rawContent, singleCardFilePath);
        const parentId = opts.parentId ?? frontmatter.parent_id;
        const sourceUrl = opts.sourceUrl ?? frontmatter.source_url;
        const tagRemIds =
          cliTagRemIds && cliTagRemIds.length > 0
            ? cliTagRemIds
            : frontmatter.tag_ids && frontmatter.tag_ids.length > 0
              ? validateTagIdOptions(frontmatter.tag_ids)
              : undefined;
        const effectiveKbId = (program.opts().kbId as string | undefined) ?? frontmatter.kb_id;

        const payload: CreateCommandInput = {
          content: preparedContent,
        };
        if (sourceUrl) payload.sourceUrl = sourceUrl;
        if (opts.title) payload.title = opts.title;
        if (parentId) payload.parentId = parentId;
        if (tagRemIds && tagRemIds.length > 0) payload.tagRemIds = tagRemIds;

        const client = createCommandClient(program, effectiveKbId ? { kbId: effectiveKbId } : {});
        try {
          const result = (await client.execute('create_card', payload)) as CreateCardResult;
          let output: CreateCardResult & { filePath?: string } = result;
          if (opts.file !== undefined && opts.file !== '-') {
            const createdCard = result.cards?.[0];
            const kbId = result.kbId ?? client.knowledgeBaseId() ?? effectiveKbId;
            const resolvedParentId = createdCard?.parentId ?? parentId;
            const patch: Partial<CardFrontmatter> = {};
            if (kbId) patch.kb_id = kbId;
            if (createdCard?.remId) patch.rem_id = createdCard.remId;
            if (createdCard?.cardIds?.[0]) patch.card_id = createdCard.cardIds[0];
            if (resolvedParentId) patch.parent_id = resolvedParentId;
            try {
              await updateCardFileFrontmatter(opts.file, patch);
            } catch (error) {
              throw new CliFailure(
                'unknown_outcome',
                'card_file_writeback_failed',
                `Created card in RemNote, but failed to update frontmatter in "${opts.file}": ${error instanceof Error ? error.message : String(error)}`,
                {
                  retryable: false,
                  hint: 'Do not rerun card create; record the returned remId and cardIds in the file frontmatter manually.',
                  details: {
                    remId: createdCard?.remId ?? result.remIds?.[0],
                    cardIds: createdCard?.cardIds ?? [],
                    filePath: opts.file,
                  },
                  cause: error,
                }
              );
            }
            output = { ...result, filePath: opts.file };
          }
          emit(
            program,
            formatResult(output, format, (data) => {
              const r = data as { remIds?: string[]; titles?: string[]; filePath?: string };
              const ids = r.remIds || [];
              const titles = r.titles || [];
              if (ids.length === 0) return 'No Rems created.';
              const lines = titles.map(
                (t, i) => `Created: ${t || '(untitled)'} (ID: ${ids[i] || 'unknown'})`
              );
              if (r.filePath) lines.push(`Updated frontmatter: ${r.filePath}`);
              return lines.join('\n');
            })
          );
        } finally {
          await client.close();
        }
      }
    );

  const deleteCmd = catalog.action(parent, 'delete [card-rem-id]', {
    description: 'Delete one exact card-generating Rem and its answer subtree',
    risk: 'destructive',
    destructiveAuthorization: 'exact-target',
    bridge: 'required',
  });
  const validateDelete = (value: string) => validateNotFlag(value, deleteCmd);

  deleteCmd
    .option(
      '--file <path>',
      'Read rem_id from a local card .md file; clears rem_id and card_id on delete',
      validateDelete
    )
    .option('--dry-run', 'Preview deletion without writing')
    .option('--expected-title <text>', 'Require this exact current card question/title')
    .addHelpText(
      'after',
      [
        '',
        'The command deletes by default; use --dry-run to preview.',
        'Pass <card-rem-id>, --file <path> (with frontmatter rem_id), or both (must match).',
        'On real deletion with --file <path>, the local .md file is preserved with rem_id and card_id removed.',
        'The exact Rem must currently generate at least one native card.',
      ].join('\n')
    )
    .action(
      async (
        cardRemId: string | undefined,
        opts: { file?: string; dryRun?: boolean; expectedTitle?: string }
      ) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';
        let targetRemId = cardRemId;
        let effectiveKbId = program.opts().kbId as string | undefined;
        let fileFrontmatter: CardFrontmatter | undefined;

        if (opts.file !== undefined) {
          const raw = await readContentFileOrStdin(opts.file);
          const { frontmatter } = splitCardMarkdown(raw);
          fileFrontmatter = frontmatter;
          if (
            cardRemId !== undefined &&
            frontmatter.rem_id !== undefined &&
            cardRemId !== frontmatter.rem_id
          ) {
            throw new CliFailure(
              'usage',
              'card_rem_id_mismatch',
              `Positional card Rem ID "${cardRemId}" does not match frontmatter rem_id "${frontmatter.rem_id}" in "${opts.file}"`
            );
          }
          targetRemId = cardRemId ?? frontmatter.rem_id;
          effectiveKbId = effectiveKbId ?? frontmatter.kb_id;
        }

        if (!targetRemId) {
          throw new CliFailure(
            'usage',
            'missing_card_rem_id',
            'Provide <card-rem-id> or --file <path> with frontmatter rem_id'
          );
        }

        const client = createCommandClient(program, {
          allowDestructive: true,
          ...(effectiveKbId ? { kbId: effectiveKbId } : {}),
        });
        try {
          const inspected = await inspectCard(client, [targetRemId]);
          const result = (await client.execute('delete_rem', {
            remId: targetRemId,
            dryRun: opts.dryRun === true,
            ...(opts.expectedTitle === undefined ? {} : { expectedTitle: opts.expectedTitle }),
          })) as Record<string, unknown>;

          let output: Record<string, unknown> = result;
          if (opts.dryRun !== true && opts.file !== undefined && opts.file !== '-') {
            const deletedCardIds = extractInspectedCardIds(
              inspected,
              targetRemId,
              fileFrontmatter?.card_id
            );
            try {
              await updateCardFileFrontmatter(opts.file, {}, ['rem_id', 'card_id']);
            } catch (error) {
              throw new CliFailure(
                'unknown_outcome',
                'card_file_writeback_failed',
                `Deleted card ${targetRemId} in RemNote, but failed to clear frontmatter in "${opts.file}": ${error instanceof Error ? error.message : String(error)}`,
                {
                  retryable: false,
                  hint: 'Do not rerun card delete; manually remove rem_id and card_id from the file frontmatter.',
                  details: {
                    remId: targetRemId,
                    cardIds: deletedCardIds,
                    filePath: opts.file,
                  },
                  cause: error,
                }
              );
            }
            output = { ...result, filePath: opts.file };
          }
          emit(
            program,
            formatResult(output, format, (data) => {
              const value = data as Record<string, unknown>;
              return `${value.dryRun === true ? 'Preview card deletion' : 'Deleted card'} ${String(value.title)} [${String(value.remId)}]`;
            })
          );
        } finally {
          await client.close();
        }
      }
    );

  const updateCmd = catalog.action(parent, 'update [card-rem-id]', {
    description:
      'Update a review card question, one existing answer, or all managed answers from Markdown',
    constraints: [
      {
        type: 'exactly-one-of',
        groups: [['question'], ['answerRemId', 'answer'], ['content'], ['file']],
      },
    ],
    risk: 'write',
    bridge: 'required',
  });
  const validateUpdate = (value: string) => validateNotFlag(value, updateCmd);

  updateCmd
    .option('--question <text|->', 'Replace the card question; "-" reads stdin')
    .option('--answer-rem-id <id>', 'Exact existing answer child Rem ID')
    .option('--answer <text|->', 'Replace the answer; "-" reads stdin')
    .option(
      '--content <text>',
      'Replace all managed answers from inline Markdown (human-readable or official)',
      validateUpdate
    )
    .option(
      '--file <path>',
      'Replace all managed answers from a local .md file ("-" for stdin); reads rem_id from frontmatter when omitted',
      validateUpdate
    )
    .option(
      '--update-question',
      'Also update the card question when present in Markdown (--content/--file mode)'
    )
    .option(
      '--expected-text-hash <sha256>',
      'Current raw text hash (required for --question/--answer; optional guard for --content/--file)'
    )
    .option(
      '--dry-run',
      'Preview planned updates/creates/deletes without writing (--content/--file mode)'
    )
    .addHelpText(
      'after',
      [
        '',
        'Four mutually exclusive update modes:',
        '1. --question <text|-> (requires <card-rem-id> and --expected-text-hash)',
        '2. --answer-rem-id <id> --answer <text|-> (requires <card-rem-id> and --expected-text-hash)',
        '3. --content <text> (requires <card-rem-id>; optional --update-question, --expected-text-hash, --dry-run)',
        '4. --file <path> (reads rem_id and kb_id fallback from frontmatter; optional --update-question, --expected-text-hash, --dry-run)',
        '',
        'Whole-card Markdown modes (--content / --file) reuse existing managed answer Rems in place,',
        'mark every answer isCardItem=true, preserve CardID, review history, owner callouts, portals,',
        'and non-card children, and verify the final state by readback.',
      ].join('\n')
    )
    .action(
      async (
        cardRemId: string | undefined,
        opts: {
          question?: string;
          answerRemId?: string;
          answer?: string;
          content?: string;
          file?: string;
          updateQuestion?: boolean;
          expectedTextHash?: string;
          dryRun?: boolean;
        }
      ) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';

        if (opts.question !== undefined || opts.answerRemId !== undefined) {
          if (!cardRemId) {
            throw new CliFailure(
              'usage',
              'missing_card_rem_id',
              '<card-rem-id> is required with --question or --answer'
            );
          }
          if (!opts.expectedTextHash) {
            throw new CliFailure(
              'usage',
              'missing_expected_text_hash',
              '--expected-text-hash is required with --question or --answer'
            );
          }
          if (opts.updateQuestion || opts.dryRun) {
            throw new CliFailure(
              'usage',
              'invalid_option_combination',
              '--update-question and --dry-run are only supported with --content or --file'
            );
          }
          const client = createCommandClient(program);
          try {
            await inspectCard(client, [cardRemId]);
            if (opts.question !== undefined) {
              const content = await resolveCardText(opts.question);
              const result = await client.execute('update_note', {
                remId: cardRemId,
                content,
                expectedTextHash: opts.expectedTextHash,
              });
              emit(
                program,
                formatResult(result, format, () => `Updated card question ${cardRemId}.`)
              );
              return;
            }
            const content = await resolveCardText(opts.answer!);
            const result = await client.execute('update_answer', {
              remId: opts.answerRemId,
              cardId: cardRemId,
              content,
              expectedTextHash: opts.expectedTextHash,
            });
            emit(
              program,
              formatResult(result, format, () => `Updated card answer ${opts.answerRemId}.`)
            );
          } finally {
            await client.close();
          }
          return;
        }

        // Whole-card Markdown replacement mode (--content or --file).
        let rawContent: string;
        let resolvedCardRemId = cardRemId;
        let effectiveKbId = program.opts().kbId as string | undefined;

        if (opts.file !== undefined) {
          rawContent = await readContentFileOrStdin(opts.file);
          const { frontmatter } = splitCardMarkdown(rawContent);
          if (
            cardRemId !== undefined &&
            frontmatter.rem_id !== undefined &&
            cardRemId !== frontmatter.rem_id
          ) {
            throw new CliFailure(
              'usage',
              'card_rem_id_mismatch',
              `Positional card Rem ID "${cardRemId}" does not match frontmatter rem_id "${frontmatter.rem_id}" in "${opts.file}"`
            );
          }
          resolvedCardRemId = cardRemId ?? frontmatter.rem_id;
          effectiveKbId = effectiveKbId ?? frontmatter.kb_id;
        } else {
          rawContent = opts.content as string;
        }

        if (!resolvedCardRemId) {
          throw new CliFailure(
            'usage',
            'missing_card_rem_id',
            'Provide <card-rem-id> or --file <path> with frontmatter rem_id'
          );
        }

        const client = createCommandClient(program, {
          allowDestructive: true,
          ...(effectiveKbId ? { kbId: effectiveKbId } : {}),
        });
        try {
          await inspectCard(client, [resolvedCardRemId]);
          const result = await client.execute('replace_card_answers', {
            cardId: resolvedCardRemId,
            content: rawContent,
            ...(opts.updateQuestion ? { updateQuestion: true } : {}),
            ...(opts.expectedTextHash !== undefined
              ? { expectedTextHash: opts.expectedTextHash }
              : {}),
            ...(opts.dryRun ? { dryRun: true } : {}),
          });
          emit(
            program,
            formatResult(result, format, (data) => {
              const v = data as Record<string, unknown>;
              const prefix = v.dryRun === true ? 'Preview card update' : 'Updated card answers';
              return `${prefix} for ${String(v.cardRemId)}: updated=${String(v.updatedCount)} unchanged=${String(v.unchangedCount)} created=${String(v.createdCount)} deleted=${String(v.deletedCount)} protected=${Array.isArray(v.preservedProtectedIds) ? v.preservedProtectedIds.length : 0}`;
            })
          );
        } finally {
          await client.close();
        }
      }
    );

  const queryCmd = catalog.action(parent, 'query <card-rem-id...>', {
    description: 'Read native card facts or export a card as human-readable Markdown',
    risk: 'read',
    bridge: 'required',
  });
  const validateQuery = (value: string) => validateNotFlag(value, queryCmd);

  queryCmd
    .option('--descendants <n>', 'Include descendants to this depth (0-20)', '1')
    .option('--markdown', 'Render a single card as human-readable Markdown')
    .option(
      '--out <path>',
      'Write rendered Markdown atomically to a local .md file (implies --markdown)',
      validateQuery
    )
    .action(
      async (
        cardRemIds: string[],
        opts: { descendants: string; markdown?: boolean; out?: string }
      ) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';
        const descendants = Number(opts.descendants);
        if (!Number.isInteger(descendants) || descendants < 0 || descendants > 20)
          throw new CliFailure(
            'usage',
            'invalid_descendants',
            '--descendants must be 0 through 20'
          );

        const markdownMode = opts.markdown === true || opts.out !== undefined;
        if (markdownMode && cardRemIds.length !== 1) {
          throw new CliFailure(
            'usage',
            'invalid_markdown_query',
            '--markdown and --out accept exactly one <card-rem-id>'
          );
        }

        const client = createCommandClient(program);
        try {
          if (markdownMode) {
            const result = (await client.execute('query_card_markdown', {
              cardRemId: cardRemIds[0],
            })) as QueryCardMarkdownResult;
            if (opts.out !== undefined) {
              await writeFileAtomically(opts.out, result.markdown);
              emit(
                program,
                formatResult(
                  { ...result, outPath: opts.out },
                  format,
                  () => `Wrote card ${result.remId} to ${opts.out}`
                )
              );
              return;
            }
            emit(
              program,
              formatResult(result, format, () => result.markdown.trimEnd())
            );
            return;
          }

          const result = await inspectCard(client, cardRemIds, descendants);
          emit(program, formatResult(result, format, formatCardQueryText));
        } finally {
          await client.close();
        }
      }
    );
}

type CardClient = ReturnType<typeof createCommandClient>;
type CardInspectResult = {
  complete?: boolean;
  errors?: unknown[];
  rems?: Array<{ id?: string; cards?: unknown[]; rawCards?: unknown[]; missing?: boolean }>;
};

async function inspectCard(
  client: CardClient,
  remIds: string[],
  descendants = 0
): Promise<CardInspectResult> {
  const result = (await client.execute('inspect_state', {
    remIds,
    descendants,
    fields: [
      'text',
      'textHash',
      'backText',
      'cards',
      'rawCards',
      'parent',
      'children',
      'type',
      'isCardItem',
      'hasCardStructure',
    ],
  })) as CardInspectResult;
  const byId = new Map((result.rems ?? []).map((rem) => [rem.id, rem]));
  if (result.complete === false || (result.errors?.length ?? 0) > 0)
    throw new CliFailure('conflict', 'card_query_incomplete', 'Card query is incomplete');
  for (const remId of remIds) {
    const rem = byId.get(remId);
    if (!rem || rem.missing || !Array.isArray(rem.cards) || rem.cards.length === 0)
      throw new CliFailure(
        'conflict',
        'not_a_card',
        `Rem ${remId} does not generate a native card`
      );
  }
  return result;
}

function extractInspectedCardIds(
  inspected: CardInspectResult,
  remId: string,
  fallbackCardId?: string
): string[] {
  const rem = inspected.rems?.find((entry) => entry.id === remId);
  const ids = (rem?.cards ?? [])
    .map((card) => {
      if (typeof card !== 'object' || card === null) return undefined;
      const record = card as { id?: unknown; _id?: unknown };
      if (typeof record.id === 'string' && record.id.length > 0) return record.id;
      if (typeof record._id === 'string' && record._id.length > 0) return record._id;
      return undefined;
    })
    .filter((id): id is string => id !== undefined);
  if (ids.length > 0) return ids;
  return fallbackCardId ? [fallbackCardId] : [];
}

async function resolveCardText(value: string): Promise<string> {
  return value === '-' ? readContentFileOrStdin('-') : value;
}

function formatCardQueryText(data: unknown): string {
  const result = data as CardInspectResult;
  return (result.rems ?? [])
    .map(
      (rem) =>
        `${rem.id ?? ''} cards=${Array.isArray(rem.cards) ? rem.cards.length : 0} rawCards=${Array.isArray(rem.rawCards) ? rem.rawCards.length : 0}`
    )
    .join('\n');
}
