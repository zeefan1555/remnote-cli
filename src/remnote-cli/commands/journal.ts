import { emit } from '../output/runtime.js';
import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import { resolveJournalContent } from './content-input.js';
import { checkPayloadForFlags, validateNotFlag, validateTagIdOptions } from './arg-utils.js';
import type { CommandCatalog } from '../spec/command-spec.js';

export function registerJournalCommand(
  program: Command,
  catalog: CommandCatalog,
  parent: Command
): void {
  const subprogram = catalog.action(parent, 'append [content]', {
    description: "Append to today's journal; new non-leaf Rems are collapsed automatically",
    risk: 'write',
    bridge: 'required',
  });
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .option(
      '--content <text>',
      'Journal entry content (use [[id:<remId>]] for exact references)',
      validate
    )
    .option('--content-file <path>', 'Read journal entry from UTF-8 file ("-" for stdin)', validate)
    .option('--tag-ids <tagRemIds...>', 'Exact tag Rem IDs to add')
    .option('--no-timestamp', 'Omit timestamp prefix')
    .action(async (positionalContent: string | undefined, opts) => {
      const tagRemIds = validateTagIdOptions(opts.tagIds);
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        // Validate shifting for positional content
        checkPayloadForFlags({ content: positionalContent }, program);

        const content = await resolveJournalContent({
          positionalContent: positionalContent as string | undefined,
          optionContent: opts.content as string | undefined,
          contentFile: opts.contentFile as string | undefined,
        });

        const payload: Record<string, unknown> = {
          content,
          timestamp: opts.timestamp !== false,
        };
        if (tagRemIds && tagRemIds.length > 0) payload.tagRemIds = tagRemIds;

        const result = await client.execute('append_journal', payload);
        emit(
          program,
          formatResult(result, format, (data) => {
            const r = data as { remIds?: string[]; titles?: string[] };
            const ids = r.remIds || [];
            const titles = r.titles || [];
            if (ids.length === 0) return 'No journal entry Rems created.';
            return titles
              .map(
                (t, i) => `Journal entry added: ${t || '(untitled)'} (ID: ${ids[i] || 'unknown'})`
              )
              .join('\n');
          })
        );
      } finally {
        await client.close();
      }
    });
}
