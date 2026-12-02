const ATX_HEADING = /^\s*(#{1,6})\s+(.+?)\s*#*\s*$/;
const LIST_ITEM = /^\s*(?:[-*+]|(\d+\.))\s+(.+?)\s*$/;

export class CardMarkdownError extends Error {}

export interface NormalizedMarkdownCard {
  content: string;
  rawMarkdown: boolean;
  title?: string;
}

export function isStandaloneMarkdown(content: string): boolean {
  const first = content
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .find((line) => line.trim() !== '');
  return first !== undefined && /^#\s+/.test(first);
}

/** Convert a standalone Markdown document into one flat verbatim-card input. */
export function normalizeMarkdownCardContent(content: string): NormalizedMarkdownCard {
  const sourceLines = content.replace(/\r\n?/g, '\n').split('\n');
  const first = sourceLines.find((line) => line.trim() !== '');
  if (!first || !isStandaloneMarkdown(content)) {
    return { content, rawMarkdown: false };
  }

  let title: string | undefined;
  let pendingBlanks = 0;
  let inFence = false;
  const nodes: string[] = [];

  for (const [index, rawLine] of sourceLines.entries()) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (!line) {
      if (nodes.length > 0) pendingBlanks += 1;
      continue;
    }

    let rendered = line;
    const heading = inFence ? null : ATX_HEADING.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      if (level === 1) {
        if (title !== undefined) {
          throw new CardMarkdownError(`line ${index + 1}: more than one H1 title`);
        }
        if (nodes.length > 0) {
          throw new CardMarkdownError(`line ${index + 1}: H1 title must precede body content`);
        }
        title = text;
        pendingBlanks = 0;
        continue;
      }
      if (level > 3) {
        throw new CardMarkdownError(`line ${index + 1}: headings deeper than H3 are unsupported`);
      }
      rendered = `${'#'.repeat(level)} ${text}`;
    } else {
      const item = LIST_ITEM.exec(line);
      if (item) rendered = item[1] ? `${item[1]} ${item[2]}` : item[2];
    }

    for (; pendingBlanks > 0; pendingBlanks -= 1) nodes.push('');
    nodes.push(rendered);
  }

  if (inFence) throw new CardMarkdownError('source card has an unclosed fenced code block');
  if (!title) throw new CardMarkdownError('source card must contain one H1 title');
  if (nodes.length === 0) throw new CardMarkdownError('source card has no body');

  return {
    rawMarkdown: true,
    title,
    content: [`- 原文｜${title} >>>`, ...nodes.map((node) => (node ? `  - ${node}` : '  -'))].join(
      '\n'
    ),
  };
}
