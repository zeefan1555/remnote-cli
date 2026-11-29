import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { MockRem, MockRemNotePlugin } from '../../helpers/business-mocks.js';

describe('RemAdapter native aliases', () => {
  let plugin: MockRemNotePlugin;
  let adapter: RemAdapter;

  beforeEach(() => {
    plugin = new MockRemNotePlugin();
    adapter = new RemAdapter(plugin as never);
  });

  it('lists normalized aliases for one exact Rem', async () => {
    const rem = plugin.addTestRem('alias-owner', 'Alias owner');
    rem.setAliasesMock([['  Delta  '], ['Gamma'], ['Gamma']]);

    await expect(adapter.listAliases({ remId: rem._id })).resolves.toEqual({
      remId: 'alias-owner',
      title: 'Alias owner',
      aliases: ['Delta', 'Gamma'],
    });
  });

  it('creates a missing alias and verifies native readback', async () => {
    const rem = plugin.addTestRem('alias-owner', 'Alias owner');

    await expect(adapter.ensureAlias({ remId: rem._id, text: '  Delta  ' })).resolves.toEqual({
      status: 'verified',
      remId: 'alias-owner',
      title: 'Alias owner',
      alias: 'Delta',
      changed: true,
      aliases: ['Delta'],
    });
    expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
      expect.stringMatching(/^additive:/),
      expect.objectContaining({
        operation: 'ensure_alias',
        state: 'applied',
        remIds: ['alias-owner'],
      })
    );
  });

  it('reuses an existing normalized alias without another write', async () => {
    const rem = plugin.addTestRem('alias-owner', 'Alias owner');
    rem.setAliasesMock([['Delta']]);
    const createAlias = vi.spyOn(rem, 'getOrCreateAliasWithText');

    await expect(adapter.ensureAlias({ remId: rem._id, text: ' Delta ' })).resolves.toMatchObject({
      status: 'verified',
      alias: 'Delta',
      changed: false,
      aliases: ['Delta'],
    });
    expect(createAlias).not.toHaveBeenCalled();
  });

  it('rejects empty alias text before writing', async () => {
    const rem = plugin.addTestRem('alias-owner', 'Alias owner');
    const createAlias = vi.spyOn(rem, 'getOrCreateAliasWithText');

    await expect(adapter.ensureAlias({ remId: rem._id, text: '   ' })).rejects.toThrow(
      'alias must not contain empty aliases'
    );
    expect(createAlias).not.toHaveBeenCalled();
  });

  it('reports an unverified alias write as an unknown outcome', async () => {
    const rem = plugin.addTestRem('alias-owner', 'Alias owner');
    const readAliases = vi.spyOn(MockRem.prototype, 'getAliases').mockResolvedValue([]);
    try {
      await expect(adapter.ensureAlias({ remId: rem._id, text: 'Delta' })).rejects.toMatchObject({
        type: 'unknown_outcome',
        subtype: 'alias_ensure_unverified',
        retryable: false,
        details: {
          recoveryKey: expect.stringMatching(/^additive:/),
          knownRemIds: ['alias-owner'],
        },
      });
      expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
        expect.stringMatching(/^additive:/),
        expect.objectContaining({ operation: 'ensure_alias', state: 'unknown' })
      );
    } finally {
      readAliases.mockRestore();
    }
  });

  it('fails exact list and ensure calls when the target Rem is missing', async () => {
    await expect(adapter.listAliases({ remId: 'missing' })).rejects.toMatchObject({
      type: 'not_found',
      subtype: 'rem_not_found',
    });
    await expect(adapter.ensureAlias({ remId: 'missing', text: 'Delta' })).rejects.toMatchObject({
      type: 'not_found',
      subtype: 'rem_not_found',
    });
  });
});
