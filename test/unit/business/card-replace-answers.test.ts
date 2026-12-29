import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeRemNoteLinks,
  parseReplaceAnswersMarkdown,
  stripYamlFrontmatter,
} from '../../../src/business/card-markdown.js';
import { contentHash } from '../../../src/business/content-hash.js';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { BuiltInPowerupCodes, RemType } from '../../../src/business/sdk-constants.generated.js';
import { MockCard, MockRem, MockRemNotePlugin } from '../../helpers/business-mocks.js';

describe('card-markdown parser', () => {
  it('parses human-readable Markdown with frontmatter, sections, rem links, and verbatim code block', () => {
    const md = [
      '---',
      'kb_id: kb-1',
      'rem_id: q1',
      '---',
      '',
      '# 方法论｜有人问怎么走，您怎么讲给他听？',
      '',
      '## What',
      '',
      '从[实践](remnote://rem/term-1)出发，循环上升。',
      '',
      '## Why',
      '',
      '1. 实践是认识来源。',
      '2. 客观过程不断变化。',
      '',
      '```text',
      '[?] 怎么走？',
      '  \\───/  W1',
      '```',
      '',
      '## 术语',
      '',
      '- [实践](remnote://rem/term-1)',
    ].join('\n');

    const parsed = parseReplaceAnswersMarkdown(md);
    expect(parsed.question).toBe('方法论｜有人问怎么走，您怎么讲给他听？');
    expect(parsed.answers).toEqual([
      { kind: 'text', text: 'What' },
      { kind: 'text', text: '从[实践](remnote://rem/term-1)出发，循环上升。' },
      { kind: 'empty' },
      { kind: 'text', text: 'Why' },
      { kind: 'text', text: '1. 实践是认识来源。' },
      { kind: 'text', text: '2. 客观过程不断变化。' },
      { kind: 'code', language: 'text', text: '[?] 怎么走？\n  \\───/  W1' },
      { kind: 'empty' },
      { kind: 'text', text: '术语' },
      { kind: 'text', text: '[实践](remnote://rem/term-1)' },
    ]);
    expect(normalizeRemNoteLinks('从[实践](remnote://rem/term-1)出发')).toBe('从[[id:term-1]]出发');
    expect(stripYamlFrontmatter('---\na: 1\n---\n# Hi')).toBe('# Hi');
  });

  it('parses official RemNote multiline card Markdown', () => {
    const md = '- Question >>>\n  - What\n  - Body\n  -\n  - Why\n  - 1. Reason';
    const parsed = parseReplaceAnswersMarkdown(md);
    expect(parsed.question).toBe('Question');
    expect(parsed.answers).toEqual([
      { kind: 'text', text: 'What' },
      { kind: 'text', text: 'Body' },
      { kind: 'empty' },
      { kind: 'text', text: 'Why' },
      { kind: 'text', text: '1. Reason' },
    ]);
  });

  it('rejects empty input and unclosed fenced code blocks', () => {
    expect(() => parseReplaceAnswersMarkdown('---\nid: 1\n---\n')).toThrow(/must not be empty/);
    expect(() => parseReplaceAnswersMarkdown('## Why\n```\nunclosed')).toThrow(/Unclosed/);
  });
});

