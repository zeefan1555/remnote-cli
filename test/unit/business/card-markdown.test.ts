import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseCardMarkdown,
  renderCardMarkdown,
  splitCardMarkdown,
  updateCardFileFrontmatter,
} from '../../../src/business/card-markdown.js';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { BuiltInPowerupCodes, RemType } from '../../../src/business/sdk-constants.generated.js';
import { MockCard, MockRemNotePlugin } from '../../helpers/business-mocks.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeTempFile(name: string, content: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'remnote-card-md-'));
  tempDirs.push(dir);
  const filePath = join(dir, name);
  await writeFile(filePath, content, 'utf8');
  return filePath;
}

describe('card-markdown frontmatter & round-trip', () => {
  it('parses known and unknown frontmatter fields including YAML lists and quoted scalars', () => {
    const raw = [
      '---',
      'kb_id: kb-prod',
      'rem_id: rem-123',
      'card_id: card-456',
      'parent_id: parent-789',
      'parent_title: "Chapter 1: Practice"',
      'source_url: https://example.com/doc',
      'tag_ids:',
      '  - tag-a',
      '  - tag-b',
      'tags: [methodology, core]',
      'custom_owner: alice',
      'custom_list:',
      '  - item-1',
      '  - item-2',
      '---',
      '',
      '# Question',
      '',
      '## What',
      '',
      'Answer body',
      '',
    ].join('\n');

    const parsed = parseCardMarkdown(raw);
    expect(parsed.format).toBe('human');
    expect(parsed.frontmatter).toEqual({
      kb_id: 'kb-prod',
      rem_id: 'rem-123',
      card_id: 'card-456',
      parent_id: 'parent-789',
      parent_title: 'Chapter 1: Practice',
      source_url: 'https://example.com/doc',
      tag_ids: ['tag-a', 'tag-b'],
      tags: ['methodology', 'core'],
      custom_owner: 'alice',
      custom_list: ['item-1', 'item-2'],
    });
    expect(parsed.question).toBe('Question');
    expect(parsed.answers).toEqual([
      { kind: 'text', text: 'What' },
      { kind: 'text', text: 'Answer body' },
    ]);
  });

  it('round-trips human-readable Markdown with sections, rem links, images, and verbatim code blocks', () => {
    const doc = {
      frontmatter: {
        kb_id: 'kb-1',
        rem_id: 'q1',
        card_id: 'c1',
        parent_id: 'p1',
        parent_title: '目录｜第一卷',
        source_url: 'https://example.com/notes',
        tag_ids: ['tag-1', 'tag-2'],
        owner_note: 'keep-me',
      },
      question: '方法论｜怎么通过实践迭代认识？',
      answers: [
        { kind: 'text' as const, text: 'What' },
        { kind: 'text' as const, text: '从[实践](remnote://rem/term-1)出发，螺旋上升。' },
        { kind: 'empty' as const },
        { kind: 'text' as const, text: 'Why' },
        { kind: 'text' as const, text: '1. 实践是认识的来源。' },
        { kind: 'text' as const, text: '2. ![循环图](https://cdn.example.com/loop.png)' },
        {
          kind: 'code' as const,
          language: 'text',
          text: '[?] 怎么走？\n  \\───/  W1\n    └──► 收敛',
        },
        { kind: 'empty' as const },
        { kind: 'text' as const, text: 'G｜目标' },
        { kind: 'text' as const, text: '建立闭环。' },
        { kind: 'empty' as const },
        { kind: 'text' as const, text: '附录·参考' },
        { kind: 'text' as const, text: '[实践](remnote://rem/term-1)' },
      ],
    };

    const rendered = renderCardMarkdown(doc);
    expect(rendered).toContain('## What\n\n从[实践](remnote://rem/term-1)出发，螺旋上升。');
    expect(rendered).toContain('## Why\n\n1. 实践是认识的来源。');
    expect(rendered).toContain('\n```text\n[?] 怎么走？\n  \\───/  W1\n    └──► 收敛\n```\n');
    expect(rendered).toContain('## G｜目标\n\n建立闭环。');
    expect(rendered).toContain('## 附录·参考\n\n[实践](remnote://rem/term-1)');

    const reparsed = parseCardMarkdown(rendered);
    expect(reparsed.format).toBe('human');
    expect(reparsed.frontmatter).toEqual(doc.frontmatter);
    expect(reparsed.question).toBe(doc.question);
    expect(reparsed.answers).toEqual(doc.answers);
  });

  it('atomically updates and removes frontmatter keys while preserving body verbatim', async () => {
    const body = '# Question\n\n## What\n\n```text\n  indented\n    twice\n```\n';
    const filePath = await makeTempFile(
      'card.md',
      `---\nparent_id: p1\ncustom_meta: keep\n---\n\n${body}`
    );

    await updateCardFileFrontmatter(filePath, {
      kb_id: 'kb-1',
      rem_id: 'r1',
      card_id: 'c1',
    });
    const afterBind = await readFile(filePath, 'utf8');
    const splitAfterBind = splitCardMarkdown(afterBind);
    expect(splitAfterBind.frontmatter).toEqual({
      kb_id: 'kb-1',
      rem_id: 'r1',
      card_id: 'c1',
      parent_id: 'p1',
      custom_meta: 'keep',
    });
    expect(splitAfterBind.body).toBe(body);

    await updateCardFileFrontmatter(filePath, {}, ['rem_id', 'card_id']);
    const afterClear = await readFile(filePath, 'utf8');
    const splitAfterClear = splitCardMarkdown(afterClear);
    expect(splitAfterClear.frontmatter).toEqual({
      kb_id: 'kb-1',
      parent_id: 'p1',
      custom_meta: 'keep',
    });
    expect(splitAfterClear.body).toBe(body);

    await updateCardFileFrontmatter(filePath, {}, ['kb_id', 'parent_id', 'custom_meta']);
    expect(await readFile(filePath, 'utf8')).toBe(body);
  });
});

