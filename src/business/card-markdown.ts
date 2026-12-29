import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { CardInputError, normalizeCardMarkdown } from './card-input.js';

export interface CardFrontmatter {
  kb_id?: string;
  rem_id?: string;
  card_id?: string;
  parent_id?: string;
  parent_title?: string;
  card_type?: string;
  source_url?: string;
  tag_ids?: string[];
  tags?: string[];
  [key: string]: string | string[] | undefined;
}

export type ParsedCardAnswerItem =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string; language?: string };

export interface ParsedCardDocument {
  frontmatter: CardFrontmatter;
  question?: string;
  answers: ParsedCardAnswerItem[];
  format: 'human' | 'official';
}

export interface SplitCardMarkdownResult {
  frontmatter: CardFrontmatter;
  body: string;
  hasFrontmatter: boolean;
}

const KNOWN_FRONTMATTER_KEYS = [
  'kb_id',
  'rem_id',
  'card_id',
  'parent_id',
  'parent_title',
  'card_type',
  'source_url',
  'tag_ids',
  'tags',
] as const;

const LIST_FRONTMATTER_KEYS = new Set<string>(['tag_ids', 'tags']);

const KNOWN_SECTION_HEADINGS = new Set<string>([
  'What',
  'Why',
  'How',
  '来源',
  '术语',
  '定义',
  '边界',
  'G｜目标',
  'R｜结果',
  'A｜分析',
  'I｜洞察',
  '附录',
]);

const REMNOTE_LINK_RE = /\[([^\]]+)\]\(remnote:\/\/rem\/([A-Za-z0-9_-]+)\)/g;
const SINGLE_REMNOTE_LINK_RE = /^\[[^\]]+\]\(remnote:\/\/rem\/[A-Za-z0-9_-]+\)$/;

/** Convert human-readable `[label](remnote://rem/<id>)` links to exact `[[id:<id>]]` tokens. */
export function normalizeRemNoteLinks(text: string): string {
  return text.replace(
    REMNOTE_LINK_RE,
    (_match, _label: string, remId: string) => `[[id:${remId}]]`
  );
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') return parsed;
    } catch {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseYamlFlowArray(raw: string): string[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (!inner) return [];
  const items: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escape = false;

  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (quote === '"' && ch === '\\') {
      current += ch;
      escape = true;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      const value = unquoteYamlScalar(current);
      if (value) items.push(value);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = unquoteYamlScalar(current);
  if (tail) items.push(tail);
  return items;
}

function parseFrontmatterBlock(yamlText: string): CardFrontmatter {
  const frontmatter: CardFrontmatter = {};
  const lines = yamlText.split('\n');

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    const rest = match[2].trim();

    if (rest === '') {
      const listItems: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j += 1) {
        const nextLine = lines[j];
        if (nextLine.trim() === '') continue;
        const itemMatch = /^[ \t]*-[ \t]+(.*)$/.exec(nextLine);
        if (!itemMatch) break;
        const value = unquoteYamlScalar(itemMatch[1]);
        if (value) listItems.push(value);
      }
      if (listItems.length > 0) {
        frontmatter[key] = listItems;
        i = j - 1;
      }
      continue;
    }

    if (rest.startsWith('[') && rest.endsWith(']')) {
      const listItems = parseYamlFlowArray(rest);
      if (listItems.length > 0) frontmatter[key] = listItems;
      continue;
    }

    const scalar = unquoteYamlScalar(rest);
    if (!scalar) continue;
    frontmatter[key] = LIST_FRONTMATTER_KEYS.has(key) ? [scalar] : scalar;
  }

  return frontmatter;
}

/** Split optional leading YAML frontmatter (`--- ... ---`) from the Markdown body. */
export function splitCardMarkdown(raw: string): SplitCardMarkdownResult {
  const normalized = raw.replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized, hasFrontmatter: false };
  }

  const rest = normalized.slice(4);
  if (rest === '---' || rest.startsWith('---\n')) {
    const afterEmpty = rest.startsWith('---\n') ? rest.slice(4) : '';
    return {
      frontmatter: {},
      body: afterEmpty.replace(/^\n+/, ''),
      hasFrontmatter: true,
    };
  }

  const closing = normalized.indexOf('\n---', 4);
  if (closing === -1) {
    return { frontmatter: {}, body: normalized, hasFrontmatter: false };
  }
  const afterClosing = closing + 4;
  if (afterClosing < normalized.length && normalized[afterClosing] !== '\n') {
    return { frontmatter: {}, body: normalized, hasFrontmatter: false };
  }

  const yamlText = normalized.slice(4, closing);
  const body = normalized.slice(afterClosing).replace(/^\n+/, '');
  return {
    frontmatter: parseFrontmatterBlock(yamlText),
    body,
    hasFrontmatter: true,
  };
}

/** Strip optional leading YAML frontmatter (`--- ... ---`). */
export function stripYamlFrontmatter(raw: string): string {
  return splitCardMarkdown(raw).body;
}