describe('RemAdapter.replaceCardAnswers', () => {
  let plugin: MockRemNotePlugin;
  let adapter: RemAdapter;
  let parent: MockRem;
  let question: MockRem;
  let ans1: MockRem;
  let ans2: MockRem;
  let term: MockRem;
  let history: Array<{ score: number; time: number }>;

  beforeEach(async () => {
    plugin = new MockRemNotePlugin();
    adapter = new RemAdapter(plugin as never, {
      acceptWriteOperations: true,
      acceptReplaceOperation: true,
    });
    parent = plugin.addTestRem('parent', 'Chapter');
    term = plugin.addTestRem('term-1', '实践');
    question = plugin.addTestRem('card-1', '旧题面');
    ans1 = plugin.addTestRem('ans-1', 'What');
    ans2 = plugin.addTestRem('ans-2', '旧结论');
    await question.setParent(parent);
    await ans1.setParent(question);
    await ans2.setParent(question);
    ans1.setIsCardItemMock(true);
    ans2.setIsCardItemMock(true);
    history = [{ score: 1, time: 100 }];
    question.setCardsMock([
      new MockCard('native-card-1', 'card-1', 'forward', 1, history as never, 200, 0, 100),
    ]);
    expect(term._id).toBe('term-1');
  });

  it('reuses unchanged answers, appends code block with isCardItem=true, and preserves CardID & history', async () => {
    const ans1Write = vi.spyOn(ans1, 'setText');
    const md = [
      '# 新题面',
      '',
      '## What',
      '',
      '从[实践](remnote://rem/term-1)出发。',
      '',
      '```',
      '[?] 为什么？',
      '  └──► 根因',
      '```',
    ].join('\n');

    const receipt = await adapter.replaceCardAnswers({
      cardId: 'card-1',
      content: md,
      updateQuestion: true,
      expectedTextHash: await contentHash(question.text),
    });

    expect(receipt.status).toBe('verified');
    expect(receipt.questionUpdated).toBe(true);
    expect(receipt.unchangedCount).toBe(1);
    expect(receipt.updatedCount).toBe(1);
    expect(receipt.createdCount).toBe(1);
    expect(receipt.deletedCount).toBe(0);
    expect(receipt.cardIds).toEqual(['native-card-1']);
    expect(receipt.rawCards[0].repetitionHistory).toEqual([{ score: 1, time: 100 }]);
    expect(ans1Write).not.toHaveBeenCalled();
    expect(question.text).toEqual(['新题面']);
    expect(ans2.text).toEqual(['从', { i: 'q', _id: 'term-1' }, '出发。']);

    const children = await question.getChildrenRem();
    expect(children.length).toBe(3);
    const codeChild = children[2];
    expect(await codeChild.isCardItem()).toBe(true);
    expect(codeChild.text).toEqual([
      { i: 'm', code: true, text: '[?] 为什么？\n  └──► 根因' },
      '\n',
    ]);
  });

  it('preserves owner callouts, trailing callout separator, portals, and non-card children when shrinking answers', async () => {
    const callout = plugin.addTestRem('callout-1', '💡 我的心得');
    await callout.addPowerup(BuiltInPowerupCodes.Callout);
    callout.setIsCardItemMock(true);
    const calloutBlank = plugin.addTestRem('callout-blank', '');
    calloutBlank.setIsCardItemMock(true);
    const extraAns = plugin.addTestRem('ans-3', '多余旧答案');
    extraAns.setIsCardItemMock(true);
    const portal = plugin.addTestRem('portal-1', '');
    portal.type = RemType.PORTAL;
    portal.setIsCardItemMock(false);

    // Reorder: [callout, calloutBlank, ans1, ans2, extraAns, portal]
    await callout.setParent(question, 0);
    await calloutBlank.setParent(question, 1);
    await ans1.setParent(question, 2);
    await ans2.setParent(question, 3);
    await extraAns.setParent(question, 4);
    await portal.setParent(question, 5);

    const receipt = await adapter.replaceCardAnswers({
      cardId: 'card-1',
      content: '## What\n\n精简版答案',
    });

    expect(receipt.status).toBe('verified');
    expect(receipt.deletedCount).toBe(1);
    expect(receipt.preservedProtectedIds).toEqual(['callout-1', 'callout-blank', 'portal-1']);
    const afterChildren = await question.getChildrenRem();
    expect(afterChildren.map((c) => c._id)).toEqual([
      'callout-1',
      'callout-blank',
      'ans-1',
      'ans-2',
      'portal-1',
    ]);
    expect(callout.text).toEqual(['💡 我的心得']);
  });

  it('supports dryRun preview without mutating RemNote', async () => {
    const writeSpy = vi.spyOn(ans2, 'setText');
    const receipt = await adapter.replaceCardAnswers({
      cardId: 'card-1',
      content: '## What\n\n新结论\n\n## Why\n\n1. 理由',
      dryRun: true,
    });
    expect(receipt.status).toBe('preview');
    expect(receipt.dryRun).toBe(true);
    expect(receipt.updatedCount).toBe(1);
    expect(receipt.createdCount).toBe(3);
    expect(writeSpy).not.toHaveBeenCalled();
    expect(ans2.text).toEqual(['旧结论']);
  });

  it('refuses to delete an excess managed answer that has nested children', async () => {
    const nested = plugin.addTestRem('nested-note', 'owner nested note');
    await nested.setParent(ans2);
    await expect(
      adapter.replaceCardAnswers({
        cardId: 'card-1',
        content: '只有一行',
      })
    ).rejects.toThrow(/nested child/);
    expect(ans2.text).toEqual(['旧结论']);
  });
});
