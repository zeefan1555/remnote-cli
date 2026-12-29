import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProgram } from '../../../src/remnote-cli/cli.js';
import { DirectClient } from '../../../src/remnote-cli/client/direct-client.js';
import { createBufferedRuntime } from '../../../src/remnote-cli/output/runtime.js';
import { buildCommandSpecs, commandSpec } from '../../../src/remnote-cli/spec/command-spec.js';
import { parseSuccess, runCliForTest } from '../../helpers/run-cli.js';

afterEach(() => vi.restoreAllMocks());

function specs() {
  return buildCommandSpecs(createProgram('test', createBufferedRuntime()));
}

describe('command constraints and authorization', () => {
  it.each([
    ['--parent-id', 'parent', { parentId: 'parent' }],
    ['--kind', 'folder', { kind: 'folder' }],
    ['--kind', 'concept', { kind: 'concept' }],
  ] as const)('maps Tag property update %s', async (flag, value, payload) => {
    const execute = vi
      .spyOn(DirectClient.prototype, 'execute')
      .mockResolvedValue({ status: 'verified' });
    const result = await runCliForTest([
      'tag',
      'update',
      'tag',
      flag,
      value,
      '--expected-title',
      'Old',
    ]);
    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('update_tag', {
      remId: 'tag',
      ...payload,
      expectedTitle: 'Old',
    });
  });

  it.each(['--expect', '--strict'])(
    'rejects removed inspect option %s before execution',
    async (flag) => {
      const execute = vi.spyOn(DirectClient.prototype, 'execute');
      const result = await runCliForTest([
        'rem',
        'inspect',
        'rem',
        flag,
        ...(flag === '--expect' ? ['file.json'] : []),
      ]);
      expect(result.exitCode).toBe(2);
      expect(execute).not.toHaveBeenCalled();
    }
  );

  it.each(['rem', 'card', 'tag'])(
    'executes exact-target %s deletion without a flag',
    async (domain) => {
      vi.spyOn(DirectClient.prototype, 'execute').mockImplementation(async function (
        this: DirectClient,
        action
      ) {
        expect(this.allowsDestructive()).toBe(true);
        if (action === 'inspect_state')
          return { complete: true, rems: [{ id: 'target', cards: [{ id: 'card' }] }] };
        return { remId: 'target', title: 'Target', dryRun: false };
      });
      const result = await runCliForTest([domain, 'delete', 'target']);
      expect(result.exitCode).toBe(0);
    }
  );

  it('exposes executable conditional requirements in schemas', () => {
    const commands = specs();
    for (const [path, type, groups] of [
      ['tag query', 'exactly-one-of', [['tagId'], ['remId']]],
      ['tag update', 'exactly-one-of', [['title'], ['parentId'], ['kind']]],
      ['card create', 'exactly-one-of', [['content'], ['file']]],
      [
        'card update',
        'exactly-one-of',
        [['question'], ['answerRemId', 'answer'], ['content'], ['file']],
      ],
      ['rem tags update', 'at-least-one-of', [['addTagIds'], ['removeTagIds']]],
    ] as const) {
      expect(commandSpec(commands, path).input.constraints).toEqual([{ type, groups }]);
    }
    expect(commandSpec(commands, 'rem update').input.required).toEqual([
      'content',
      'expectedTextHash',
      'rem-id',
    ]);
  });

  it('distinguishes exact-target deletion from generic destructive authorization', async () => {
    const commands = specs();
    for (const path of ['rem delete', 'card delete', 'tag delete']) {
      const command = commandSpec(commands, path);
      expect(command).toMatchObject({
        risk: 'destructive',
        destructiveAuthorization: 'exact-target',
      });
      expect(command.input.properties).not.toHaveProperty('allowDestructive');
      const help = await runCliForTest([...path.split(' '), '--help']);
      expect(help.stdout).not.toContain('--allow-destructive');
    }
    for (const path of ['rem move', 'rem tags update', 'sdk rem object-remove']) {
      const command = commandSpec(commands, path);
      expect(command).toMatchObject({ risk: 'destructive', destructiveAuthorization: 'flag' });
      expect(command.input.properties).toHaveProperty('allowDestructive');
    }
  });

  it.each([
    ['tag', 'update', 'tag'],
    ['tag', 'update', 'tag', '--title', 'New', '--parent-id', 'parent'],
    ['tag', 'update', 'tag', '--title', 'New', '--kind', 'concept'],
    ['tag', 'query'],
    ['tag', 'query', '--tag-id', 'tag', '--rem-id', 'rem'],
    ['card', 'update', 'card', '--expected-text-hash', 'a'.repeat(64)],
    [
      'card',
      'update',
      'card',
      '--question',
      'Q',
      '--answer-rem-id',
      'answer',
      '--expected-text-hash',
      'a'.repeat(64),
    ],
    ['card', 'update', 'card', '--answer', 'A', '--expected-text-hash', 'a'.repeat(64)],
    ['rem', 'tags', 'update', 'rem'],
  ])('rejects invalid groups before executing %j', async (...argv) => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute');
    const result = await runCliForTest(argv);
    expect(result.exitCode).toBe(2);
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ['--result-mode', 'context'],
    ['--cursor', 'cursor'],
    ['--limit', '50'],
    ['--content-mode', 'none'],
    ['--ancestor-depth', '0'],
    ['--depth', '1'],
    ['--child-limit', '20'],
    ['--max-content-length', '3000'],
    ['--all'],
    ['--max-pages', '1'],
    ['--page-delay', '0'],
  ])('rejects irrelevant explicit options in Rem tag query %j', async (...options) => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute');
    const result = await runCliForTest(['tag', 'query', '--rem-id', 'rem', ...options]);
    expect(result.exitCode).toBe(2);
    expect(execute).not.toHaveBeenCalled();
  });

  it('allows relevant view selection in Rem mode', async () => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({ tags: [] });
    const result = await runCliForTest(['tag', 'query', '--rem-id', 'rem', '--view', 'compact']);
    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('read_note', {
      remId: 'rem',
      contentMode: 'none',
      view: 'compact',
    });
  });

  it('derives fixed enums from Commander options', () => {
    const commands = specs();
    for (const [path, property, values] of [
      ['tag create', 'kind', ['concept', 'folder']],
      ['tag update', 'kind', ['concept', 'folder']],
      ['tag query', 'resultMode', ['context', 'tagged']],
      ['rem search', 'contentMode', ['none', 'markdown', 'structured']],
      ['rem search', 'view', ['compact', 'standard', 'full']],
      ['rem move', 'position', ['first', 'last', 'before', 'after']],
    ] as const)
      expect(commandSpec(commands, path).input.properties[property]?.enum).toEqual(values);
  });

  it.each([
    ['tag', 'create', 'Tag', '--kind', 'text'],
    ['tag', 'query', '--tag-id', 'tag', '--result-mode', 'direct'],
    ['rem', 'search', 'text', '--content-mode', 'raw'],
    ['rem', 'search', 'text', '--view', 'raw'],
    ['rem', 'move', 'rem', '--new-parent-rem-id', 'parent', '--position', 'middle'],
  ])('rejects invalid enum choices before executing %j', async (...argv) => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute');
    const result = await runCliForTest(argv);
    expect(result.exitCode).toBe(2);
    expect(execute).not.toHaveBeenCalled();
  });

  it('keeps raw SDK out of the default tree and exposes its explicit subtree', async () => {
    const root = parseSuccess((await runCliForTest(['schema', '--tree'])).stdout) as {
      tree: Array<{ name: string }>;
    };
    expect(root.tree.map((row) => row.name)).not.toContain('sdk');
    const sdk = parseSuccess((await runCliForTest(['schema', 'sdk', '--tree'])).stdout) as {
      tree: Array<{ name: string }>;
    };
    expect(sdk.tree.map((row) => row.name)).toContain('rem');
    const help = await runCliForTest(['rem', '--help']);
    expect(help.stdout).not.toContain('Write commands:');
    expect(help.stdout).toContain('children');
    expect(help.stdout).toContain('powerup');
  });

  it.each(['rem assert', 'rem children replace', 'rem property set'])(
    'does not expose removed command %s',
    async (path) => {
      const result = await runCliForTest(['schema', path]);
      expect(result.exitCode).toBe(2);
    }
  );
});
