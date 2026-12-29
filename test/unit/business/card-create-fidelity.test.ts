import { describe, expect, it } from 'vitest';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { MockRemNotePlugin } from '../../helpers/business-mocks.js';

function fixture() {
  const plugin = new MockRemNotePlugin();
  plugin.enableTaskSemantics();
  const parent = plugin.addTestRem('daily', 'Daily');
  return { plugin, parent, adapter: new RemAdapter(plugin as never) };
}

describe('card creation fidelity receipt', () => {
  it('protects literal card delimiters inside multiline-card answers and restores them', async () => {
    const { plugin, parent, adapter } = fixture();
    const result = await adapter.createCard({
      content:
        '- Question >>>\n  - A -> B\n  - C → D\n  - E -> F → G\n  - if left == right\n  - score > 10\n  - score < 20\n  - Term :: Definition',
      parentId: parent._id,
    });

    const parserInput = plugin.rem.createTreeWithMarkdown.mock.calls[0]?.[0];
    expect(parserInput).toBeTypeOf('string');
    expect(parserInput).not.toContain('A -> B');
    expect(parserInput).not.toContain('C → D');
    expect(parserInput).not.toContain('E -> F → G');
    expect(parserInput).not.toContain('if left == right');
    expect(parserInput).not.toContain('score > 10');
    expect(parserInput).not.toContain('score < 20');
    expect(parserInput).not.toContain('Term :: Definition');
    const [question] = await parent.getChildrenRem();
    const answers = await question.getChildrenRem();
    expect(
      await Promise.all(answers.map((answer) => plugin.richText.toString(answer.text)))
    ).toEqual([
      'A -> B',
      'C → D',
      'E -> F → G',
      'if left == right',
      'score > 10',
      'score < 20',
      'Term :: Definition',
    ]);
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]).toMatchObject({
      remId: question._id,
      question: 'Question',
      answerRemIds: answers.map((answer) => answer._id),
      nonCardChildrenRemIds: [],
    });
    expect(result.cards[0].answers).toHaveLength(7);
    for (const answer of result.cards[0].answers) {
      expect(answer.childrenRemIds).toEqual([]);
      expect(answer.cardIds).toEqual([]);
    }
  });

  it('returns one receipt with ordered answer IDs per card', async () => {
    const { adapter, parent } = fixture();
    const result = await adapter.createCard({
      content: '- First >>>\n  - A\n- Second >>>\n  - B -> C',
      parentId: parent._id,
    });

    expect(result.cards.map((card) => card.question)).toEqual(['First', 'Second']);
    expect(result.cards.map((card) => card.answers.map((answer) => answer.text))).toEqual([
      ['A'],
      ['B -> C'],
    ]);
  });

  it('normalizes multiline-card heading prefixes into flat answer font sizes', async () => {
    const { plugin, parent, adapter } = fixture();
    const result = await adapter.createCard({
      content:
        '- Question >>>\n  - Intro\n  -\n  - # H1 title\n  - H1 body\n  -\n  - ## H2 title\n  - H2 body\n  -\n  - ### H3 title\n  - H3 body\n  -\n  - #话题\n  - C# language',
      parentId: parent._id,
    });

    const parserInput = plugin.rem.createTreeWithMarkdown.mock.calls[0]?.[0];
    expect(parserInput).toBeTypeOf('string');
    expect(parserInput).not.toContain('- # H1 title');
    expect(parserInput).not.toContain('- ## H2 title');
    expect(parserInput).not.toContain('- ### H3 title');
    expect(parserInput).toContain('#话题');
    expect(parserInput).toContain('C# language');

    const [question] = await parent.getChildrenRem();
    const answers = await question.getChildrenRem();
    expect(
      await Promise.all(answers.map((answer) => plugin.richText.toString(answer.text)))
    ).toEqual([
      'Intro',
      '',
      'H1 title',
      'H1 body',
      '',
      'H2 title',
      'H2 body',
      '',
      'H3 title',
      'H3 body',
      '',
      '#话题',
      'C# language',
    ]);
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0].answers.map((answer) => answer.fontSize)).toEqual([
      undefined,
      undefined,
      'H1',
      undefined,
      undefined,
      'H2',
      undefined,
      undefined,
      'H3',
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    for (const answer of answers) {
      expect(await answer.getChildrenRem()).toEqual([]);
      expect(await answer.getCards()).toEqual([]);
    }
  });

  it('rejects heading levels deeper than H3 before writing', async () => {
    const { plugin, adapter, parent } = fixture();

    await expect(
      adapter.createCard({
        content: '- Question >>>\n  - #### Too deep',
        parentId: parent._id,
      })
    ).rejects.toMatchObject({
      type: 'usage',
      subtype: 'unsupported_card_heading',
    });
    expect(plugin.rem.createTreeWithMarkdown).not.toHaveBeenCalled();
  });

  it('attaches a native source link to an official Markdown card', async () => {
    const { plugin, parent, adapter } = fixture();
    const sourceUrl = 'https://github.com/example/article.md';
    const result = await adapter.createCard({
      content: '- 原文｜标题 >>>\n  - 开场\n  -\n  - ## 小节\n  - 正文',
      sourceUrl,
      parentId: parent._id,
    });

    const parserInput = plugin.rem.createTreeWithMarkdown.mock.calls[0]?.[0];
    expect(parserInput).toBeTypeOf('string');
    expect(parserInput).toContain('- 原文｜标题 >>>');
    expect(parserInput).not.toContain('- ## 小节');
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0].question).toBe('原文｜标题');
    expect(result.cards[0].answers.map((answer) => answer.text)).toEqual([
      '开场',
      '',
      '小节',
      '正文',
    ]);
    expect(result.cards[0].answers[2].fontSize).toBe('H2');
    expect(result.cards[0].sourceRemIds).toHaveLength(1);
    const root = await plugin.rem.findOne(result.cards[0].remId);
    expect(root).not.toBeNull();
    expect((await root!.getSources()).map((source) => source._id)).toEqual(
      result.cards[0].sourceRemIds
    );
  });

  it('creates a native card from human-readable Markdown with # Question and rejects missing question', async () => {
    const { plugin, adapter, parent } = fixture();
    const created = await adapter.createCard({
      content: '# 只是文章标题\n\n正文\n',
      parentId: parent._id,
    });
    expect(created.cards).toHaveLength(1);
    expect(created.cards[0].question).toBe('只是文章标题');
    expect(created.cards[0].answers.map((answer) => answer.text)).toEqual(['正文']);

    await expect(
      adapter.createCard({
        content: '## 缺少一级标题\n\n正文\n',
        parentId: parent._id,
      })
    ).rejects.toMatchObject({ type: 'usage', subtype: 'invalid_card_markdown' });
    expect(plugin.rem.createTreeWithMarkdown).toHaveBeenCalledTimes(1);
  });

  it('reports an unknown outcome when a protected arrow cannot be restored', async () => {
    const { plugin, adapter, parent } = fixture();
    const create = plugin.rem.createTreeWithMarkdown.getMockImplementation();
    if (!create) throw new Error('missing mock parser');
    plugin.rem.createTreeWithMarkdown.mockImplementation(async (...args) => {
      const created = await create(...args);
      const marker = created.find((rem) =>
        rem.text.some((part) => typeof part === 'string' && part.includes('LITERAL'))
      );
      if (!marker) throw new Error('missing literal marker');
      marker.text = ['changed'];
      return created;
    });

    await expect(
      adapter.createCard({ content: '- Question >>>\n  - A -> B', parentId: parent._id })
    ).rejects.toMatchObject({
      type: 'unknown_outcome',
      subtype: 'card_create_unverified',
      retryable: false,
      details: {
        recoveryKey: expect.stringMatching(/^additive:/),
        knownRemIds: expect.arrayContaining([parent._id]),
      },
    });
  });
});
