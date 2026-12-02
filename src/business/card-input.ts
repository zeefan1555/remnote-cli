export class CardInputError extends Error {}

/** Normalize blank-line convenience syntax to an explicit empty answer bullet. */
export function normalizeCardMarkdown(content: string): string {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const output: string[] = [];
  let pendingBlank = false;

  for (const line of lines) {
    if (line.trim() === '') {
      pendingBlank = output.length > 0;
      continue;
    }
    const isAnswer = /^ {2}-(?:\s|$)/.test(line);
    const isEmptyAnswer = /^ {2}-[ \t]*$/.test(line);
    if (
      pendingBlank &&
      !isEmptyAnswer &&
      output.length > 0 &&
      isAnswer &&
      /^ {2}-(?:\s|$)/.test(output.at(-1)!) &&
      !/^ {2}-[ \t]*$/.test(output.at(-1)!)
    )
      output.push('  -');
    output.push(line);
    pendingBlank = false;
  }

  return output.join('\n');
}

export function prepareCardMarkdown(content: string): string {
  const normalized = normalizeCardMarkdown(content);
  const lines = normalized.split('\n').filter((line) => line.trim() !== '');
  if (lines.length === 0) throw new CardInputError('Card content must not be empty');

  let cardCount = 0;
  for (const [index, line] of lines.entries()) {
    if (/^ {2}-(?:[ \t]|$)/.test(line)) continue;
    if (/^- .+ >>>\s*$/.test(line)) {
      cardCount += 1;
      continue;
    }
    throw new CardInputError(
      `line ${index + 1}: expected a top-level '- <question> >>>' card or a two-space-indented answer bullet`
    );
  }
  if (cardCount === 0) {
    throw new CardInputError("card content must contain at least one '- <question> >>>' card");
  }
  return normalized;
}
