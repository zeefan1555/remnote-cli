import { emit } from '../output/runtime.js';
import { Command, Option } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { CliFailure } from '../output/errors.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import { collectPages, paginationOptions } from './pagination.js';
import { applySearchOptions, formatSearchText, registerCommonSearchOptions } from './search.js';
import type { CommandCatalog } from '../spec/command-spec.js';

type TagKind = 'concept' | 'folder';

function createTagText(data: unknown): string {
  const result = data as { kind?: string; remIds?: string[]; titles?: string[] };
  const ids = result.remIds ?? [];
  const titles = result.titles ?? [];
  if (ids.length === 0) return 'No tag created.';
  return ids
    .map(
      (id, index) =>
        `Created ${result.kind ?? 'concept'} tag: ${titles[index] || '(untitled)'} (ID: ${id})`
    )
    .join('\n');
}

export function registerTagCommands(
  program: Command,
  catalog: CommandCatalog,
  parent: Command
): void {
  catalog
    .action(parent, 'create <title>', {
      description: 'Create one Tag as a Concept (default) or Folder',
      risk: 'write',
      bridge: 'required',
    })
    .option('--parent-id <id>', 'Parent Rem ID; omit only when creating a top-level root')
    .addOption(
      new Option('--kind <kind>', 'Tag kind').choices(['concept', 'folder']).default('concept')
    )
    .addHelpText(
      'after',
      [
        '',
        'Creates one exact Tag Rem and reads it back after setting its native type.',
        'Use --kind folder only for taxonomy roots or grouping nodes.',
        'Example: remnote-cli tag create "Node.js CLI" --parent-id HOME_ID',
      ].join('\n')
    )
    .action(async (title: string, opts: { parentId?: string; kind: string }) => {
      const kind = opts.kind as TagKind;
      const format: OutputFormat = program.opts().text ? 'text' : 'json';
      const client = createCommandClient(program);
      try {
        const result = await client.execute('create_tag', {
          title,
          ...(opts.parentId ? { parentId: opts.parentId } : {}),
          kind,
        });
        emit(program, formatResult(result, format, createTagText));
      } finally {
        await client.close();
      }
    });

  catalog
    .action(parent, 'delete <tag-id>', {
      description: 'Delete one exact Tag Rem and all of its descendants',
      risk: 'destructive',
      destructiveAuthorization: 'exact-target',
      bridge: 'required',
    })
    .option('--dry-run', 'Preview deletion without writing')
    .option('--expected-title <text>', 'Require this exact current title')
    .addHelpText(
      'after',
      [
        '',
        'The command deletes by default; use --dry-run to preview.',
        'Deleting a Tag Rem removes its entire native subtree.',
      ].join('\n')
    )
    .action(async (tagId: string, opts: { dryRun?: boolean; expectedTitle?: string }) => {
      const format: OutputFormat = program.opts().text ? 'text' : 'json';
      const client = createCommandClient(program, { allowDestructive: true });
      try {
        const result = await client.execute('delete_tag', {
          remId: tagId,
          dryRun: opts.dryRun === true,
          ...(opts.expectedTitle === undefined ? {} : { expectedTitle: opts.expectedTitle }),
        });
        emit(
          program,
          formatResult(result, format, (data) => {
            const value = data as Record<string, unknown>;
            return `${value.dryRun === true ? 'Preview deletion' : 'Deleted'} Tag ${String(value.title)} [${String(value.remId)}]`;
          })
        );
      } finally {
        await client.close();
      }
    });

  catalog
    .action(parent, 'update <tag-id>', {
      description: 'Change one Tag title, parent, or kind and verify readback',
      constraints: [{ type: 'exactly-one-of', groups: [['title'], ['parentId'], ['kind']] }],
      risk: 'write',
      bridge: 'required',
    })
    .option('--title <text>', 'New Tag title')
    .option('--parent-id <id>', 'New parent Rem ID')
    .addOption(new Option('--kind <kind>', 'New Tag kind').choices(['concept', 'folder']))
    .option('--expected-title <text>', 'Require this exact current title')
    .action(
      async (
        tagId: string,
        opts: { title?: string; parentId?: string; kind?: TagKind; expectedTitle?: string }
      ) => {
        const format: OutputFormat = program.opts().text ? 'text' : 'json';
        const client = createCommandClient(program);
        try {
          const result = await client.execute('update_tag', {
            remId: tagId,
            ...(opts.title === undefined ? {} : { title: opts.title }),
            ...(opts.parentId === undefined ? {} : { parentId: opts.parentId }),
            ...(opts.kind === undefined ? {} : { kind: opts.kind }),
            ...(opts.expectedTitle === undefined ? {} : { expectedTitle: opts.expectedTitle }),
          });
          emit(
            program,
            formatResult(result, format, () =>
              opts.title === undefined
                ? `Updated Tag ${tagId}.`
                : `Renamed Tag ${tagId} to ${opts.title}.`
            )
          );
        } finally {
          await client.close();
        }
      }
    );

  const query = registerCommonSearchOptions(
    catalog.action(parent, 'query', {
      description: 'Query tags on one Rem or Rems carrying one exact Tag',
      constraints: [{ type: 'exactly-one-of', groups: [['tagId'], ['remId']] }],
      risk: 'read',
      bridge: 'required',
      pagination: {
        kind: 'cursor',
        automatic: true,
        arguments: ['all', 'max-pages', 'page-delay'],
      },
    })
  )
    .option('--tag-id <id>', 'Exact Tag Rem ID whose tagged Rems should be returned')
    .option('--rem-id <id>', 'Exact Rem ID whose direct Tags should be returned')
    .addOption(
      new Option('--result-mode <mode>', 'Ancestor targets or direct tagged Rems')
        .choices(['context', 'tagged'])
        .default('context')
    )
    .option('--cursor <cursor>', 'Opaque cursor returned by a previous tag query page')
    .action(async (opts) => {
      const format: OutputFormat = program.opts().text ? 'text' : 'json';
      const client = createCommandClient(program);
      try {
        if (opts.remId) {
          const irrelevant = [
            'resultMode',
            'cursor',
            'limit',
            'contentMode',
            'ancestorDepth',
            'depth',
            'childLimit',
            'maxContentLength',
            'all',
            'maxPages',
            'pageDelay',
          ].filter((name) => {
            const source = query.getOptionValueSource(name);
            return source !== undefined && source !== 'default';
          });
          if (irrelevant.length)
            throw new CliFailure(
              'usage',
              'irrelevant_tag_query_options',
              'Options are only valid with --tag-id: ' + irrelevant.join(', ')
            );
          const result = await client.execute('read_note', {
            remId: opts.remId,
            contentMode: 'none',
            view: opts.view,
          });
          emit(
            program,
            formatResult(result, format, (data) => {
              const value = data as { tags?: Array<{ tagRemId?: string; name?: string }> };
              if (!value.tags?.length) return `No tags on ${opts.remId}.`;
              return value.tags
                .map((tag) => `${tag.name || '(untitled)'} [${tag.tagRemId || 'unknown'}]`)
                .join('\n');
            })
          );
          return;
        }
        const payload: Record<string, unknown> = {
          tagRemId: opts.tagId,
          resultMode: opts.resultMode,
          limit: parseInt(opts.limit, 10),
        };
        if (opts.cursor) payload.cursor = opts.cursor;
        applySearchOptions(payload, opts);
        const result = await collectPages(
          client,
          'search_by_tag',
          payload,
          'results',
          paginationOptions(opts)
        );
        emit(program, formatResult(result, format, formatSearchText));
      } finally {
        await client.close();
      }
    });
}
