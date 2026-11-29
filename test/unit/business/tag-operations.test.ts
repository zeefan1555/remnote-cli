import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RemAdapter } from '../../../src/business/rem-adapter';
import { RemType } from '../../../src/business/sdk-constants.generated.js';
import { MockRem, MockRemNotePlugin } from '../../helpers/business-mocks';

describe('RemAdapter tag operations', () => {
  let plugin: MockRemNotePlugin;
  let adapter: RemAdapter;

  beforeEach(() => {
    plugin = new MockRemNotePlugin();
    adapter = new RemAdapter(plugin as never, {
      acceptWriteOperations: true,
      acceptReplaceOperation: false,
      autoTagEnabled: false,
      autoTagRemId: '',
      journalPrefix: '',
      journalTimestamp: true,
      wsUrl: 'ws://localhost:3002',
      defaultParentId: '',
    });
  });

  it('creates and verifies a Concept Tag', async () => {
    const result = await adapter.createTag({ title: 'Node.js CLI', kind: 'concept' });

    expect(result).toMatchObject({ titles: ['Node.js CLI'], kind: 'concept' });
    const created = await plugin.rem.findOne(result.remIds[0]);
    expect(created?.type).toBe(RemType.CONCEPT);
    expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
      expect.stringMatching(/^additive:/),
      expect.objectContaining({ operation: 'create_tag', state: 'applied', remIds: result.remIds })
    );
  });

  it('creates and verifies a Folder taxonomy node', async () => {
    const result = await adapter.createTag({ title: 'HOME', kind: 'folder' });
    const created = await plugin.rem.findOne(result.remIds[0]);

    expect(result.kind).toBe('folder');
    expect(await created?.isFolder()).toBe(true);
  });

  it('renames a Tag without changing its type or identity', async () => {
    const created = await adapter.createTag({ title: 'Node.js CLI', kind: 'concept' });
    const result = await adapter.updateTag({
      remId: created.remIds[0],
      title: 'Node.js 命令行',
      expectedTitle: 'Node.js CLI',
    });

    expect(result).toMatchObject({
      status: 'verified',
      remIds: created.remIds,
      titles: ['Node.js 命令行'],
    });
    const updated = await plugin.rem.findOne(created.remIds[0]);
    expect(updated?.type).toBe(RemType.CONCEPT);
  });

  it('refuses to rename a non-Tag Rem', async () => {
    const note = await adapter.createNote({ title: 'Ordinary note' });
    await expect(
      adapter.updateTag({ remId: note.remIds[0], title: 'Renamed note' })
    ).rejects.toThrow('not a Tag');
    expect((await plugin.rem.findOne(note.remIds[0]))?.text).toEqual(['Ordinary note']);
  });

  it('deletes a Tag and refuses a non-Tag Rem', async () => {
    adapter.updateSettings({ acceptReplaceOperation: true });
    const tag = await adapter.createTag({ title: 'Temporary tag' });
    const tagRem = await plugin.rem.findOne(tag.remIds[0]);
    const findOne = vi
      .spyOn(plugin.rem, 'findOne')
      .mockResolvedValueOnce(tagRem as never)
      .mockResolvedValueOnce(tagRem as never)
      .mockResolvedValue(undefined as never);
    await adapter.deleteTag({ remId: tag.remIds[0], dryRun: false });
    expect(await plugin.rem.findOne(tag.remIds[0])).toBeUndefined();

    findOne.mockRestore();
    const note = await adapter.createNote({ title: 'Keep this note' });
    await expect(adapter.deleteTag({ remId: note.remIds[0], dryRun: false })).rejects.toThrow(
      'not a Tag'
    );
    expect(await plugin.rem.findOne(note.remIds[0])).toBeDefined();
  });

  it('keeps the created ID when native type verification fails', async () => {
    const setType = vi
      .spyOn(MockRem.prototype, 'setType')
      .mockRejectedValueOnce(new Error('Native type write failed'));
    try {
      await expect(adapter.createTag({ title: 'Broken tag' })).rejects.toThrow(
        /Additive writes may be partial.*known Rem IDs: /s
      );
      const journal = plugin.storage.setLocal.mock.calls.at(-1)?.[1] as {
        operation: string;
        state: string;
        remIds: string[];
      };
      expect(journal).toMatchObject({ operation: 'create_tag', state: 'unknown' });
      expect(journal.remIds).toHaveLength(1);
    } finally {
      setType.mockRestore();
    }
  });
});
