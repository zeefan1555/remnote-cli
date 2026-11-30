import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { emit } from '../output/runtime.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import type { CommandCatalog } from '../spec/command-spec.js';
import { validateNotFlag } from './arg-utils.js';

type CreateReferenceResult = {
  status: 'verified';
  changed: boolean;
  remId: string;
  targetRemId: string;
  label: string;
  aliasId: string;
};

export function registerReferenceCommands(program: Command, catalog: CommandCatalog): void {
  const reference = catalog.group(program, 'ref', {
    description: 'Create native alias references to review cards',
  });
  const create = catalog.action(reference, 'create <containing-rem-id>', {
    description: 'Replace one literal label with a native alias reference to a card',
    risk: 'write',
    bridge: 'required',
  });

  create
    .requiredOption('--target-id <id>', 'Exact card-generating target Rem ID')
    .requiredOption('--label <text>', 'Exact short label already present in the containing Rem')
    .requiredOption('--expected-text-hash <sha256>', 'Current containing-Rem text hash')
    .option('--alias-id <id>', 'Exact native alias ID when no existing reference can seed it')
    .addHelpText(
      'after',
      [
        '',
        'The target must already have a native alias with this label and generate at least one card.',
        'By default the command reuses the alias ID from an existing native alias reference to the target.',
        'Use --alias-id only when that exact native ID is already known.',
        'The command replaces exactly one literal occurrence, performs one setText write, and verifies the',
        'target ID, alias ID, card identity, parent, children, scheduling and available history.',
        'Example:',
        '  remnote-cli ref create CONTAINING_REM_ID \\',
        '    --target-id TARGET_CARD_REM_ID --label Vega --expected-text-hash SHA256',
      ].join('\n')
    )
    .action(
      async (
        containingRemId: string,
        opts: { targetId: string; label: string; expectedTextHash: string; aliasId?: string }
      ) => {
        validateNotFlag(containingRemId, create);
        validateNotFlag(opts.targetId, create);
        validateNotFlag(opts.label, create);
        validateNotFlag(opts.expectedTextHash, create);
        if (opts.aliasId !== undefined) validateNotFlag(opts.aliasId, create);

        const format: OutputFormat = program.opts().text ? 'text' : 'json';
        const client = createCommandClient(program);
        try {
          const result = await client.execute('create_reference', {
            remId: containingRemId,
            targetRemId: opts.targetId,
            label: opts.label,
            expectedTextHash: opts.expectedTextHash,
            ...(opts.aliasId === undefined ? {} : { aliasId: opts.aliasId }),
          });
          emit(
            program,
            formatResult(result, format, (data) => {
              const value = data as CreateReferenceResult;
              return `${value.changed ? 'Created' : 'Reused'} alias reference "${value.label}" to ${value.targetRemId} in ${value.remId}.`;
            })
          );
        } finally {
          await client.close();
        }
      }
    );
}
