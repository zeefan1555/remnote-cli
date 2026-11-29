import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectClient } from '../../../src/remnote-cli/client/direct-client.js';
import { InspectStateSchema } from '../../../src/schemas/state-schemas.js';
import { runCliForTest } from '../../helpers/run-cli.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('inspect commands', () => {
  it('accepts explicit native audit fields through the CLI and strict schema', async () => {
    const fields = [
      'isDocument',
      'isFolder',
      'isTable',
      'isProperty',
      'isPowerup',
      'isPowerupSlot',
      'isPowerupProperty',
      'isPowerupEnum',
      'isPowerupPropertyListItem',
      'rawCards',
    ];
    expect(InspectStateSchema.safeParse({ remIds: ['root'], fields }).success).toBe(true);
    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      schemaVersion: 1,
      complete: true,
      truncated: false,
      rems: [{ id: 'root', rawCards: [] }],
      errors: [],
    });
    vi.spyOn(DirectClient.prototype, 'close').mockResolvedValue(undefined);

    const result = await runCliForTest(['rem', 'inspect', 'root', '--fields', fields.join(',')]);

    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('inspect_state', {
      remIds: ['root'],
      descendants: 0,
      fields,
    });
  });

  it('sends powerup and slot codes from powerup get', async () => {
    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      remId: 'portal',
      powerup: 'sp',
      slot: 'f',
      as: 'value',
      value: ['open'],
    });

    const result = await runCliForTest([
      'rem',
      'powerup',
      'get',
      '--rem',
      'portal',
      '--powerup',
      'sp',
      '--slot',
      'f',
    ]);

    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('powerup_get', {
      remId: 'portal',
      powerup: 'sp',
      slot: 'f',
      as: 'value',
    });
  });
});
