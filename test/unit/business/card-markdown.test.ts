import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isOfficialCardMarkdown,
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

  it('parses 0-indent YAML sequence items in frontmatter', () => {
    const raw = [
      '---',
      'tag_ids:',
      '- tag-zero-1',
      '- tag-zero-2',
      'parent_id: p-1',
      '---',
      '',
      '# Question',
      '',
      'Answer',
    ].join('\n');

    const parsed = parseCardMarkdown(raw);
    expect(parsed.frontmatter).toEqual({
      tag_ids: ['tag-zero-1', 'tag-zero-2'],
      parent_id: 'p-1',
    });
  });

  it('round-trips fenced code blocks containing triple and quadruple backticks using longer fences', () => {
    const codeWithBackticks = [
      'Example Markdown:',
      '```ts',
      'const x = 1;',
      '```',
      '````not-a-closing-fence',
    ].join('\n');

    const doc = {
      frontmatter: { rem_id: 'r-code' },
      question: 'How to embed code fences?',
      answers: [
        { kind: 'text' as const, text: 'How' },
        { kind: 'code' as const, language: 'md', text: codeWithBackticks },
      ],
    };

    const rendered = renderCardMarkdown(doc);
    expect(rendered).toContain(`\`\`\`\`\`md\n${codeWithBackticks}\n\`\`\`\`\``);

    const reparsed = parseCardMarkdown(rendered);
    expect(reparsed.answers).toEqual(doc.answers);

    // Closing fence with more backticks than opening fence is also accepted.
    const longerClose = '# Q\n\n````text\n```\ninner\n```\n`````\n';
    expect(parseCardMarkdown(longerClose).answers).toEqual([
      { kind: 'code', language: 'text', text: '```\ninner\n```' },
    ]);
  });

  it('renders consecutive standalone RemNote links as list items under any heading while keeping single links plain', () => {
    const doc = {
      frontmatter: {},
      question: 'Generic link structure',
      answers: [
        { kind: 'text' as const, text: 'Overview' },
        { kind: 'text' as const, text: '[Alpha](remnote://rem/rem-1)' },
        { kind: 'empty' as const },
        { kind: 'text' as const, text: 'Related Links' },
        { kind: 'text' as const, text: '[Alpha](remnote://rem/rem-1)' },
        { kind: 'text' as const, text: '[Beta](remnote://rem/rem-2)' },
        { kind: 'text' as const, text: 'Note: see [Alpha](remnote://rem/rem-1)' },
        { kind: 'empty' as const },
        { kind: 'text' as const, text: '参考资料' },
        { kind: 'text' as const, text: '[Gamma](remnote://rem/rem-3)' },
      ],
    };

    const rendered = renderCardMarkdown(doc);
    expect(rendered).toContain('## Overview\n\n[Alpha](remnote://rem/rem-1)');
    expect(rendered).toContain(
      '## Related Links\n\n- [Alpha](remnote://rem/rem-1)\n- [Beta](remnote://rem/rem-2)\nNote: see [Alpha](remnote://rem/rem-1)'
    );
    expect(rendered).toContain('## 参考资料\n\n[Gamma](remnote://rem/rem-3)');

    const reparsed = parseCardMarkdown(rendered);
    expect(reparsed.answers).toEqual(doc.answers);
  });

  it('parses, renders, and round-trips completely free-form cards without sections or fixed vocabulary', () => {
    const plainDoc = {
      frontmatter: {
        rem_id: 'free-1',
        custom_workflow: 'spaced-review',
        custom_tags: ['alpha', 'beta'],
      },
      question: 'Why does TCP use a three-way handshake?',
      answers: [
        { kind: 'text' as const, text: 'Synchronize sequence numbers' },
        {
          kind: 'text' as const,
          text: 'Both peers confirm send and receive readiness before transmitting data.',
        },
        { kind: 'text' as const, text: '[SYN](remnote://rem/rem-syn)' },
        { kind: 'text' as const, text: '[ACK](remnote://rem/rem-ack)' },
      ],
    };

    const renderedPlain = renderCardMarkdown(plainDoc);
    // Without section separators, even a short first line is kept as plain text (not promoted to ##).
    expect(renderedPlain).not.toContain('## Synchronize sequence numbers');
    expect(renderedPlain).toContain(
      '# Why does TCP use a three-way handshake?\n\nSynchronize sequence numbers\nBoth peers confirm send and receive readiness before transmitting data.\n- [SYN](remnote://rem/rem-syn)\n- [ACK](remnote://rem/rem-ack)\n'
    );

    const reparsedPlain = parseCardMarkdown(renderedPlain);
    expect(reparsedPlain.frontmatter).toEqual(plainDoc.frontmatter);
    expect(reparsedPlain.question).toBe(plainDoc.question);
    expect(reparsedPlain.answers).toEqual(plainDoc.answers);

    // Arbitrary custom section headings (e.g. ## 核心思路 / ## 代码片段) round-trip cleanly.
    const customSectionRaw = [
      '---',
      'parent_id: p-custom',
      'author: bob',
      'card_type: user-defined-only',
      '---',
      '',
      '# 如何实现防抖函数？',
      '',
      '## 核心思路',
      '',
      '每次触发重置定时器，只在静默窗口结束后执行一次。',
      '',
      '## 代码片段',
      '',
      '```ts',
      'export function debounce(fn: () => void, ms: number) {',
      '  let timer: ReturnType<typeof setTimeout> | undefined;',
      '  return () => {',
      '    clearTimeout(timer);',
      '    timer = setTimeout(fn, ms);',
      '  };',
      '}',
      '```',
      '',
      '## 延伸阅读',
      '',
      '- [节流](remnote://rem/rem-throttle)',
      '- [事件循环](remnote://rem/rem-loop)',
      '',
    ].join('\n');

    const parsedCustom = parseCardMarkdown(customSectionRaw);
    expect(parsedCustom.frontmatter).toEqual({
      parent_id: 'p-custom',
      author: 'bob',
      card_type: 'user-defined-only',
    });

    const renderedCustom = renderCardMarkdown({
      frontmatter: parsedCustom.frontmatter,
      question: parsedCustom.question!,
      answers: parsedCustom.answers,
    });
    expect(renderedCustom).toBe(customSectionRaw);
    // Unknown keys (including user-supplied card_type) are preserved after known keys in original order.
    expect(renderedCustom.indexOf('parent_id:')).toBeLessThan(renderedCustom.indexOf('author:'));
    expect(renderedCustom.indexOf('author:')).toBeLessThan(renderedCustom.indexOf('card_type:'));
  });

  it('detects and parses leading two-space official answer-only Markdown without stripping indentation', () => {
    const raw = '\n  \n  - First answer\n  -\n  - Second answer\n';
    expect(isOfficialCardMarkdown(raw)).toBe(true);

    const parsed = parseCardMarkdown(raw);
    expect(parsed.format).toBe('official');
    expect(parsed.question).toBeUndefined();
    expect(parsed.answers).toEqual([
      { kind: 'text', text: 'First answer' },
      { kind: 'empty' },
      { kind: 'text', text: 'Second answer' },
    ]);

    const withFrontmatter = '---\nrem_id: r1\n---\n\n  - Only answer\n';
    expect(isOfficialCardMarkdown(withFrontmatter)).toBe(true);
    const parsedWithFm = parseCardMarkdown(withFrontmatter);
    expect(parsedWithFm.format).toBe('official');
    expect(parsedWithFm.frontmatter).toEqual({ rem_id: 'r1' });
    expect(parsedWithFm.answers).toEqual([{ kind: 'text', text: 'Only answer' }]);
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

  it('seeds createHumanCard with fixed plain ASCII and never passes refs, clozes, ;;, or #tag to createTreeWithMarkdown', async () => {
    const plugin = new MockRemNotePlugin();
    plugin.enableTaskSemantics();
    const parent = plugin.addTestRem('parent-1', 'Chapter 1');
    plugin.addTestRem('abc123', 'TargetConcept');
    const adapter = new RemAdapter(plugin as never);

    const md = [
      '# [[id:abc123]] {{cloze}} ;; #tag question',
      '',
      '[[id:abc123]] {{cloze}} ;; #tag first answer',
    ].join('\n');

    const result = await adapter.createCard({
      content: md,
      parentId: parent._id,
    });

    expect(plugin.rem.createTreeWithMarkdown).toHaveBeenCalledTimes(1);
    const [seedArg, seedParentArg] = plugin.rem.createTreeWithMarkdown.mock.calls[0];
    expect(seedArg).toBe('- Card >>>\n  - Item');
    expect(seedParentArg).toBe(parent._id);
    for (const forbidden of ['[[id:abc123]]', '{{cloze}}', ';;', '#tag']) {
      expect(seedArg).not.toContain(forbidden);
    }

    const root = await plugin.rem.findOne(result.cards[0].remId);
    expect(root).not.toBeNull();
    expect(root!.text).toEqual([{ i: 'q', _id: 'abc123' }, ' {{cloze}} ;; #tag question']);

    const children = await root!.getChildrenRem();
    expect(children).toHaveLength(1);
    expect(await children[0].isCardItem()).toBe(true);
    expect(children[0].text).toEqual([
      { i: 'q', _id: 'abc123' },
      ' {{cloze}} ;; #tag first answer',
    ]);
  });

  it('keeps card-markdown.ts content-agnostic without upper-layer card workflow vocabulary', async () => {
    const sourcePath = join(process.cwd(), 'src/business/card-markdown.ts');
    const source = await readFile(sourcePath, 'utf8');
    const forbidden = [
      /\bcard_type\b/,
      /\bKNOWN_SECTION/,
      /\b(?:What|Why|How|GRAI)\b/,
      /术语/,
      /附录/,
      /记忆术/,
      /情绪锚点/,
    ];
    for (const pattern of forbidden) {
      expect(source).not.toMatch(pattern);
    }

    const arbitrary = [
      '# Arbitrary custom card',
      '',
      '## Hypothesis',
      '',
      'Keep CLI schema independent of card methodologies.',
      '',
      '## Evidence',
      '',
      'Any heading name round-trips verbatim.',
    ].join('\n');
    const parsed = parseCardMarkdown(arbitrary);
    expect(parsed.answers).toEqual([
      { kind: 'text', text: 'Hypothesis' },
      { kind: 'text', text: 'Keep CLI schema independent of card methodologies.' },
      { kind: 'empty' },
      { kind: 'text', text: 'Evidence' },
      { kind: 'text', text: 'Any heading name round-trips verbatim.' },
    ]);
  });
});
