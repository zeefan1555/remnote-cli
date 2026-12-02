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
        '- Question >>>\n  - A -> B\n  - C → D\n  - E -> F → G\n  - if left == right\n  - score > 10\n  - score < 20\n  - Term :: Definition\n- Single-line -> syntax stays intact',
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
    expect(parserInput).toContain('Single-line -> syntax stays intact');

    const [question, ordinary] = await parent.getChildrenRem();
    expect(ordinary.text).toEqual(['Single-line -> syntax stays intact']);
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
