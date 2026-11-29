import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { RemType } from '../../../src/business/sdk-constants.generated.js';
import { UpdateTagSchema } from '../../../src/schemas/remnote-schemas.js';
import { MockRem, MockRemNotePlugin } from '../../helpers/business-mocks.js';

describe('verified Tag updates and associations', () => {
  let plugin: MockRemNotePlugin;
  let adapter: RemAdapter;
  let tag: MockRem;
  let parent: MockRem;
  let child: MockRem;

  beforeEach(async () => {
    plugin = new MockRemNotePlugin();
    adapter = new RemAdapter(plugin as never, {
      acceptWriteOperations: true,
      acceptReplaceOperation: true,
    });
    parent = plugin.addTestRem('parent', 'Parent');
    tag = plugin.addTestRem('tag', 'Tag');
    tag.type = RemType.CONCEPT;
    child = plugin.addTestRem('child', 'Child');
    await tag.setParent(parent);
    await child.setParent(tag);
  });

  it.each([
    {},
    { title: 'Title', parentId: 'Parent' },
    { title: 'Title', kind: 'folder' },
    { parentId: 'Parent', kind: 'concept' },
    { kind: 'text' },
  ])('rejects invalid Tag update inputs %j', (fields) => {
    expect(UpdateTagSchema.safeParse({ remId: 'tag', ...fields }).success).toBe(false);
  });

  it('moves the exact Tag and preserves its subtree, title, and kind', async () => {
    const destination = plugin.addTestRem('destination', 'Destination');
    const result = await adapter.updateTag({ remId: 'tag', parentId: 'destination' });
    expect(result).toMatchObject({
      status: 'verified',
      remId: 'tag',
      parentId: 'destination',
      titles: ['Tag'],
      kind: 'concept',
      childrenRemIds: ['child'],
    });
    expect(await tag.getParentRem()).toBe(destination);
    expect(await child.getParentRem()).toBe(tag);
    expect(plugin.app.transaction).not.toHaveBeenCalled();
  });

  it('changes between Folder and Concept without replacing identity or children', async () => {
    const folder = await adapter.updateTag({ remId: 'tag', kind: 'folder' });
    expect(folder).toMatchObject({
      status: 'verified',
      kind: 'folder',
      parentId: 'parent',
      titles: ['Tag'],
    });
    expect(await tag.isFolder()).toBe(true);
    const concept = await adapter.updateTag({ remId: 'tag', kind: 'concept' });
    expect(concept).toMatchObject({
      status: 'verified',
      kind: 'concept',
      childrenRemIds: ['child'],
    });
    expect(await tag.isFolder()).toBe(false);
    expect(tag.type).toBe(RemType.CONCEPT);
    expect(await child.getParentRem()).toBe(tag);
    expect(plugin.app.transaction).not.toHaveBeenCalled();
  });

  it('refuses stale titles, missing parents, and descendant moves before mutation', async () => {
    const move = vi.spyOn(tag, 'setParent');
    const title = vi.spyOn(tag, 'setText');
    await expect(
      adapter.updateTag({ remId: 'tag', title: 'New', expectedTitle: 'Old' })
    ).rejects.toThrow('expectedTitle');
    await expect(adapter.updateTag({ remId: 'tag', parentId: 'missing' })).rejects.toThrow(
      'Parent note not found'
    );
    await expect(adapter.updateTag({ remId: 'tag', parentId: 'child' })).rejects.toThrow(
      'descendants'
    );
    expect(move).not.toHaveBeenCalled();
    expect(title).not.toHaveBeenCalled();
  });

  it('reports failed native kind readback as an unknown outcome without retry', async () => {
    const write = vi.spyOn(tag, 'setIsFolder').mockResolvedValue(undefined);
    await expect(adapter.updateTag({ remId: 'tag', kind: 'folder' })).rejects.toMatchObject({
      type: 'unknown_outcome',
      subtype: 'tag_update_unverified',
      retryable: false,
    });
    expect(write).toHaveBeenCalledOnce();
  });

  it('requires unchanged children even after a successful title setter', async () => {
    vi.spyOn(tag, 'setText').mockImplementation(async (text) => {
      tag.text = text;
      await child.setParent(parent);
    });
    await expect(adapter.updateTag({ remId: 'tag', title: 'New' })).rejects.toMatchObject({
      type: 'unknown_outcome',
      subtype: 'tag_update_unverified',
    });
  });

  it('journals the direct-tag snapshot before writing and verifies the exact final set', async () => {
    await tag.addTag('old');
    await tag.addTag('keep');
    const add = vi.spyOn(tag, 'addTag').mockImplementation(async (id) => {
      expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
        expect.stringMatching(/^destructive:/),
        expect.objectContaining({
          operation: 'update_tags',
          state: 'started',
          remIds: ['tag'],
          snapshot: { directTagIds: ['keep', 'old'], expectedTagIds: ['keep', 'new'] },
        })
      );
      tag.setTagRemsMock([
        new MockRem('keep', 'Keep'),
        new MockRem('old', 'Old'),
        new MockRem(id, id),
      ]);
    });
    const result = await adapter.updateTags({
      remId: 'tag',
      addTagRemIds: ['new'],
      removeTagRemIds: ['old'],
    });
    expect(result).toMatchObject({
      status: 'verified',
      beforeTagIds: ['keep', 'old'],
      tagIds: ['keep', 'new'],
      verification: { directTags: true },
    });
    expect(add).toHaveBeenCalledOnce();
    expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
      expect.stringMatching(/^destructive:/),
      expect.objectContaining({ operation: 'update_tags', state: 'applied', remIds: ['tag'] })
    );
  });

  it('rejects an extra concurrent direct tag instead of accepting a superset', async () => {
    await tag.addTag('keep');
    const add = vi.spyOn(tag, 'addTag').mockImplementation(async (id) => {
      tag.setTagRemsMock([
        new MockRem('keep', 'Keep'),
        new MockRem(id, id),
        new MockRem('extra', 'Extra'),
      ]);
    });
    await expect(adapter.updateTags({ remId: 'tag', addTagRemIds: ['new'] })).rejects.toMatchObject(
      {
        type: 'unknown_outcome',
        subtype: 'tags_update_unverified',
        retryable: false,
        details: {
          remId: 'tag',
          beforeTagIds: ['keep'],
          expectedTagIds: ['keep', 'new'],
          recoveryKey: expect.stringMatching(/^destructive:/),
          knownRemIds: ['tag'],
        },
      }
    );
    expect(add).toHaveBeenCalledOnce();
    expect(plugin.storage.setLocal).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ state: 'unknown' })
    );
  });

  it('does not replay a partial tag write after a setter failure', async () => {
    await tag.addTag('old');
    const remove = vi.spyOn(tag, 'removeTag').mockRejectedValue(new Error('Disconnected'));
    await expect(
      adapter.updateTags({ remId: 'tag', addTagRemIds: ['new'], removeTagRemIds: ['old'] })
    ).rejects.toMatchObject({
      type: 'unknown_outcome',
      details: { knownRemIds: ['tag'] },
    });
    expect(remove).toHaveBeenCalledOnce();
    expect(tag.getTags()).toEqual(['old', 'new']);
  });

  it('does not mutate when the initial journal cannot be stored', async () => {
    plugin.storage.setLocal.mockRejectedValueOnce(new Error('Storage unavailable'));
    const add = vi.spyOn(tag, 'addTag');
    await expect(adapter.updateTags({ remId: 'tag', addTagRemIds: ['new'] })).rejects.toThrow(
      'Storage unavailable'
    );
    expect(add).not.toHaveBeenCalled();
  });
});
