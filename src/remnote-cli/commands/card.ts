import { Command } from 'commander';
import type { CommandCatalog } from '../spec/command-spec.js';
import { validateNotFlag, validateTagIdOptions } from './arg-utils.js';
import { executeCreate, type CreateCommandInput } from './create.js';
import { createCommandClient } from '../client/command-client.js';
import { emit } from '../output/runtime.js';
import { CliFailure } from '../output/errors.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import { readContentFileOrStdin } from './content-input.js';
import { prepareCardMarkdown } from '../../business/card-input.js';

const helpText = `
Content uses one Markdown contract: RemNote's official card text syntax.
Examples:

remnote-cli card create \\
  --content '- Question >>>
  - Why
  - Reason
  -
  - How
  - Action' \\
  --parent-id <PARENT_REM_ID>

Use one empty answer bullet (two spaces followed by a hyphen) between answer
groups. card create verifies
that it becomes an empty native answer item. A single blank line between answer
bullets remains accepted and is normalized to one separator. Leading, trailing
and multi-card blank lines are removed.
If creation or verification fails, read the reported IDs before another write.

One --content value may contain multiple cards. RemNote's native parser determines
the card direction and type; do not pass a separate card-type option. Use
[[id:<remId>]] for exact native references.

Literal <, >, =, :: and → text inside multiline-card answers is protected from
the card parser and restored in the same answer Rem.

Answer bullets beginning with #, ## or ### followed by a space are flattened and
styled as H1, H2 or H3. The prefixes are removed after creation. Four or more
heading levels are rejected. Tokens such as #topic and C# without a following
space remain literal text.

When --source-url is provided, card create attaches one verified native Source
link to every created card root. It does not change the content syntax.

JSON success data includes cards[] with each card root/question, ordered answer
IDs, answer text hashes, child and Card IDs, and non-card child IDs. Apply answer
styling or verification by these exact IDs instead of matching returned titles.

For WWH concept cards or GRAI retrospective cards, follow the installed RemNote
card-format Skill and lint the reviewed text before calling this command.

Official syntax: https://help.remnote.com/en/articles/9252072-how-to-import-flashcards-from-text`;

