import { describe, expect, it } from 'vitest';
import {
  CardMarkdownError,
  normalizeMarkdownCardContent,
} from '../../../src/business/card-markdown.js';

describe('standalone Markdown card input', () => {
  it('leaves official multiline-card text unchanged', () => {
    const content = '- Question >>>\n  - Answer';
    expect(normalizeMarkdownCardContent(content)).toEqual({
      content,
      rawMarkdown: false,
    });
  });

  it('turns an H1 document into one flat verbatim card with blank lines', () => {
    const result = normalizeMarkdownCardContent(
      '# 标题\n\n第一段\n\n## 第一节\n\n- 列表项\n\n### 小节\n\n最后一段\n'
    );

    expect(result).toEqual({
      rawMarkdown: true,
      title: '标题',
      content: [
        '- 原文｜标题 >>>',
        '  - 第一段',
        '  -',
        '  - ## 第一节',
        '  -',
        '  - 列表项',
        '  -',
        '  - ### 小节',
        '  -',
        '  - 最后一段',
      ].join('\n'),
    });
  });

  it('rejects unsupported heading depth and missing body', () => {
    expect(() => normalizeMarkdownCardContent('# 标题\n\n#### 太深')).toThrowError(
      CardMarkdownError
    );
    expect(() => normalizeMarkdownCardContent('# 标题\n')).toThrow(/has no body/);
  });
});
