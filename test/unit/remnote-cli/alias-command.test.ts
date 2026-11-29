import { describe, expect, it, vi } from 'vitest';
import { DirectClient } from '../../../src/remnote-cli/client/direct-client.js';
import { EXIT } from '../../../src/remnote-cli/output/errors.js';
import { parseFailure, runCliForTest } from '../../helpers/run-cli.js';

describe('rem alias commands', () => {
  it('maps list and ensure to their exact CLI actions', async () => {
    const execute = vi
      .spyOn(DirectClient.prototype, 'execute')
      .mockResolvedValue({ remId: 'target', title: 'Target', aliases: ['Delta'] });

    expect((await runCliForTest(['rem', 'alias', 'list', 'target'])).exitCode).toBe(0);
    expect(execute).toHaveBeenNthCalledWith(1, 'list_aliases', { remId: 'target' });

    expect((await runCliForTest(['rem', 'alias', 'ensure', 'target', 'Delta'])).exitCode).toBe(0);
    expect(execute).toHaveBeenNthCalledWith(2, 'ensure_alias', { remId: 'target', text: 'Delta' });

    execute.mockRestore();
  });

  it('shows the alias workflow in help', async () => {
    const ensure = await runCliForTest(['rem', 'alias', 'ensure', '--help']);
    expect(ensure.exitCode).toBe(0);
    expect(ensure.stdout).toContain('remnote-cli rem alias ensure TARGET_REM_ID Delta');
    expect(ensure.stdout).toContain('Reference an ensured alias from content with [[Alias]]');
    expect(ensure.stdout).toContain(
      'When the reference must show a specific card or Rem, use exact [[id:<remId>]]'
    );
    expect(ensure.stdout).toContain(
      'reference its exact concise answer/definition Rem rather than the question root'
    );

    const list = await runCliForTest(['rem', 'alias', 'list', '--help']);
    expect(list.exitCode).toBe(0);
    expect(list.stdout).toContain('native aliases');
  });

  it('rejects empty alias text before opening the bridge', async () => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute');
    const result = await runCliForTest(['rem', 'alias', 'ensure', 'target', '   ']);
    expect(result.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(result.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'empty_alias',
    });
    expect(execute).not.toHaveBeenCalled();
    execute.mockRestore();
  });
});
