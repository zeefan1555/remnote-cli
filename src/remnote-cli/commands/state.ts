import { emit, fail as emitFailure } from '../output/runtime.js';
import { Command } from 'commander';
import { INSPECT_FIELDS, type InspectField } from '../../business/state-inspect.js';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, type OutputFormat } from '../output/formatter.js';
import { readContentFileOrStdin } from './content-input.js';
import type { CommandCatalog } from '../spec/command-spec.js';

function formatOf(program: Command): OutputFormat {
  return program.opts().text ? 'text' : 'json';
}

export function parseIdSource(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    const value = JSON.parse(trimmed) as unknown;
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
      throw new Error('ID file must be a JSON array of strings or whitespace-separated ids');
    return value.map((item) => item.trim()).filter(Boolean);
  }
  return trimmed.split(/\s+/);
}

function parseFields(value: string | undefined): InspectField[] | undefined {
  if (value === undefined) return undefined;
  const fields = value
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
  if (
    fields.length === 0 ||
    fields.some((field) => !INSPECT_FIELDS.includes(field as InspectField))
  )
    throw new Error(
      `Unknown field. Expected a comma-separated list of: ${INSPECT_FIELDS.join(', ')}`
    );
  return fields as InspectField[];
}

function formatInspectText(data: unknown): string {
  const document = data as {
    rems?: Array<{ id?: string; type?: string; missing?: boolean; markdown?: string }>;
  };
  const lines: string[] = [];
  for (const rem of document.rems ?? [])
    lines.push(`${rem.id ?? ''} ${rem.missing ? 'missing' : (rem.type ?? '')}`.trim());
  return lines.join('\n');
}

export function registerInspectCommand(
  program: Command,
  catalog: CommandCatalog,
  parent: Command
): void {
  catalog
    .action(parent, 'inspect [ids...]', {
      description: 'Read generic Rem state as JSON in one bridge session',
      risk: 'read',
      bridge: 'required',
    })
    .option('--from-file <path|->', 'JSON array or whitespace-separated Rem IDs')
    .option('--descendants <n>', 'Include descendants to this depth (0-20)', '0')
    .option('--fields <list>', `Comma-separated fields: ${INSPECT_FIELDS.join(', ')}`)
    .option('--summary', 'Omit raw text and markdown; keep elements, ids, counts, and hashes')
    .addHelpText(
      'after',
      [
        '',
        'One connection loads every requested ID with findMany, then descendant, tag, and ancestor IDs in further batches.',
        'id is always returned. --fields limits both the SDK calls and the JSON. --summary omits text, backText, and markdown unless --fields is set.',
        'elements lists rich-text features. A code block is an element with code:true (and optional language). rem.isCode is not that signal.',
        'Literal [[ counts are separate from rem-reference elements. tags and parent are root-first name/id/type chains; ancestors exclude the node itself.',
        'portal is set for a portal Rem or a Rem carrying powerup sp. query is slot q and filter is slot f (search portals and table filters). An unrecognized portal type is portalType null plus portalTypeRaw, not a read error. When complete is false, errors lists the reason, including each Rem field error.',
        'cards include due/nextRepetition (the same timestamp), history length, and a hash of card id, rem id, type, and repetition history.',
        'Explicit rawCards includes native id/remId/type, creation, full repetition history, and scheduling; unavailable values stay null. Explicit isDocument/isFolder and native audit is* fields return each actual SDK boolean. These audit fields and rawCards are not included by default.',
        'Examples:',
        '  remnote-cli rem inspect REM_ID --fields elements,markdown,isCardItem,hasCardStructure',
        '  remnote-cli rem inspect --from-file ids.txt --descendants 1',
      ].join('\n')
    )
    .action(async (ids: string[], opts) => {
      const format = formatOf(program);
      const client = createCommandClient(program);
      try {
        const fromFile = opts.fromFile
          ? parseIdSource(await readContentFileOrStdin(opts.fromFile))
          : [];
        const remIds = [...ids, ...fromFile];
        const descendants = Number(opts.descendants);
        if (!Number.isInteger(descendants)) throw new Error('Invalid descendants');
        const result = (await client.execute('inspect_state', {
          remIds,
          descendants,
          ...(opts.fields ? { fields: parseFields(opts.fields) } : {}),
          ...(opts.summary ? { summary: true } : {}),
        })) as { complete?: boolean };
        emit(program, formatResult(result, format, formatInspectText));
      } catch (error) {
        emitFailure(program, error);
      } finally {
        await client.close();
      }
    });
}