describe('RemAdapter human-readable createCard and queryCardMarkdown', () => {
  it('creates a native card from human-readable Markdown with code block, refs, separators, tags, and sourceUrl', async () => {
    const plugin = new MockRemNotePlugin();
    plugin.enableTaskSemantics();
    const parent = plugin.addTestRem('parent-1', 'Chapter 1');
    const tag1 = plugin.addTestRem('tag-1', 'Topic');
    tag1.type = RemType.CONCEPT;
    const term = plugin.addTestRem('term-1', '实践');
    const adapter = new RemAdapter(plugin as never);

    const md = [
      '# 概念｜什么是 [实践](remnote://rem/term-1)？',
      '',
      '## What',
      '',
      '改造世界的过程，包含 A -> B 与 x == y。',
      '',
      '## Why',
      '',
      '1. 验证认知。',
      '',
      '```ts',
      'function step(x: number) {',
      '  return x + 1;',
      '}',
      '```',
      '',
      '## 术语',
      '',
      '- [实践](remnote://rem/term-1)',
    ].join('\n');

    const result = await adapter.createCard({
      content: md,
      parentId: parent._id,
      tagRemIds: [tag1._id],
      sourceUrl: 'https://example.com/practice',
    });

    expect(term._id).toBe('term-1');
    expect(result.kbId).toBe('test-kb');
    expect(result.cards).toHaveLength(1);
    const card = result.cards[0];
    expect(card.parentId).toBe('parent-1');
    expect(card.cardIds).toHaveLength(1);
    expect(card.sourceRemIds).toHaveLength(1);

    const root = await plugin.rem.findOne(card.remId);
    expect(root).not.toBeNull();
    expect(root!.text).toEqual(['概念｜什么是 ', { i: 'q', _id: 'term-1' }, '？']);
    expect((await root!.getTagRems()).map((t) => t._id)).toEqual(['tag-1']);

    const children = await root!.getChildrenRem();
    expect(children).toHaveLength(9);
    expect(await Promise.all(children.map((c) => c.isCardItem()))).toEqual(Array(9).fill(true));
    expect(children[0].text).toEqual(['What']);
    expect(children[1].text).toEqual(['改造世界的过程，包含 A -> B 与 x == y。']);
    expect(children[2].text).toEqual([]);
    expect(children[3].text).toEqual(['Why']);
    expect(children[4].text).toEqual(['1. 验证认知。']);
    expect(children[5].text).toEqual([
      {
        i: 'm',
        code: true,
        language: 'ts',
        text: 'function step(x: number) {\n  return x + 1;\n}',
      },
      '\n',
    ]);
    expect(children[6].text).toEqual([]);
    expect(children[7].text).toEqual(['术语']);
    expect(children[8].text).toEqual([{ i: 'q', _id: 'term-1' }]);
  });

  it('exports a card via queryCardMarkdown, skipping protected callouts/portals and resolving refs/images/code', async () => {
    const plugin = new MockRemNotePlugin();
    plugin.enableTaskSemantics();
    const parent = plugin.addTestRem('parent-1', '方法论章节');
    const tag1 = plugin.addTestRem('tag-1', '核心概念');
    const term = plugin.addTestRem('term-1', '实践');
    const root = plugin.addTestRem('card-root', '');
    root.text = ['方法论｜如何理解', { i: 'q', _id: term._id }, '？'];
    await root.setParent(parent);
    await root.addTag(tag1._id);
    const linkSource = await plugin.rem.createLinkRem('https://example.com/source');
    await root.addSource(linkSource);
    root.setCardsMock([new MockCard('card-id-1', root._id, 'forward', 100, [])]);

    const callout = plugin.addTestRem('callout-1', '💡 我的笔记');
    await callout.addPowerup(BuiltInPowerupCodes.Callout);
    callout.setIsCardItemMock(true);
    await callout.setParent(root);

    const calloutBlank = plugin.addTestRem('callout-blank', '');
    calloutBlank.setIsCardItemMock(true);
    await calloutBlank.setParent(root);

    const a1 = plugin.addTestRem('a1', 'What');
    a1.setIsCardItemMock(true);
    await a1.setParent(root);

    const a2 = plugin.addTestRem('a2', '');
    a2.text = ['核心是', { i: 'q', _id: term._id }, '。'];
    a2.setIsCardItemMock(true);
    await a2.setParent(root);

    const sep = plugin.addTestRem('sep', '');
    sep.text = [];
    sep.setIsCardItemMock(true);
    await sep.setParent(root);

    const a3 = plugin.addTestRem('a3', 'Why');
    a3.setIsCardItemMock(true);
    await a3.setParent(root);

    const img = plugin.addTestRem('img', '');
    img.text = [{ i: 'i', url: 'https://cdn.example.com/diagram.png', title: '流程图' } as never];
    img.setIsCardItemMock(true);
    await img.setParent(root);

    const code = plugin.addTestRem('code', '');
    code.text = [{ i: 'm', code: true, language: 'text', text: 'A\n  └──► B' } as never, '\n'];
    code.setIsCardItemMock(true);
    await code.setParent(root);

    const nonCard = plugin.addTestRem('non-card', '不应导出的附属备注');
    nonCard.setIsCardItemMock(false);
    await nonCard.setParent(root);

    const portal = plugin.addTestRem('portal-1', '');
    portal.type = RemType.PORTAL;
    portal.setIsCardItemMock(false);
    await portal.setParent(root);

    const adapter = new RemAdapter(plugin as never);
    const exported = await adapter.queryCardMarkdown({ cardRemId: root._id });

    expect(exported.remId).toBe('card-root');
    expect(exported.cardId).toBe('card-id-1');
    expect(exported.kbId).toBe('test-kb');
    expect(exported.parentId).toBe('parent-1');
    expect(exported.parentTitle).toBe('方法论章节');
    expect(exported.sourceUrl).toBe('https://example.com/source');
    expect(exported.tagIds).toEqual(['tag-1']);

    expect(exported.markdown).not.toContain('我的笔记');
    expect(exported.markdown).not.toContain('不应导出的附属备注');
    expect(exported.markdown).toContain('kb_id: test-kb');
    expect(exported.markdown).toContain('rem_id: card-root');
    expect(exported.markdown).toContain('card_id: card-id-1');
    expect(exported.markdown).toContain('# 方法论｜如何理解[实践](remnote://rem/term-1)？');
    expect(exported.markdown).toContain('## What\n\n核心是[实践](remnote://rem/term-1)。');
    expect(exported.markdown).toContain('## Why\n\n![流程图](https://cdn.example.com/diagram.png)');
    expect(exported.markdown).toContain('```text\nA\n  └──► B\n```');

    // Verify clean round-trip parse of exported Markdown.
    const reparsed = parseCardMarkdown(exported.markdown);
    expect(reparsed.frontmatter.rem_id).toBe('card-root');
    expect(reparsed.frontmatter.card_id).toBe('card-id-1');
    expect(reparsed.answers).toEqual([
      { kind: 'text', text: 'What' },
      { kind: 'text', text: '核心是[实践](remnote://rem/term-1)。' },
      { kind: 'empty' },
      { kind: 'text', text: 'Why' },
      { kind: 'text', text: '![流程图](https://cdn.example.com/diagram.png)' },
      { kind: 'code', language: 'text', text: 'A\n  └──► B' },
    ]);
  });
});
