import { describe, expect, it, vi } from 'vitest';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { MockRem, MockRemNotePlugin } from '../../helpers/business-mocks.js';

function fixture() {
  const plugin = new MockRemNotePlugin();
  plugin.enableTaskSemantics();
  const adapter = new RemAdapter(plugin as never, {
    acceptWriteOperations: true,
    acceptReplaceOperation: false,
    autoTagEnabled: false,
    autoTagRemId: '',
    journalPrefix: '',
    journalTimestamp: true,
    wsUrl: 'ws://127.0.0.1:3002',
    defaultParentId: '',
  });
  return { plugin, adapter };
}

function addTags(plugin: MockRemNotePlugin, tagIds: string[]): void {
  for (const tagId of tagIds) plugin.addTestRem(tagId, `Tag ${tagId}`);
}

describe('exact tag assignment verification', () => {
  it.each(['tag-1,tag-2', 'tag-1 tag-2'])(
    'rejects malformed card tag arguments before creating a Rem: %s',
    async (tagId) => {
      const { plugin, adapter } = fixture();
      const parent = plugin.addTestRem('parent', 'Parent');

      await expect(
        adapter.createCard({
          content: '- Question >>>\n  - Answer',
          parentId: parent._id,
          tagRemIds: [tagId],
        })
      ).rejects.toMatchObject({
        type: 'usage',
        subtype: 'invalid_tag_ids',
        details: { invalidTagIds: [tagId] },
      });

      expect(plugin.rem.createTreeWithMarkdown).not.toHaveBeenCalled();
      expect(await parent.getChildrenRem()).toEqual([]);
    }
  );

  it('rejects missing card tags before creating the card tree', async () => {
    const { plugin, adapter } = fixture();
    plugin.addTestRem('tag-present', 'Present Tag');
    const parent = plugin.addTestRem('parent', 'Parent');

    await expect(
      adapter.createCard({
        content: '- Question >>>\n  - Answer',
        parentId: parent._id,
        tagRemIds: ['tag-present', 'tag-missing'],
      })
    ).rejects.toMatchObject({
      type: 'not_found',
      subtype: 'tag_ids_not_found',
      details: { failedTagIds: ['tag-missing'] },
    });

    expect(plugin.rem.createTreeWithMarkdown).not.toHaveBeenCalled();
    expect(await parent.getChildrenRem()).toEqual([]);
  });

  it('rejects missing journal tags before resolving the daily document', async () => {
    const { plugin, adapter } = fixture();

    await expect(
      adapter.appendJournal({
        content: 'Journal entry',
        timestamp: false,
        tagRemIds: ['journal-tag-missing'],
      })
    ).rejects.toMatchObject({
      type: 'not_found',
      subtype: 'tag_ids_not_found',
      details: { failedTagIds: ['journal-tag-missing'] },
    });

    expect(plugin.date.getDailyDoc).not.toHaveBeenCalled();
    expect(plugin.rem.createTreeWithMarkdown).not.toHaveBeenCalled();
  });

  it('rejects missing rem create tags before creating the root Rem', async () => {
    const { plugin, adapter } = fixture();

    await expect(
      adapter.createNote({
        title: 'Tagged note',
        tagRemIds: ['tag-missing-a', 'tag-missing-b'],
      })
    ).rejects.toMatchObject({
      type: 'not_found',
      subtype: 'tag_ids_not_found',
      details: { failedTagIds: ['tag-missing-a', 'tag-missing-b'] },
    });

    expect(plugin.rem.createSingleRemWithMarkdown).not.toHaveBeenCalled();
  });

  it('attaches and verifies every card tag passed as separate IDs', async () => {
    const { plugin, adapter } = fixture();
    const tagIds = ['tag-1', 'tag-2', 'tag-3'];
    addTags(plugin, tagIds);
    const parent = plugin.addTestRem('parent', 'Parent');

    const result = await adapter.createCard({
      content: '- Question >>>\n  - Answer',
      parentId: parent._id,
      tagRemIds: tagIds,
    });
    const cardRoot = await plugin.rem.findOne(result.cards[0].remId);

    expect(cardRoot?.getTags()).toEqual(tagIds);
  });

  it('attaches and verifies every journal tag passed as separate IDs', async () => {
    const { plugin, adapter } = fixture();
    const tagIds = ['tag-1', 'tag-2', 'tag-3'];
    addTags(plugin, tagIds);

    const result = await adapter.appendJournal({
      content: 'Journal entry',
      timestamp: false,
      tagRemIds: tagIds,
    });
    const entryRoot = await plugin.rem.findOne(result.remIds[0]);

    expect(entryRoot?.getTags()).toEqual(tagIds);
  });

  it('fails closed when addTag throws and lists the failed tag ID', async () => {
    const { plugin, adapter } = fixture();
    addTags(plugin, ['tag-1']);
    const parent = plugin.addTestRem('parent', 'Parent');
    const addTag = vi
      .spyOn(MockRem.prototype, 'addTag')
      .mockRejectedValueOnce(new Error('native tag write failed'));

    try {
      await expect(
        adapter.createCard({
          content: '- Question >>>\n  - Answer',
          parentId: parent._id,
          tagRemIds: ['tag-1'],
        })
      ).rejects.toMatchObject({
        type: 'unknown_outcome',
        subtype: 'tag_add_failed',
        details: { failedTagIds: ['tag-1'] },
      });
    } finally {
      addTag.mockRestore();
    }
  });

  it('fails closed when readback shows that an addTag call did not attach the tag', async () => {
    const { plugin, adapter } = fixture();
    addTags(plugin, ['tag-1']);
    const parent = plugin.addTestRem('parent', 'Parent');
    const addTag = vi.spyOn(MockRem.prototype, 'addTag').mockResolvedValue(undefined);

    try {
      await expect(
        adapter.createCard({
          content: '- Question >>>\n  - Answer',
          parentId: parent._id,
          tagRemIds: ['tag-1'],
        })
      ).rejects.toMatchObject({
        type: 'unknown_outcome',
        subtype: 'tag_add_unverified',
        details: { failedTagIds: ['tag-1'] },
      });
    } finally {
      addTag.mockRestore();
    }
  });
});