function formatYamlScalar(value: string): string {
  if (
    value === '' ||
    value.trim() !== value ||
    /[\n\r\t"#{}[\],&*!|>'%@`]/.test(value) ||
    /:(?:\s|$)/.test(value) ||
    /^(?:true|false|null|~|-|\?)$/i.test(value) ||
    /^[-?]\s/.test(value)
  ) {
    return JSON.stringify(value);
  }
  return value;
}

/** Serialize CardFrontmatter keys deterministically (known keys first, then preserved unknowns). */
export function serializeCardFrontmatter(frontmatter: CardFrontmatter): string {
  const orderedKeys: string[] = [];
  const seen = new Set<string>();

  for (const key of KNOWN_FRONTMATTER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(frontmatter, key)) {
      orderedKeys.push(key);
      seen.add(key);
    }
  }
  for (const key of Object.keys(frontmatter)) {
    if (!seen.has(key)) {
      orderedKeys.push(key);
      seen.add(key);
    }
  }

  const lines: string[] = [];
  for (const key of orderedKeys) {
    const value = frontmatter[key];
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      const items = value.filter((entry) => typeof entry === 'string' && entry.length > 0);
      if (items.length === 0) continue;
      lines.push(`${key}:`);
      for (const item of items) {
        lines.push(`  - ${formatYamlScalar(item)}`);
      }
      continue;
    }
    if (typeof value === 'string' && value.length > 0) {
      lines.push(`${key}: ${formatYamlScalar(value)}`);
    }
  }

  return lines.join('\n');
}

function stripSurroundingBlankLines(text: string): string {
  const lines = text.split('\n');
  let start = 0;
  while (start < lines.length && lines[start].trim() === '') {
    start += 1;
  }
  let end = lines.length;
  while (end > start && lines[end - 1].trim() === '') {
    end -= 1;
  }
  return lines.slice(start, end).join('\n');
}

/** Detect whether raw card Markdown uses official RemNote card text syntax (`- Q >>>` / `  - A`). */
export function isOfficialCardMarkdown(raw: string): boolean {
  const body = stripSurroundingBlankLines(splitCardMarkdown(raw).body);
  if (!body) return false;
  const firstLine = body.split('\n', 1)[0];
  return /^- .+ >>>\s*$/.test(firstLine) || /^ {2}-(?:\s|$)/.test(firstLine);
}

