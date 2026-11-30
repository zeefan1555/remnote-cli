import { describe, expect, it, vi } from 'vitest';
import { DirectClient } from '../../../src/remnote-cli/client/direct-client.js';
import { runCliForTest } from '../../helpers/run-cli.js';

describe('remnote-cli ref commands', () => {
  it('maps ref create to one exact CLI action', async () => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      status: 'verified',
      changed: true,
      remId: 'container',
      targetRemId: 'target',
      label: 'Vega',
      aliasId: 'alias-vega',
    });
    const hash = 'a'.repeat(64);

    const result = await runCliForTest([
      'ref',
      'create',
      'container',
      '--target-id',
      'target',
      '--label',
      'Vega',
      '--expected-text-hash',
      hash,
    ]);

    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('create_reference', {
      remId: 'container',
      targetRemId: 'target',
      label: 'Vega',
      expectedTextHash: hash,
    });
    execute.mockRestore();
  });

  it('passes an explicit alias ID only when requested', async () => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      status: 'verified',
      changed: true,
      remId: 'container',
      targetRemId: 'target',
      label: 'Vega',
      aliasId: 'alias-vega',
    });

    const result = await runCliForTest([
      'ref',
      'create',
      'container',
      '--target-id',
      'target',
      '--label',
      'Vega',
      '--expected-text-hash',
      'b'.repeat(64),
      '--alias-id',
      'alias-vega',
    ]);

    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('create_reference', {
      remId: 'container',
      targetRemId: 'target',
      label: 'Vega',
      expectedTextHash: 'b'.repeat(64),
      aliasId: 'alias-vega',
    });
    execute.mockRestore();
  });

  it('documents the native reference contract in help', async () => {
    const result = await runCliForTest(['ref', 'create', '--help']);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('--target-id <id>');
    expect(result.stdout).toContain('--expected-text-hash <sha256>');
    expect(result.stdout).toContain('reuses the alias ID from an existing native alias reference');
    expect(result.stdout).toContain('performs one setText write');
  });
});
