import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { emit } from '../output/runtime.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import { CliFailure } from '../output/errors.js';
import type { CommandCatalog } from '../spec/command-spec.js';
import { validateNotFlag } from './arg-utils.js';

type AliasListResult = {
  remId: string;
  title: string;
  aliases: string[];
};

type EnsureAliasResult = AliasListResult & {
  status: 'verified';
  alias: string;
  changed: boolean;
};

function formatAliasList(data: unknown): string {
  const result = data as AliasListResult;
  if (result.aliases.length === 0) return `No aliases on ${result.remId}.`;
  return result.aliases.map((alias, index) => `${index + 1}. ${alias}`).join('\n');
}

export function registerAliasCommands(
  program: Command,
  catalog: CommandCatalog,
  parent: Command
): void {
  const alias = catalog.group(parent, 'alias', {
    description: 'Read or ensure short native aliases on a Rem',
  });

  const list = catalog
    .action(alias, 'list <rem-id>', {
      description: 'List native aliases on one exact Rem',
      risk: 'read',
      bridge: 'required',
    })
    .addHelpText(
      'after',
      '\nAlias text is returned without invented Rem IDs; RemNote aliases are native text values.'
    );
  list.action(async (remId: string) => {
    validateNotFlag(remId, list);
    const format: OutputFormat = program.opts().text ? 'text' : 'json';
    const client = createCommandClient(program);
    try {
      const result = await client.execute('list_aliases', { remId });
      emit(program, formatResult(result, format, formatAliasList));
    } finally {
      await client.close();
    }
  });

  const ensure = catalog
    .action(alias, 'ensure <rem-id> <alias-text>', {
      description: 'Reuse or create one exact native alias on a Rem',
      risk: 'write',
      bridge: 'required',
    })
    .addHelpText(
      'after',
      [
        '',
        'The operation is idempotent for normalized alias text. An existing alias is reused without a write; a missing alias is created and read back.',
        'SDK 0.0.46 returns alias text without the native alias ID.',
        'To replace one literal label with the native short card reference, use ref create.',
        'Example:',
        '  remnote-cli rem alias ensure TARGET_REM_ID Delta',
        '  remnote-cli ref create REM_ID --target-id TARGET_REM_ID --label Delta --expected-text-hash HASH',
      ].join('\n')
    );
  ensure.action(async (remId: string, aliasText: string) => {
    validateNotFlag(remId, ensure);
    validateNotFlag(aliasText, ensure);
    if (!aliasText.trim()) {
      throw new CliFailure('usage', 'empty_alias', 'Alias text must not be empty');
    }
    const format: OutputFormat = program.opts().text ? 'text' : 'json';
    const client = createCommandClient(program);
    try {
      const result = await client.execute('ensure_alias', { remId, text: aliasText });
      emit(
        program,
        formatResult(result, format, (data) => {
          const value = data as EnsureAliasResult;
          return `${value.changed ? 'Created' : 'Reused'} alias "${value.alias}" on ${value.remId}.`;
        })
      );
    } finally {
      await client.close();
    }
  });
}