function parseOfficialCardMarkdown(body: string, frontmatter: CardFrontmatter): ParsedCardDocument {
  const normalized = normalizeCardMarkdown(body);
  const lines = normalized.split('\n');
  let question: string | undefined;
  const answers: ParsedCardAnswerItem[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const qMatch = /^- (.+?) >>>\s*$/.exec(line);
    if (qMatch) {
      if (question !== undefined) {
        throw new CardInputError('Single-card Markdown accepts exactly one card per input');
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
    throw new CardInputError('Card Markdown must contain at least one answer item');
  }
  return question === undefined
    ? { frontmatter, answers, format: 'official' }
    : { frontmatter, question, answers, format: 'official' };
}

function parseHumanCardMarkdown(body: string, frontmatter: CardFrontmatter): ParsedCardDocument {
  const lines = body.split('\n');
  let question: string | undefined;
  const answers: ParsedCardAnswerItem[] = [];

  const pushSeparatorIfNeeded = () => {
    if (answers.length > 0 && answers.at(-1)?.kind !== 'empty') {
      answers.push({ kind: 'empty' });
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === '') continue;

    // Fenced code block (verbatim, preserves exact leading spaces on every line).
    const fenceMatch = /^(`{3,})([^\s`]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const fenceLength = fenceMatch[1].length;
      const language = fenceMatch[2] || undefined;
      const codeLines: string[] = [];
      let closed = false;
      for (i += 1; i < lines.length; i += 1) {
        const closeMatch = /^(`{3,})$/.exec(lines[i].trim());
        if (closeMatch && closeMatch[1].length >= fenceLength) {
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
        throw new CardInputError('Card Markdown accepts at most one top-level H1 question heading');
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
    throw new CardInputError('Card Markdown must contain at least one answer item');
  }
  return question === undefined
    ? { frontmatter, answers, format: 'human' }
    : { frontmatter, question, answers, format: 'human' };
}

/**
 * Parse a single card's Markdown (human-readable Markdown with optional YAML frontmatter,
 * `# Question`, `## Section`, `[label](remnote://rem/<id>)`, `![alt](url)`, and verbatim
 * fenced code blocks; or official RemNote `- Question >>>` / `  - Answer` syntax).
 */
export function parseCardMarkdown(raw: string): ParsedCardDocument {
  const { frontmatter, body } = splitCardMarkdown(raw);
  const trimmedBody = stripSurroundingBlankLines(body);
  if (!trimmedBody) {
    throw new CardInputError('Card Markdown must not be empty');
  }
  const firstLine = trimmedBody.split('\n', 1)[0];
  if (/^- .+ >>>\s*$/.test(firstLine) || /^ {2}-(?:\s|$)/.test(firstLine)) {
    return parseOfficialCardMarkdown(trimmedBody, frontmatter);
  }
  return parseHumanCardMarkdown(trimmedBody, frontmatter);
}

function isKnownSectionHeading(text: string): boolean {
  return (
    KNOWN_SECTION_HEADINGS.has(text) || /^(?:G|R|A|I)｜.+/.test(text) || /^附录[·：:].+/.test(text)
  );
}

function looksLikeSectionHeading(text: string): boolean {
  if (!text || text.includes('\n') || text.length > 48) return false;
  if (isKnownSectionHeading(text)) return true;
  if (/^\d+\.\s/.test(text) || /^!\[/.test(text) || /^[-*]\s/.test(text)) return false;
  if (text.includes('](')) return false;
  if (/[。.!！?？;；:：]$/.test(text)) return false;
  return true;
}

function codeFenceFor(text: string): string {
  let maxRun = 0;
  for (const match of text.matchAll(/`+/g)) {
    if (match[0].length > maxRun) {
      maxRun = match[0].length;
    }
  }
  return '`'.repeat(Math.max(3, maxRun + 1));
}

/**
 * Deterministically render a RemNote card into clean human-readable Markdown with
 * YAML frontmatter, `# Question`, `## Section` headings, and verbatim fenced code blocks.
 */
export function renderCardMarkdown(doc: {
  frontmatter: CardFrontmatter;
  question: string;
  answers: ParsedCardAnswerItem[];
}): string {
  const out: string[] = [];
  const yaml = serializeCardFrontmatter(doc.frontmatter);
  if (yaml) {
    out.push('---', yaml, '---', '');
  }

  out.push(`# ${doc.question.trim()}`);

  // Normalize consecutive / leading / trailing empty separators.
  const normalized: ParsedCardAnswerItem[] = [];
  for (const item of doc.answers) {
    if (item.kind === 'empty') {
      if (normalized.length > 0 && normalized.at(-1)?.kind !== 'empty') {
        normalized.push(item);
      }
      continue;
    }
    normalized.push(item);
  }
  while (normalized.length > 0 && normalized.at(-1)?.kind === 'empty') {
    normalized.pop();
  }

  const hasSectionSeparators = normalized.some((item) => item.kind === 'empty');
  let prevKind: 'question' | 'heading' | 'text' | 'code' = 'question';
  let sawSeparator = false;
  let currentSection: string | undefined;

  for (let i = 0; i < normalized.length; i += 1) {
    const item = normalized[i];
    if (item.kind === 'empty') {
      sawSeparator = true;
      currentSection = undefined;
      continue;
    }

    if (item.kind === 'code') {
      const fence = codeFenceFor(item.text);
      out.push('');
      out.push(`${fence}${item.language ?? ''}`);
      out.push(item.text);
      out.push(fence);
      prevKind = 'code';
      sawSeparator = false;
      continue;
    }

    const trimmed = item.text.trim();
    const next = normalized[i + 1];
    const hasFollowingContent = next !== undefined && next.kind !== 'empty';
    const isHeading =
      hasFollowingContent &&
      (isKnownSectionHeading(trimmed) ||
        (sawSeparator && looksLikeSectionHeading(trimmed)) ||
        (i === 0 && hasSectionSeparators && looksLikeSectionHeading(trimmed)));

    if (isHeading) {
      out.push('');
      out.push(`## ${trimmed}`);
      prevKind = 'heading';
      currentSection = trimmed;
      sawSeparator = false;
      continue;
    }

    if (prevKind === 'question' || prevKind === 'heading' || prevKind === 'code' || sawSeparator) {
      out.push('');
    }
    if (currentSection === '术语' && SINGLE_REMNOTE_LINK_RE.test(trimmed)) {
      out.push(`- ${trimmed}`);
    } else {
      out.push(item.text);
    }
    prevKind = 'text';
    sawSeparator = false;
  }

  return out.join('\n') + '\n';
}

/** Write a UTF-8 file atomically via a temporary file in the same directory and rename. */
export async function writeFileAtomically(filePath: string, content: string): Promise<void> {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tempPath = join(dir, `.${basename(filePath)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await writeFile(tempPath, content, 'utf8');
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}

/**
 * Atomically update or remove keys in a local card Markdown file's YAML frontmatter
 * while preserving the Markdown body verbatim.
 */
export async function updateCardFileFrontmatter(
  filePath: string,
  patch: Partial<CardFrontmatter>,
  removeKeys: string[] = []
): Promise<void> {
  const raw = await readFile(filePath, 'utf8');
  const { frontmatter, body } = splitCardMarkdown(raw);
  const next: CardFrontmatter = { ...frontmatter };

  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      next[key] = value;
    }
  }
  for (const key of removeKeys) {
    delete next[key];
  }

  const yaml = serializeCardFrontmatter(next);
  let output: string;
  if (yaml) {
    output = body ? `---\n${yaml}\n---\n\n${body}` : `---\n${yaml}\n---\n`;
  } else {
    output = body;
  }
  await writeFileAtomically(filePath, output);
}
