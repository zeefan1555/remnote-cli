import { CardInputError, normalizeCardMarkdown } from './card-input.js';

export type ParsedCardAnswerItem =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string; language?: string };

export interface ParsedCardMarkdown {
  question?: string;
  answers: ParsedCardAnswerItem[];
}

const REMNOTE_LINK_RE = /\[([^\]]+)\]\(remnote:\/\/rem\/([A-Za-z0-9_-]+)\)/g;

/** Convert human-readable `[label](remnote://rem/<id>)` links to exact `[[id:<id>]]` tokens. */
export function normalizeRemNoteLinks(text: string): string {
  return text.replace(
    REMNOTE_LINK_RE,
    (_match, _label: string, remId: string) => `[[id:${remId}]]`
  );
}

/** Strip optional leading YAML frontmatter (`--- ... ---`). */
export function stripYamlFrontmatter(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) return normalized;
  const closing = normalized.indexOf('\n---', 4);
  if (closing === -1) return normalized;
  const afterClosing = closing + 4;
  if (afterClosing < normalized.length && normalized[afterClosing] !== '\n') return normalized;
  return normalized.slice(afterClosing).replace(/^\n+/, '');
}

function parseOfficialCardMarkdown(body: string): ParsedCardMarkdown {
  const normalized = normalizeCardMarkdown(body);
  const lines = normalized.split('\n');
  let question: string | undefined;
  const answers: ParsedCardAnswerItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const qMatch = /^- (.+?) >>>\s*$/.exec(line);
    if (qMatch) {
      if (question !== undefined) {
        throw new CardInputError(
          'card replace-answers accepts exactly one card per Markdown input'
        );
      }
      question = qMatch[1].trim();
      continue;
    }
    if (/^ {2}-[ \t]*$/.test(line)) {
      answers.push({ kind: 'empty' });
      continue;
    }
    const ansMatch = /^ {2}-[ \t]+(.*)$/.exec(line);
    if (ansMatch) {
      answers.push({ kind: 'text', text: ansMatch[1] });
      continue;
    }
    throw new CardInputError(
      `line ${i + 1}: unexpected line in official card Markdown; expected '- <question> >>>' or '  - <answer>'`
    );
  }

  if (answers.length === 0) {
    throw new CardInputError('Card replacement Markdown must contain at least one answer item');
  }
  return question === undefined ? { answers } : { question, answers };
}

function parseHumanCardMarkdown(body: string): ParsedCardMarkdown {
  const lines = body.split('\n');
  let question: string | undefined;
  const answers: ParsedCardAnswerItem[] = [];

  const pushSeparatorIfNeeded = () => {
    if (answers.length > 0 && answers.at(-1)?.kind !== 'empty') {
      answers.push({ kind: 'empty' });
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === '') continue;

    // Fenced code block (verbatim, preserves exact leading spaces on every line).
    const fenceMatch = /^```([^\s`]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || undefined;
      const codeLines: string[] = [];
      let closed = false;
      for (i += 1; i < lines.length; i++) {
        if (lines[i].trim() === '```') {
          closed = true;
          break;
        }
        codeLines.push(lines[i]);
      }
      if (!closed) {
        throw new CardInputError('Unclosed fenced code block in card Markdown');
      }
      const codeText = codeLines.join('\n');
      if (!codeText.trim()) {
        throw new CardInputError('Fenced code block in card Markdown must not be empty');
      }
      answers.push(
        language ? { kind: 'code', text: codeText, language } : { kind: 'code', text: codeText }
      );
      continue;
    }

    // Top-level H1 is the card question.
    const h1Match = /^#[ \t]+(.+)$/.exec(line);
    if (h1Match) {
      if (question !== undefined) {
        throw new CardInputError(
          'card replace-answers accepts at most one top-level H1 question heading'
        );
      }
      question = h1Match[1].trim();
      continue;
    }

    // H2/H3 starts a new visual section separated by one empty answer bullet.
    const sectionMatch = /^#{2,3}[ \t]+(.+)$/.exec(line);
    if (sectionMatch) {
      pushSeparatorIfNeeded();
      answers.push({ kind: 'text', text: sectionMatch[1].trim() });
      continue;
    }

    if (/^#{4,6}[ \t]+/.test(line)) {
      throw new CardInputError(
        `line ${i + 1}: heading depth H4-H6 is not supported in card Markdown`
      );
    }

    // Unordered list item: strip leading `- ` or `* `.
    const bulletMatch = /^[ \t]*[-*][ \t]+(.+)$/.exec(line);
    if (bulletMatch) {
      answers.push({ kind: 'text', text: bulletMatch[1].trimEnd() });
      continue;
    }

    // Ordinary line (including numbered `1. ...` items and standalone `![alt](url)` image lines).
    answers.push({ kind: 'text', text: line.trimEnd() });
  }

  while (answers.length > 0 && answers.at(-1)?.kind === 'empty') {
    answers.pop();
  }
  if (answers.length === 0) {
    throw new CardInputError('Card replacement Markdown must contain at least one answer item');
  }
  return question === undefined ? { answers } : { question, answers };
}

/**
 * Parse a single card's Markdown (human-readable Markdown with `#`/`##`/code fences,
 * or official RemNote `- Question >>>` / `  - Answer` syntax) into ordered answer items.
 */
export function parseReplaceAnswersMarkdown(raw: string): ParsedCardMarkdown {
  const body = stripYamlFrontmatter(raw).trim();
  if (!body) {
    throw new CardInputError('Card replacement Markdown must not be empty');
  }
  const firstLine = body.split('\n', 1)[0];
  if (/^- .+ >>>\s*$/.test(firstLine) || /^ {2}-(?:\s|$)/.test(firstLine)) {
    return parseOfficialCardMarkdown(body);
  }
  return parseHumanCardMarkdown(body);
}
