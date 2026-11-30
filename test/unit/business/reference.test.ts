import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RichTextInterface } from '@remnote/plugin-sdk';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { contentHash } from '../../../src/business/content-hash.js';
import { MockCard, MockRem, MockRemNotePlugin } from '../../helpers/business-mocks.js';

function referenceRichText(aliasId: string): RichTextInterface {
  return [{ i: 'q', _id: 'target', aliasId, pin: false }];
}

describe('RemAdapter native alias references', () => {
  let plugin: MockRemNotePlugin;
  let adapter: RemAdapter;
  let containing: MockRem;
  let target: MockRem;

  beforeEach(() => {
    plugin = new MockRemNotePlugin();
    adapter = new RemAdapter(plugin as never);
    containing = plugin.addTestRem('containing', 'Compare Vega with the long question.');
    target = plugin.addTestRem('target', 'What does Vega measure?');
    target.setAliasesMock([['Vega']]);
    target.setCardsMock([new MockCard('card-target', 'target', 'forward', 1, [])]);
    plugin.enableTaskSemantics();
    vi.spyOn(plugin.richText, 'toString').mockImplementation(async (richText) =>
      richText
        .map((element) => {
          if (typeof element === 'string') return element;
          if (!element || typeof element !== 'object') return '';
          if (element.i === 'm' && typeof element.text === 'string') return element.text;
          if (element.i === 'q' && element.aliasId === 'alias-vega') return 'Vega';
          return 'What does Vega measure?';
        })
        .join('')
    );
  });

  function seedAliasReference(): MockRem {
    const source = plugin.addTestRem('source', '');
    source.text = referenceRichText('alias-vega');
    return source;
  }

  it('reuses an existing native alias reference and writes the owning card reference', async () => {
    seedAliasReference();
    const beforeTextHash = await contentHash(containing.text);

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: beforeTextHash,
      })
    ).resolves.toMatchObject({
      status: 'verified',
      changed: true,
      remId: 'containing',
      targetRemId: 'target',
      label: 'Vega',
      aliasId: 'alias-vega',
      aliasIdSource: 'knowledge_base_reference',
      beforeTextHash,
      verification: {
        text: true,
        aliasReference: true,
        targetCard: true,
      },
    });
    expect(containing.text).toContainEqual({
      i: 'q',
      _id: 'target',
      aliasId: 'alias-vega',
      pin: false,
    });
    expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
      expect.stringMatching(/^additive:/),
      expect.objectContaining({ operation: 'create_reference', state: 'applied' })
    );
  });

  it('is idempotent when the containing Rem already has the exact alias reference', async () => {
    containing.text = referenceRichText('alias-vega');
    const beforeTextHash = await contentHash(containing.text);
    const setText = vi.spyOn(containing, 'setText');

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: beforeTextHash,
      })
    ).resolves.toMatchObject({
      status: 'verified',
      changed: false,
      aliasId: 'alias-vega',
      aliasIdSource: 'container_reference',
      beforeTextHash,
      textHash: beforeTextHash,
    });
    expect(setText).not.toHaveBeenCalled();
  });

  it('accepts an exact alias ID when no prior reference can seed it', async () => {
    const beforeTextHash = await contentHash(containing.text);

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        aliasId: 'alias-vega',
        expectedTextHash: beforeTextHash,
      })
    ).resolves.toMatchObject({
      status: 'verified',
      changed: true,
      aliasId: 'alias-vega',
      aliasIdSource: 'provided',
    });
  });

  it('refuses to invent an alias ID when no native reference exists', async () => {
    const beforeTextHash = await contentHash(containing.text);
    const setText = vi.spyOn(containing, 'setText');

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: beforeTextHash,
      })
    ).rejects.toMatchObject({
      type: 'unsupported',
      subtype: 'alias_reference_id_unavailable',
    });
    expect(setText).not.toHaveBeenCalled();
  });

  it('rejects a target without cards before writing', async () => {
    seedAliasReference();
    target.setCardsMock([]);
    const beforeTextHash = await contentHash(containing.text);

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: beforeTextHash,
      })
    ).rejects.toMatchObject({ type: 'conflict', subtype: 'target_not_card' });
  });

  it('rejects a missing or repeated literal label before writing', async () => {
    seedAliasReference();
    containing.text = ['Vega and Vega'];
    const beforeTextHash = await contentHash(containing.text);

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: beforeTextHash,
      })
    ).rejects.toMatchObject({ type: 'conflict', subtype: 'label_not_unique' });

    containing.text = ['Nothing to replace'];
    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: await contentHash(containing.text),
      })
    ).rejects.toMatchObject({ type: 'not_found', subtype: 'label_not_found' });
  });

  it('rejects stale hashes and self references before writing', async () => {
    seedAliasReference();
    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: '0'.repeat(64),
      })
    ).rejects.toMatchObject({ type: 'conflict', subtype: 'text_hash_mismatch' });

    await expect(
      adapter.createReference({
        remId: 'target',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: await contentHash(target.text),
      })
    ).rejects.toMatchObject({ type: 'conflict', subtype: 'self_reference' });
  });

  it('does not write with an alias ID that renders the full target title', async () => {
    const beforeTextHash = await contentHash(containing.text);
    const setText = vi.spyOn(containing, 'setText');

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        aliasId: 'wrong-alias',
        expectedTextHash: beforeTextHash,
      })
    ).rejects.toMatchObject({ type: 'conflict', subtype: 'alias_reference_unverified' });
    expect(setText).not.toHaveBeenCalled();
  });

  it('reports an unverified write as an unknown outcome without retrying', async () => {
    seedAliasReference();
    const beforeTextHash = await contentHash(containing.text);
    const setText = vi.spyOn(containing, 'setText').mockRejectedValueOnce(new Error('lost reply'));

    await expect(
      adapter.createReference({
        remId: 'containing',
        targetRemId: 'target',
        label: 'Vega',
        expectedTextHash: beforeTextHash,
      })
    ).rejects.toMatchObject({
      type: 'unknown_outcome',
      subtype: 'reference_create_unverified',
      retryable: false,
      details: {
        recoveryKey: expect.stringMatching(/^additive:/),
        knownRemIds: ['containing'],
      },
    });
    expect(setText).toHaveBeenCalledTimes(1);
  });
});