export function registerCardCommands(
  program: Command,
  catalog: CommandCatalog,
  parent: Command
): void {
  const subprogram = catalog.action(parent, 'create', {
    description: 'Create review cards from official Markdown card text',
    risk: 'write',
    bridge: 'required',
  });
  const validate = (value: string) => validateNotFlag(value, subprogram);

  subprogram
    .requiredOption('--content <text>', 'RemNote official card text', validate)
    .option('--source-url <url>', 'Attach this native web-link Source to every created card')
    .option('--title <text>', 'Optional title for a parent Rem', validate)
    .option('--parent-id <id>', 'Parent Rem ID', validate)
    .option('--tag-ids <tagRemIds...>', 'Exact tag Rem IDs to add')
    .addHelpText('after', helpText)
    .action(async (opts) => {
      const tagRemIds = validateTagIdOptions(opts.tagIds);
      const payload: CreateCommandInput = {
        content: prepareCardMarkdown(opts.content as string),
      };
      if (opts.sourceUrl) payload.sourceUrl = opts.sourceUrl;
      if (opts.title) payload.title = opts.title;
      if (opts.parentId) payload.parentId = opts.parentId;
      if (tagRemIds && tagRemIds.length > 0) payload.tagRemIds = tagRemIds;
      await executeCreate(program, payload, 'create_card');
    });

  catalog
    .action(parent, 'delete <card-rem-id>', {
      description: 'Delete one exact card-generating Rem and its answer subtree',
      risk: 'destructive',
      destructiveAuthorization: 'exact-target',
      bridge: 'required',
    })
    .option('--dry-run', 'Preview deletion without writing')
    .option('--expected-title <text>', 'Require this exact current card question/title')
    .addHelpText(
      'after',
      [
        '',
        'The command deletes by default; use --dry-run to preview.',
        'The exact Rem must currently generate at least one native card.',
      ].join('\n')
    )
    .action(async (cardRemId: string, opts: { dryRun?: boolean; expectedTitle?: string }) => {
      const format: OutputFormat = program.opts().text ? 'text' : 'json';
      const client = createCommandClient(program, { allowDestructive: true });
      try {
        await inspectCard(client, [cardRemId]);
        const result = await client.execute('delete_rem', {
          remId: cardRemId,
          dryRun: opts.dryRun === true,
          ...(opts.expectedTitle === undefined ? {} : { expectedTitle: opts.expectedTitle }),
        });
        emit(
          program,
          formatResult(result, format, (data) => {
            const value = data as Record<string, unknown>;
            return `${value.dryRun === true ? 'Preview card deletion' : 'Deleted card'} ${String(value.title)} [${String(value.remId)}]`;
          })
        );
      } finally {
        await client.close();
      }
    });

  catalog
    .action(parent, 'update <card-rem-id>', {
      description: 'Update one card question or one existing answer by exact IDs',
      constraints: [{ type: 'exactly-one-of', groups: [['question'], ['answerRemId', 'answer']] }],
      risk: 'write',
      bridge: 'required',
    })
    .option('--question <text|->', 'Replace the card question; "-" reads stdin')
    .option('--answer-rem-id <id>', 'Exact existing answer child Rem ID')
    .option('--answer <text|->', 'Replace the answer; "-" reads stdin')
    .requiredOption(
      '--expected-text-hash <sha256>',
      'Current raw text hash of the question or answer'
    )
    .addHelpText(
      'after',
      [
        '',
        'Use either --question, or both --answer-rem-id and --answer.',
        'Question updates preserve the card and answer subtree.',
        'Answer updates require an existing direct card-item child.',
        'Failed readback is an unknown outcome; inspect the exact IDs before retrying.',
      ].join('\n')
    )
    .action(
      async (
        cardRemId: string,
        opts: {
          question?: string;
          answerRemId?: string;
          answer?: string;
          expectedTextHash: string;
        }
      ) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';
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
      }
    );

  catalog
    .action(parent, 'replace-answers <card-rem-id>', {
      description: 'Replace all managed answers of an existing review card from Markdown',
      constraints: [{ type: 'exactly-one-of', groups: [['content'], ['contentFile']] }],
      risk: 'destructive',
      destructiveAuthorization: 'exact-target',
      bridge: 'required',
    })
    .option('--content <text>', 'Markdown card content (human-readable or official card text)')
    .option('--content-file <path>', 'Read Markdown card content from UTF-8 file ("-" for stdin)')
    .option('--update-question', 'Also update the card question when present in the Markdown')
    .option('--expected-text-hash <sha256>', 'Require this exact current card question textHash')
    .option('--dry-run', 'Preview planned updates/creates/deletes without writing')
    .addHelpText(
      'after',
      [
        '',
        'Accepts human-readable Markdown (optional YAML frontmatter, # Question, ## Section,',
        'paragraphs, lists, ![alt](url) images, [label](remnote://rem/<id>) links, and verbatim',
        'fenced code blocks) or official RemNote card text (- Question >>> / two-space bullets).',
        'Reuses existing managed answer Rems in place, marks every answer isCardItem=true,',
        'preserves CardID, review history, owner callouts, portals, and non-card children,',
        'and verifies the final state by readback.',
      ].join('\n')
    )
    .action(
      async (
        cardRemId: string,
        opts: {
          content?: string;
          contentFile?: string;
          updateQuestion?: boolean;
          expectedTextHash?: string;
          dryRun?: boolean;
        }
      ) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';
        const content =
          opts.contentFile !== undefined
            ? await readContentFileOrStdin(opts.contentFile)
            : (opts.content as string);
        const client = createCommandClient(program, { allowDestructive: true });
        try {
          await inspectCard(client, [cardRemId]);
          const result = await client.execute('replace_card_answers', {
            cardId: cardRemId,
            content,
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
              const prefix = v.dryRun === true ? 'Preview replace answers' : 'Replaced answers';
              return `${prefix} for ${String(v.cardRemId)}: updated=${String(v.updatedCount)} unchanged=${String(v.unchangedCount)} created=${String(v.createdCount)} deleted=${String(v.deletedCount)} protected=${Array.isArray(v.preservedProtectedIds) ? v.preservedProtectedIds.length : 0}`;
            })
          );
        } finally {
          await client.close();
        }
      }
    );

  catalog
    .action(parent, 'query <card-rem-id...>', {
      description: 'Read native card facts and answer children by exact Rem ID',
      risk: 'read',
      bridge: 'required',
    })
    .option('--descendants <n>', 'Include descendants to this depth (0-20)', '1')
    .action(async (cardRemIds: string[], opts: { descendants: string }) => {
      const descendants = Number(opts.descendants);
      if (!Number.isInteger(descendants) || descendants < 0 || descendants > 20)
        throw new CliFailure('usage', 'invalid_descendants', '--descendants must be 0 through 20');
      const client = createCommandClient(program);
      try {
        const result = await inspectCard(client, cardRemIds, descendants);
        emit(
          program,
          formatResult(result, program.opts().text ? 'text' : 'json', formatCardQueryText)
        );
      } finally {
        await client.close();
      }
    });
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
