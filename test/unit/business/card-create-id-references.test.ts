import type { RichTextInterface } from '@remnote/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { RemAdapter } from '../../../src/business/rem-adapter.js';
import { MockRemNotePlugin } from '../../helpers/business-mocks.js';

function reference(remId: string): RichTextInterface[number] {
  return { i: 'q', _id: remId } as RichTextInterface[number];
}

describe('card creation native references', () => {
  it('keeps exact references across cards despite leaky SDK replacement state', async () => {
    const plugin = new MockRemNotePlugin();
    plugin.enableTaskSemantics();
    plugin.addTestRem('reference-a', 'A');
    plugin.addTestRem('reference-b', 'B');
    const parent = plugin.addTestRem('references-parent', 'Parent');
    const adapter = new RemAdapter(plugin as never);

    const correctReplace = plugin.richText.replaceAllRichText.getMockImplementation();
    if (!correctReplace) throw new Error('missing rich-text replacement fake');
    let firstReference: RichTextInterface | undefined;
    let successfulReplacements = 0;
    plugin.richText.replaceAllRichText.mockImplementation(
      async (richText, findText, replacementText) => {
        const placeholder = findText[0];
        const containsPlaceholder =
          typeof placeholder === 'string' &&
          richText.some((element) =>
            typeof element === 'string'
              ? element.includes(placeholder)
              : element &&
                typeof element === 'object' &&
                'text' in element &&
                typeof element.text === 'string' &&
                element.text.includes(placeholder)
          );
        if (typeof placeholder === 'string' && containsPlaceholder) {
          successfulReplacements += 1;
          firstReference ??= replacementText;
          if (successfulReplacements > 3 && firstReference) {
            return await correctReplace(richText, findText, [
              ...firstReference,
              String(successfulReplacements - 4),
            ]);
          }
        }
        return await correctReplace(richText, findText, replacementText);
      }
    );

    await adapter.createCard({
      content: [
        '- Card one >>>',
        '  - [[id:reference-a]]',
        '  - Mixed [[id:reference-b]] plus [[id:reference-a]]',
        '- Card two >>>',
        '  - Mixed [[id:reference-a]] plus [[id:reference-b]]',
        '  - [[id:reference-b]]',
        '- Card three >>>',
        '  - [[id:reference-b]]',
        '  - Mixed [[id:reference-a]] plus [[id:reference-b]]',
      ].join('\n'),
      parentId: parent._id,
    });

    const cards = await parent.getChildrenRem();
    expect(cards).toHaveLength(3);
    const answers = await Promise.all(cards.map((card) => card.getChildrenRem()));
    expect(answers.map((items) => items.map((item) => item.text))).toEqual([
      [
        [reference('reference-a')],
        ['Mixed ', reference('reference-b'), ' plus ', reference('reference-a')],
      ],
      [
        ['Mixed ', reference('reference-a'), ' plus ', reference('reference-b')],
        [reference('reference-b')],
      ],
      [
        [reference('reference-b')],
        ['Mixed ', reference('reference-a'), ' plus ', reference('reference-b')],
      ],
    ]);
    expect(plugin.richText.replaceAllRichText).not.toHaveBeenCalled();
  });
});
