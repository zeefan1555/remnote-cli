/**
 * RemNote API Adapter
 * Wraps the RemNote Plugin SDK with correct method signatures for v0.0.46+
 */

import { randomUUID } from 'node:crypto';
import type {
  ReactRNPlugin,
  RichTextInterface,
  PluginRem,
  PluginCardType,
  RepetitionStatusInterface,
  SetRemType,
} from '@remnote/plugin-sdk';
import { RemType, BuiltInPowerupCodes } from './sdk-constants.generated.js';
import {
  AutomationBridgeSettings,
  DEFAULT_ACCEPT_REPLACE_OPERATION,
  DEFAULT_ACCEPT_WRITE_OPERATIONS,
  DEFAULT_AUTO_TAG_REM_ID,
  DEFAULT_JOURNAL_PREFIX,
} from './settings.js';
import { withScopedLogPrefix } from './logging.js';

import {
  inspectMany,
  verifyScope,
  type InspectManyParams,
  type VerifyScopeParams,
} from './inspection.js';
import { inspectState, type InspectStateParams } from './state-inspect.js';
import { getPowerupSlot, type PowerupGetParams } from './powerup-read.js';
import { cardDelimiterIndex } from './card-structure.js';
import { contentHash } from './content-hash.js';
import { snapshotCardIdentity, type InspectedRawCard } from './card-identity.js';
import { CliFailure } from '../remnote-cli/output/errors.js';
import type { ReadSession } from '../remnote-cli/client/session.js';
import { CardInputError, prepareCardMarkdown } from './card-input.js';
import {
  isOfficialCardMarkdown,
  normalizeRemNoteLinks,
  parseCardMarkdown,
  renderCardMarkdown,
  splitCardMarkdown,
  type CardFrontmatter,
  type ParsedCardAnswerItem,
} from './card-markdown.js';

export type ContentMode = 'none' | 'markdown' | 'structured';
export type SearchByTagResultMode = 'context' | 'tagged';
export type ResultView = 'compact' | 'standard' | 'full';

export interface CreateNoteParams {
  title?: string;
  content?: string;
  sourceUrl?: string;
  parentId?: string;
  tagRemIds?: string[];
  asDocument?: boolean;
  aliases?: string[];
}

export interface CreateNoteResult {
  remIds: string[];
  titles: string[];
}

export interface CreatedCardAnswer {
  remId: string;
  text: string;
  textHash: string;
  fontSize?: 'H1' | 'H2' | 'H3';
  childrenRemIds: string[];
  cardIds: string[];
}

export interface CreatedCardReceipt {
  remId: string;
  question: string;
  parentId?: string;
  cardIds: string[];
  answerRemIds: string[];
  answers: CreatedCardAnswer[];
  nonCardChildrenRemIds: string[];
  sourceRemIds?: string[];
}

export interface CreateCardResult extends CreateNoteResult {
  kbId?: string;
  cards: CreatedCardReceipt[];
}

export interface QueryCardMarkdownParams {
  cardRemId: string;
}

export interface QueryCardMarkdownResult {
  remId: string;
  cardId: string;
  kbId?: string;
  parentId?: string;
  parentTitle?: string;
  sourceUrl?: string;
  tagIds: string[];
  markdown: string;
}

export interface ListAliasesParams {
  remId: string;
}

export interface ListAliasesResult {
  remId: string;
  title: string;
  aliases: string[];
}

export interface EnsureAliasParams {
  remId: string;
  text: string;
}

export interface EnsureAliasResult extends ListAliasesResult {
  status: 'verified';
  alias: string;
  changed: boolean;
}

export interface CreateReferenceParams {
  remId: string;
  targetRemId: string;
  label: string;
  aliasId?: string;
  expectedTextHash: string;
}

export interface CreateReferenceResult {
  status: 'verified';
  changed: boolean;
  remId: string;
  targetRemId: string;
  label: string;
  aliasId: string;
  aliasIdSource: 'container_reference' | 'knowledge_base_reference' | 'provided';
  beforeTextHash: string;
  textHash: string;
  parentRemId: string | null;
  childrenRemIds: string[];
  isCardItem: boolean;
  cardIds: string[];
  rawCards: InspectedRawCard[];
  verification: {
    text: true;
    aliasReference: true;
    targetCard: true;
    parent: true;
    children: true;
    cardItem: true;
    cardIdentity: true;
    scheduling: true;
    availableHistory: true;
  };
}

type AliasReferenceElement = {
  i: 'q';
  _id: string;
  aliasId: string;
  pin?: boolean;
};

interface UnverifiedWriteFailure {
  subtype: string;
  message: string;
  hint: string;
}

export type TagKind = 'concept' | 'folder';

export interface CreateTagParams {
  title: string;
  parentId?: string;
  kind?: TagKind;
}

export interface CreateTagResult {
  remIds: string[];
  titles: string[];
  kind: TagKind;
}

export type UpdateTagParams = { remId: string; expectedTitle?: string } & (
  | { title: string; parentId?: never; kind?: never }
  | { parentId: string; title?: never; kind?: never }
  | { kind: TagKind; title?: never; parentId?: never }
);

export interface DeleteTagParams {
  remId: string;
  dryRun?: boolean;
  expectedTitle?: string;
}

export interface AppendJournalParams {
  content: string;
  timestamp?: boolean;
  tagRemIds?: string[];
}

export interface SearchParams {
  query: string;
  parentRemId?: string;
  cardsOnly?: boolean;
  includeReviewStats?: boolean;
  limit?: number;
  cursor?: string;
  contentMode?: ContentMode;
  depth?: number;
  childLimit?: number;
  maxContentLength?: number;
  ancestorDepth?: number;
  view?: ResultView;
}

export interface SearchByTagParams {
  tagRemId: string;
  resultMode?: SearchByTagResultMode;
  limit?: number;
  cursor?: string;
  contentMode?: ContentMode;
  depth?: number;
  childLimit?: number;
  maxContentLength?: number;
  ancestorDepth?: number;
  view?: ResultView;
}

export interface ReadNoteParams {
  remId: string;
  remIds?: string[];
  depth?: number;
  contentMode?: ContentMode;
  childLimit?: number;
  maxContentLength?: number;
  ancestorDepth?: number;
  view?: ResultView;
  includeMediaMetadata?: boolean;
}

export type MediaField = 'text' | 'backText';

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface RemMediaMetadata {
  mediaId: string;
  kind: 'image';
  field: MediaField;
  elementIndex: number;
  imageIndex: number;
  imgId?: string;
  title?: string;
  dimensions?: ImageDimensions;
  mimeType?: string;
  source?: 'remnote_managed_local';
}

export interface GetMediaLocatorParams {
  remId: string;
  field: MediaField;
  mediaId: string;
}

export interface MediaLocatorResult extends Omit<RemMediaMetadata, 'source'> {
  remId: string;
  source: 'remnote_managed_local';
  localToken: string;
}

export interface UpdateNoteParams {
  remId: string;
  content: string;
  expectedTextHash: string;
}

export interface UpdateAnswerParams {
  remId: string;
  cardId: string;
  content: string;
  expectedTextHash: string;
}

export interface ReplaceCardAnswersParams {
  cardId: string;
  content: string;
  updateQuestion?: boolean;
  expectedTextHash?: string;
  dryRun?: boolean;
}

export interface ReplaceCardAnswersReceipt {
  status: 'preview' | 'verified';
  dryRun: boolean;
  cardRemId: string;
  cardIds: string[];
  rawCards: InspectedRawCard[];
  questionUpdated: boolean;
  beforeQuestionHash: string;
  questionHash: string;
  managedBeforeCount: number;
  desiredCount: number;
  updatedCount: number;
  unchangedCount: number;
  createdCount: number;
  deletedCount: number;
  answerRemIds: string[];
  preservedProtectedIds: string[];
}

export interface TextUpdateReceipt {
  status: 'verified';
  remId: string;
  cardRemId?: string;
  parentRemId: string | null;
  titles: string[];
  remIds: string[];
  beforeTextHash: string;
  textHash: string;
  isCardItem: boolean;
  childrenRemIds: string[];
  cardIds: string[];
  rawCards: InspectedRawCard[];
  verification: {
    text: true;
    parent: true;
    children: true;
    cardItem: true;
    cardIdentity: true;
    scheduling: true;
    availableHistory: true;
  };
}

export interface SetDocumentStatusParams {
  remId: string;
  isDocument: boolean;
  dryRun?: boolean;
  expectedOldRemType?: RemClassification;
}

export type InsertChildrenPosition = 'first' | 'last' | 'before' | 'after';

export interface InsertChildrenParams {
  parentRemId: string;
  content: string;
  position: InsertChildrenPosition;
  siblingRemId?: string;
}

export interface UpdateTagsParams {
  remId: string;
  addTagRemIds?: string[];
  removeTagRemIds?: string[];
}

export interface ListChildrenParams {
  parentRemId: string;
  parentRemIds?: string[];
  limit?: number;
  cursor?: string;
  ancestorDepth?: number;
  view?: ResultView;
}

export interface MoveNoteParams {
  remId: string;
  newParentRemId: string;
  position?: InsertChildrenPosition;
  siblingRemId?: string;
  dryRun?: boolean;
  expectedOldParentRemId?: string;
  ancestorDepth?: number;
}

export interface DeleteRemParams {
  remId: string;
  dryRun?: boolean;
  expectedTitle?: string;
}

export interface DeleteRemResult {
  remId: string;
  title: string;
  dryRun: boolean;
  changed: boolean;
  verified: boolean;
  scope: 'rem-and-descendants';
}

export interface ReadTableParams {
  tableRemId?: string;
  tableTitle?: string;
  limit?: number;
  offset?: number;
  propertyFilter?: string[];
}

export interface TableColumn {
  propertyId: string;
  name: string;
  type: string;
}

export interface TableRow {
  remId: string;
  name: string;
  values: Record<string, string>;
}

export interface ReadTableResult {
  tableId: string;
  tableName: string;
  columns: TableColumn[];
  rows: TableRow[];
  totalRows: number;
  rowsReturned: number;
}

export interface CardReviewStats {
  cardId: string;
  remId: string;
  type: PluginCardType;
  createdAt: number;
  repetitionHistory: RepetitionStatusInterface[];
  lastRepetitionTime?: number;
  nextRepetitionTime?: number;
  timesWrongInRow?: number;
}

export interface OutlineParams {
  rootRemId?: string;
  today?: boolean;
  collapsed: boolean;
  dryRun?: boolean;
}

export interface OutlineItem {
  remId: string;
  title: string;
  oldIsCollapsed: boolean;
  newIsCollapsed: boolean;
  changed: boolean;
}

export interface OutlineResult {
  rootRemId: string;
  rootTitle: string;
  collapsed: boolean;
  dryRun: boolean;
  scanned: number;
  eligible: number;
  changed: number;
  items: OutlineItem[];
}

export type TodoStatus = 'Finished' | 'Unfinished';
export type TodoStatusFilter = 'unfinished' | 'finished' | 'all';

export interface ListTodosParams {
  status?: TodoStatusFilter;
  rootRemId: string;
}

export interface TodoItem {
  remId: string;
  title: string;
  todoStatus: TodoStatus;
  parentRemId?: string;
  parentTitle?: string;
}

export interface ListTodosResult {
  status: TodoStatusFilter;
  scanned: number;
  todos: TodoItem[];
}

export interface UpdateTodoParams {
  remId: string;
  finished: boolean;
  dryRun?: boolean;
}

export interface UpdateTodoResult extends TodoItem {
  dryRun: boolean;
  changed: boolean;
  oldTodoStatus: TodoStatus;
  newTodoStatus: TodoStatus;
}

export interface ContentProperties {
  childrenRendered: number;
  childrenTotal: number;
  contentTruncated: boolean;
}

export interface InlineReference {
  text: string;
  targetRemId: string;
  kind: 'rem';
}

export interface SearchResultItem {
  remId: string;
  title: string;
  headline: string;
  inlineRefs?: InlineReference[];
  parentRemId?: string;
  parentTitle?: string;
  ancestors?: AncestorInfo[];
  ancestorsTruncated?: boolean;
  aliases?: string[];
  tags?: TagInfo[];
  remType: RemClassification;
  matchedRems?: MatchedRemMetadata[];
  contextRemId?: string;
  contextTitle?: string;
  contextReason?: SearchByTagContextReason;
  cardDirection?: CardDirection;
  cards?: CardReviewStats[];
  content?: string;
  contentStructured?: StructuredContentNode[];
  contentProperties?: ContentProperties;
}

export type SearchTruncationReason = 'cursor_snapshot_limit';

export interface SearchResult {
  results: SearchResultItem[];
  hasMore: boolean;
  nextCursor?: string;
  truncated: boolean;
  truncationReason?: SearchTruncationReason;
}

export interface MatchedRemMetadata {
  remId: string;
  title: string;
  headline: string;
  inlineRefs?: InlineReference[];
  remType: RemClassification;
  parentRemId?: string;
  parentTitle?: string;
  ancestors?: AncestorInfo[];
  ancestorsTruncated?: boolean;
  tags?: TagInfo[];
}

export interface StructuredContentNode {
  remId: string;
  title: string;
  headline: string;
  inlineRefs?: InlineReference[];
  remType: RemClassification;
  aliases?: string[];
  tags?: TagInfo[];
  cardDirection?: CardDirection;
  children?: StructuredContentNode[];
}

export interface TagInfo {
  tagRemId: string;
  name: string;
}

export interface AncestorInfo {
  remId: string;
  title: string;
  remType?: RemClassification;
}

interface ParentContext {
  parentRemId?: string;
  parentTitle?: string;
}

interface AncestorContext {
  ancestors?: AncestorInfo[];
  ancestorsTruncated?: boolean;
}

export interface ListChildrenResult {
  children: SearchResultItem[];
  hasMore: boolean;
  nextCursor?: string;
  totalChildren: number;
}

export interface MoveNoteResult {
  remId: string;
  title: string;
  dryRun: boolean;
  oldParentRemId?: string;
  oldParentTitle?: string;
  newParentRemId: string;
  newParentTitle: string;
  position: InsertChildrenPosition;
  siblingRemId?: string;
  ancestorsBefore?: AncestorInfo[];
  ancestorsBeforeTruncated?: boolean;
  ancestorsAfter?: AncestorInfo[];
  ancestorsAfterTruncated?: boolean;
}

export interface SetDocumentStatusResult {
  remId: string;
  title: string;
  oldRemType: RemClassification;
  newRemType: RemClassification;
  oldIsDocument: boolean;
  newIsDocument: boolean;
  requestedIsDocument: boolean;
  dryRun: boolean;
  changed: boolean;
  wouldChange: boolean;
  sdkSupportsDocumentStatus: boolean;
  warnings?: string[];
  cardDirectionBefore?: CardDirection;
  cardDirectionAfter?: CardDirection;
}

export type RemClassification =
  'folder' | 'document' | 'dailyDocument' | 'concept' | 'descriptor' | 'portal' | 'text';

export type CardDirection = 'forward' | 'reverse' | 'bidirectional';
export type SearchByTagContextReason =
  'ancestor-document' | 'ancestor-concept' | 'ancestor-context' | 'self';

/** Default number of search results when no limit is specified. */
const DEFAULT_SEARCH_LIMIT = 50;
/** Fetch extra search results from SDK before dedupe to reduce underfilled unique result sets. */
const SEARCH_OVERSAMPLE_FACTOR = 2;
/** Maximum SDK result window captured for cursor-backed search snapshots. */
const SEARCH_CURSOR_SNAPSHOT_LIMIT = 1000;
/** Maximum active search snapshots retained by the bridge. */
const SEARCH_CURSOR_MAX_ACTIVE = 20;
/** Search snapshots are short-lived because they capture an ordering view of mutable KB state. */
const SEARCH_CURSOR_TTL_MS = 15 * 60 * 1000;

/** Default recursion depth for read operations. */
const DEFAULT_DEPTH = 5;

/** Default child limit per level for content rendering. */
const DEFAULT_CHILD_LIMIT = 100;

/** Absolute cap for childrenTotal counting to prevent expensive full-tree traversal. */
const CHILDREN_TOTAL_CAP = 2000;

/** Maximum parent traversal depth when checking for descendant relationship. */
const MAX_DESCENDANT_DEPTH_CHECK = 100;

/** Default max content length for search markdown rendering. */
const DEFAULT_SEARCH_MAX_CONTENT_LENGTH = 3000;

/** Default max content length for read markdown rendering. */
const DEFAULT_READ_MAX_CONTENT_LENGTH = 100000;
const MAX_ALIAS_REFERENCE_SCAN = 500;

/** Default depth for search content rendering. */
const DEFAULT_SEARCH_DEPTH = 1;

/** Default child limit for search content rendering. */
const DEFAULT_SEARCH_CHILD_LIMIT = 20;

/** Type priority for search result sorting (lower = higher priority). */
const TYPE_PRIORITY: Record<RemClassification, number> = {
  folder: 0,
  document: 0,
  concept: 0,
  dailyDocument: 1,
  descriptor: 3,
  portal: 2,
  text: 4,
};

/** Type-aware delimiter strings for headline formatting. */
const REM_TYPE_DELIMITERS: Partial<Record<RemClassification, string>> = {
  concept: '::',
  descriptor: ';;',
};

/** Default delimiter for types not in the map. */
const DEFAULT_DELIMITER = '>>';

/** Internal result from renderContentMarkdown. */
interface RenderResult {
  content: string;
  childrenRendered: number;
  truncatedByLength: boolean;
}

interface SearchContentOptions {
  contentMode: ContentMode;
  depth: number;
  childLimit: number;
  maxContentLength: number;
  ancestorDepth: number;
  view: ResultView;
  includeReviewStats: boolean;
}

interface SearchCursorSnapshot {
  id: string;
  query: string;
  queryHash: string;
  parentRemId?: string;
  cardsOnly: boolean;
  remIds: string[];
  createdAt: number;
  lastAccessedAt: number;
  truncated: boolean;
  truncationReason?: SearchTruncationReason;
}

interface SearchByTagSnapshotEntry {
  remId: string;
  remType: RemClassification;
  sourceIndex: number;
  matchedRemIds?: string[];
  contextRemId?: string;
  contextReason?: SearchByTagContextReason;
}

interface SearchByTagCursorSnapshot {
  id: string;
  tagRemId: string;
  resultMode: SearchByTagResultMode;
  bindingHash: string;
  entries: SearchByTagSnapshotEntry[];
  createdAt: number;
  lastAccessedAt: number;
  truncated: boolean;
  truncationReason?: SearchTruncationReason;
}

interface ParsedSearchCursor {
  snapshotId: string;
  offset: number;
  queryHash: string;
}

type TagNameCache = Map<string, string | null>;

type TagReferenceLike = {
  _id?: string;
  text?: RichTextInterface;
};

interface RichTextRenderResult {
  text: string;
  inlineRefs: InlineReference[];
}

interface TitleDetailRenderResult {
  title: string;
  detail?: string;
  inlineRefs: InlineReference[];
}

interface IdReferenceToken {
  placeholder: string;
  remId: string;
}

interface PreparedMarkdown {
  markdown: string;
  idReferenceTokens: IdReferenceToken[];
}

interface CardLiteralToken {
  token: string;
  text: string;
}

interface CardHeadingToken {
  token: string;
  fontSize: 'H1' | 'H2' | 'H3';
}

interface PreparedCardContent {
  content: string;
  separatorTokens: string[];
  literalTokens: CardLiteralToken[];
  headingTokens: CardHeadingToken[];
}

interface DiagnosticTrace {
  action: string;
  operationId: string;
  startedAtMs: number;
}

const CONTENT_MODES: readonly ContentMode[] = ['none', 'markdown', 'structured'];
const RESULT_VIEWS: readonly ResultView[] = ['compact', 'standard', 'full'];
const ID_REFERENCE_TOKEN_PATTERN = /\[\[id:([^\]\n]*)\]\]/g;
const ID_REFERENCE_PLACEHOLDER_PREFIX = 'rnbridgeidrefplaceholder';
const LOCAL_FILE_PREFIX = '%LOCAL_FILE%';
export class RemAdapter {
  private settings: AutomationBridgeSettings;
  private readonly emittedTagDebugKeys = new Set<string>();
  private readonly searchCursorSnapshots = new Map<string, SearchCursorSnapshot>();
  private readonly searchByTagCursorSnapshots = new Map<string, SearchByTagCursorSnapshot>();
  private nextDiagnosticSequence = 1;

  constructor(
    private plugin: ReactRNPlugin,
    settings?: Partial<AutomationBridgeSettings>,
    private readonly journal: Pick<
      ReactRNPlugin['storage'],
      'getLocal' | 'setLocal'
    > = plugin.storage,
    private readonly readSession?: ReadSession
  ) {
    // Default settings
    this.settings = {
      acceptWriteOperations: DEFAULT_ACCEPT_WRITE_OPERATIONS,
      acceptReplaceOperation: DEFAULT_ACCEPT_REPLACE_OPERATION,
      autoTagEnabled: true,
      autoTagRemId: DEFAULT_AUTO_TAG_REM_ID,
      journalPrefix: DEFAULT_JOURNAL_PREFIX,
      journalTimestamp: true,
      wsUrl: 'ws://127.0.0.1:3002',
      defaultParentId: '',
      ...settings,
    };
  }

  /**
   * Update settings dynamically
   */
  updateSettings(settings: Partial<AutomationBridgeSettings>): void {
    this.settings = { ...this.settings, ...settings };
  }

  /**
   * Get current settings
   */
  getSettings(): AutomationBridgeSettings {
    return { ...this.settings };
  }

  inspectMany(params: InspectManyParams) {
    return inspectMany(this.plugin, params, this.readSession);
  }
  verifyScope(params: VerifyScopeParams) {
    return verifyScope(this.plugin, params, this.readSession);
  }
  inspectState(params: InspectStateParams) {
    return inspectState(this.plugin, params, this.readSession);
  }
  getPowerupSlot(params: PowerupGetParams) {
    return getPowerupSlot(this.plugin, params);
  }
  private assertWriteEnabled(beforeMutation?: () => void): void {
    beforeMutation?.();
    if (!this.settings.acceptWriteOperations)
      throw new Error('Write operations are disabled in Automation Bridge settings');
  }

  exportSearchSnapshots(): unknown {
    return { search: [...this.searchCursorSnapshots], tags: [...this.searchByTagCursorSnapshots] };
  }

  importSearchSnapshots(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    const data = value as {
      search?: Array<[string, SearchCursorSnapshot]>;
      tags?: Array<[string, SearchByTagCursorSnapshot]>;
    };
    for (const [id, snapshot] of data.search ?? []) this.searchCursorSnapshots.set(id, snapshot);
    for (const [id, snapshot] of data.tags ?? []) this.searchByTagCursorSnapshots.set(id, snapshot);
    this.pruneExpiredSearchSnapshots();
    this.enforceSearchSnapshotLimit();
  }

  private mergeInlineRefs(...refGroups: InlineReference[][]): InlineReference[] {
    return refGroups.flat();
  }

  /**
   * Render RichTextInterface, resolving references and applying markdown formatting.
   *
   * Handles all SDK rich text element types:
   * - Plain strings, formatted text (bold/italic/code/links), Rem references,
   *   global names, LaTeX, annotations, images, audio, drawings.
   * - Card delimiters and plugin elements produce empty strings.
   * - Circular references are guarded via visitedIds set.
   */
  private async renderRichText(
    richText: RichTextInterface | undefined,
    visitedIds?: Set<string>
  ): Promise<RichTextRenderResult> {
    if (!richText || !Array.isArray(richText)) return { text: '', inlineRefs: [] };

    const visited = visitedIds ?? new Set<string>();
    const parts: string[] = [];
    const inlineRefs: InlineReference[] = [];

    for (const element of richText) {
      if (typeof element === 'string') {
        parts.push(element);
        continue;
      }

      if (!element || typeof element !== 'object') continue;

      const el = element as Record<string, unknown>;
      const discriminant = el.i as string | undefined;

      switch (discriminant) {
        case 'm': {
          // Formatted text
          let text = (el.text as string) || '';
          if (!text) break;

          // Apply markdown formatting (innermost to outermost)
          if (el.code === true) text = `\`${text}\``;
          if (el.b === true) text = `**${text}**`;
          if (el.l === true) text = `*${text}*`;
          // u (underline), q (quote), h (highlight) — skipped per plan

          // External URL link wraps the formatted text
          if (typeof el.url === 'string' && el.url) {
            text = `[${text}](${el.url})`;
          }
          // qId (inline link to another Rem) — just use text as-is

          parts.push(text);
          break;
        }

        case 'q': {
          // Rem reference — must resolve via SDK lookup
          const refId = el._id as string | undefined;
          if (!refId) {
            parts.push('[deleted reference]');
            break;
          }
          if (visited.has(refId)) {
            parts.push('[circular reference]');
            break;
          }
          visited.add(refId);
          try {
            const refRem = await this.plugin.rem.findOne(refId);
            if (refRem) {
              const refRender = await this.renderRichText(refRem.text, visited);
              const refText = refRender.text || '[untitled reference]';
              parts.push(`[[${refText}]]`);
              inlineRefs.push({
                text: refText,
                targetRemId: refId,
                kind: 'rem',
              });
            } else if (el.textOfDeletedRem) {
              const deletedRender = await this.renderRichText(
                el.textOfDeletedRem as RichTextInterface,
                visited
              );
              parts.push(deletedRender.text || '[deleted reference]');
            } else {
              parts.push('[deleted reference]');
            }
          } finally {
            // Keep cycle detection scoped to the current recursion branch.
            visited.delete(refId);
          }
          break;
        }

        case 'g': {
          // Global name — resolve via SDK lookup (has _id, no text)
          const gId = el._id as string | null;
          if (!gId) break;
          if (visited.has(gId)) {
            parts.push('[circular reference]');
            break;
          }
          visited.add(gId);
          try {
            const gRem = await this.plugin.rem.findOne(gId);
            if (gRem) {
              const gRender = await this.renderRichText(gRem.text, visited);
              parts.push(gRender.text);
            }
          } finally {
            visited.delete(gId);
          }
          break;
        }

        case 'x': // LaTeX
        case 'n': // Annotation
          parts.push((el.text as string) || '');
          break;

        case 'i': // Image
          parts.push((el.title as string) || '[image]');
          break;

        case 'a': // Audio
          parts.push('[audio]');
          break;

        case 'r': // Drawing
          parts.push('[drawing]');
          break;

        case 's': // Card delimiter — structural, not displayable
        case 'p': // Plugin element — not user content
          break;

        default: {
          // Fallback: try to extract text property (forward-compat for unknown types)
          if ('text' in el) {
            parts.push((el.text as string) || '');
          }
          break;
        }
      }
    }

    return {
      text: parts.join(''),
      inlineRefs,
    };
  }

  /**
   * Extract rendered text from RichTextInterface.
   */
  private async extractText(
    richText: RichTextInterface | undefined,
    visitedIds?: Set<string>
  ): Promise<string> {
    return (await this.renderRichText(richText, visitedIds)).text;
  }

  private stableMediaId(remId: string, field: MediaField, identity: string): string {
    const value = `${remId}\u0000${field}\u0000${identity}`;
    const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
    const digest = seeds
      .map((seed) => {
        let hash = seed;
        for (let index = 0; index < value.length; index += 1) {
          hash ^= value.charCodeAt(index);
          hash = Math.imul(hash, 0x01000193);
        }
        return (hash >>> 0).toString(16).padStart(8, '0');
      })
      .join('');
    return `media_${digest}`;
  }

  private inferImageMimeType(locator: string | undefined): string | undefined {
    const extension = locator
      ?.split(/[?#]/, 1)[0]
      .match(/\.([^.]+)$/)?.[1]
      ?.toLowerCase();
    switch (extension) {
      case 'png':
        return 'image/png';
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'gif':
        return 'image/gif';
      case 'webp':
        return 'image/webp';
      default:
        return undefined;
    }
  }

  private getImageDimensions(element: Record<string, unknown>): ImageDimensions | undefined {
    const dimensions =
      typeof element.dimensions === 'object' && element.dimensions !== null
        ? (element.dimensions as Record<string, unknown>)
        : element;
    const width = dimensions.width;
    const height = dimensions.height;
    return typeof width === 'number' &&
      Number.isFinite(width) &&
      width > 0 &&
      typeof height === 'number' &&
      Number.isFinite(height) &&
      height > 0
      ? { width, height }
      : undefined;
  }

  private getLocalToken(locator: string): string {
    if (!locator.startsWith(LOCAL_FILE_PREFIX)) {
      throw new Error('Unsupported media locator: image is not RemNote-managed local media');
    }

    const encodedToken = locator.slice(LOCAL_FILE_PREFIX.length);
    let decoded: string;
    try {
      decoded = decodeURIComponent(encodedToken);
    } catch {
      throw new Error('Media path traversal rejected: invalid local media token encoding');
    }

    if (
      !decoded ||
      decoded.normalize('NFC') !== decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('\u0000')
    ) {
      throw new Error('Media path traversal rejected: local media token must be a basename');
    }

    return decoded;
  }

  private extractMediaFromField(
    remId: string,
    field: MediaField,
    richText: RichTextInterface | undefined
  ): Array<{ metadata: RemMediaMetadata; locator?: string }> {
    if (!Array.isArray(richText)) return [];

    const records: Array<{ metadata: RemMediaMetadata; locator?: string }> = [];
    let imageIndex = 0;
    richText.forEach((element, elementIndex) => {
      if (!element || typeof element !== 'object') return;
      const image = element as Record<string, unknown>;
      if (image.i !== 'i') return;

      const locator = typeof image.url === 'string' ? image.url : undefined;
      const imgId = typeof image.imgId === 'string' && image.imgId ? image.imgId : undefined;
      const identity = imgId ?? locator;
      if (!identity) return;

      const title = typeof image.title === 'string' && image.title ? image.title : undefined;
      const dimensions = this.getImageDimensions(image);
      const mimeType = this.inferImageMimeType(locator);
      records.push({
        metadata: {
          mediaId: this.stableMediaId(remId, field, identity),
          kind: 'image',
          field,
          elementIndex,
          imageIndex,
          ...(imgId ? { imgId } : {}),
          ...(title ? { title } : {}),
          ...(dimensions ? { dimensions } : {}),
          ...(mimeType ? { mimeType } : {}),
          ...(locator?.startsWith(LOCAL_FILE_PREFIX)
            ? { source: 'remnote_managed_local' as const }
            : {}),
        },
        locator,
      });
      imageIndex += 1;
    });
    return records;
  }

  private extractRootMedia(rem: PluginRem): Array<{
    metadata: RemMediaMetadata;
    locator?: string;
  }> {
    return [
      ...this.extractMediaFromField(rem._id, 'text', rem.text),
      ...this.extractMediaFromField(rem._id, 'backText', rem.backText),
    ];
  }

  /**
   * Classify a Rem into a semantic type using SDK metadata.
   */
  private async classifyRem(
    rem: PluginRem,
    documentStatusOverride?: boolean
  ): Promise<RemClassification> {
    if (await rem.hasPowerup(BuiltInPowerupCodes.DailyDocument)) return 'dailyDocument';
    if (await rem.isFolder()) return 'folder';
    const isDocument = documentStatusOverride ?? (await rem.isDocument());
    if (isDocument) return 'document';
    if (rem.type === RemType.CONCEPT) return 'concept';
    if (rem.type === RemType.DESCRIPTOR) return 'descriptor';
    if (rem.type === RemType.PORTAL) return 'portal';
    return 'text';
  }

  /**
   * Map SDK practice direction to contract card direction values.
   * Returns undefined when direction is 'none' (omit from output).
   */
  private mapCardDirection(
    sdkDirection: 'forward' | 'backward' | 'both' | 'none'
  ): CardDirection | undefined {
    switch (sdkDirection) {
      case 'forward':
        return 'forward';
      case 'backward':
        return 'reverse';
      case 'both':
        return 'bidirectional';
      default:
        return undefined;
    }
  }

  private async getCardDirection(rem: PluginRem): Promise<CardDirection | undefined> {
    if (!rem.backText) return undefined;
    return this.mapCardDirection(await rem.getPracticeDirection());
  }

  private async getCardReviewStats(rem: PluginRem): Promise<CardReviewStats[]> {
    const cards = await rem.getCards();
    return cards.map((card) => ({
      cardId: card._id,
      remId: card.remId,
      type: card.type,
      createdAt: card.createdAt,
      repetitionHistory: card.repetitionHistory ?? [],
      ...(card.lastRepetitionTime !== undefined
        ? { lastRepetitionTime: card.lastRepetitionTime }
        : {}),
      ...(card.nextRepetitionTime !== undefined
        ? { nextRepetitionTime: card.nextRepetitionTime }
        : {}),
      ...(card.timesWrongInRow !== undefined ? { timesWrongInRow: card.timesWrongInRow } : {}),
    }));
  }

  private async getTitleAndDetail(rem: PluginRem): Promise<TitleDetailRenderResult> {
    const delimiterIndex = cardDelimiterIndex(rem.text);
    if (delimiterIndex >= 0 && Array.isArray(rem.text)) {
      const front = await this.renderRichText(
        rem.text.slice(0, delimiterIndex) as RichTextInterface
      );

      // Prefer canonical SDK backText when available; fallback to right side of inline delimiter.
      const detailSource =
        rem.backText && rem.backText.length > 0
          ? rem.backText
          : (rem.text.slice(delimiterIndex + 1) as RichTextInterface);

      const detail = await this.renderRichText(detailSource);
      return {
        title: front.text,
        ...(detail.text ? { detail: detail.text } : {}),
        inlineRefs: this.mergeInlineRefs(front.inlineRefs, detail.inlineRefs),
      };
    }

    const title = await this.renderRichText(rem.text);
    if (rem.backText && rem.backText.length > 0) {
      const detail = await this.renderRichText(rem.backText);
      return {
        title: title.text,
        ...(detail.text ? { detail: detail.text } : {}),
        inlineRefs: this.mergeInlineRefs(title.inlineRefs, detail.inlineRefs),
      };
    }

    return { title: title.text, inlineRefs: title.inlineRefs };
  }

  private aliasReferenceIds(
    richText: RichTextInterface | undefined,
    targetRemId: string
  ): string[] {
    if (!Array.isArray(richText)) return [];
    const ids = new Set<string>();
    for (const element of richText) {
      if (!element || typeof element !== 'object') continue;
      const candidate = element as Record<string, unknown>;
      if (
        candidate.i === 'q' &&
        candidate._id === targetRemId &&
        typeof candidate.aliasId === 'string' &&
        candidate.aliasId.length > 0
      )
        ids.add(candidate.aliasId);
    }
    return [...ids];
  }

  private countTextOccurrences(richText: RichTextInterface | undefined, label: string): number {
    if (!Array.isArray(richText) || label.length === 0) return 0;
    let count = 0;
    for (const element of richText) {
      const text =
        typeof element === 'string'
          ? element
          : element && typeof element === 'object' && element.i === 'm'
            ? element.text
            : undefined;
      if (typeof text !== 'string') continue;
      let offset = 0;
      while ((offset = text.indexOf(label, offset)) !== -1) {
        count += 1;
        offset += label.length;
      }
    }
    return count;
  }

  private async aliasReferenceLabel(targetRemId: string, aliasId: string): Promise<string> {
    const text = await this.plugin.richText.toString([
      { i: 'q', _id: targetRemId, aliasId, pin: false },
    ] as RichTextInterface);
    return this.normalizeAliasText(text);
  }

  /**
   * Get alternate names for a Rem via the SDK aliases API.
   * Native aliases expose `.text` but are values, not Rem handles.
   */
  private async getAliases(rem: PluginRem): Promise<string[]> {
    if (!('getAliases' in rem) || typeof rem.getAliases !== 'function') return [];
    const aliasRems: PluginRem[] = await rem.getAliases();
    if (!aliasRems || aliasRems.length === 0) return [];

    const results: string[] = [];
    for (const aliasRem of aliasRems) {
      const text = await this.extractText(aliasRem.text);
      if (text) results.push(text);
    }
    return results;
  }

  /**
   * Resolve direct tags for a Rem.
   *
   * Live validation in RemNote confirmed `getTagRems()` as the working reverse tag-read path.
   */
  private async getTags(rem: PluginRem, tagNameCache: TagNameCache): Promise<TagInfo[]> {
    const getTagRems = (
      rem as unknown as { getTagRems?: () => TagReferenceLike[] | Promise<TagReferenceLike[]> }
    ).getTagRems;

    if (typeof getTagRems !== 'function') {
      this.logTagDebugOnce(
        `missing-getTagRems:${rem._id}`,
        `Tag read unavailable for rem ${rem._id}: getTagRems() is missing`
      );
      return [];
    }

    let tagRefs: TagReferenceLike[];
    try {
      const resolved = await Promise.resolve(getTagRems.call(rem));
      if (!Array.isArray(resolved)) {
        this.logTagDebugOnce(
          `non-array-getTagRems:${rem._id}`,
          `Tag read via getTagRems() returned a non-array result for rem ${rem._id}`,
          {
            resolvedType: typeof resolved,
            resolved,
          }
        );
        return [];
      }
      tagRefs = resolved;
    } catch (error) {
      this.logTagDebugOnce(
        `throwing-getTagRems:${rem._id}`,
        `Tag read via getTagRems() failed for rem ${rem._id}`,
        {
          error: this.describeError(error),
        }
      );
      return [];
    }

    if (tagRefs.length === 0) {
      return [];
    }

    const results: TagInfo[] = [];
    const seen = new Set<string>();

    for (const tagRef of tagRefs) {
      const resolvedTag = await this.resolveTagReference(tagRef, tagNameCache);
      const { tagRemId, name } = resolvedTag;

      if (!tagRemId || !name || seen.has(tagRemId)) continue;
      seen.add(tagRemId);
      results.push({ tagRemId, name });

      if (tagNameCache.get(tagRemId) === undefined) {
        tagNameCache.set(tagRemId, name);
      }
    }

    if (tagRefs.length > 0 && results.length === 0) {
      this.logTagDebugOnce(
        `unresolved-getTagRems:${rem._id}`,
        `Tag read via getTagRems() returned values for rem ${rem._id}, but none could be resolved`,
        {
          references: tagRefs.slice(0, 3).map((tagRef) => this.describeTagReference(tagRef)),
          resultCount: tagRefs.length,
        }
      );
    }

    return results;
  }

  private async resolveTagReference(
    tagRef: TagReferenceLike,
    tagNameCache: TagNameCache
  ): Promise<{ tagRemId?: string; name: string | null }> {
    if (!tagRef || typeof tagRef !== 'object') {
      return { name: null };
    }

    const tagRemId = typeof tagRef._id === 'string' && tagRef._id ? tagRef._id : undefined;
    if (tagRemId) {
      const cachedTagName = tagNameCache.get(tagRemId);
      if (cachedTagName !== undefined) {
        return { tagRemId, name: cachedTagName };
      }
    }

    const inlineTagName =
      Array.isArray(tagRef.text) && tagRef.text.length > 0
        ? (await this.extractText(tagRef.text)) || null
        : null;
    if (tagRemId && inlineTagName !== null) {
      tagNameCache.set(tagRemId, inlineTagName);
    }

    if (inlineTagName || !tagRemId) {
      return { tagRemId, name: inlineTagName };
    }

    const resolvedById = await this.resolveTagId(tagRemId, tagNameCache);
    return resolvedById;
  }

  private async resolveTagId(
    tagRemId: string,
    tagNameCache: TagNameCache
  ): Promise<{ tagRemId: string; name: string | null }> {
    const cachedTagName = tagNameCache.get(tagRemId);
    if (cachedTagName !== undefined) {
      return { tagRemId, name: cachedTagName };
    }

    const tagRem = await this.plugin.rem.findOne(tagRemId);
    const tagName = tagRem ? (await this.extractText(tagRem.text)) || null : null;
    tagNameCache.set(tagRemId, tagName);
    return { tagRemId, name: tagName };
  }

  private describeTagReference(tagRef: TagReferenceLike): Record<string, unknown> {
    if (!tagRef || typeof tagRef !== 'object') {
      return { kind: typeof tagRef, value: tagRef };
    }

    return {
      kind: 'object',
      id: typeof tagRef._id === 'string' ? tagRef._id : undefined,
      hasText: Array.isArray(tagRef.text),
    };
  }

  private describeError(error: unknown): { name?: string; message: string } {
    if (error instanceof Error) {
      return {
        ...(error.name ? { name: error.name } : {}),
        message: error.message,
      };
    }

    return { message: String(error) };
  }

  private logTagDebugOnce(debugKey: string, message: string, details?: unknown): void {
    if (this.emittedTagDebugKeys.has(debugKey)) return;
    this.emittedTagDebugKeys.add(debugKey);

    if (details === undefined) {
      console.warn(withScopedLogPrefix('adapter', message));
      return;
    }

    console.warn(withScopedLogPrefix('adapter', message), details);
  }

  private startDiagnosticTrace(action: string, details?: Record<string, unknown>): DiagnosticTrace {
    const trace: DiagnosticTrace = {
      action,
      operationId: `${action}-${Date.now().toString(36)}-${this.nextDiagnosticSequence++}`,
      startedAtMs: Date.now(),
    };
    this.logDiagnosticTrace(trace, 'start', details);
    return trace;
  }

  private logDiagnosticTrace(
    trace: DiagnosticTrace | undefined,
    step: string,
    details?: Record<string, unknown>
  ): void {
    if (!trace) return;

    const elapsedMs = Date.now() - trace.startedAtMs;
    const message = `${trace.action} ${trace.operationId} ${step} +${elapsedMs}ms`;

    if (details === undefined) {
      console.error(withScopedLogPrefix('adapter', message));
      return;
    }

    console.error(withScopedLogPrefix('adapter', message), details);
  }

  /**
   * Resolve the direct parent Rem for a Rem.
   */
  private async getParentRem(rem: PluginRem): Promise<PluginRem | undefined> {
    let parentRem: PluginRem | undefined;

    if ('getParentRem' in rem && typeof rem.getParentRem === 'function') {
      parentRem = await rem.getParentRem();
    } else {
      const parentId = (rem as unknown as { parent?: string | null }).parent;
      if (parentId) {
        parentRem = (await this.plugin.rem.findOne(parentId)) ?? undefined;
      }
    }

    return parentRem;
  }

  /**
   * Resolve parent metadata for a Rem.
   * Returns empty object for top-level rems.
   */
  private async getParentContext(rem: PluginRem): Promise<ParentContext> {
    const parentRem = await this.getParentRem(rem);
    if (!parentRem) return {};

    const { title: parentTitle } = await this.getTitleAndDetail(parentRem);
    return {
      parentRemId: parentRem._id,
      parentTitle,
    };
  }

  private async getAncestors(rem: PluginRem, ancestorDepth: number): Promise<AncestorContext> {
    if (ancestorDepth <= 0) return {};

    const ancestors: AncestorInfo[] = [];
    let parentRem = await this.getParentRem(rem);

    while (parentRem && ancestors.length < ancestorDepth) {
      const [{ title }, remType] = await Promise.all([
        this.getTitleAndDetail(parentRem),
        this.classifyRem(parentRem),
      ]);
      ancestors.push({ remId: parentRem._id, title, remType });
      parentRem = await this.getParentRem(parentRem);
    }

    if (ancestors.length === 0) return {};
    return {
      ancestors,
      ...(parentRem ? { ancestorsTruncated: true } : {}),
    };
  }

  /**
   * Get the type-aware delimiter string for headline formatting.
   */
  private getRemTypeDelimiter(remType: RemClassification): string {
    return REM_TYPE_DELIMITERS[remType] ?? DEFAULT_DELIMITER;
  }

  /**
   * Format a display-oriented headline from title, detail, and remType.
   * Example: "Term :: Definition" or "Question >> Answer"
   */
  private formatHeadline(
    title: string,
    detail: string | undefined,
    remType: RemClassification
  ): string {
    if (!detail) return title;
    const delimiter = this.getRemTypeDelimiter(remType);
    return `${title} ${delimiter} ${detail}`;
  }

  /**
   * Render a Rem's child subtree as indented markdown.
   *
   * Walks children recursively up to `depth` levels, respecting `childLimit` per level.
   * Each line is prefixed with `indentLevel * 2` spaces and a `- ` bullet.
   * Rems with a detail (flashcard) include a type-aware delimiter in the line.
   *
   * Truncation: if the accumulated output exceeds `maxContentLength`, rendering stops
   * at the last complete line boundary before the limit.
   */
  private async renderContentMarkdown(
    rem: PluginRem,
    depth: number,
    childLimit: number,
    maxContentLength: number,
    indentLevel: number = 0,
    accumulated: string = ''
  ): Promise<RenderResult> {
    if (depth <= 0) {
      return { content: accumulated, childrenRendered: 0, truncatedByLength: false };
    }

    const limitedChildren = await this.getRenderableChildren(rem, childLimit);
    if (limitedChildren.length === 0) {
      return { content: accumulated, childrenRendered: 0, truncatedByLength: false };
    }
    let content = accumulated;
    let childrenRendered = 0;
    let truncatedByLength = false;

    for (const child of limitedChildren) {
      const [{ title, detail }, childRemType] = await Promise.all([
        this.getTitleAndDetail(child),
        this.classifyRem(child),
      ]);

      const headline = this.formatHeadline(title, detail, childRemType);
      const indent = '  '.repeat(indentLevel);
      const line = `${indent}- ${headline}\n`;

      // Check if adding this line would exceed the limit
      if (content.length + line.length > maxContentLength) {
        truncatedByLength = true;
        break;
      }

      content += line;
      childrenRendered++;

      // Recurse into grandchildren
      const subResult = await this.renderContentMarkdown(
        child,
        depth - 1,
        childLimit,
        maxContentLength,
        indentLevel + 1,
        content
      );

      if (subResult.truncatedByLength) {
        content = subResult.content;
        childrenRendered += subResult.childrenRendered;
        truncatedByLength = true;
        break;
      }

      content = subResult.content;
      childrenRendered += subResult.childrenRendered;
    }

    return { content, childrenRendered, truncatedByLength };
  }

  /**
   * Check if a Rem is a descendant of a specific ancestor Rem ID.
   * Uses a cache Map to avoid redundant parent traversal API calls.
   */
  private async isDescendant(
    rem: PluginRem,
    ancestorId: string,
    cache?: Map<string, boolean>
  ): Promise<boolean> {
    if (rem._id === ancestorId) {
      return false;
    }
    let current: PluginRem | undefined = rem;
    const path: string[] = [];
    const visited = new Set<string>();
    let isMatch = false;
    let depth = 0;

    while (current) {
      if (depth >= MAX_DESCENDANT_DEPTH_CHECK) {
        throw new Error(
          `Subtree hierarchy validation exceeded maximum depth check of ${MAX_DESCENDANT_DEPTH_CHECK} levels. Traversal stopped to prevent infinite loops (e.g., circular portal references).`
        );
      }
      if (visited.has(current._id)) {
        break;
      }
      visited.add(current._id);

      const cacheKey = `${ancestorId}:${current._id}`;
      if (cache?.has(cacheKey)) {
        isMatch = cache.get(cacheKey)!;
        break;
      }
      if (current._id === ancestorId) {
        isMatch = true;
        break;
      }
      path.push(current._id);
      current = await this.getParentRem(current);
      depth++;
    }

    if (cache) {
      for (const id of path) {
        const cacheKey = `${ancestorId}:${id}`;
        cache.set(cacheKey, isMatch);
      }
    }
    return isMatch;
  }

  /**
   * Count total children in a Rem's subtree, capped at CHILDREN_TOTAL_CAP.
   */
  private async countChildren(rem: PluginRem, depth: number): Promise<number> {
    if (depth <= 0) return 0;

    const children = await rem.getChildrenRem();
    if (!children || children.length === 0) return 0;

    let total = children.length;
    if (total >= CHILDREN_TOTAL_CAP) return CHILDREN_TOTAL_CAP;

    for (const child of children) {
      total += await this.countChildren(child, depth - 1);
      if (total >= CHILDREN_TOTAL_CAP) return CHILDREN_TOTAL_CAP;
    }

    return total;
  }

  /**
   * Build contentProperties for a rendered result.
   * Only counts total children when rendering was truncated (optimization).
   */
  private async buildContentProperties(
    rem: PluginRem,
    renderResult: RenderResult,
    depth: number
  ): Promise<ContentProperties> {
    const childrenTotal = renderResult.truncatedByLength
      ? await this.countChildren(rem, depth)
      : renderResult.childrenRendered;

    return {
      childrenRendered: renderResult.childrenRendered,
      childrenTotal,
      contentTruncated: renderResult.truncatedByLength,
    };
  }

  private async isPowerupContentMetadataRem(rem: PluginRem): Promise<boolean> {
    const checks = [
      'isPowerupProperty',
      'isPowerupPropertyListItem',
      'isPowerupSlot',
      'isPowerupEnum',
    ] as const;

    for (const checkName of checks) {
      const check = (rem as unknown as Record<string, unknown>)[checkName];
      if (typeof check !== 'function') continue;
      try {
        if (await (check as (this: PluginRem) => Promise<boolean>).call(rem)) return true;
      } catch {
        // Ignore SDK/mocking gaps and fall back to keeping the node visible.
      }
    }

    return false;
  }

  private async isProtectedParentMetadataChild(
    rem: PluginRem,
    aliasRemIds: ReadonlySet<string>
  ): Promise<boolean> {
    if (aliasRemIds.has(rem._id)) return true;
    if (await rem.isProperty()) return true;

    return (
      (await rem.isPowerupProperty()) ||
      (await rem.isPowerupPropertyListItem()) ||
      (await rem.isPowerupSlot()) ||
      (await rem.isPowerupEnum())
    );
  }

  private async isEmptyTextLeaf(rem: PluginRem): Promise<boolean> {
    const remType = await this.classifyRem(rem);
    if (remType !== 'text') return false;

    const { title, detail } = await this.getTitleAndDetail(rem);
    if (title !== '' || detail) return false;

    const children = await rem.getChildrenRem();
    return !children || children.length === 0;
  }

  private async getRenderableChildren(rem: PluginRem, childLimit: number): Promise<PluginRem[]> {
    const children = await rem.getChildrenRem();
    if (!children || children.length === 0) return [];

    const visibleChildren: PluginRem[] = [];
    for (const child of children) {
      if (await this.isPowerupContentMetadataRem(child)) continue;
      visibleChildren.push(child);
    }

    const limitedChildren = visibleChildren.slice(0, childLimit);
    while (limitedChildren.length > 0) {
      const last = limitedChildren[limitedChildren.length - 1];
      if (!(await this.isEmptyTextLeaf(last))) break;
      limitedChildren.pop();
    }

    return limitedChildren;
  }

  private parseContentMode(
    contentMode: ContentMode | undefined,
    fieldName: string,
    defaultMode: ContentMode
  ): ContentMode {
    const mode = contentMode ?? defaultMode;
    if ((CONTENT_MODES as readonly string[]).includes(mode)) {
      return mode;
    }
    throw new Error(
      `Invalid ${fieldName}: ${String(mode)}. Expected one of: ${CONTENT_MODES.join(', ')}`
    );
  }

  private parseSearchByTagResultMode(
    resultMode: SearchByTagParams['resultMode']
  ): SearchByTagResultMode {
    const mode = resultMode ?? 'context';
    if (mode === 'context' || mode === 'tagged') {
      return mode;
    }
    throw new Error(
      `Invalid resultMode for search_by_tag: ${String(
        resultMode
      )}. Expected one of: context, tagged`
    );
  }

  private parseResultView(view: ResultView | undefined): ResultView {
    const resultView = view ?? 'standard';
    if ((RESULT_VIEWS as readonly string[]).includes(resultView)) {
      return resultView;
    }
    throw new Error(`Invalid view: ${String(view)}. Expected one of: ${RESULT_VIEWS.join(', ')}`);
  }

  private getAncestorDepth(requestedDepth: number | undefined): number {
    const depth = requestedDepth ?? 0;
    if (!Number.isInteger(depth) || depth < 0 || depth > 20) {
      throw new Error('ancestorDepth must be an integer between 0 and 20');
    }
    return depth;
  }

  private getSearchSdkFetchLimit(requestedLimit: number): number {
    return Math.max(requestedLimit, Math.trunc(requestedLimit * SEARCH_OVERSAMPLE_FACTOR));
  }

  private getSearchLimit(requestedLimit: number | undefined): number {
    const limit = requestedLimit ?? DEFAULT_SEARCH_LIMIT;
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error('Search limit must be a positive integer');
    }
    return limit;
  }

  private createListChildrenCursor(
    parentRemId: string,
    offset: number,
    totalChildren: number
  ): string | undefined {
    if (offset >= totalChildren) {
      return undefined;
    }
    return `list_children:v1:${parentRemId}:${offset}:${this.hashSearchQuery(parentRemId)}`;
  }

  private parseListChildrenCursor(parentRemId: string, cursor: string | undefined): number {
    if (!cursor) return 0;
    const parts = cursor.split(':');
    if (parts.length !== 5 || parts[0] !== 'list_children' || parts[1] !== 'v1') {
      throw new Error('Invalid list_children cursor');
    }

    const offset = Number(parts[3]);
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error('Invalid list_children cursor offset');
    }

    if (parts[2] !== parentRemId || parts[4] !== this.hashSearchQuery(parentRemId)) {
      throw new Error('list_children cursor does not match parentRemId');
    }

    return offset;
  }

  private createSearchSnapshotId(): string {
    const cryptoWithUuid = globalThis.crypto as Crypto | undefined;
    if (cryptoWithUuid?.randomUUID) {
      return cryptoWithUuid.randomUUID();
    }

    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private hashSearchQuery(query: string): string {
    let hash = 2166136261;
    for (let i = 0; i < query.length; i++) {
      hash ^= query.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  private createSearchCursor(snapshot: SearchCursorSnapshot, offset: number): string | undefined {
    if (offset >= snapshot.remIds.length) {
      return undefined;
    }
    return `search:v1:${snapshot.id}:${offset}:${snapshot.queryHash}`;
  }

  private createSearchByTagCursor(
    snapshot: SearchByTagCursorSnapshot,
    offset: number
  ): string | undefined {
    if (offset >= snapshot.entries.length) {
      return undefined;
    }
    return `search_by_tag:v1:${snapshot.id}:${offset}:${snapshot.bindingHash}`;
  }

  private parseSearchCursor(cursor: string): ParsedSearchCursor {
    const parts = cursor.split(':');
    if (parts.length !== 5 || parts[0] !== 'search' || parts[1] !== 'v1') {
      throw new Error('Invalid search cursor');
    }

    const offset = Number(parts[3]);
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error('Invalid search cursor offset');
    }

    return {
      snapshotId: parts[2],
      offset,
      queryHash: parts[4],
    };
  }

  private parseSearchByTagCursor(cursor: string): ParsedSearchCursor {
    const parts = cursor.split(':');
    if (parts.length !== 5 || parts[0] !== 'search_by_tag' || parts[1] !== 'v1') {
      throw new Error('Invalid search_by_tag cursor');
    }

    const offset = Number(parts[3]);
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error('Invalid search_by_tag cursor offset');
    }

    return {
      snapshotId: parts[2],
      offset,
      queryHash: parts[4],
    };
  }

  private pruneExpiredSearchSnapshots(now = Date.now()): void {
    for (const [id, snapshot] of this.searchCursorSnapshots.entries()) {
      if (now - snapshot.lastAccessedAt > SEARCH_CURSOR_TTL_MS) {
        this.searchCursorSnapshots.delete(id);
      }
    }

    for (const [id, snapshot] of this.searchByTagCursorSnapshots.entries()) {
      if (now - snapshot.lastAccessedAt > SEARCH_CURSOR_TTL_MS) {
        this.searchByTagCursorSnapshots.delete(id);
      }
    }
  }

  private enforceSearchSnapshotLimit(): void {
    this.enforceSnapshotMapLimit(this.searchCursorSnapshots);
    this.enforceSnapshotMapLimit(this.searchByTagCursorSnapshots);
  }

  private enforceSnapshotMapLimit(snapshots: Map<string, { lastAccessedAt: number }>): void {
    while (snapshots.size > SEARCH_CURSOR_MAX_ACTIVE) {
      let oldestId: string | undefined;
      let oldestAccess = Number.POSITIVE_INFINITY;

      for (const [id, snapshot] of snapshots.entries()) {
        if (snapshot.lastAccessedAt < oldestAccess) {
          oldestAccess = snapshot.lastAccessedAt;
          oldestId = id;
        }
      }

      if (!oldestId) return;
      snapshots.delete(oldestId);
    }
  }

  private getSearchSnapshotFromCursor(
    query: string,
    cursor: string,
    parentRemId: string | undefined,
    cardsOnly: boolean
  ): {
    snapshot: SearchCursorSnapshot;
    offset: number;
  } {
    this.pruneExpiredSearchSnapshots();
    const parsed = this.parseSearchCursor(cursor);
    const snapshot = this.searchCursorSnapshots.get(parsed.snapshotId);

    if (!snapshot) {
      throw new Error('Search cursor expired or not found; rerun search');
    }

    if (
      snapshot.query !== query ||
      snapshot.queryHash !== parsed.queryHash ||
      snapshot.parentRemId !== parentRemId ||
      snapshot.cardsOnly !== cardsOnly
    ) {
      throw new Error('Search cursor does not match query or parent rem id');
    }

    snapshot.lastAccessedAt = Date.now();
    return { snapshot, offset: parsed.offset };
  }

  private getSearchByTagSnapshotFromCursor(
    tagRemId: string,
    resultMode: SearchByTagResultMode,
    cursor: string
  ): {
    snapshot: SearchByTagCursorSnapshot;
    offset: number;
  } {
    this.pruneExpiredSearchSnapshots();
    const parsed = this.parseSearchByTagCursor(cursor);
    const snapshot = this.searchByTagCursorSnapshots.get(parsed.snapshotId);

    if (!snapshot) {
      throw new Error('Search by tag cursor expired or not found; rerun search_by_tag');
    }

    const bindingHash = this.hashSearchQuery(`${tagRemId}\0${resultMode}`);
    if (
      snapshot.tagRemId !== tagRemId ||
      snapshot.resultMode !== resultMode ||
      snapshot.bindingHash !== parsed.queryHash ||
      snapshot.bindingHash !== bindingHash
    ) {
      throw new Error('Search by tag cursor does not match tagRemId/resultMode');
    }

    snapshot.lastAccessedAt = Date.now();
    return { snapshot, offset: parsed.offset };
  }

  private async createSearchSnapshot(
    query: string,
    parentRemId: string | undefined,
    cardsOnly: boolean
  ): Promise<SearchCursorSnapshot> {
    this.pruneExpiredSearchSnapshots();
    const searchResults = await this.plugin.search.search(
      this.textToRichText(query),
      parentRemId || undefined,
      {
        numResults: SEARCH_CURSOR_SNAPSHOT_LIMIT,
      }
    );
    const collected: Array<{ remId: string; remType: RemClassification; sourceIndex: number }> = [];
    const seen = new Set<string>();
    const relationCache = new Map<string, boolean>();
    let sourceIndex = 0;

    for (const rem of searchResults) {
      if (seen.has(rem._id)) continue;
      seen.add(rem._id);

      if (parentRemId) {
        const isChild = await this.isDescendant(rem, parentRemId, relationCache);
        if (!isChild) continue;
      }

      if (cardsOnly && (await rem.getCards()).length === 0) continue;

      collected.push({
        remId: rem._id,
        remType: await this.classifyRem(rem),
        sourceIndex: sourceIndex++,
      });
    }

    collected.sort((a, b) => {
      const pa = TYPE_PRIORITY[a.remType] ?? 5;
      const pb = TYPE_PRIORITY[b.remType] ?? 5;
      if (pa !== pb) return pa - pb;
      return a.sourceIndex - b.sourceIndex;
    });

    const now = Date.now();
    const snapshot: SearchCursorSnapshot = {
      id: this.createSearchSnapshotId(),
      query,
      queryHash: this.hashSearchQuery(
        `${query}\0${parentRemId || ''}\0${cardsOnly ? 'cards' : 'all'}`
      ),
      parentRemId,
      cardsOnly,
      remIds: collected.map((item) => item.remId),
      createdAt: now,
      lastAccessedAt: now,
      truncated: searchResults.length >= SEARCH_CURSOR_SNAPSHOT_LIMIT,
      truncationReason:
        searchResults.length >= SEARCH_CURSOR_SNAPSHOT_LIMIT ? 'cursor_snapshot_limit' : undefined,
    };

    this.searchCursorSnapshots.set(snapshot.id, snapshot);
    this.enforceSearchSnapshotLimit();
    return snapshot;
  }

  private async renderSearchPage(
    snapshot: SearchCursorSnapshot,
    offset: number,
    limit: number,
    options: SearchContentOptions,
    tagNameCache: TagNameCache
  ): Promise<SearchResult> {
    const pageRemIds = snapshot.remIds.slice(offset, offset + limit);
    const results: SearchResultItem[] = [];

    for (let i = 0; i < pageRemIds.length; i++) {
      const rem = await this.plugin.rem.findOne(pageRemIds[i]);
      if (!rem) continue;

      const item = await this.buildSearchResultItem(rem, offset + i, options, tagNameCache);
      results.push(item);
    }

    const nextOffset = offset + limit;
    const nextCursor = this.createSearchCursor(snapshot, nextOffset);

    return {
      results,
      hasMore: nextCursor !== undefined,
      nextCursor,
      truncated: snapshot.truncated,
      truncationReason: snapshot.truncationReason,
    };
  }

  private async createSearchByTagSnapshot(
    tagRem: PluginRem,
    tagRemId: string,
    resultMode: SearchByTagResultMode
  ): Promise<SearchByTagCursorSnapshot> {
    this.pruneExpiredSearchSnapshots();
    const taggedRems =
      'taggedRem' in tagRem && typeof tagRem.taggedRem === 'function'
        ? await tagRem.taggedRem()
        : [];

    const entries: SearchByTagSnapshotEntry[] = [];
    const seenTargets = new Set<string>();
    let sourceIndex = 0;
    let scannedCount = 0;

    for (const taggedRem of taggedRems) {
      if (scannedCount >= SEARCH_CURSOR_SNAPSHOT_LIMIT) break;
      scannedCount += 1;
      const { targetRem, contextReason } = await this.resolveSearchByTagContext(taggedRem);

      if (resultMode === 'context') {
        const existing = entries.find((item) => item.remId === targetRem._id);
        if (existing) {
          existing.matchedRemIds = [...(existing.matchedRemIds ?? []), taggedRem._id];
          continue;
        }

        if (entries.length >= SEARCH_CURSOR_SNAPSHOT_LIMIT) break;
        seenTargets.add(targetRem._id);
        entries.push({
          remId: targetRem._id,
          remType: await this.classifyRem(targetRem),
          sourceIndex: sourceIndex++,
          matchedRemIds: [taggedRem._id],
        });
        continue;
      }

      if (seenTargets.has(taggedRem._id)) continue;
      if (entries.length >= SEARCH_CURSOR_SNAPSHOT_LIMIT) break;
      seenTargets.add(taggedRem._id);

      entries.push({
        remId: taggedRem._id,
        remType: await this.classifyRem(taggedRem),
        sourceIndex: sourceIndex++,
        contextRemId: targetRem._id,
        contextReason,
      });
    }

    entries.sort((a, b) => {
      const pa = TYPE_PRIORITY[a.remType] ?? 5;
      const pb = TYPE_PRIORITY[b.remType] ?? 5;
      if (pa !== pb) return pa - pb;
      return a.sourceIndex - b.sourceIndex;
    });

    const now = Date.now();
    const truncated = scannedCount < taggedRems.length;
    const snapshot: SearchByTagCursorSnapshot = {
      id: this.createSearchSnapshotId(),
      tagRemId,
      resultMode,
      bindingHash: this.hashSearchQuery(`${tagRemId}\0${resultMode}`),
      entries,
      createdAt: now,
      lastAccessedAt: now,
      truncated,
      truncationReason: truncated ? 'cursor_snapshot_limit' : undefined,
    };

    this.searchByTagCursorSnapshots.set(snapshot.id, snapshot);
    this.enforceSearchSnapshotLimit();
    return snapshot;
  }

  private async renderSearchByTagPage(
    snapshot: SearchByTagCursorSnapshot,
    offset: number,
    limit: number,
    options: SearchContentOptions,
    tagNameCache: TagNameCache
  ): Promise<SearchResult> {
    const pageEntries = snapshot.entries.slice(offset, offset + limit);
    const results: SearchResultItem[] = [];

    for (let i = 0; i < pageEntries.length; i++) {
      const entry = pageEntries[i];
      const rem = await this.plugin.rem.findOne(entry.remId);
      if (!rem) continue;

      const item = await this.buildSearchResultItem(rem, offset + i, options, tagNameCache);

      if (snapshot.resultMode === 'context') {
        const matchedRems: MatchedRemMetadata[] = [];
        for (const matchedRemId of entry.matchedRemIds ?? []) {
          const matchedRem = await this.plugin.rem.findOne(matchedRemId);
          if (matchedRem) {
            matchedRems.push(await this.buildMatchedRemMetadata(matchedRem, tagNameCache, options));
          }
        }
        results.push({ ...item, matchedRems });
        continue;
      }

      const contextRem = entry.contextRemId
        ? await this.plugin.rem.findOne(entry.contextRemId)
        : undefined;
      const contextTitle = contextRem
        ? (await this.getTitleAndDetail(contextRem)).title
        : undefined;
      results.push({
        ...item,
        ...(entry.contextRemId ? { contextRemId: entry.contextRemId } : {}),
        ...(contextTitle ? { contextTitle } : {}),
        ...(entry.contextReason ? { contextReason: entry.contextReason } : {}),
      });
    }

    const nextOffset = offset + limit;
    const nextCursor = this.createSearchByTagCursor(snapshot, nextOffset);

    return {
      results,
      hasMore: nextCursor !== undefined,
      nextCursor,
      truncated: snapshot.truncated,
      truncationReason: snapshot.truncationReason,
    };
  }

  private getSearchContentOptions(
    params: Pick<
      SearchParams,
      | 'contentMode'
      | 'depth'
      | 'childLimit'
      | 'maxContentLength'
      | 'ancestorDepth'
      | 'view'
      | 'includeReviewStats'
    >
  ): SearchContentOptions {
    return {
      contentMode: this.parseContentMode(params.contentMode, 'contentMode for search', 'none'),
      depth: params.depth ?? DEFAULT_SEARCH_DEPTH,
      childLimit: params.childLimit ?? DEFAULT_SEARCH_CHILD_LIMIT,
      maxContentLength: params.maxContentLength ?? DEFAULT_SEARCH_MAX_CONTENT_LENGTH,
      ancestorDepth: this.getAncestorDepth(params.ancestorDepth),
      view: this.parseResultView(params.view),
      includeReviewStats: params.includeReviewStats === true,
    };
  }

  private async buildSearchResultItem(
    rem: PluginRem,
    sourceIndex: number,
    options: SearchContentOptions,
    tagNameCache: TagNameCache
  ): Promise<SearchResultItem & { _sourceIndex: number }> {
    const [
      { title, detail, inlineRefs },
      remType,
      cardDirection,
      aliases,
      tags,
      parentContext,
      ancestorContext,
    ] = await Promise.all([
      this.getTitleAndDetail(rem),
      this.classifyRem(rem),
      options.view !== 'compact' && rem.backText
        ? rem.getPracticeDirection().then((direction) => this.mapCardDirection(direction))
        : Promise.resolve(undefined),
      options.view !== 'compact' ? this.getAliases(rem) : Promise.resolve([]),
      options.view !== 'compact' ? this.getTags(rem, tagNameCache) : Promise.resolve([]),
      this.getParentContext(rem),
      this.getAncestors(rem, options.ancestorDepth),
    ]);

    const headline = this.formatHeadline(title, detail, remType);
    const cards = options.includeReviewStats ? await this.getCardReviewStats(rem) : undefined;

    let content: string | undefined;
    let contentStructured: StructuredContentNode[] | undefined;
    let contentProperties: ContentProperties | undefined;

    if (options.contentMode === 'markdown') {
      const renderResult = await this.renderContentMarkdown(
        rem,
        options.depth,
        options.childLimit,
        options.maxContentLength
      );
      if (renderResult.content) {
        content = renderResult.content;
        if (options.view !== 'compact') {
          contentProperties = await this.buildContentProperties(rem, renderResult, options.depth);
        }
      }
    } else if (options.contentMode === 'structured') {
      const structuredChildren = await this.renderContentStructured(
        rem,
        options.depth,
        options.childLimit,
        tagNameCache,
        options.view
      );
      if (structuredChildren.length > 0) {
        contentStructured = structuredChildren;
      }
    }

    return {
      remId: rem._id,
      title,
      headline,
      ...(options.view !== 'compact' && inlineRefs.length > 0 ? { inlineRefs } : {}),
      ...parentContext,
      ...ancestorContext,
      ...(options.view !== 'compact' && aliases.length > 0 ? { aliases } : {}),
      ...(options.view !== 'compact' && tags.length > 0 ? { tags } : {}),
      remType,
      ...(options.view !== 'compact' && cardDirection ? { cardDirection } : {}),
      ...(cards !== undefined ? { cards } : {}),
      ...(content ? { content } : {}),
      ...(contentStructured ? { contentStructured } : {}),
      ...(contentProperties ? { contentProperties } : {}),
      _sourceIndex: sourceIndex,
    };
  }

  private async buildMatchedRemMetadata(
    rem: PluginRem,
    tagNameCache: TagNameCache,
    options: SearchContentOptions
  ): Promise<MatchedRemMetadata> {
    const [{ title, detail, inlineRefs }, remType, tags, parentContext, ancestorContext] =
      await Promise.all([
        this.getTitleAndDetail(rem),
        this.classifyRem(rem),
        options.view !== 'compact' ? this.getTags(rem, tagNameCache) : Promise.resolve([]),
        this.getParentContext(rem),
        this.getAncestors(rem, options.ancestorDepth),
      ]);

    const headline = this.formatHeadline(title, detail, remType);

    return {
      remId: rem._id,
      title,
      headline,
      ...(options.view !== 'compact' && inlineRefs.length > 0 ? { inlineRefs } : {}),
      remType,
      ...parentContext,
      ...ancestorContext,
      ...(options.view !== 'compact' && tags.length > 0 ? { tags } : {}),
    };
  }

  private getSearchByTagContextReason(
    taggedRem: PluginRem,
    contextRem: PluginRem,
    contextType: RemClassification
  ): SearchByTagContextReason {
    if (taggedRem._id === contextRem._id) return 'self';
    if (contextType === 'folder' || contextType === 'document' || contextType === 'dailyDocument') {
      return 'ancestor-document';
    }
    if (contextType === 'concept') return 'ancestor-concept';
    return 'ancestor-context';
  }

  private async resolveSearchByTagContext(rem: PluginRem): Promise<{
    targetRem: PluginRem;
    contextReason: SearchByTagContextReason;
  }> {
    const remType = await this.classifyRem(rem);
    if (remType === 'folder' || remType === 'document' || remType === 'dailyDocument') {
      return { targetRem: rem, contextReason: 'self' };
    }

    let current: PluginRem = rem;
    let nearestNonDocumentAncestor: PluginRem | undefined;
    let parentRem = await this.getParentRem(current);
    while (parentRem) {
      if (!nearestNonDocumentAncestor) {
        nearestNonDocumentAncestor = parentRem;
      }

      const parentType = await this.classifyRem(parentRem);
      if (parentType === 'folder' || parentType === 'document' || parentType === 'dailyDocument') {
        return { targetRem: parentRem, contextReason: 'ancestor-document' };
      }

      current = parentRem;
      parentRem = await this.getParentRem(current);
    }

    const targetRem = nearestNonDocumentAncestor ?? rem;
    const targetType =
      targetRem._id === rem._id && targetRem === rem ? remType : await this.classifyRem(targetRem);
    return {
      targetRem,
      contextReason: this.getSearchByTagContextReason(rem, targetRem, targetType),
    };
  }

  private normalizeLookupText(text: string): string {
    return text.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  private async getTablePropertyChildren(rem: PluginRem): Promise<PluginRem[]> {
    const children = await rem.getChildrenRem();
    const propertyChildren: PluginRem[] = [];

    for (const child of children) {
      if (await child.isProperty()) {
        propertyChildren.push(child);
      }
    }

    return propertyChildren;
  }

  private async collectExactTitleCandidates(
    rem: PluginRem,
    normalizedTitle: string,
    seen: Set<string>
  ): Promise<PluginRem[]> {
    const collected: PluginRem[] = [];
    const queue: PluginRem[] = [rem];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (seen.has(current._id)) {
        continue;
      }

      const title = this.normalizeLookupText(await this.extractText(current.text));
      if (title !== normalizedTitle) {
        continue;
      }

      seen.add(current._id);
      collected.push(current);

      const children = await current.getChildrenRem();
      queue.push(...children);
    }

    return collected;
  }

  private async resolveTableRem(params: ReadTableParams): Promise<PluginRem> {
    const tableRemId = params.tableRemId?.trim();
    const tableTitle = params.tableTitle?.trim();

    if ((!tableRemId && !tableTitle) || (tableRemId && tableTitle)) {
      throw new Error('Provide exactly one of tableRemId or tableTitle');
    }

    if (tableRemId) {
      const remById = await this.plugin.rem.findOne(tableRemId);
      if (remById) {
        return remById;
      }
      throw new Error(`Table not found: '${tableRemId}'`);
    }

    const searchResults = await this.plugin.search.search(
      this.textToRichText(tableTitle!),
      undefined,
      { numResults: this.getSearchSdkFetchLimit(DEFAULT_SEARCH_LIMIT) }
    );

    const normalizedIdentifier = this.normalizeLookupText(tableTitle!);
    const exactMatches: PluginRem[] = [];
    const seen = new Set<string>();

    for (const rem of searchResults) {
      const candidates = await this.collectExactTitleCandidates(rem, normalizedIdentifier, seen);
      exactMatches.push(...candidates);
    }

    const tableMatches: PluginRem[] = [];
    for (const rem of exactMatches) {
      const propertyChildren = await this.getTablePropertyChildren(rem);
      if (propertyChildren.length > 0) {
        tableMatches.push(rem);
      }
    }

    if (tableMatches.length === 1) {
      return tableMatches[0];
    }

    if (tableMatches.length > 1) {
      throw new Error(`Multiple tables found with exact title: '${tableTitle}'`);
    }

    if (exactMatches.length > 0) {
      throw new Error(`Rem found for '${tableTitle}' is not a table`);
    }

    throw new Error(`Table not found: '${tableTitle}'`);
  }

  private async renderContentStructured(
    rem: PluginRem,
    depth: number,
    childLimit: number,
    tagNameCache: TagNameCache,
    view: ResultView
  ): Promise<StructuredContentNode[]> {
    if (depth <= 0) return [];

    const limitedChildren = await this.getRenderableChildren(rem, childLimit);
    if (limitedChildren.length === 0) return [];
    const results: StructuredContentNode[] = [];

    for (const child of limitedChildren) {
      const [{ title, detail, inlineRefs }, remType, cardDirection, aliases, tags] =
        await Promise.all([
          this.getTitleAndDetail(child),
          this.classifyRem(child),
          view !== 'compact' && child.backText
            ? child.getPracticeDirection().then((direction) => this.mapCardDirection(direction))
            : Promise.resolve(undefined),
          view !== 'compact' ? this.getAliases(child) : Promise.resolve([]),
          view !== 'compact' ? this.getTags(child, tagNameCache) : Promise.resolve([]),
        ]);

      const children = await this.renderContentStructured(
        child,
        depth - 1,
        childLimit,
        tagNameCache,
        view
      );

      results.push({
        remId: child._id,
        title,
        headline: this.formatHeadline(title, detail, remType),
        ...(view !== 'compact' && inlineRefs.length > 0 ? { inlineRefs } : {}),
        remType,
        ...(view !== 'compact' && aliases.length > 0 ? { aliases } : {}),
        ...(view !== 'compact' && tags.length > 0 ? { tags } : {}),
        ...(view !== 'compact' && cardDirection ? { cardDirection } : {}),
        ...(children.length > 0 ? { children } : {}),
      });
    }

    return results;
  }

  /**
   * Convert plain text to RichTextInterface
   */
  private textToRichText(text: string): RichTextInterface {
    return [text];
  }

  private createIdReferencePlaceholder(
    index: number,
    markdown: string,
    usedPlaceholders: Set<string>
  ): string {
    let attempt = 0;
    while (true) {
      const suffix = attempt === 0 ? '' : `x${attempt}`;
      const placeholder = `${ID_REFERENCE_PLACEHOLDER_PREFIX}${index}${suffix}`;
      if (!markdown.includes(placeholder) && !usedPlaceholders.has(placeholder)) {
        usedPlaceholders.add(placeholder);
        return placeholder;
      }
      attempt += 1;
    }
  }

  private async runJournaledWrite<T>(
    kind: 'additive' | 'destructive',
    operation: string,
    input: unknown,
    fn: (remember: (remIds: string[]) => Promise<void>) => Promise<T>,
    beforeMutation?: () => void,
    uncertainOnFailure: boolean | UnverifiedWriteFailure = false,
    snapshot?: { directTagIds: string[]; expectedTagIds: string[] }
  ): Promise<T> {
    this.assertWriteEnabled(beforeMutation);
    const key = `${kind}:${randomUUID()}`;
    const entry = {
      schemaVersion: 1,
      operation,
      inputHash: await contentHash(input),
      ...(snapshot ? { snapshot } : {}),
      state: 'started',
      remIds: [] as string[],
    };
    const save = () => this.journal.setLocal(key, { ...entry, remIds: [...entry.remIds] });
    await save();
    try {
      this.assertWriteEnabled(beforeMutation);
      const result = await fn(async (ids) => {
        if (ids.some((id) => typeof id !== 'string' || !id))
          throw new Error('Invalid SDK Rem identity');
        entry.remIds = [...new Set([...entry.remIds, ...ids])];
        await save();
      });
      entry.state = 'applied';
      await save();
      return result;
    } catch (error) {
      entry.state = 'unknown';
      await save().catch(() => {});
      if (error instanceof CliFailure && error.type === 'unknown_outcome') {
        const details =
          error.details && typeof error.details === 'object' && !Array.isArray(error.details)
            ? error.details
            : {};
        throw new CliFailure(error.type, error.subtype, error.message, {
          hint: error.hint,
          retryable: false,
          details: { ...details, recoveryKey: key, knownRemIds: entry.remIds },
          cause: error,
        });
      }
      const outcome =
        kind === 'destructive'
          ? 'Write outcome unknown; destructive write may have partially completed or completed before the error'
          : 'Additive writes may be partial';
      if (uncertainOnFailure) {
        const failure =
          typeof uncertainOnFailure === 'object'
            ? uncertainOnFailure
            : {
                subtype: 'card_create_unverified',
                message:
                  'Card creation could not be verified; read the known Rem IDs before another write.',
                hint: 'Read the known Rem IDs before making another write.',
              };
        throw new CliFailure('unknown_outcome', failure.subtype, failure.message, {
          hint: failure.hint,
          retryable: false,
          details: {
            recoveryKey: key,
            knownRemIds: entry.remIds,
            reason: error instanceof Error ? error.message : String(error),
          },
          cause: error,
        });
      }
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}. ${outcome}; no rollback or retry was attempted. Recovery key: ${key}; known Rem IDs: ${entry.remIds.join(', ') || 'none returned'}. Read back before retry.`,
        { cause: error }
      );
    }
  }

  private async prepareMarkdownIdReferenceTokens(markdown: string): Promise<PreparedMarkdown> {
    const matches = Array.from(markdown.matchAll(ID_REFERENCE_TOKEN_PATTERN)).map((match) => ({
      token: match[0],
      remId: match[1].trim(),
    }));

    if (matches.length === 0) {
      return { markdown, idReferenceTokens: [] };
    }

    const uniqueRemIds = new Set<string>();
    for (const match of matches) {
      if (!match.remId) {
        throw new Error('Reference token must include a Rem ID: [[id:<remId>]]');
      }
      uniqueRemIds.add(match.remId);
    }

    for (const remId of uniqueRemIds) {
      const rem = await this.plugin.rem.findOne(remId);
      if (!rem) {
        throw new Error(`Reference note not found: ${remId}`);
      }
    }

    let preparedMarkdown = markdown;
    const usedPlaceholders = new Set<string>();
    const idReferenceTokens: IdReferenceToken[] = [];

    for (const [index, match] of matches.entries()) {
      const placeholder = this.createIdReferencePlaceholder(
        index,
        preparedMarkdown,
        usedPlaceholders
      );
      preparedMarkdown = preparedMarkdown.replace(match.token, placeholder);
      idReferenceTokens.push({ placeholder, remId: match.remId });
    }

    return { markdown: preparedMarkdown, idReferenceTokens };
  }

  private replaceIdReferenceTokensInRichText(
    richText: RichTextInterface,
    idReferenceTokens: IdReferenceToken[]
  ): { richText: RichTextInterface; changed: boolean } {
    let changed = false;

    const replaceInText = (
      text: string,
      wrap: (part: string) => RichTextInterface[number]
    ): RichTextInterface => {
      let cursor = 0;
      const result: RichTextInterface = [];

      while (cursor < text.length) {
        let matchIndex = -1;
        let matchToken: IdReferenceToken | undefined;
        for (const token of idReferenceTokens) {
          const index = text.indexOf(token.placeholder, cursor);
          if (
            index !== -1 &&
            (matchIndex === -1 ||
              index < matchIndex ||
              (index === matchIndex && token.placeholder.length > matchToken!.placeholder.length))
          ) {
            matchIndex = index;
            matchToken = token;
          }
        }

        if (matchIndex === -1 || !matchToken) {
          result.push(wrap(text.slice(cursor)));
          break;
        }
        if (matchIndex > cursor) result.push(wrap(text.slice(cursor, matchIndex)));
        result.push({ i: 'q', _id: matchToken.remId } as RichTextInterface[number]);
        changed = true;
        cursor = matchIndex + matchToken.placeholder.length;
      }

      return result;
    };

    const nextRichText = richText.flatMap((element) => {
      if (typeof element === 'string') {
        return idReferenceTokens.some((token) => element.includes(token.placeholder))
          ? replaceInText(element, (part) => part)
          : [element];
      }
      if (
        element &&
        typeof element === 'object' &&
        element.i === 'm' &&
        typeof element.text === 'string' &&
        idReferenceTokens.some((token) => element.text!.includes(token.placeholder))
      ) {
        return replaceInText(element.text, (part) => ({ ...element, text: part }));
      }
      return [element];
    }) as RichTextInterface;

    return { richText: changed ? nextRichText : richText, changed };
  }

  private async applyIdReferenceTokensToRem(
    rem: PluginRem,
    preparedMarkdown: PreparedMarkdown,
    beforeMutation?: () => void
  ): Promise<PluginRem> {
    if (preparedMarkdown.idReferenceTokens.length === 0) {
      return rem;
    }

    if (rem.text) {
      const replaced = this.replaceIdReferenceTokensInRichText(
        rem.text,
        preparedMarkdown.idReferenceTokens
      );
      if (replaced.changed) {
        this.assertWriteEnabled(beforeMutation);
        await rem.setText(replaced.richText);
      }
    }
    if (rem.backText) {
      const replaced = this.replaceIdReferenceTokensInRichText(
        rem.backText,
        preparedMarkdown.idReferenceTokens
      );
      if (replaced.changed) {
        this.assertWriteEnabled(beforeMutation);
        await rem.setBackText(replaced.richText);
      }
    }
    const updated = await this.plugin.rem.findOne(rem._id);
    if (!updated) throw new Error(`Created Rem disappeared: ${rem._id}`);
    return updated;
  }

  private async parseMarkdownWithIdReferenceTokens(markdown: string): Promise<RichTextInterface> {
    const preparedMarkdown = await this.prepareMarkdownIdReferenceTokens(markdown);
    const richText = await this.plugin.richText.parseFromMarkdown(preparedMarkdown.markdown);
    return this.replaceIdReferenceTokensInRichText(richText, preparedMarkdown.idReferenceTokens)
      .richText;
  }

  private async createSingleRemWithPreparedMarkdown(
    preparedMarkdown: PreparedMarkdown,
    parentId?: string,
    beforeMutation?: () => void,
    remember?: (remIds: string[]) => Promise<void>
  ): Promise<PluginRem> {
    this.assertWriteEnabled(beforeMutation);
    const rem = await this.plugin.rem.createSingleRemWithMarkdown(
      preparedMarkdown.markdown,
      parentId
    );
    if (!rem) throw new Error('Failed to create Rem');
    await remember?.([rem._id]);
    return await this.applyIdReferenceTokensToRem(rem, preparedMarkdown, beforeMutation);
  }

  private requireString(value: unknown, fieldName: string): string {
    if (typeof value !== 'string') {
      throw new Error(`${fieldName} must be a string`);
    }
    return value;
  }

  private requireNonEmptyString(value: unknown, fieldName: string): string {
    const stringValue = this.requireString(value, fieldName);
    if (stringValue.length === 0) {
      throw new Error(`${fieldName} must be a non-empty string`);
    }
    return stringValue;
  }

  private requireBoolean(value: unknown, fieldName: string): boolean {
    if (typeof value !== 'boolean') {
      throw new Error(`${fieldName} must be a boolean`);
    }
    return value;
  }

  private optionalRemClassification(
    value: unknown,
    fieldName: string
  ): RemClassification | undefined {
    if (value === undefined || value === null) {
      return undefined;
    }

    if (
      value === 'document' ||
      value === 'folder' ||
      value === 'dailyDocument' ||
      value === 'concept' ||
      value === 'descriptor' ||
      value === 'portal' ||
      value === 'text'
    ) {
      return value;
    }

    throw new Error(
      `${fieldName} must be one of folder, document, dailyDocument, concept, descriptor, portal, text`
    );
  }

  private optionalStringArray(value: unknown, fieldName: string): string[] {
    if (value === undefined) {
      return [];
    }

    if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
      throw new Error(`${fieldName} must be an array of strings`);
    }

    return value;
  }

  private parseTagRemIds(value: unknown): string[] {
    const tagRemIds = this.optionalStringArray(value, 'tagRemIds');
    const invalidTagIds = tagRemIds.filter((tagRemId) => !tagRemId || /[,\s]/.test(tagRemId));
    if (invalidTagIds.length > 0) {
      throw new CliFailure(
        'usage',
        'invalid_tag_ids',
        `Invalid tagRemIds: ${invalidTagIds.map((value) => JSON.stringify(value)).join(', ')}. Pass multiple IDs as separate values, for example --tag-ids <id1> <id2>; do not join them with commas or include whitespace.`,
        {
          hint: 'Use --tag-ids <id1> <id2>; do not join IDs with commas or include whitespace.',
          details: { invalidTagIds },
        }
      );
    }
    return tagRemIds;
  }

  private normalizeAliasText(value: string): string {
    return value.trim().replace(/\s+/g, ' ');
  }

  private normalizeAliasList(values: string[]): string[] {
    return [
      ...new Set(
        values.map((value) => this.normalizeAliasText(value)).filter((value) => value.length > 0)
      ),
    ];
  }

  private parseAliases(value: unknown, fieldName: string): string[] {
    const aliases = this.optionalStringArray(value, fieldName);
    const uniqueAliases = new Map<string, string>();

    for (const alias of aliases) {
      const normalized = this.normalizeAliasText(alias);
      if (!normalized) {
        throw new Error(`${fieldName} must not contain empty aliases`);
      }
      uniqueAliases.set(normalized, normalized);
    }

    return [...uniqueAliases.values()];
  }

  private async addAliasesToRem(
    rem: PluginRem,
    aliases: string[],
    primaryTitle: string,
    beforeMutation?: () => void
  ): Promise<void> {
    const normalizedPrimaryTitle = this.normalizeAliasText(primaryTitle);
    for (const alias of aliases) {
      if (alias === normalizedPrimaryTitle) continue;
      this.assertWriteEnabled(beforeMutation);
      const aliasRem = await rem.getOrCreateAliasWithText(this.textToRichText(alias));
      if (!aliasRem || this.normalizeAliasText(await this.extractText(aliasRem.text)) !== alias) {
        throw new Error(`Failed to create alias: ${alias}`);
      }
    }
  }

  private requireInsertPosition(value: unknown): InsertChildrenPosition {
    if (value === 'first' || value === 'last' || value === 'before' || value === 'after') {
      return value;
    }

    throw new Error('position must be one of first, last, before, after');
  }

  private async addTagRemIdsToRem(
    rem: PluginRem,
    tagRemIds: string[],
    beforeMutation?: () => void
  ): Promise<void> {
    const uniqueTagRemIds = [...new Set(tagRemIds)];
    for (const tagRemId of uniqueTagRemIds) {
      this.assertWriteEnabled(beforeMutation);
      try {
        await rem.addTag(tagRemId);
      } catch (cause) {
        throw new CliFailure(
          'unknown_outcome',
          'tag_add_failed',
          `Failed to add tag Rem ID ${tagRemId} to Rem ${rem._id}; inspect the target before retrying.`,
          {
            retryable: false,
            details: { remId: rem._id, failedTagIds: [tagRemId] },
            cause,
          }
        );
      }
    }

    let attachedTagIds: Set<string>;
    try {
      const written = await this.plugin.rem.findOne(rem._id);
      if (!written || written._id !== rem._id) {
        throw new Error(`Rem ${rem._id} disappeared after tag write`);
      }
      const tagRems = await written.getTagRems();
      if (!Array.isArray(tagRems)) {
        throw new Error(`getTagRems() returned a non-array for Rem ${rem._id}`);
      }
      attachedTagIds = new Set(
        tagRems.flatMap((tagRem) => (typeof tagRem?._id === 'string' ? [tagRem._id] : []))
      );
    } catch (cause) {
      throw new CliFailure(
        'unknown_outcome',
        'tag_add_unverified',
        `Tag write verification failed for Rem ${rem._id}; failed tag Rem IDs: ${uniqueTagRemIds.join(', ')}`,
        {
          retryable: false,
          details: { remId: rem._id, failedTagIds: uniqueTagRemIds },
          cause,
        }
      );
    }

    const missingTagIds = uniqueTagRemIds.filter((tagRemId) => !attachedTagIds.has(tagRemId));
    if (missingTagIds.length > 0) {
      throw new CliFailure(
        'unknown_outcome',
        'tag_add_unverified',
        `Tag write verification failed for Rem ${rem._id}; missing tag Rem IDs: ${missingTagIds.join(', ')}`,
        {
          retryable: false,
          details: { remId: rem._id, failedTagIds: missingTagIds },
        }
      );
    }
  }

  private async validateTagRemIds(tagRemIds: string[]): Promise<void> {
    if (tagRemIds.length === 0) return;

    const missingTagIds: string[] = [];
    const unresolvedTagIds: string[] = [];
    for (const tagRemId of new Set(tagRemIds)) {
      try {
        const tagRem = await this.plugin.rem.findOne(tagRemId);
        if (!tagRem || tagRem._id !== tagRemId) missingTagIds.push(tagRemId);
      } catch {
        unresolvedTagIds.push(tagRemId);
      }
    }

    const failedTagIds = [...new Set([...missingTagIds, ...unresolvedTagIds])];
    if (failedTagIds.length === 0) return;

    if (unresolvedTagIds.length > 0) {
      throw new CliFailure(
        'unavailable',
        'tag_ids_unresolved',
        `Could not resolve tag Rem IDs in the target knowledge base: ${failedTagIds.join(', ')}`,
        {
          retryable: true,
          details: { failedTagIds, missingTagIds, unresolvedTagIds },
        }
      );
    }

    throw new CliFailure(
      'not_found',
      'tag_ids_not_found',
      `Tag Rem IDs not found in the target knowledge base: ${failedTagIds.join(', ')}`,
      { retryable: true, details: { failedTagIds, missingTagIds } }
    );
  }

  private sdkSupportsDocumentStatus(rem: PluginRem): boolean {
    return (
      typeof rem.isDocument === 'function' &&
      'setIsDocument' in rem &&
      typeof rem.setIsDocument === 'function'
    );
  }

  private async setRemDocumentStatus(
    rem: PluginRem,
    isDocument: boolean,
    beforeMutation?: () => void
  ): Promise<void> {
    if (!this.sdkSupportsDocumentStatus(rem)) {
      throw new Error('Document status updates are unsupported by the current RemNote SDK');
    }

    this.assertWriteEnabled(beforeMutation);
    await rem.setIsDocument(isDocument);
  }

  private async addTagRemIdsToTopLevelRems(
    rems: PluginRem[],
    parentId: string,
    tagRemIds: string[],
    beforeMutation?: () => void
  ): Promise<void> {
    if (tagRemIds.length === 0) {
      return;
    }

    const targetRems: PluginRem[] = [];
    for (const rem of rems) {
      const parentOfRem = await this.getParentRem(rem);
      if (
        (!parentId && !parentOfRem) ||
        (parentOfRem && parentOfRem._id === parentId) ||
        (!parentOfRem && parentId === '')
      ) {
        targetRems.push(rem);
      }
    }
    if (targetRems.length === 0) {
      const failedTagIds = [...new Set(tagRemIds)];
      throw new CliFailure(
        'unknown_outcome',
        'tag_target_missing',
        `No created top-level Rem was found for tag Rem IDs: ${failedTagIds.join(', ')}`,
        { retryable: false, details: { failedTagIds } }
      );
    }
    for (const targetRem of targetRems) {
      await this.addTagRemIdsToRem(targetRem, tagRemIds, beforeMutation);
    }
  }

  private async hasDirectContentChildren(rem: PluginRem): Promise<boolean> {
    const [children, aliases] = await Promise.all([rem.getChildrenRem(), rem.getAliases()]);
    const aliasRemIds = new Set(aliases.map((aliasRem) => aliasRem._id));

    for (const child of children) {
      if (!(await this.isProtectedParentMetadataChild(child, aliasRemIds))) return true;
    }

    return false;
  }

  private async getContainingDocumentOrPortal(rem: PluginRem): Promise<PluginRem | undefined> {
    let parent = await this.getParentRem(rem);
    while (parent) {
      const parentType = await this.classifyRem(parent);
      if (
        parentType === 'folder' ||
        parentType === 'document' ||
        parentType === 'dailyDocument' ||
        parentType === 'portal'
      ) {
        return parent;
      }
      parent = await this.getParentRem(parent);
    }

    return undefined;
  }

  private async getOutlineRemContexts(
    root: PluginRem
  ): Promise<Array<{ rem: PluginRem; context: PluginRem; remType: RemClassification }>> {
    const rootType = await this.classifyRem(root);
    const rootContext =
      rootType === 'folder' ||
      rootType === 'document' ||
      rootType === 'dailyDocument' ||
      rootType === 'portal'
        ? root
        : ((await this.getContainingDocumentOrPortal(root)) ?? root);
    const results: Array<{
      rem: PluginRem;
      context: PluginRem;
      remType: RemClassification;
    }> = [];
    const visited = new Set<string>();

    const visit = async (rem: PluginRem, context: PluginRem, depth: number): Promise<void> => {
      if (depth >= MAX_DESCENDANT_DEPTH_CHECK) {
        throw new Error(
          `Outline traversal exceeded ${MAX_DESCENDANT_DEPTH_CHECK} levels. Traversal stopped to prevent circular portal references.`
        );
      }

      const key = `${rem._id}:${context._id}`;
      if (visited.has(key)) return;
      visited.add(key);

      const remType = await this.classifyRem(rem);
      results.push({ rem, context, remType });
      const childContext =
        remType === 'folder' || remType === 'document' || remType === 'dailyDocument'
          ? rem
          : context;
      for (const child of await rem.getChildrenRem()) {
        await visit(child, childContext, depth + 1);
      }

      if (remType === 'portal') {
        for (const referencedRem of await rem.remsBeingReferenced()) {
          const includedRem = await this.plugin.rem.findOne(referencedRem._id);
          if (includedRem) await visit(includedRem, rem, depth + 1);
        }
      }
    };

    for (const child of await root.getChildrenRem()) {
      await visit(child, rootContext, 0);
    }
    if (rootType === 'portal') {
      for (const referencedRem of await root.remsBeingReferenced()) {
        const includedRem = await this.plugin.rem.findOne(referencedRem._id);
        if (includedRem) await visit(includedRem, root, 0);
      }
    }

    return results;
  }

  private async collapseCreatedNonLeafRems(
    rems: PluginRem[],
    beforeMutation?: () => void
  ): Promise<void> {
    for (const rem of rems) {
      if (!(await this.hasDirectContentChildren(rem))) continue;

      const context = await this.getContainingDocumentOrPortal(rem);
      if (!context) continue;

      this.assertWriteEnabled(beforeMutation);
      await rem.setIsCollapsed(true, context._id);
      if (!(await rem.isCollapsed(context._id))) {
        throw new Error(`Failed to collapse created Rem ${rem._id} in context ${context._id}`);
      }
    }
  }

  /**
   * Normalize content before passing to create note.
   * Removes all blank lines.
   * This prevents the SDK from creating empty Rem nodes for blank lines,
   * which commonly appear in LLM-generated or user-pasted plain text.
   */
  private normalizeContent(content: string): string {
    return content
      .split('\n')
      .filter((line) => line.trim() !== '')
      .join('\n');
  }

  private createCardTokenPrefix(content: string): string {
    let prefix: string;
    do {
      prefix = 'REMNOTECARDSEPARATOR' + randomUUID().replaceAll('-', '');
    } while (content.includes(prefix));
    return prefix;
  }

  private protectCardLiteralText(
    text: string,
    prefix: string,
    literalTokens: CardLiteralToken[]
  ): string {
    return text.replace(/::|[<>=]|→/g, (literal) => {
      const token = `${prefix}LITERAL${literalTokens.length}X`;
      literalTokens.push({ token, text: literal });
      return token;
    });
  }

  private replaceCardLiteralTokensInRichText(
    richText: RichTextInterface,
    literalTokens: CardLiteralToken[]
  ): RichTextInterface {
    if (literalTokens.length === 0) return richText;
    const replaceText = (value: string): string => {
      let result = value;
      for (const literalToken of literalTokens) {
        result = result.split(literalToken.token).join(literalToken.text);
      }
      return result;
    };

    return richText.map((element) => {
      if (typeof element === 'string') return replaceText(element);
      if (element && typeof element === 'object' && 'text' in element) {
        const text = (element as { text?: unknown }).text;
        if (typeof text === 'string') {
          return { ...element, text: replaceText(text) } as RichTextInterface[number];
        }
      }
      return element;
    }) as RichTextInterface;
  }

  private async parseCardTextWithLiteralProtection(content: string): Promise<RichTextInterface> {
    const literalTokens: CardLiteralToken[] = [];
    const protectedContent = this.protectCardLiteralText(
      content,
      this.createCardTokenPrefix(content),
      literalTokens
    );
    const parsed = await this.parseMarkdownWithIdReferenceTokens(protectedContent);
    return this.replaceCardLiteralTokensInRichText(parsed, literalTokens);
  }

  private prepareCardContent(content: string): PreparedCardContent {
    const prefix = this.createCardTokenPrefix(content);
    const lines = content.split('\n');
    const separatorTokens: string[] = [];
    const literalTokens: CardLiteralToken[] = [];
    const headingTokens: CardHeadingToken[] = [];
    let inMultilineCard = false;
    const nonemptyAnswer = (line: string | undefined): boolean =>
      line !== undefined && /^ {2}-[ \t]+\S/.test(line);
    for (const [index, line] of lines.entries()) {
      if (/^\S/.test(line)) inMultilineCard = />>>\s*$/.test(line);
      if (inMultilineCard && /^ {2}-[ \t]/.test(line)) {
        const heading = /^( {2}-[ \t]+)(#{1,6})(?:[ \t]+(.*))?$/.exec(lines[index]);
        if (heading) {
          const level = heading[2].length;
          const text = heading[3]?.trimEnd() ?? '';
          if (level > 3) {
            throw new CliFailure(
              'usage',
              'unsupported_card_heading',
              'Multiline-card answer headings support only H1, H2 and H3',
              { hint: 'Use one to three # characters followed by a space.' }
            );
          }
          if (!text) {
            throw new CliFailure(
              'usage',
              'empty_card_heading',
              'Multiline-card answer heading text must not be empty'
            );
          }
          const token = `${prefix}HEADING${headingTokens.length}X`;
          headingTokens.push({ token, fontSize: `H${level}` as 'H1' | 'H2' | 'H3' });
          lines[index] = `${heading[1]}${token}${text}`;
        }
        lines[index] = this.protectCardLiteralText(lines[index], prefix, literalTokens);
      }
      if (
        inMultilineCard &&
        /^ {2}-[ \t]*$/.test(lines[index]) &&
        nonemptyAnswer(lines[index - 1]) &&
        nonemptyAnswer(lines[index + 1])
      ) {
        const token = prefix + separatorTokens.length + 'X';
        separatorTokens.push(token);
        lines[index] = '  - ' + token;
      }
    }
    return { content: lines.join('\n'), separatorTokens, literalTokens, headingTokens };
  }

  private async restoreCardLiteralTokens(
    createdRems: PluginRem[],
    tokens: CardLiteralToken[],
    beforeMutation?: () => void
  ): Promise<void> {
    if (tokens.length === 0) return;
    const texts = await Promise.all(createdRems.map((rem) => this.extractText(rem.text)));
    const tokensByIndex = new Map<number, CardLiteralToken[]>();

    for (const token of tokens) {
      const matching = texts.flatMap((text, index) => (text.includes(token.token) ? [index] : []));
      if (matching.length !== 1) {
        throw new Error('Could not uniquely identify a created literal card token');
      }
      const current = tokensByIndex.get(matching[0]) ?? [];
      current.push(token);
      tokensByIndex.set(matching[0], current);
    }

    for (const [index, remTokens] of tokensByIndex) {
      const original = createdRems[index];
      if (!original) throw new Error('Created literal card token owner is missing');
      const text = this.replaceCardLiteralTokensInRichText(original.text ?? [], remTokens);
      this.assertWriteEnabled(beforeMutation);
      await original.setText(text);
      const updated = await this.plugin.rem.findOne(original._id);
      if (!updated) throw new Error('Created literal card token owner disappeared');
      const visible = await this.extractText(updated.text);
      if (remTokens.some((token) => visible.includes(token.token))) {
        throw new Error('Created literal card token could not be restored');
      }
      createdRems[index] = updated;
    }
  }

  private async restoreCardHeadingTokens(
    createdRems: PluginRem[],
    tokens: CardHeadingToken[],
    beforeMutation?: () => void
  ): Promise<void> {
    if (tokens.length === 0) return;
    const texts = await Promise.all(createdRems.map((rem) => this.extractText(rem.text)));
    const tokensByIndex = new Map<number, CardHeadingToken[]>();

    for (const token of tokens) {
      const matching = texts.flatMap((text, index) => (text.includes(token.token) ? [index] : []));
      if (matching.length !== 1) {
        throw new Error('Could not uniquely identify a created heading card token');
      }
      const current = tokensByIndex.get(matching[0]) ?? [];
      current.push(token);
      tokensByIndex.set(matching[0], current);
    }

    for (const [index, remTokens] of tokensByIndex) {
      const original = createdRems[index];
      if (!original) throw new Error('Created heading card token owner is missing');
      const parent = await original.getParentRem();
      const [children, cards, isCardItem] = await Promise.all([
        original.getChildrenRem(),
        original.getCards(),
        original.isCardItem(),
      ]);
      const parentCards = parent ? await parent.getCards() : [];
      if (
        !parent ||
        original.parent !== parent._id ||
        !isCardItem ||
        children.length > 0 ||
        cards.length > 0 ||
        !parentCards.some((card) => card.remId === parent._id)
      ) {
        throw new Error('Created heading token is not a flat card answer');
      }

      let text = original.text ?? [];
      for (const token of remTokens) {
        text = await this.plugin.richText.replaceAllRichText(text, [token.token], []);
      }
      this.assertWriteEnabled(beforeMutation);
      await original.setText(text);
      const updated = await this.plugin.rem.findOne(original._id);
      if (!updated) throw new Error('Created heading answer disappeared after text restoration');
      const visible = await this.extractText(updated.text);
      if (remTokens.some((token) => visible.includes(token.token))) {
        throw new Error('Created heading token could not be restored');
      }

      for (const token of remTokens) {
        this.assertWriteEnabled(beforeMutation);
        await updated.setFontSize(token.fontSize);
        const styled = await this.plugin.rem.findOne(original._id);
        if (!styled || (await styled.getFontSize()) !== token.fontSize) {
          throw new Error(`Heading font-size verification failed for ${original._id}`);
        }
        createdRems[index] = styled;
      }
    }
  }

  private async restoreCardSeparators(
    createdRems: PluginRem[],
    tokens: string[],
    beforeMutation?: () => void
  ): Promise<void> {
    if (tokens.length === 0) return;
    const ids = new Set(createdRems.map((rem) => rem._id));
    const texts = await Promise.all(createdRems.map((rem) => this.extractText(rem.text)));
    const markers: Array<{
      index: number;
      token: string;
      remId: string;
      parentId: string;
      cardIds: string[];
    }> = [];
    for (const token of tokens) {
      const matching = texts.flatMap((text, index) => (text.includes(token) ? [index] : []));
      if (matching.length !== 1 || texts[matching[0]] !== token)
        throw new Error('Could not uniquely identify a created card separator');
      const index = matching[0];
      const rem = await this.plugin.rem.findOne(createdRems[index]._id);
      const parent = rem && (await rem.getParentRem());
      if (
        !rem ||
        !parent ||
        !ids.has(parent._id) ||
        rem.parent !== parent._id ||
        (await this.extractText(rem.text)) !== token ||
        !(await rem.isCardItem())
      )
        throw new Error('Created separator does not belong to a new multiline card');
      const cards = await parent.getCards();
      const cardIds = cards
        .filter((card) => card.remId === parent._id)
        .map((card) => card._id)
        .sort();
      const siblings = await parent.getChildrenRem();
      const position = siblings.findIndex((sibling) => sibling._id === rem._id);
      if (
        cardIds.length === 0 ||
        position <= 0 ||
        position >= siblings.length - 1 ||
        !(await siblings[position - 1].isCardItem()) ||
        !(await siblings[position + 1].isCardItem())
      )
        throw new Error('Created separator is not between two card answer items');
      markers.push({ index, token, remId: rem._id, parentId: parent._id, cardIds });
    }
    for (const marker of markers) {
      const current = await this.plugin.rem.findOne(marker.remId);
      if (
        !current ||
        current.parent !== marker.parentId ||
        (await this.extractText(current.text)) !== marker.token ||
        !(await current.isCardItem())
      )
        throw new Error('Created card separator changed before it could be marked');
      this.assertWriteEnabled(beforeMutation);
      await current.setText([]);
      this.assertWriteEnabled(beforeMutation);
      await current.setIsCardItem(true);
      const verified = await this.plugin.rem.findOne(marker.remId);
      const parent = verified && (await verified.getParentRem());
      if (
        !verified ||
        !parent ||
        parent._id !== marker.parentId ||
        (await this.extractText(verified.text)) !== '' ||
        !(await verified.isCardItem())
      )
        throw new Error('Created card separator could not be verified as an empty answer item');
      const cardIds = (await parent.getCards())
        .filter((card) => card.remId === parent._id)
        .map((card) => card._id)
        .sort();
      if (JSON.stringify(cardIds) !== JSON.stringify(marker.cardIds))
        throw new Error('Created card identity changed while marking its separator');
      createdRems[marker.index] = verified;
    }
  }

  /** Create with the native parser; ordinary writes never require deletion permission. */
  private async createRemsFromMarkdown(
    markdown: string,
    parentId: string,
    positionAmongstSiblings?: number
  ): Promise<PluginRem[]> {
    if (!markdown.trim()) {
      return [];
    }

    const preparedMarkdown = await this.prepareMarkdownIdReferenceTokens(markdown);
    return await this.createRemsFromPreparedMarkdown(
      preparedMarkdown,
      parentId,
      positionAmongstSiblings
    );
  }

  private async createRemsFromPreparedMarkdown(
    preparedMarkdown: PreparedMarkdown,
    parentId: string,
    positionAmongstSiblings?: number,
    diagnosticTrace?: DiagnosticTrace,
    beforeMutation?: () => void,
    remember?: (remIds: string[]) => Promise<void>
  ): Promise<PluginRem[]> {
    if (!preparedMarkdown.markdown.trim()) {
      this.logDiagnosticTrace(diagnosticTrace, 'markdown_tree:empty');
      return [];
    }

    this.logDiagnosticTrace(diagnosticTrace, 'markdown_tree:start', {
      parentId,
      positionAmongstSiblings,
      markdownLength: preparedMarkdown.markdown.length,
      lineCount: preparedMarkdown.markdown.split('\n').length,
      idReferenceTokenCount: preparedMarkdown.idReferenceTokens.length,
    });

    this.logDiagnosticTrace(diagnosticTrace, 'create_tree_with_markdown:start', {
      parentId,
    });
    this.assertWriteEnabled(beforeMutation);
    const createdRems = await this.plugin.rem.createTreeWithMarkdown(
      preparedMarkdown.markdown,
      parentId || undefined
    );
    await remember?.(createdRems.map((rem) => rem._id));
    this.logDiagnosticTrace(diagnosticTrace, 'create_tree_with_markdown:done', {
      treeLength: createdRems.length,
    });

    if (createdRems.length === 0) {
      this.logDiagnosticTrace(diagnosticTrace, 'markdown_tree:no_tree');
      return [];
    }

    if (positionAmongstSiblings !== undefined) {
      const targetParent = await this.plugin.rem.findOne(parentId);
      if (!targetParent) throw new Error(`Parent note not found: ${parentId}`);
      const createdIds = new Set(createdRems.map((rem) => rem._id));
      const roots = createdRems.filter((rem) => !rem.parent || !createdIds.has(rem.parent));
      for (const [index, rem] of roots.entries()) {
        this.assertWriteEnabled(beforeMutation);
        await rem.setParent(targetParent, positionAmongstSiblings + index);
      }
    }

    for (const [index, rem] of createdRems.entries()) {
      this.logDiagnosticTrace(diagnosticTrace, 'id_reference_patch:start', {
        remId: rem._id,
        idReferenceTokenCount: preparedMarkdown.idReferenceTokens.length,
      });
      createdRems[index] = await this.applyIdReferenceTokensToRem(
        rem,
        preparedMarkdown,
        beforeMutation
      );
      this.logDiagnosticTrace(diagnosticTrace, 'id_reference_patch:done', {
        remId: rem._id,
      });
    }

    await this.collapseCreatedNonLeafRems(createdRems, beforeMutation);

    this.logDiagnosticTrace(diagnosticTrace, 'markdown_tree:done', {
      createdRemCount: createdRems.length,
      createdRemIds: createdRems.map((rem) => rem._id),
    });
    return createdRems;
  }

  private async getInsertPosition(params: InsertChildrenParams): Promise<number> {
    if ((params.position === 'before' || params.position === 'after') && !params.siblingRemId) {
      throw new Error(`siblingRemId is required when position is ${params.position}`);
    }

    if ((params.position === 'first' || params.position === 'last') && params.siblingRemId) {
      throw new Error(`siblingRemId must not be provided when position is ${params.position}`);
    }

    const parent = await this.plugin.rem.findOne(params.parentRemId);
    if (!parent) {
      throw new Error(`Parent note not found: ${params.parentRemId}`);
    }

    const children = await parent.getChildrenRem();

    if (params.position === 'first') {
      return 0;
    }

    if (params.position === 'last') {
      return children.length;
    }

    const siblingIndex = children.findIndex((child) => child._id === params.siblingRemId);
    if (siblingIndex === -1) {
      throw new Error(
        `Sibling note not found under parent ${params.parentRemId}: ${params.siblingRemId}`
      );
    }

    return params.position === 'before' ? siblingIndex : siblingIndex + 1;
  }

  private async getMovePosition(
    parent: PluginRem,
    movingRemId: string,
    position: InsertChildrenPosition,
    siblingRemId?: string
  ): Promise<number> {
    if ((position === 'before' || position === 'after') && !siblingRemId) {
      throw new Error(`siblingRemId is required when position is ${position}`);
    }

    if ((position === 'first' || position === 'last') && siblingRemId) {
      throw new Error(`siblingRemId must not be provided when position is ${position}`);
    }

    const children = (await parent.getChildrenRem()).filter((child) => child._id !== movingRemId);

    if (position === 'first') {
      return 0;
    }

    if (position === 'last') {
      return children.length;
    }

    const siblingIndex = children.findIndex((child) => child._id === siblingRemId);
    if (siblingIndex === -1) {
      throw new Error(`Sibling note not found under parent ${parent._id}: ${siblingRemId}`);
    }

    return position === 'before' ? siblingIndex : siblingIndex + 1;
  }

  private async assertNotMovingUnderDescendant(
    rem: PluginRem,
    newParent: PluginRem
  ): Promise<void> {
    if (rem._id === newParent._id) {
      throw new Error('Cannot move a note under itself');
    }

    let current: PluginRem | undefined = newParent;
    while (current) {
      if (current._id === rem._id) {
        throw new Error('Cannot move a note under one of its descendants');
      }
      current = await this.getParentRem(current);
    }
  }

  private async extractRemResults(
    rems: PluginRem[]
  ): Promise<{ remIds: string[]; titles: string[] }> {
    const remIds = rems.map((r) => r._id);
    const titles = await Promise.all(rems.map((r) => this.extractText(r.text)));
    return { remIds, titles };
  }

  /**
   * Create a new note (Rem) in RemNote.
   * Supports both simple note creation and hierarchical markdown import
   * Supports flashcards create through RemNote markdown syntax.
   */
  async createCard(params: CreateNoteParams): Promise<CreateCardResult> {
    const sourceUrl = params.sourceUrl ? this.requireHttpUrl(params.sourceUrl) : undefined;

    if (params.content !== undefined && !isOfficialCardMarkdown(params.content)) {
      return await this.createHumanCard(params, sourceUrl);
    }

    let content = params.content;
    if (content !== undefined) {
      try {
        content = prepareCardMarkdown(splitCardMarkdown(content).body);
      } catch (error) {
        if (error instanceof CardInputError) {
          throw new CliFailure('usage', 'invalid_card_markdown', error.message);
        }
        throw error;
      }
    }
    const created = await this.createNote({ ...params, content }, undefined, true);
    const cards = await this.buildCreatedCardReceipt(created.remIds);
    if (cards.length === 0) {
      throw new CliFailure(
        'conflict',
        'card_not_created',
        'Created Rems do not contain a native card.',
        { retryable: false, details: { knownRemIds: created.remIds } }
      );
    }
    if (sourceUrl) {
      await this.attachSourceToCards(cards, sourceUrl);
    }
    const kbId = await this.getCurrentKnowledgeBaseId();
    return { ...created, ...(kbId ? { kbId } : {}), cards };
  }

  private sanitizeCardSeed(text: string, fallback: string): string {
    const cleaned = text
      .replace(/[\r\n<>:=→]/g, ' ')
      .replace(/^[#\-*\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned || fallback;
  }

  private async getCurrentKnowledgeBaseId(): Promise<string | undefined> {
    try {
      const kbData = await this.plugin.kb?.getCurrentKnowledgeBaseData?.();
      return typeof kbData?._id === 'string' && kbData._id.length > 0 ? kbData._id : undefined;
    } catch {
      return undefined;
    }
  }

  private async createHumanCard(
    params: CreateNoteParams,
    sourceUrl: string | undefined
  ): Promise<CreateCardResult> {
    this.assertWriteEnabled();

    let parsed;
    try {
      parsed = parseCardMarkdown(params.content ?? '');
    } catch (error) {
      if (error instanceof CardInputError) {
        throw new CliFailure('usage', 'invalid_card_markdown', error.message);
      }
      throw error;
    }

    if (!parsed.question || !parsed.question.trim()) {
      throw new CliFailure(
        'usage',
        'invalid_card_markdown',
        'Human-readable card Markdown requires a top-level "# Question" heading'
      );
    }

    const title =
      params.title === undefined || params.title === null
        ? undefined
        : this.requireString(params.title, 'title');
    const parentId =
      params.parentId === undefined || params.parentId === null
        ? this.settings.defaultParentId
        : this.requireString(params.parentId, 'parentId');
    const tagRemIds = [...this.parseTagRemIds(params.tagRemIds)];
    if (this.settings.autoTagEnabled && this.settings.autoTagRemId) {
      if (!tagRemIds.includes(this.settings.autoTagRemId)) {
        tagRemIds.push(this.settings.autoTagRemId);
      }
    }

    await this.validateTagRemIds(tagRemIds);
    const preparedTitle = title ? await this.prepareMarkdownIdReferenceTokens(title) : undefined;

    // Pre-build every rich-text payload before any write so bad references fail closed.
    const desiredQuestionRichText = await this.parseCardTextWithLiteralProtection(
      normalizeRemNoteLinks(parsed.question)
    );
    const desiredQuestionHash = await contentHash(desiredQuestionRichText);
    const desiredAnswerRichTexts: RichTextInterface[] = [];
    for (const item of parsed.answers) {
      desiredAnswerRichTexts.push(await this.buildAnswerRichText(item));
    }
    const desiredAnswerHashes = await Promise.all(
      desiredAnswerRichTexts.map((rt) => contentHash(rt))
    );

    const questionSeed = this.sanitizeCardSeed(parsed.question, 'Card');
    const firstItem = parsed.answers[0];
    const firstAnswerSeed =
      firstItem.kind === 'text' ? this.sanitizeCardSeed(firstItem.text, 'Item') : 'Item';
    const seedMarkdown = `- ${questionSeed} >>>\n  - ${firstAnswerSeed}`;

    const created = await this.runJournaledWrite(
      'additive',
      'create_card',
      params,
      async (remember) => {
        if (parentId) await remember([parentId]);

        let titleRem: PluginRem | undefined;
        let cardParentId = parentId;
        if (title) {
          titleRem = await this.createSingleRemWithPreparedMarkdown(
            preparedTitle!,
            parentId,
            undefined,
            remember
          );
          await this.addTagRemIdsToRem(titleRem, tagRemIds);
          cardParentId = titleRem._id;
        }

        this.assertWriteEnabled();
        const seededRems = await this.plugin.rem.createTreeWithMarkdown(
          seedMarkdown,
          cardParentId || undefined
        );
        await remember(seededRems.map((rem) => rem._id));
        if (!seededRems || seededRems.length === 0) {
          throw new Error('createTreeWithMarkdown returned no Rems for card seed');
        }

        // Find the created card root Rem (falls back to the first top-level created Rem).
        let cardRoot: PluginRem | undefined;
        for (const candidate of seededRems) {
          if ((await candidate.getCards()).length > 0) {
            cardRoot = candidate;
            break;
          }
        }
        if (!cardRoot) {
          const seededIds = new Set(seededRems.map((rem) => rem._id));
          cardRoot =
            seededRems.find((rem) => !rem.parent || !seededIds.has(rem.parent)) ?? seededRems[0];
        }

        if ((await contentHash(cardRoot.text)) !== desiredQuestionHash) {
          this.assertWriteEnabled();
          await cardRoot.setText(desiredQuestionRichText);
        }

        const initialChildren = await cardRoot.getChildrenRem();
        const answerRems: PluginRem[] = [];

        if (initialChildren.length > 0) {
          const firstChild = initialChildren[0];
          this.assertWriteEnabled();
          await firstChild.setIsCardItem(true);
          await firstChild.setText(desiredAnswerRichTexts[0]);
          answerRems.push(firstChild);
        } else {
          this.assertWriteEnabled();
          const createdFirst = await this.plugin.rem.createRem();
          if (!createdFirst) throw new Error('SDK createRem returned undefined');
          await remember([createdFirst._id]);
          await createdFirst.setParent(cardRoot, 0);
          await createdFirst.setIsCardItem(true);
          await createdFirst.setText(desiredAnswerRichTexts[0]);
          answerRems.push(createdFirst);
        }

        for (let i = 1; i < desiredAnswerRichTexts.length; i += 1) {
          this.assertWriteEnabled();
          const child = await this.plugin.rem.createRem();
          if (!child) throw new Error('SDK createRem returned undefined');
          await remember([child._id]);
          await child.setParent(cardRoot, i);
          await child.setIsCardItem(true);
          await child.setText(desiredAnswerRichTexts[i]);
          answerRems.push(child);
        }

        if (!titleRem && tagRemIds.length > 0) {
          await this.addTagRemIdsToRem(cardRoot, tagRemIds);
        }

        await this.collapseCreatedNonLeafRems([titleRem ?? cardRoot]);

        // Independent readback verification: confirm question, card identity, and every answer.
        const verifiedRoot = await this.plugin.rem.findOne(cardRoot._id);
        if (!verifiedRoot) throw new Error(`Created card disappeared: ${cardRoot._id}`);
        const [verifiedQuestionHash, verifiedCards, verifiedChildren] = await Promise.all([
          contentHash(verifiedRoot.text),
          verifiedRoot.getCards(),
          verifiedRoot.getChildrenRem(),
        ]);
        if (verifiedCards.length === 0) {
          throw new Error(`Created Rem ${cardRoot._id} does not generate a native card`);
        }
        if (verifiedQuestionHash !== desiredQuestionHash) {
          throw new Error(`Card question readback mismatch for ${cardRoot._id}`);
        }
        if (verifiedChildren.length !== desiredAnswerRichTexts.length) {
          throw new Error(
            `Expected ${desiredAnswerRichTexts.length} card answers, found ${verifiedChildren.length}`
          );
        }
        for (let i = 0; i < verifiedChildren.length; i += 1) {
          const child = verifiedChildren[i];
          const [childHash, childIsCardItem] = await Promise.all([
            contentHash(child.text),
            child.isCardItem(),
          ]);
          if (!childIsCardItem || childHash !== desiredAnswerHashes[i]) {
            throw new Error(`Created card answer ${child._id} failed verification at index ${i}`);
          }
        }

        const allRems = [...(titleRem ? [titleRem] : []), verifiedRoot, ...verifiedChildren];
        const results = await this.extractRemResults(allRems);
        return results;
      },
      undefined,
      true
    );

    const cards = await this.buildCreatedCardReceipt(created.remIds);
    if (cards.length === 0) {
      throw new CliFailure(
        'conflict',
        'card_not_created',
        'Created Rems do not contain a native card.',
        { retryable: false, details: { knownRemIds: created.remIds } }
      );
    }
    if (sourceUrl) {
      await this.attachSourceToCards(cards, sourceUrl);
    }
    const kbId = await this.getCurrentKnowledgeBaseId();
    return { ...created, ...(kbId ? { kbId } : {}), cards };
  }

  private requireHttpUrl(value: string): string {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new CliFailure('usage', 'invalid_source_url', 'sourceUrl must be an absolute URL');
    }
    if (!['http:', 'https:'].includes(url.protocol) || /\s/.test(value)) {
      throw new CliFailure(
        'usage',
        'invalid_source_url',
        'sourceUrl must be a single absolute http(s) URL'
      );
    }
    return value;
  }

  private async attachSourceToCards(cards: CreatedCardReceipt[], sourceUrl: string): Promise<void> {
    if (cards.length === 0) return;
    try {
      const source = await this.plugin.rem.createLinkRem(sourceUrl, false);
      if (!source?._id) throw new Error('createLinkRem returned no source Rem');
      for (const card of cards) {
        const root = await this.plugin.rem.findOne(card.remId);
        if (!root) throw new Error(`Created card disappeared: ${card.remId}`);
        await root.addSource(source);
        const sources = await root.getSources();
        if (!sources.some((item) => item._id === source._id)) {
          throw new Error(`Native source verification failed for ${card.remId}`);
        }
        card.sourceRemIds = [source._id];
      }
    } catch (error) {
      throw new CliFailure(
        'unknown_outcome',
        'card_source_unverified',
        error instanceof Error ? error.message : String(error),
        {
          retryable: false,
          details: {
            sourceUrl,
            knownRemIds: cards.map((card) => card.remId),
          },
          cause: error,
        }
      );
    }
  }

  private async buildCreatedCardReceipt(remIds: string[]): Promise<CreatedCardReceipt[]> {
    const rems = await this.plugin.rem.findMany(remIds);
    if (!rems || rems.length !== remIds.length) {
      throw new CliFailure(
        'conflict',
        'card_receipt_incomplete',
        'Could not read every created Rem for the card receipt.',
        { retryable: false, details: { expectedRemIds: remIds } }
      );
    }

    const cards: CreatedCardReceipt[] = [];
    for (const rem of rems) {
      const ownCards = await rem.getCards();
      if (ownCards.length === 0) continue;
      const children = await rem.getChildrenRem();
      const answers: CreatedCardAnswer[] = [];
      const nonCardChildrenRemIds: string[] = [];
      for (const child of children) {
        if (!(await child.isCardItem())) {
          nonCardChildrenRemIds.push(child._id);
          continue;
        }
        const fontSize = await child.getFontSize();
        answers.push({
          remId: child._id,
          text: await this.extractText(child.text),
          textHash: await contentHash(child.text),
          ...(fontSize ? { fontSize } : {}),
          childrenRemIds: (await child.getChildrenRem()).map((descendant) => descendant._id),
          cardIds: (await child.getCards()).map((card) => card._id).sort(),
        });
      }
      const parent = await rem.getParentRem();
      cards.push({
        remId: rem._id,
        question: await this.extractText(rem.text),
        ...(parent?._id ? { parentId: parent._id } : {}),
        cardIds: ownCards.map((card) => card._id).sort(),
        answerRemIds: answers.map((answer) => answer.remId),
        answers,
        nonCardChildrenRemIds,
      });
    }
    return cards;
  }

  async createTag(params: CreateTagParams): Promise<CreateTagResult> {
    this.assertWriteEnabled();
    const title = this.requireString(params.title, 'title');
    if (!title.trim()) throw new Error('title must not be empty');
    const parentId =
      params.parentId === undefined
        ? undefined
        : this.requireNonEmptyString(params.parentId, 'parentId');
    const kind = params.kind ?? 'concept';
    if (kind !== 'concept' && kind !== 'folder') throw new Error('kind must be concept or folder');
    const preparedTitle = await this.prepareMarkdownIdReferenceTokens(title);

    return await this.runJournaledWrite('additive', 'create_tag', params, async (remember) => {
      if (parentId) await remember([parentId]);
      const created = await this.createSingleRemWithPreparedMarkdown(
        preparedTitle,
        parentId,
        undefined,
        remember
      );
      this.assertWriteEnabled();
      if (kind === 'folder') await created.setIsFolder(true);
      else await created.setType(RemType.CONCEPT as unknown as SetRemType);

      const written = await this.plugin.rem.findOne(created._id);
      if (!written) throw new Error(`Created Tag disappeared: ${created._id}`);
      const verified =
        kind === 'folder' ? await written.isFolder() : written.type === RemType.CONCEPT;
      if (!verified)
        throw new Error(
          `Created Tag type verification failed: expected ${kind} for ${created._id}`
        );
      return { remIds: [created._id], titles: [title], kind };
    });
  }

  async listAliases(params: ListAliasesParams): Promise<ListAliasesResult> {
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) throw new CliFailure('not_found', 'rem_not_found', `Rem not found: ${remId}`);
    const [{ title }, aliases] = await Promise.all([
      this.getTitleAndDetail(rem),
      this.getAliases(rem),
    ]);
    return { remId, title, aliases: this.normalizeAliasList(aliases) };
  }

  async ensureAlias(params: EnsureAliasParams): Promise<EnsureAliasResult> {
    this.assertWriteEnabled();
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const [alias] = this.parseAliases([params.text], 'alias');
    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) throw new CliFailure('not_found', 'rem_not_found', `Rem not found: ${remId}`);

    const [{ title }, aliasesBefore] = await Promise.all([
      this.getTitleAndDetail(rem),
      this.getAliases(rem),
    ]);
    const normalizedBefore = this.normalizeAliasList(aliasesBefore);
    if (normalizedBefore.includes(alias)) {
      return {
        status: 'verified',
        remId,
        title,
        alias,
        changed: false,
        aliases: normalizedBefore,
      };
    }

    return await this.runJournaledWrite(
      'additive',
      'ensure_alias',
      params,
      async (remember) => {
        await remember([remId]);
        this.assertWriteEnabled();
        const writtenAlias = await rem.getOrCreateAliasWithText(this.textToRichText(alias));
        const writtenText = writtenAlias
          ? this.normalizeAliasText(await this.extractText(writtenAlias.text))
          : '';
        if (writtenText !== alias) throw new Error(`Failed to create alias: ${alias}`);

        const aliasesAfter = this.normalizeAliasList(await this.getAliases(rem));
        if (!aliasesAfter.includes(alias)) {
          throw new Error(`Alias readback did not contain the requested text: ${alias}`);
        }
        return {
          status: 'verified' as const,
          remId,
          title,
          alias,
          changed: true,
          aliases: aliasesAfter,
        };
      },
      undefined,
      {
        subtype: 'alias_ensure_unverified',
        message: 'Alias creation could not be verified; read the owning Rem before another write.',
        hint: 'Run rem alias list for the owning Rem ID before retrying.',
      }
    );
  }

  async createReference(params: CreateReferenceParams): Promise<CreateReferenceResult> {
    this.assertWriteEnabled();
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const targetRemId = this.requireNonEmptyString(params.targetRemId, 'targetRemId');
    const label = this.normalizeAliasText(this.requireNonEmptyString(params.label, 'label'));
    if (!label) throw new CliFailure('usage', 'empty_label', 'Reference label must not be empty');
    if (remId === targetRemId)
      throw new CliFailure('conflict', 'self_reference', 'A Rem cannot reference itself');

    const [rem, target] = await Promise.all([
      this.plugin.rem.findOne(remId),
      this.plugin.rem.findOne(targetRemId),
    ]);
    if (!rem) throw new CliFailure('not_found', 'rem_not_found', `Rem not found: ${remId}`);
    if (!target)
      throw new CliFailure('not_found', 'target_not_found', `Target Rem not found: ${targetRemId}`);

    const [targetCards, targetAliases, beforeTextHash, parent, children, isCardItem, ownCards] =
      await Promise.all([
        target.getCards(),
        this.getAliases(target),
        contentHash(rem.text),
        rem.getParentRem(),
        rem.getChildrenRem(),
        rem.isCardItem(),
        rem.getCards(),
      ]);
    if (beforeTextHash !== params.expectedTextHash)
      throw new CliFailure(
        'conflict',
        'text_hash_mismatch',
        `Text changed for ${remId}; inspect before retrying`
      );
    if (targetCards.length === 0)
      throw new CliFailure(
        'conflict',
        'target_not_card',
        `Target Rem does not generate a review card: ${targetRemId}`
      );
    if (!this.normalizeAliasList(targetAliases).includes(label))
      throw new CliFailure(
        'not_found',
        'alias_not_found',
        `Target does not expose the exact alias "${label}": ${targetRemId}`
      );

    const parentRemId = parent?._id ?? null;
    const childrenRemIds = children.map((child) => child._id);
    const cardOwner = isCardItem && parent ? parent : rem;
    const beforeCards = (cardOwner === rem ? ownCards : await cardOwner.getCards()).map((card) =>
      snapshotCardIdentity(card, cardOwner._id)
    );
    const ownBeforeCards = ownCards.map((card) => snapshotCardIdentity(card, remId));

    const containerAliasIds = this.aliasReferenceIds(rem.text, targetRemId);
    let aliasId: string | undefined;
    let aliasIdSource: CreateReferenceResult['aliasIdSource'] | undefined;

    if (params.aliasId) {
      aliasId = this.requireNonEmptyString(params.aliasId, 'aliasId');
      const rendered = await this.aliasReferenceLabel(targetRemId, aliasId);
      if (rendered !== label)
        throw new CliFailure(
          'conflict',
          'alias_reference_unverified',
          `Alias ID ${aliasId} renders "${rendered}", not "${label}"`
        );
      aliasIdSource = 'provided';
    } else {
      for (const candidate of containerAliasIds) {
        if ((await this.aliasReferenceLabel(targetRemId, candidate)) === label) {
          aliasId = candidate;
          aliasIdSource = 'container_reference';
          break;
        }
      }

      if (!aliasId) {
        if (!('remsReferencingThis' in target) || typeof target.remsReferencingThis !== 'function')
          throw new CliFailure(
            'unsupported',
            'alias_reference_lookup_unavailable',
            'The SDK cannot enumerate Rems that reference this target'
          );
        const references = await target.remsReferencingThis();
        const candidateIds = new Set<string>();
        for (const referencingRem of references.slice(0, MAX_ALIAS_REFERENCE_SCAN)) {
          for (const candidate of this.aliasReferenceIds(referencingRem.text, targetRemId))
            candidateIds.add(candidate);
          for (const candidate of this.aliasReferenceIds(referencingRem.backText, targetRemId))
            candidateIds.add(candidate);
        }
        for (const candidate of candidateIds) {
          if ((await this.aliasReferenceLabel(targetRemId, candidate)) === label) {
            aliasId = candidate;
            aliasIdSource = 'knowledge_base_reference';
            break;
          }
        }
        if (!aliasId && references.length > MAX_ALIAS_REFERENCE_SCAN)
          throw new CliFailure(
            'unsupported',
            'alias_reference_search_truncated',
            `No matching alias reference was found in the first ${MAX_ALIAS_REFERENCE_SCAN} references`,
            { hint: 'Retry with --alias-id from an exact native alias reference.' }
          );
      }
    }

    if (!aliasId || !aliasIdSource)
      throw new CliFailure(
        'unsupported',
        'alias_reference_id_unavailable',
        `No native alias reference exposes the alias ID for "${label}"`,
        {
          hint: 'Create one native alias reference in RemNote once, or retry with the exact --alias-id.',
        }
      );

    const referenceElement: AliasReferenceElement = {
      i: 'q',
      _id: targetRemId,
      aliasId,
      pin: false,
    };
    const existingAliasReference = containerAliasIds.includes(aliasId);
    const occurrenceCount = this.countTextOccurrences(rem.text, label);
    if (occurrenceCount === 0 && existingAliasReference) {
      return {
        status: 'verified',
        changed: false,
        remId,
        targetRemId,
        label,
        aliasId,
        aliasIdSource,
        beforeTextHash,
        textHash: beforeTextHash,
        parentRemId,
        childrenRemIds,
        isCardItem,
        cardIds: beforeCards.map((card) => card.id),
        rawCards: beforeCards,
        verification: {
          text: true,
          aliasReference: true,
          targetCard: true,
          parent: true,
          children: true,
          cardItem: true,
          cardIdentity: true,
          scheduling: true,
          availableHistory: true,
        },
      };
    }
    if (occurrenceCount === 0)
      throw new CliFailure(
        'not_found',
        'label_not_found',
        `The containing Rem has no literal text "${label}" to replace`
      );
    if (occurrenceCount !== 1)
      throw new CliFailure(
        'conflict',
        'label_not_unique',
        `Expected one literal "${label}" in ${remId}, found ${occurrenceCount}`
      );

    const desired = await this.plugin.richText.replaceAllRichText(
      rem.text ?? [],
      [label],
      [referenceElement as unknown as RichTextInterface[number]]
    );
    const desiredHash = await contentHash(desired);

    return await this.runJournaledWrite(
      'additive',
      'create_reference',
      params,
      async (remember) => {
        await remember([remId]);
        this.assertWriteEnabled();
        try {
          await rem.setText(desired);
          const after = await this.plugin.rem.findOne(remId);
          if (!after) throw new Error('Containing Rem disappeared after write');
          const [textHash, afterParent, afterChildren, afterCardItem, afterOwnCards] =
            await Promise.all([
              contentHash(after.text),
              after.getParentRem(),
              after.getChildrenRem(),
              after.isCardItem(),
              after.getCards(),
            ]);
          const afterOwner =
            cardOwner === rem ? after : await this.plugin.rem.findOne(cardOwner._id);
          if (!afterOwner) throw new Error('Card owner disappeared after write');
          const rawCards = (cardOwner === rem ? afterOwnCards : await afterOwner.getCards()).map(
            (card) => snapshotCardIdentity(card, afterOwner._id)
          );
          const aliasIds = this.aliasReferenceIds(after.text, targetRemId);
          if (
            textHash !== desiredHash ||
            !aliasIds.includes(aliasId!) ||
            (afterParent?._id ?? null) !== parentRemId ||
            (await contentHash(afterChildren.map((child) => child._id))) !==
              (await contentHash(childrenRemIds)) ||
            afterCardItem !== isCardItem ||
            (await contentHash(rawCards)) !== (await contentHash(beforeCards)) ||
            (await contentHash(afterOwnCards.map((card) => snapshotCardIdentity(card, remId)))) !==
              (await contentHash(ownBeforeCards))
          )
            throw new Error(
              'Text, alias reference, parent, children, card identity or scheduling changed'
            );
          return {
            status: 'verified' as const,
            changed: true,
            remId,
            targetRemId,
            label,
            aliasId: aliasId!,
            aliasIdSource: aliasIdSource!,
            beforeTextHash,
            textHash,
            parentRemId,
            childrenRemIds,
            isCardItem,
            cardIds: rawCards.map((card) => card.id),
            rawCards,
            verification: {
              text: true as const,
              aliasReference: true as const,
              targetCard: true as const,
              parent: true as const,
              children: true as const,
              cardItem: true as const,
              cardIdentity: true as const,
              scheduling: true as const,
              availableHistory: true as const,
            },
          };
        } catch (cause) {
          throw new CliFailure(
            'unknown_outcome',
            'reference_create_unverified',
            `Reference write attempted for ${remId}; readback did not verify`,
            {
              retryable: false,
              details: {
                remId,
                targetRemId,
                label,
                aliasId,
                beforeTextHash,
                expectedTextHash: desiredHash,
              },
              cause,
            }
          );
        }
      }
    );
  }

  private async requireTagRem(
    remId: string
  ): Promise<{ rem: PluginRem; kind: TagKind; title: string }> {
    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) throw new Error(`Tag not found: ${remId}`);
    const remType = await this.classifyRem(rem);
    if (remType !== 'concept' && remType !== 'folder')
      throw new CliFailure('conflict', 'not_a_tag', `Rem ${remId} is ${remType}, not a Tag`);
    const { title } = await this.getTitleAndDetail(rem);
    return { rem, kind: remType, title };
  }

  async updateTag(params: UpdateTagParams): Promise<{
    status: 'verified';
    remId: string;
    remIds: string[];
    titles: string[];
    kind: TagKind;
    parentId: string | null;
    childrenRemIds: string[];
  }> {
    this.assertWriteEnabled();
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const target = await this.requireTagRem(remId);
    if (target.rem._id !== remId) throw new Error('SDK returned a different Tag');
    if (params.expectedTitle !== undefined && target.title !== params.expectedTitle)
      throw new CliFailure(
        'conflict',
        'title_mismatch',
        'Current Tag title does not match expectedTitle'
      );
    const [parentBefore, childrenBefore] = await Promise.all([
      target.rem.getParentRem(),
      target.rem.getChildrenRem(),
    ]);
    const childrenRemIds = childrenBefore.map((child) => child._id);
    const desiredText =
      params.title === undefined
        ? undefined
        : await this.parseMarkdownWithIdReferenceTokens(
            this.requireNonEmptyString(params.title, 'title')
          );
    const expectedTextHash = await contentHash(desiredText ?? target.rem.text);
    let parentId = parentBefore?._id ?? null;
    let newParent: PluginRem | undefined;
    if (params.parentId !== undefined) {
      newParent = await this.plugin.rem.findOne(
        this.requireNonEmptyString(params.parentId, 'parentId')
      );
      if (!newParent) throw new Error('Parent note not found: ' + params.parentId);
      await this.assertNotMovingUnderDescendant(target.rem, newParent);
      parentId = newParent._id;
    }
    const kind = params.kind ?? target.kind;
    try {
      if (desiredText !== undefined) await target.rem.setText(desiredText);
      else if (newParent) await target.rem.setParent(newParent);
      else if (kind === 'folder') await target.rem.setIsFolder(true);
      else {
        await target.rem.setIsFolder(false);
        await target.rem.setType(RemType.CONCEPT as unknown as SetRemType);
      }
      const written = await this.plugin.rem.findOne(remId);
      if (!written || written._id !== remId)
        throw new Error('Updated Tag disappeared or changed identity');
      const [writtenKind, parentAfter, childrenAfter, textHash] = await Promise.all([
        this.classifyRem(written),
        written.getParentRem(),
        written.getChildrenRem(),
        contentHash(written.text),
      ]);
      if (textHash !== expectedTextHash) throw new Error('Tag title verification failed');
      if (writtenKind !== kind) throw new Error('Tag kind verification failed');
      if ((parentAfter?._id ?? null) !== parentId)
        throw new Error('Tag parent verification failed');
      if (
        JSON.stringify(childrenAfter.map((child) => child._id)) !== JSON.stringify(childrenRemIds)
      )
        throw new Error('Tag children changed during update');
      return {
        status: 'verified',
        remId,
        remIds: [remId],
        titles: [await this.extractText(written.text)],
        kind,
        parentId,
        childrenRemIds,
      };
    } catch (cause) {
      throw new CliFailure(
        'unknown_outcome',
        'tag_update_unverified',
        'Tag update could not be verified; inspect the exact ID before another write.',
        { retryable: false, details: { remId, parentId, kind, childrenRemIds }, cause }
      );
    }
  }

  async deleteTag(params: DeleteTagParams): Promise<DeleteRemResult> {
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const target = await this.requireTagRem(remId);
    if (params.expectedTitle !== undefined && target.title !== params.expectedTitle)
      throw new CliFailure(
        'conflict',
        'title_mismatch',
        'Current Tag title does not match expectedTitle'
      );
    return await this.deleteRem(params);
  }

  async createNote(
    params: CreateNoteParams,
    beforeMutation?: () => void,
    preserveCardContent = false
  ): Promise<CreateNoteResult> {
    this.assertWriteEnabled(beforeMutation);

    const title =
      params.title === undefined || params.title === null
        ? undefined
        : this.requireString(params.title, 'title');
    const content =
      params.content === undefined || params.content === null
        ? undefined
        : this.requireString(params.content, 'content');
    const parentId =
      params.parentId === undefined || params.parentId === null
        ? this.settings.defaultParentId
        : this.requireString(params.parentId, 'parentId');
    const asDocument =
      params.asDocument === undefined || params.asDocument === null
        ? false
        : this.requireBoolean(params.asDocument, 'asDocument');
    const aliases = this.parseAliases(params.aliases, 'aliases');

    const tagRemIds = [...this.parseTagRemIds(params.tagRemIds)];
    if (this.settings.autoTagEnabled && this.settings.autoTagRemId) {
      if (!tagRemIds.includes(this.settings.autoTagRemId)) {
        tagRemIds.push(this.settings.autoTagRemId);
      }
    }

    const remIds: string[] = [];
    const titles: string[] = [];
    const hasContent = content !== undefined;

    if (asDocument && !title) {
      throw new Error('asDocument requires title so the document root is unambiguous');
    }
    if (aliases.length > 0 && !title) {
      throw new Error('aliases requires title so the alias target is unambiguous');
    }
    await this.validateTagRemIds(tagRemIds);

    const preparedTitle = title ? await this.prepareMarkdownIdReferenceTokens(title) : undefined;

    // Scenario 1: title provided
    if (title) {
      let preparedContent: PreparedMarkdown | undefined;
      let separatorTokens: string[] = [];
      let literalTokens: CardLiteralToken[] = [];
      let headingTokens: CardHeadingToken[] = [];
      if (hasContent) {
        const normalizedContent = this.normalizeContent(content);
        if (normalizedContent) {
          const prepared = preserveCardContent
            ? this.prepareCardContent(normalizedContent)
            : {
                content: normalizedContent,
                separatorTokens: [],
                literalTokens: [],
                headingTokens: [],
              };
          separatorTokens = prepared.separatorTokens;
          literalTokens = prepared.literalTokens;
          headingTokens = prepared.headingTokens;
          preparedContent = await this.prepareMarkdownIdReferenceTokens(prepared.content);
        }
      }

      return await this.runJournaledWrite(
        'additive',
        'create_note',
        params,
        async (remember) => {
          if (parentId) await remember([parentId]);
          const titleRem = await this.createSingleRemWithPreparedMarkdown(
            preparedTitle!,
            parentId,
            beforeMutation,
            remember
          );

          if (asDocument) {
            await this.setRemDocumentStatus(titleRem, true, beforeMutation);
          }

          await this.addTagRemIdsToRem(titleRem, tagRemIds, beforeMutation);
          const primaryTitle = await this.extractText(titleRem.text);
          await this.addAliasesToRem(titleRem, aliases, primaryTitle, beforeMutation);

          remIds.push(titleRem._id);
          titles.push(title);

          if (hasContent) {
            if (preparedContent) {
              const createdRems = await this.createRemsFromPreparedMarkdown(
                preparedContent,
                titleRem._id,
                undefined,
                undefined,
                beforeMutation,
                remember
              );
              if (separatorTokens.length && !createdRems.length)
                throw new Error('No Rems created for card separators');
              if (createdRems.length > 0) {
                await this.restoreCardSeparators(createdRems, separatorTokens, beforeMutation);
                await this.restoreCardLiteralTokens(createdRems, literalTokens, beforeMutation);
                await this.restoreCardHeadingTokens(createdRems, headingTokens, beforeMutation);
                const results = await this.extractRemResults(createdRems);
                remIds.push(...results.remIds);
                titles.push(...results.titles);
              }
            }
          }

          await this.collapseCreatedNonLeafRems([titleRem], beforeMutation);

          return { remIds, titles };
        },
        beforeMutation,
        preserveCardContent
      );
    } else if (hasContent) {
      // Scenario 2: content only
      // Normalize content to collapse consecutive blank lines
      const normalizedContent = this.normalizeContent(content);
      if (!normalizedContent) {
        throw new Error('Content is empty');
      }

      const prepared = preserveCardContent
        ? this.prepareCardContent(normalizedContent)
        : {
            content: normalizedContent,
            separatorTokens: [],
            literalTokens: [],
            headingTokens: [],
          };
      const preparedContent = await this.prepareMarkdownIdReferenceTokens(prepared.content);
      return await this.runJournaledWrite(
        'additive',
        'create_note',
        params,
        async (remember) => {
          if (parentId) await remember([parentId]);
          const createdRems = await this.createRemsFromPreparedMarkdown(
            preparedContent,
            parentId,
            undefined,
            undefined,
            beforeMutation,
            remember
          );

          if (!createdRems || createdRems.length === 0) {
            throw new Error('No Rems created from markdown content');
          }

          await this.restoreCardSeparators(createdRems, prepared.separatorTokens, beforeMutation);
          await this.restoreCardLiteralTokens(createdRems, prepared.literalTokens, beforeMutation);
          await this.restoreCardHeadingTokens(createdRems, prepared.headingTokens, beforeMutation);
          await this.addTagRemIdsToTopLevelRems(createdRems, parentId, tagRemIds, beforeMutation);

          const results = await this.extractRemResults(createdRems);
          remIds.push(...results.remIds);
          titles.push(...results.titles);

          return { remIds, titles };
        },
        beforeMutation,
        preserveCardContent
      );
    } else {
      throw new Error('create_note requires either title or content');
    }
  }

  /**
   * Append content to today's journal/daily document
   */
  async appendJournal(
    params: AppendJournalParams
  ): Promise<{ remIds: string[]; titles: string[] }> {
    if (!this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }

    const content = this.requireString(params.content, 'content');
    const tagRemIds = this.parseTagRemIds(params.tagRemIds);

    const today = new Date();
    // Build the content with optional timestamp
    const useTimestamp = params.timestamp ?? this.settings.journalTimestamp;
    const prefix = this.settings.journalPrefix;

    let prefixToCreate = '';
    if (prefix) {
      prefixToCreate += `${prefix} `;
    }
    if (useTimestamp) {
      prefixToCreate += `[${today.toLocaleTimeString()}] `;
    }

    // Normalize and create the tree
    let normalizedContent = this.normalizeContent(content);
    if (!normalizedContent) {
      throw new Error('Journal content is empty');
    }
    await this.validateTagRemIds(tagRemIds);

    const shouldCreateJournalRoot =
      prefixToCreate !== '' && normalizedContent.split('\n').length > 2;
    if (prefixToCreate !== '' && !shouldCreateJournalRoot) {
      // If content is only one line, add prefix to the content and add to daily doc directly
      normalizedContent = prefixToCreate + content;
    }

    const preparedContent = await this.prepareMarkdownIdReferenceTokens(normalizedContent);

    const remIds: string[] = [];
    const titles: string[] = [];
    let journalRootRem: PluginRem | undefined;

    return await this.runJournaledWrite('additive', 'append_journal', params, async (remember) => {
      this.assertWriteEnabled();
      const dailyDoc = await this.plugin.date.getDailyDoc(today);
      if (!dailyDoc) throw new Error('Failed to access daily document');
      await remember([dailyDoc._id]);
      let parentRemId = dailyDoc._id;
      // If content is > 2 lines of markdown, add all content under a rem with prefix
      if (shouldCreateJournalRoot) {
        this.assertWriteEnabled();
        const titleRem = await this.plugin.rem.createRem();
        if (titleRem) {
          await remember([titleRem._id]);
          this.assertWriteEnabled();
          await titleRem.setText(this.textToRichText(prefixToCreate));
          this.assertWriteEnabled();
          await titleRem.setParent(dailyDoc);
          journalRootRem = titleRem;

          remIds.push(titleRem._id);
          titles.push(prefixToCreate);
          parentRemId = titleRem._id;
        }
      }

      // Create the tree under daily document or the prefix Rem
      const createdRems = await this.createRemsFromPreparedMarkdown(
        preparedContent,
        parentRemId,
        undefined,
        undefined,
        undefined,
        remember
      );
      if (tagRemIds.length) {
        if (journalRootRem) {
          await this.addTagRemIdsToRem(journalRootRem, tagRemIds);
        } else {
          await this.addTagRemIdsToTopLevelRems(createdRems, dailyDoc._id, tagRemIds);
        }
      }
      if (journalRootRem) {
        await this.collapseCreatedNonLeafRems([journalRootRem]);
      }
      const results = await this.extractRemResults(createdRems);
      remIds.push(...results.remIds);
      titles.push(...results.titles);

      return { remIds, titles };
    });
  }

  /**
   * Search the knowledge base.
   *
   * Results are sorted by remType priority (document/concept > dailyDocument > portal >
   * descriptor > text) with intra-group ordering preserved from RemNote's search API as a proxy
   * for relevance (no score is available from the SDK).
   *
   * Cursor paging uses a short-lived snapshot of up to 1000 ordered Rem IDs. Page rendering is
   * intentionally deferred so content options only apply to the page being returned.
   *
   * The RemNote SDK search API may enforce an opaque hard limit on result count beyond the
   * requested value — this is not controllable from the plugin side.
   */
  async search(params: SearchParams): Promise<SearchResult> {
    const limit = this.getSearchLimit(params.limit);
    const options = this.getSearchContentOptions(params);
    const cardsOnly = params.cardsOnly === true;
    const tagNameCache: TagNameCache = new Map();
    const { snapshot, offset } = params.cursor
      ? this.getSearchSnapshotFromCursor(params.query, params.cursor, params.parentRemId, cardsOnly)
      : {
          snapshot: await this.createSearchSnapshot(params.query, params.parentRemId, cardsOnly),
          offset: 0,
        };

    return this.renderSearchPage(snapshot, offset, limit, options, tagNameCache);
  }

  /**
   * Search by exact tag Rem ID.
   *
   * Default context mode preserves navigation-friendly ancestor targets and exposes the
   * direct tagged Rems that produced each context result. Tagged mode returns those direct
   * tagged Rems as top-level results with lightweight context metadata.
   */
  async searchByTag(params: SearchByTagParams): Promise<SearchResult> {
    const tagRemId = this.requireString(params.tagRemId, 'tagRemId');
    const tagRem = await this.plugin.rem.findOne(tagRemId);
    if (!tagRem) {
      return { results: [], hasMore: false, truncated: false };
    }

    const options = this.getSearchContentOptions(params);
    const resultMode = this.parseSearchByTagResultMode(params.resultMode);
    const limit = this.getSearchLimit(params.limit);
    const tagNameCache: TagNameCache = new Map();
    const { snapshot, offset } = params.cursor
      ? this.getSearchByTagSnapshotFromCursor(tagRemId, resultMode, params.cursor)
      : { snapshot: await this.createSearchByTagSnapshot(tagRem, tagRemId, resultMode), offset: 0 };

    return this.renderSearchByTagPage(snapshot, offset, limit, options, tagNameCache);
  }

  /**
   * Read a note by its ID.
   *
   * Returns metadata (title, headline, aliases, remType, cardDirection) and optionally
   * rendered markdown content of the child subtree.
   */
  async readNote(params: ReadNoteParams): Promise<{
    remId: string;
    title: string;
    headline: string;
    inlineRefs?: InlineReference[];
    parentRemId?: string;
    parentTitle?: string;
    ancestors?: AncestorInfo[];
    ancestorsTruncated?: boolean;
    aliases?: string[];
    tags?: TagInfo[];
    remType: RemClassification;
    cardDirection?: CardDirection;
    content?: string;
    contentStructured?: StructuredContentNode[];
    contentProperties?: ContentProperties;
    media?: RemMediaMetadata[];
  }> {
    const depth = params.depth ?? DEFAULT_DEPTH;
    const contentMode = this.parseContentMode(
      params.contentMode,
      'contentMode for read_note',
      'markdown'
    );
    const childLimit = params.childLimit ?? DEFAULT_CHILD_LIMIT;
    const maxContentLength = params.maxContentLength ?? DEFAULT_READ_MAX_CONTENT_LENGTH;
    const ancestorDepth = this.getAncestorDepth(params.ancestorDepth);
    const view = this.parseResultView(params.view);

    const rem = await this.plugin.rem.findOne(params.remId);

    if (!rem) {
      throw new Error(`Note not found: ${params.remId}`);
    }

    const tagNameCache: TagNameCache = new Map();
    const [
      { title, detail, inlineRefs },
      remType,
      cardDirection,
      aliases,
      tags,
      parentContext,
      ancestorContext,
    ] = await Promise.all([
      this.getTitleAndDetail(rem),
      this.classifyRem(rem),
      view !== 'compact' && rem.backText
        ? rem.getPracticeDirection().then((direction) => this.mapCardDirection(direction))
        : Promise.resolve(undefined),
      view !== 'compact' ? this.getAliases(rem) : Promise.resolve([]),
      view !== 'compact' ? this.getTags(rem, tagNameCache) : Promise.resolve([]),
      this.getParentContext(rem),
      this.getAncestors(rem, ancestorDepth),
    ]);

    const headline = this.formatHeadline(title, detail, remType);
    const media = params.includeMediaMetadata
      ? this.extractRootMedia(rem).map((record) => record.metadata)
      : undefined;

    let content: string | undefined;
    let contentStructured: StructuredContentNode[] | undefined;
    let contentProperties: ContentProperties | undefined;

    if (contentMode === 'markdown') {
      const renderResult = await this.renderContentMarkdown(
        rem,
        depth,
        childLimit,
        maxContentLength
      );
      // Always include content for markdown mode (even if empty string)
      content = renderResult.content;
      if (view !== 'compact') {
        contentProperties = await this.buildContentProperties(rem, renderResult, depth);
      }
    } else if (contentMode === 'structured') {
      const structuredChildren = await this.renderContentStructured(
        rem,
        depth,
        childLimit,
        tagNameCache,
        view
      );
      if (structuredChildren.length > 0) {
        contentStructured = structuredChildren;
      }
    }

    return {
      remId: rem._id,
      title,
      headline,
      ...(view !== 'compact' && inlineRefs.length > 0 ? { inlineRefs } : {}),
      ...parentContext,
      ...ancestorContext,
      ...(view !== 'compact' && aliases.length > 0 ? { aliases } : {}),
      ...(view !== 'compact' && tags.length > 0 ? { tags } : {}),
      remType,
      ...(view !== 'compact' && cardDirection ? { cardDirection } : {}),
      ...(content !== undefined ? { content } : {}),
      ...(contentStructured ? { contentStructured } : {}),
      ...(contentProperties ? { contentProperties } : {}),
      ...(media ? { media } : {}),
    };
  }

  async readNotes(params: Omit<ReadNoteParams, 'remId'> & { remIds: string[] }): Promise<{
    results: Record<string, Awaited<ReturnType<RemAdapter['readNote']>> | { error: string }>;
  }> {
    const results: Record<string, Awaited<ReturnType<RemAdapter['readNote']>> | { error: string }> =
      Object.create(null);
    for (const remId of params.remIds) {
      try {
        results[remId] = await this.readNote({ ...params, remId });
      } catch (error) {
        results[remId] = { error: error instanceof Error ? error.message : String(error) };
      }
    }
    return { results };
  }

  async getMediaLocator(params: GetMediaLocatorParams): Promise<MediaLocatorResult> {
    const remId = this.requireString(params.remId, 'remId');
    const mediaId = this.requireString(params.mediaId, 'mediaId');
    if (params.field !== 'text' && params.field !== 'backText') {
      throw new Error('field must be either text or backText');
    }

    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) {
      throw new Error(`Note not found: ${remId}`);
    }

    const match = this.extractMediaFromField(remId, params.field, rem[params.field]).find(
      (record) => record.metadata.mediaId === mediaId
    );
    if (!match?.locator) {
      throw new Error(`Stale or missing media ID: ${mediaId}`);
    }

    return {
      ...match.metadata,
      remId,
      source: 'remnote_managed_local',
      localToken: this.getLocalToken(match.locator),
    };
  }

  async listChildren(params: ListChildrenParams): Promise<ListChildrenResult> {
    const parentRemId = this.requireString(params.parentRemId, 'parentRemId');
    const parent = await this.plugin.rem.findOne(parentRemId);

    if (!parent) {
      throw new Error(`Parent note not found: ${parentRemId}`);
    }

    const limit = this.getSearchLimit(params.limit);
    const offset = this.parseListChildrenCursor(parentRemId, params.cursor);
    const view = this.parseResultView(params.view ?? 'compact');
    const ancestorDepth = this.getAncestorDepth(params.ancestorDepth);
    const children = await parent.getChildrenRem();
    const pageChildren = children.slice(offset, offset + limit);
    const tagNameCache: TagNameCache = new Map();
    const options: SearchContentOptions = {
      contentMode: 'none',
      depth: 0,
      childLimit: 1,
      maxContentLength: DEFAULT_SEARCH_MAX_CONTENT_LENGTH,
      ancestorDepth,
      view,
      includeReviewStats: false,
    };
    const results: SearchResultItem[] = [];

    for (let i = 0; i < pageChildren.length; i++) {
      results.push(
        await this.buildSearchResultItem(pageChildren[i], offset + i, options, tagNameCache)
      );
    }

    const nextOffset = offset + limit;
    const nextCursor = this.createListChildrenCursor(parentRemId, nextOffset, children.length);

    return {
      children: results,
      hasMore: nextCursor !== undefined,
      nextCursor,
      totalChildren: children.length,
    };
  }

  async listChildrenMany(
    params: Omit<ListChildrenParams, 'parentRemId' | 'cursor'> & { parentRemIds: string[] }
  ): Promise<{
    results: Record<string, ListChildrenResult | { error: string }>;
  }> {
    const results: Record<string, ListChildrenResult | { error: string }> = Object.create(null);
    for (const parentRemId of params.parentRemIds) {
      try {
        results[parentRemId] = await this.listChildren({ ...params, parentRemId });
      } catch (error) {
        results[parentRemId] = { error: error instanceof Error ? error.message : String(error) };
      }
    }
    return { results };
  }

  async deleteRem(params: DeleteRemParams): Promise<DeleteRemResult> {
    const remId = this.requireString(params.remId, 'remId');
    const dryRun = params.dryRun !== false;
    const expectedTitle =
      params.expectedTitle === undefined
        ? undefined
        : this.requireString(params.expectedTitle, 'expectedTitle');

    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) throw new Error(`Note not found: ${remId}`);
    const { title } = await this.getTitleAndDetail(rem);
    if (expectedTitle !== undefined && title !== expectedTitle) {
      throw new Error(
        `Current title does not match expectedTitle: expected ${expectedTitle}, got ${title}`
      );
    }

    if (dryRun) {
      return {
        remId,
        title,
        dryRun: true,
        changed: false,
        verified: false,
        scope: 'rem-and-descendants',
      };
    }

    if (!this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }
    if (!this.settings.acceptReplaceOperation) {
      throw new Error('Destructive operation requires --allow-destructive');
    }

    const deleteOrder: PluginRem[] = [];
    const seenIds = new Set<string>();
    const collectDeleteOrder = async (current: PluginRem): Promise<void> => {
      if (seenIds.has(current._id)) return;
      seenIds.add(current._id);
      for (const child of await current.getChildrenRem()) await collectDeleteOrder(child);
      deleteOrder.push(current);
    };
    await collectDeleteOrder(rem);

    return await this.runJournaledWrite('destructive', 'delete_rem', params, async (remember) => {
      await remember(deleteOrder.map((target) => target._id));
      const deletedIds: string[] = [];
      for (const target of deleteOrder) {
        await target.remove();
        if (await this.plugin.rem.findOne(target._id)) {
          if (deletedIds.length === 0) {
            throw new CliFailure(
              'unknown_outcome',
              'delete_confirmation_pending_or_not_applied',
              `Delete did not remove ${target._id}; RemNote may be waiting for native confirmation.`,
              {
                hint: 'Finish or cancel the RemNote confirmation, then inspect the exact Rem ID. Do not rerun the delete command.',
                retryable: false,
                details: {
                  remId: target._id,
                  subtreeSize: deleteOrder.length,
                  deletedCount: 0,
                },
              }
            );
          }
          throw new CliFailure(
            'unknown_outcome',
            'delete_partial',
            `Delete removed ${deletedIds.length} descendants but ${target._id} remains.`,
            {
              hint: 'Inspect the exact Rem and descendants before another write.',
              retryable: false,
              details: {
                remId: target._id,
                subtreeSize: deleteOrder.length,
                deletedCount: deletedIds.length,
              },
            }
          );
        }
        deletedIds.push(target._id);
      }
      return {
        remId,
        title,
        dryRun: false,
        changed: true,
        verified: true,
        scope: 'rem-and-descendants' as const,
      };
    });
  }

  async moveNote(params: MoveNoteParams): Promise<MoveNoteResult> {
    if (!this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }

    const remId = this.requireString(params.remId, 'remId');
    const newParentRemId = this.requireString(params.newParentRemId, 'newParentRemId');
    const position = this.requireInsertPosition(params.position ?? 'last');
    const siblingRemId =
      params.siblingRemId === undefined || params.siblingRemId === null
        ? undefined
        : this.requireString(params.siblingRemId, 'siblingRemId');
    const dryRun = params.dryRun !== false;
    const ancestorDepth = this.getAncestorDepth(params.ancestorDepth);

    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) {
      throw new Error(`Note not found: ${remId}`);
    }

    const newParent = await this.plugin.rem.findOne(newParentRemId);
    if (!newParent) {
      throw new Error(`New parent note not found: ${newParentRemId}`);
    }

    await this.assertNotMovingUnderDescendant(rem, newParent);

    const oldParent = await this.getParentRem(rem);
    if (
      params.expectedOldParentRemId !== undefined &&
      oldParent?._id !== params.expectedOldParentRemId
    ) {
      throw new Error(
        `Current parent does not match expectedOldParentRemId: expected ${params.expectedOldParentRemId}, got ${
          oldParent?._id ?? 'top-level'
        }`
      );
    }

    const positionAmongstSiblings = await this.getMovePosition(
      newParent,
      remId,
      position,
      siblingRemId
    );
    const [{ title }, oldParentContext, newParentContext, ancestorsBefore] = await Promise.all([
      this.getTitleAndDetail(rem),
      oldParent ? this.getParentContext(rem) : Promise.resolve<ParentContext>({}),
      this.getTitleAndDetail(newParent),
      this.getAncestors(rem, ancestorDepth),
    ]);

    if (!dryRun) {
      if ('setParent' in rem && typeof rem.setParent === 'function') {
        await rem.setParent(newParent, positionAmongstSiblings);
      } else {
        throw new Error('RemNote SDK does not expose safe move support for this note');
      }
    }

    const ancestorsAfter = dryRun
      ? await this.getAncestors(newParent, ancestorDepth)
      : await this.getAncestors(rem, ancestorDepth);
    const dryRunAncestorsAfter: AncestorContext =
      dryRun && ancestorDepth > 0
        ? {
            ancestors: [
              {
                remId: newParent._id,
                title: newParentContext.title,
                remType: await this.classifyRem(newParent),
              },
              ...(ancestorsAfter.ancestors ?? []),
            ].slice(0, ancestorDepth),
            ancestorsTruncated:
              (ancestorsAfter.ancestorsTruncated ?? false) ||
              (ancestorsAfter.ancestors?.length ?? 0) >= ancestorDepth,
          }
        : ancestorsAfter;

    return {
      remId,
      title,
      dryRun,
      ...(oldParentContext.parentRemId ? { oldParentRemId: oldParentContext.parentRemId } : {}),
      ...(oldParentContext.parentTitle ? { oldParentTitle: oldParentContext.parentTitle } : {}),
      newParentRemId,
      newParentTitle: newParentContext.title,
      position,
      ...(siblingRemId ? { siblingRemId } : {}),
      ...(ancestorsBefore.ancestors ? { ancestorsBefore: ancestorsBefore.ancestors } : {}),
      ...(ancestorsBefore.ancestorsTruncated ? { ancestorsBeforeTruncated: true } : {}),
      ...(dryRunAncestorsAfter.ancestors ? { ancestorsAfter: dryRunAncestorsAfter.ancestors } : {}),
      ...(dryRunAncestorsAfter.ancestorsTruncated ? { ancestorsAfterTruncated: true } : {}),
    };
  }

  /**
   * Update an existing note
   */
  async updateNote(params: UpdateNoteParams): Promise<TextUpdateReceipt> {
    return this.updateOwnText(params.remId, params.content, params.expectedTextHash);
  }

  async updateAnswer(params: UpdateAnswerParams): Promise<TextUpdateReceipt> {
    return this.updateOwnText(params.remId, params.content, params.expectedTextHash, params.cardId);
  }

  private async partitionCardChildren(children: PluginRem[]): Promise<{
    protectedIds: Set<string>;
    protectedList: string[];
    managedRems: PluginRem[];
    leadingProtectedCount: number;
  }> {
    const protectedIds = new Set<string>();
    const protectedList: string[] = [];
    const managedRems: PluginRem[] = [];
    let afterCallout = false;
    let leadingProtectedCount = 0;
    let sawManaged = false;

    for (const child of children) {
      const [isCallout, isSearchPortal, isCardItem] = await Promise.all([
        child.hasPowerup(BuiltInPowerupCodes.Callout),
        child.hasPowerup(BuiltInPowerupCodes.SearchPortal),
        child.isCardItem(),
      ]);
      const isPortal = child.type === RemType.PORTAL || isSearchPortal;
      if (isCallout || isPortal || !isCardItem) {
        protectedIds.add(child._id);
        protectedList.push(child._id);
        afterCallout = isCallout;
        if (!sawManaged) leadingProtectedCount += 1;
        continue;
      }
      const visible = (await this.extractText(child.text)).trim();
      if (afterCallout && visible === '') {
        protectedIds.add(child._id);
        protectedList.push(child._id);
        afterCallout = false;
        if (!sawManaged) leadingProtectedCount += 1;
        continue;
      }
      afterCallout = false;
      sawManaged = true;
      managedRems.push(child);
    }

    return { protectedIds, protectedList, managedRems, leadingProtectedCount };
  }

  private async extractSourceUrl(sources: PluginRem[]): Promise<string | undefined> {
    for (const source of sources) {
      if (Array.isArray(source.text)) {
        for (const el of source.text) {
          if (el && typeof el === 'object') {
            const rec = el as Record<string, unknown>;
            const candidate =
              typeof rec.iUrl === 'string'
                ? rec.iUrl
                : typeof rec.url === 'string'
                  ? rec.url
                  : undefined;
            if (candidate && /^https?:\/\//i.test(candidate.trim())) {
              return candidate.trim();
            }
          }
        }
      }
      try {
        if (
          typeof source.hasPowerup === 'function' &&
          (await source.hasPowerup(BuiltInPowerupCodes.Link)) &&
          typeof source.getPowerupProperty === 'function'
        ) {
          const urlProp = await source.getPowerupProperty(BuiltInPowerupCodes.Link, 'URL');
          if (typeof urlProp === 'string' && /^https?:\/\//i.test(urlProp.trim())) {
            return urlProp.trim();
          }
        }
      } catch {
        // Best-effort source URL lookup.
      }
      const text = (await this.extractText(source.text)).trim();
      if (/^https?:\/\/\S+$/i.test(text)) {
        return text;
      }
    }
    return undefined;
  }

  private async renderRichTextForCardMarkdown(
    richText: RichTextInterface | undefined,
    visitedIds?: Set<string>
  ): Promise<string> {
    if (!Array.isArray(richText) || richText.length === 0) return '';
    const visited = visitedIds ?? new Set<string>();
    const parts: string[] = [];

    for (const element of richText) {
      if (typeof element === 'string') {
        parts.push(element);
        continue;
      }
      if (!element || typeof element !== 'object') continue;
      const el = element as Record<string, unknown>;
      const marker = el.i as string | undefined;

      if (marker === 'q') {
        const refId = typeof el._id === 'string' ? el._id : undefined;
        if (!refId) {
          parts.push('[deleted reference]');
          continue;
        }
        let label = '';
        if (typeof el.aliasId === 'string' && el.aliasId) {
          try {
            label = await this.aliasReferenceLabel(refId, el.aliasId);
          } catch {
            label = '';
          }
        }
        if (!label && !visited.has(refId)) {
          visited.add(refId);
          try {
            const refRem = await this.plugin.rem.findOne(refId);
            if (refRem) {
              label = (await this.extractText(refRem.text, visited)).trim();
            } else if (Array.isArray(el.textOfDeletedRem)) {
              label = (
                await this.extractText(el.textOfDeletedRem as RichTextInterface, visited)
              ).trim();
            }
          } finally {
            visited.delete(refId);
          }
        }
        parts.push(`[${label || refId}](remnote://rem/${refId})`);
        continue;
      }

      if (marker === 'i') {
        const url = typeof el.url === 'string' ? el.url : '';
        const alt = typeof el.title === 'string' ? el.title : '';
        parts.push(url ? `![${alt}](${url})` : alt || '[image]');
        continue;
      }

      if (marker === 'm' || marker === undefined) {
        let text = typeof el.text === 'string' ? el.text : '';
        if (!text) continue;
        if (el.code === true) text = `\`${text}\``;
        if (el.b === true) text = `**${text}**`;
        if (el.l === true) text = `*${text}*`;
        const url =
          typeof el.url === 'string' && el.url
            ? el.url
            : typeof el.iUrl === 'string' && el.iUrl
              ? el.iUrl
              : undefined;
        if (url) text = `[${text}](${url})`;
        parts.push(text);
        continue;
      }

      if (marker === 'g') {
        const gId = typeof el._id === 'string' ? el._id : undefined;
        if (gId && !visited.has(gId)) {
          visited.add(gId);
          try {
            const gRem = await this.plugin.rem.findOne(gId);
            if (gRem) parts.push(await this.extractText(gRem.text, visited));
          } finally {
            visited.delete(gId);
          }
        }
        continue;
      }

      if (marker === 'x' || marker === 'n') {
        if (typeof el.text === 'string') parts.push(el.text);
        continue;
      }

      if (marker === 's' || marker === 'p') continue;
      if (typeof el.text === 'string') parts.push(el.text);
    }

    return parts.join('');
  }

  private async richTextToCardAnswerItem(child: PluginRem): Promise<ParsedCardAnswerItem> {
    const richText = child.text;
    if (!Array.isArray(richText) || richText.length === 0) {
      return { kind: 'empty' };
    }

    const codeElements: Array<{ text: string; language?: string }> = [];
    let onlyCodeAndBlank = true;
    for (const element of richText) {
      if (typeof element === 'string') {
        if (element.trim() !== '') {
          onlyCodeAndBlank = false;
          break;
        }
        continue;
      }
      if (!element || typeof element !== 'object') {
        onlyCodeAndBlank = false;
        break;
      }
      const el = element as Record<string, unknown>;
      if ((el.i === 'm' || el.i === undefined) && el.code === true) {
        codeElements.push({
          text: typeof el.text === 'string' ? el.text : '',
          language: typeof el.language === 'string' && el.language ? el.language : undefined,
        });
        continue;
      }
      onlyCodeAndBlank = false;
      break;
    }

    if (onlyCodeAndBlank && codeElements.length > 0) {
      const codeText = codeElements.map((entry) => entry.text).join('');
      if (!codeText.trim()) return { kind: 'empty' };
      const language = codeElements.find((entry) => entry.language)?.language;
      return language
        ? { kind: 'code', text: codeText, language }
        : { kind: 'code', text: codeText };
    }

    if (await child.hasPowerup(BuiltInPowerupCodes.Code)) {
      const rawCode = await this.extractText(richText);
      if (rawCode.trim()) {
        let language: string | undefined;
        try {
          if (typeof child.getPowerupProperty === 'function') {
            const prop = await child.getPowerupProperty(BuiltInPowerupCodes.Code, 'Language');
            if (typeof prop === 'string' && prop.trim()) language = prop.trim();
          }
        } catch {
          // Optional language lookup.
        }
        return language
          ? { kind: 'code', text: rawCode, language }
          : { kind: 'code', text: rawCode };
      }
    }

    const rendered = await this.renderRichTextForCardMarkdown(richText);
    if (!rendered.trim()) return { kind: 'empty' };
    return { kind: 'text', text: rendered };
  }

  async queryCardMarkdown(params: QueryCardMarkdownParams): Promise<QueryCardMarkdownResult> {
    const root = await this.plugin.rem.findOne(params.cardRemId);
    if (!root) {
      throw new CliFailure(
        'not_found',
        'rem_not_found',
        `Card root not found: ${params.cardRemId}`
      );
    }
    const [cards, children, parent, kbId] = await Promise.all([
      root.getCards(),
      root.getChildrenRem(),
      root.getParentRem(),
      this.getCurrentKnowledgeBaseId(),
    ]);
    if (cards.length === 0) {
      throw new CliFailure(
        'conflict',
        'not_a_card',
        `Rem ${params.cardRemId} does not generate a native card`
      );
    }

    const cardId = cards.map((card) => card._id).sort()[0];
    const parentId = parent?._id;
    const parentTitle = parent
      ? (await this.extractText(parent.text)).trim() || undefined
      : undefined;

    let sources: PluginRem[];
    try {
      sources = (await root.getSources()) ?? [];
    } catch {
      sources = [];
    }
    const sourceUrl = await this.extractSourceUrl(sources);

    let tagIds: string[];
    try {
      const tagRems = (await root.getTagRems()) ?? [];
      tagIds = [...new Set(tagRems.map((tag) => tag._id).filter(Boolean))];
    } catch {
      tagIds = [];
    }

    const { managedRems } = await this.partitionCardChildren(children);
    const question = (await this.renderRichTextForCardMarkdown(root.text)).trim();
    const answers: ParsedCardAnswerItem[] = [];
    for (const child of managedRems) {
      answers.push(await this.richTextToCardAnswerItem(child));
    }

    const frontmatter: CardFrontmatter = {};
    if (kbId) frontmatter.kb_id = kbId;
    frontmatter.rem_id = root._id;
    frontmatter.card_id = cardId;
    if (parentId) frontmatter.parent_id = parentId;
    if (parentTitle) frontmatter.parent_title = parentTitle;
    if (sourceUrl) frontmatter.source_url = sourceUrl;
    if (tagIds.length > 0) frontmatter.tag_ids = tagIds;

    const markdown = renderCardMarkdown({ frontmatter, question, answers });

    return {
      remId: root._id,
      cardId,
      ...(kbId ? { kbId } : {}),
      ...(parentId ? { parentId } : {}),
      ...(parentTitle ? { parentTitle } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      tagIds,
      markdown,
    };
  }

  async replaceCardAnswers(params: ReplaceCardAnswersParams): Promise<ReplaceCardAnswersReceipt> {
    const dryRun = params.dryRun === true;
    if (!dryRun) this.assertWriteEnabled();

    let parsed;
    try {
      parsed = parseCardMarkdown(params.content);
    } catch (error) {
      if (error instanceof CardInputError) {
        throw new CliFailure('usage', 'invalid_card_markdown', error.message);
      }
      throw error;
    }

    if (params.updateQuestion && parsed.question === undefined) {
      throw new CliFailure(
        'usage',
        'missing_card_question',
        '--update-question requires a top-level # Question heading or - Question >>> line in the Markdown'
      );
    }

    const root = await this.plugin.rem.findOne(params.cardId);
    if (!root) {
      throw new CliFailure('not_found', 'rem_not_found', `Card root not found: ${params.cardId}`);
    }
    if (root._id !== params.cardId) {
      throw new Error('SDK returned a different target Rem');
    }

    const [cards, children] = await Promise.all([root.getCards(), root.getChildrenRem()]);
    if (cards.length === 0) {
      throw new CliFailure(
        'conflict',
        'not_a_card',
        `Rem ${params.cardId} does not generate a native card`
      );
    }

    const beforeQuestionHash = await contentHash(root.text);
    if (params.expectedTextHash !== undefined && beforeQuestionHash !== params.expectedTextHash) {
      throw new CliFailure(
        'conflict',
        'text_hash_mismatch',
        `Card question text changed for ${params.cardId}; inspect before retrying`
      );
    }

    const beforeCards = cards.map((card) => snapshotCardIdentity(card, root._id));
    const beforeCardHash = await contentHash(beforeCards);

    // Classify direct children into protected (owner callouts, portals, non-card items) vs managed.
    const { protectedIds, protectedList, managedRems, leadingProtectedCount } =
      await this.partitionCardChildren(children);

    const desiredRichTexts: RichTextInterface[] = [];
    for (const item of parsed.answers) {
      desiredRichTexts.push(await this.buildAnswerRichText(item));
    }
    const desiredHashes = await Promise.all(desiredRichTexts.map((rt) => contentHash(rt)));

    let desiredQuestionRichText: RichTextInterface | undefined;
    let desiredQuestionHash = beforeQuestionHash;
    if (params.updateQuestion && parsed.question !== undefined) {
      desiredQuestionRichText = await this.parseCardTextWithLiteralProtection(
        normalizeRemNoteLinks(parsed.question)
      );
      desiredQuestionHash = await contentHash(desiredQuestionRichText);
    }
    const questionWillUpdate =
      desiredQuestionRichText !== undefined && desiredQuestionHash !== beforeQuestionHash;

    const overlap = Math.min(managedRems.length, desiredRichTexts.length);
    const reuseChecks = await Promise.all(
      managedRems.slice(0, overlap).map(async (rem, idx) => ({
        rem,
        same: (await contentHash(rem.text)) === desiredHashes[idx],
      }))
    );
    const willUnchange = reuseChecks.filter((entry) => entry.same).length;
    const willUpdate = overlap - willUnchange;
    const willCreate = Math.max(0, desiredRichTexts.length - managedRems.length);
    const excessManaged = managedRems.slice(desiredRichTexts.length);
    const willDelete = excessManaged.length;

    // Refuse before any write if an excess managed answer unexpectedly has nested children.
    for (const excess of excessManaged) {
      const nested = await excess.getChildrenRem();
      if (nested.length > 0) {
        throw new CliFailure(
          'conflict',
          'managed_answer_has_children',
          `Excess answer Rem ${excess._id} has ${nested.length} nested child(ren); refusing to delete automatically`
        );
      }
    }

    if (dryRun) {
      return {
        status: 'preview',
        dryRun: true,
        cardRemId: root._id,
        cardIds: beforeCards.map((c) => c.id),
        rawCards: beforeCards,
        questionUpdated: questionWillUpdate,
        beforeQuestionHash,
        questionHash: desiredQuestionHash,
        managedBeforeCount: managedRems.length,
        desiredCount: desiredRichTexts.length,
        updatedCount: willUpdate,
        unchangedCount: willUnchange,
        createdCount: willCreate,
        deletedCount: willDelete,
        answerRemIds: managedRems.slice(0, overlap).map((r) => r._id),
        preservedProtectedIds: protectedList,
      };
    }

    if (willDelete > 0 && !this.settings.acceptReplaceOperation) {
      throw new CliFailure(
        'conflict',
        'destructive_not_enabled',
        'Removing excess answers requires destructive permission'
      );
    }

    // 1. Update overlapping managed answer Rems in place.
    const finalAnswerIds: string[] = [];
    for (let i = 0; i < overlap; i++) {
      const entry = reuseChecks[i];
      if (!entry.same) {
        this.assertWriteEnabled();
        await entry.rem.setText(desiredRichTexts[i]);
        await entry.rem.setIsCardItem(true);
      }
      finalAnswerIds.push(entry.rem._id);
    }

    // 2. Append any additional answer Rems right after the last managed Rem (before trailing portals).
    if (willCreate > 0) {
      let insertPosition: number;
      if (overlap > 0) {
        const currentChildren = await root.getChildrenRem();
        const lastManagedIndex = currentChildren.findIndex(
          (c) => c._id === managedRems[overlap - 1]._id
        );
        insertPosition =
          lastManagedIndex >= 0 ? lastManagedIndex + 1 : leadingProtectedCount + overlap;
      } else {
        insertPosition = leadingProtectedCount;
      }
      for (let i = overlap; i < desiredRichTexts.length; i++) {
        this.assertWriteEnabled();
        const created = await this.plugin.rem.createRem();
        if (!created) throw new Error('SDK createRem returned undefined');
        await created.setParent(root, insertPosition);
        // Set isCardItem=true before writing text so no non-card-item window appears in UI.
        await created.setIsCardItem(true);
        await created.setText(desiredRichTexts[i]);
        finalAnswerIds.push(created._id);
        insertPosition += 1;
      }
    }

    // 3. Remove excess old managed answer Rems in reverse order (only after new answers exist).
    for (let i = excessManaged.length - 1; i >= 0; i--) {
      this.assertWriteEnabled();
      await excessManaged[i].remove();
    }

    // 4. Optionally update card question text while keeping CardID and history intact.
    if (questionWillUpdate && desiredQuestionRichText !== undefined) {
      this.assertWriteEnabled();
      await root.setText(desiredQuestionRichText);
    }

    // 5. Independent post-write verification.
    const afterRoot = await this.plugin.rem.findOne(params.cardId);
    if (!afterRoot || afterRoot._id !== params.cardId) {
      throw new Error('Card root disappeared after card update');
    }
    const [afterQuestionHash, afterCardsRaw, afterChildren] = await Promise.all([
      contentHash(afterRoot.text),
      afterRoot.getCards(),
      afterRoot.getChildrenRem(),
    ]);
    const afterCards = afterCardsRaw.map((card) => snapshotCardIdentity(card, afterRoot._id));
    if ((await contentHash(afterCards)) !== beforeCardHash) {
      throw new Error('Card identity, scheduling, or review history changed during card update');
    }
    if (afterQuestionHash !== desiredQuestionHash) {
      throw new Error('Card question text hash did not match expected value after card update');
    }
    const afterChildIds = new Set(afterChildren.map((c) => c._id));
    for (const protectedId of protectedList) {
      if (!afterChildIds.has(protectedId)) {
        throw new Error(`Protected child ${protectedId} missing after card update`);
      }
    }
    const afterManaged = afterChildren.filter((c) => !protectedIds.has(c._id));
    if (afterManaged.length !== desiredRichTexts.length) {
      throw new Error(
        `Expected ${desiredRichTexts.length} managed answers after card update, found ${afterManaged.length}`
      );
    }
    for (let i = 0; i < afterManaged.length; i++) {
      const child = afterManaged[i];
      const [childHash, childIsCard] = await Promise.all([
        contentHash(child.text),
        child.isCardItem(),
      ]);
      if (!childIsCard || childHash !== desiredHashes[i]) {
        throw new Error(`Managed answer ${child._id} failed post-write verification at index ${i}`);
      }
    }

    return {
      status: 'verified',
      dryRun: false,
      cardRemId: afterRoot._id,
      cardIds: afterCards.map((c) => c.id),
      rawCards: afterCards,
      questionUpdated: questionWillUpdate,
      beforeQuestionHash,
      questionHash: afterQuestionHash,
      managedBeforeCount: managedRems.length,
      desiredCount: desiredRichTexts.length,
      updatedCount: willUpdate,
      unchangedCount: willUnchange,
      createdCount: willCreate,
      deletedCount: willDelete,
      answerRemIds: afterManaged.map((c) => c._id),
      preservedProtectedIds: protectedList,
    };
  }

  private async buildAnswerRichText(item: ParsedCardAnswerItem): Promise<RichTextInterface> {
    if (item.kind === 'empty') return [];
    if (item.kind === 'code') {
      const codeEl: Record<string, unknown> = { i: 'm', code: true, text: item.text };
      if (item.language) codeEl.language = item.language;
      return [codeEl as unknown as RichTextInterface[number], '\n'];
    }
    return this.parseCardTextWithLiteralProtection(normalizeRemNoteLinks(item.text));
  }

  private async updateOwnText(
    remId: string,
    content: string,
    expectedTextHash: string,
    cardRemId?: string
  ): Promise<TextUpdateReceipt> {
    this.assertWriteEnabled();
    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) throw new CliFailure('not_found', 'rem_not_found', `Note not found: ${remId}`);
    if (rem._id !== remId) throw new Error('SDK returned a different target Rem');
    const [parent, children, isCardItem, ownCards] = await Promise.all([
      rem.getParentRem(),
      rem.getChildrenRem(),
      rem.isCardItem(),
      rem.getCards(),
    ]);
    const protectCardLiterals = cardRemId !== undefined || isCardItem || ownCards.length > 0;
    const desired = protectCardLiterals
      ? await this.parseCardTextWithLiteralProtection(content)
      : await this.parseMarkdownWithIdReferenceTokens(content);
    const desiredHash = await contentHash(desired);
    const beforeTextHash = await contentHash(rem.text);
    if (beforeTextHash !== expectedTextHash)
      throw new CliFailure(
        'conflict',
        'text_hash_mismatch',
        `Text changed for ${remId}; inspect before retrying`
      );
    const parentRemId = parent?._id ?? null;
    const childrenRemIds = children.map((child) => child._id);
    if (cardRemId !== undefined && parentRemId !== cardRemId)
      throw new CliFailure(
        'conflict',
        'answer_parent_mismatch',
        'Answer must be a direct child of the exact card Rem'
      );
    if (cardRemId !== undefined && !isCardItem)
      throw new CliFailure(
        'conflict',
        'answer_not_card_item',
        'Target is not an existing card-item answer'
      );
    const cardOwner = isCardItem && parent ? parent : rem;
    const cards = cardOwner === rem ? ownCards : await cardOwner.getCards();
    if (cardRemId !== undefined && cards.length === 0)
      throw new CliFailure(
        'conflict',
        'parent_not_card',
        'The exact parent Rem does not generate cards'
      );
    const beforeCards = cards.map((card) => snapshotCardIdentity(card, cardOwner._id));
    const ownBeforeCards = ownCards.map((card) => snapshotCardIdentity(card, remId));
    const cardHash = await contentHash(beforeCards);
    const ownCardHash = await contentHash(ownBeforeCards);

    this.assertWriteEnabled();
    try {
      await rem.setText(desired);
      const after = await this.plugin.rem.findOne(remId);
      if (!after) throw new Error('Target disappeared after write');
      if (after._id !== remId) throw new Error('SDK returned a different target after write');
      const [textHash, afterParent, afterChildren, afterCardItem, afterOwnCards] =
        await Promise.all([
          contentHash(after.text),
          after.getParentRem(),
          after.getChildrenRem(),
          after.isCardItem(),
          after.getCards(),
        ]);
      const ownerAfter = cardOwner === rem ? after : await this.plugin.rem.findOne(cardOwner._id);
      if (!ownerAfter) throw new Error('Card owner disappeared after write');
      const rawCards = (cardOwner === rem ? afterOwnCards : await ownerAfter.getCards()).map(
        (card) => snapshotCardIdentity(card, ownerAfter._id)
      );
      if (
        textHash !== desiredHash ||
        (afterParent?._id ?? null) !== parentRemId ||
        (await contentHash(afterChildren.map((child) => child._id))) !==
          (await contentHash(childrenRemIds)) ||
        afterCardItem !== isCardItem ||
        (await contentHash(rawCards)) !== cardHash ||
        (await contentHash(afterOwnCards.map((card) => snapshotCardIdentity(card, remId)))) !==
          ownCardHash
      )
        throw new Error(
          'Text, parent, children, card-item, card identity, scheduling or available history changed'
        );
      return {
        status: 'verified',
        remId,
        ...(beforeCards.length ? { cardRemId: ownerAfter._id } : {}),
        parentRemId,
        remIds: [remId],
        titles: [await this.extractText(after.text)],
        beforeTextHash,
        textHash,
        isCardItem,
        childrenRemIds,
        cardIds: rawCards.map((card) => card.id),
        rawCards,
        verification: {
          text: true,
          parent: true,
          children: true,
          cardItem: true,
          cardIdentity: true,
          scheduling: true,
          availableHistory: true,
        },
      };
    } catch (cause) {
      throw new CliFailure(
        'unknown_outcome',
        'text_update_unverified',
        `Text write attempted for ${remId}; readback did not verify. Inspect exact IDs before another write.`,
        {
          details: {
            remId,
            cardRemId: cardOwner?._id,
            beforeTextHash,
            expectedTextHash: desiredHash,
          },
          cause,
        }
      );
    }
  }

  async setDocumentStatus(params: SetDocumentStatusParams): Promise<SetDocumentStatusResult> {
    if (!this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }

    const remId = this.requireString(params.remId, 'remId');
    const requestedIsDocument = this.requireBoolean(params.isDocument, 'isDocument');
    const dryRun = params.dryRun !== false;
    const expectedOldRemType = this.optionalRemClassification(
      params.expectedOldRemType,
      'expectedOldRemType'
    );

    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) {
      throw new Error(`Note not found: ${remId}`);
    }

    const sdkSupportsDocumentStatus = this.sdkSupportsDocumentStatus(rem);
    const [{ title }, oldRemType, oldIsDocument, cardDirectionBefore] = await Promise.all([
      this.getTitleAndDetail(rem),
      this.classifyRem(rem),
      rem.isDocument(),
      this.getCardDirection(rem),
    ]);

    if (expectedOldRemType !== undefined && expectedOldRemType !== oldRemType) {
      throw new Error(
        `Expected old remType ${expectedOldRemType}, but current remType is ${oldRemType}`
      );
    }

    const wouldChange = oldIsDocument !== requestedIsDocument;
    const warnings: string[] = [];
    if (rem.type === RemType.CONCEPT) {
      warnings.push(
        'Document status is independent of concept/card status; existing card metadata is preserved.'
      );
    }
    if (!sdkSupportsDocumentStatus) {
      warnings.push('Current RemNote SDK does not expose setIsDocument for this Rem.');
    }

    if (dryRun) {
      const previewRemType = await this.classifyRem(rem, requestedIsDocument);
      return {
        remId,
        title,
        oldRemType,
        newRemType: previewRemType,
        oldIsDocument,
        newIsDocument: requestedIsDocument,
        requestedIsDocument,
        dryRun: true,
        changed: false,
        wouldChange,
        sdkSupportsDocumentStatus,
        ...(warnings.length > 0 ? { warnings } : {}),
        ...(cardDirectionBefore ? { cardDirectionBefore } : {}),
        ...(cardDirectionBefore ? { cardDirectionAfter: cardDirectionBefore } : {}),
      };
    }

    if (!sdkSupportsDocumentStatus) {
      throw new Error('Document status updates are unsupported by the current RemNote SDK');
    }

    if (wouldChange) {
      await this.setRemDocumentStatus(rem, requestedIsDocument);
    }

    const updatedRem = await this.plugin.rem.findOne(remId);
    if (!updatedRem) {
      throw new Error(`Note not found after document status update: ${remId}`);
    }

    const [newRemType, newIsDocument, cardDirectionAfter] = await Promise.all([
      this.classifyRem(updatedRem),
      updatedRem.isDocument(),
      this.getCardDirection(updatedRem),
    ]);

    if (newIsDocument !== requestedIsDocument) {
      throw new Error(
        `Document status update verification failed for ${remId}: expected isDocument=${requestedIsDocument}, got ${newIsDocument}`
      );
    }

    return {
      remId,
      title,
      oldRemType,
      newRemType,
      oldIsDocument,
      newIsDocument,
      requestedIsDocument,
      dryRun: false,
      changed: wouldChange,
      wouldChange,
      sdkSupportsDocumentStatus,
      ...(warnings.length > 0 ? { warnings } : {}),
      ...(cardDirectionBefore ? { cardDirectionBefore } : {}),
      ...(cardDirectionAfter ? { cardDirectionAfter } : {}),
    };
  }

  async insertChildren(
    params: InsertChildrenParams
  ): Promise<{ titles: string[]; remIds: string[] }> {
    if (!this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }

    const trace = this.startDiagnosticTrace('insert_children', {
      parentRemId: params.parentRemId,
      position: params.position,
      siblingRemId: params.siblingRemId,
      contentLength: typeof params.content === 'string' ? params.content.length : undefined,
    });

    try {
      this.logDiagnosticTrace(trace, 'validate:start');
      const safeParams: InsertChildrenParams = {
        parentRemId: this.requireString(params.parentRemId, 'parentRemId'),
        content: this.requireString(params.content, 'content'),
        position: this.requireInsertPosition(params.position),
        siblingRemId:
          params.siblingRemId === undefined || params.siblingRemId === null
            ? undefined
            : this.requireString(params.siblingRemId, 'siblingRemId'),
      };
      this.logDiagnosticTrace(trace, 'validate:done');

      this.logDiagnosticTrace(trace, 'get_insert_position:start', {
        parentRemId: safeParams.parentRemId,
        position: safeParams.position,
        siblingRemId: safeParams.siblingRemId,
      });
      const positionAmongstSiblings = await this.getInsertPosition(safeParams);
      this.logDiagnosticTrace(trace, 'get_insert_position:done', { positionAmongstSiblings });

      const normalizedContent = this.normalizeContent(safeParams.content);
      this.logDiagnosticTrace(trace, 'normalize:done', {
        normalizedLength: normalizedContent.length,
        normalizedLineCount: normalizedContent ? normalizedContent.split('\n').length : 0,
      });

      if (!normalizedContent) {
        this.logDiagnosticTrace(trace, 'done:empty_content');
        return { titles: [], remIds: [] };
      }

      this.logDiagnosticTrace(trace, 'prepare_id_references:start');
      const preparedContent = await this.prepareMarkdownIdReferenceTokens(normalizedContent);
      this.logDiagnosticTrace(trace, 'prepare_id_references:done', {
        idReferenceTokenCount: preparedContent.idReferenceTokens.length,
        preparedLength: preparedContent.markdown.length,
      });

      this.logDiagnosticTrace(trace, 'write:start');
      const result = await this.runJournaledWrite(
        'additive',
        'insert_children',
        params,
        async (remember) => {
          await remember([safeParams.parentRemId]);
          this.logDiagnosticTrace(trace, 'write:entered');
          const createdRems = await this.createRemsFromPreparedMarkdown(
            preparedContent,
            safeParams.parentRemId,
            positionAmongstSiblings,
            trace,
            undefined,
            remember
          );
          this.logDiagnosticTrace(trace, 'write:created_rems', {
            createdRemCount: createdRems.length,
          });

          if (createdRems.length === 0) {
            this.logDiagnosticTrace(trace, 'write:callback_done', {
              createdRemCount: createdRems.length,
              resultRemCount: 0,
            });
            return { titles: [], remIds: [] };
          }

          this.logDiagnosticTrace(trace, 'extract_results:start', {
            createdRemCount: createdRems.length,
          });
          const extractedResult = await this.extractRemResults(createdRems);
          this.logDiagnosticTrace(trace, 'extract_results:done', {
            remIds: extractedResult.remIds,
            titleCount: extractedResult.titles.length,
          });
          this.logDiagnosticTrace(trace, 'write:callback_done', {
            createdRemCount: createdRems.length,
            resultRemCount: extractedResult.remIds.length,
          });
          return extractedResult;
        }
      );
      this.logDiagnosticTrace(trace, 'write:done', {
        remIds: result.remIds,
        titleCount: result.titles.length,
      });

      if (result.remIds.length === 0) {
        this.logDiagnosticTrace(trace, 'done:no_created_rems');
        return { titles: [], remIds: [] };
      }

      this.logDiagnosticTrace(trace, 'done', {
        remIds: result.remIds,
        titleCount: result.titles.length,
      });
      return result;
    } catch (error) {
      this.logDiagnosticTrace(trace, 'error', this.describeError(error));
      throw error;
    }
  }

  async updateTags(params: UpdateTagsParams): Promise<{
    status: 'verified';
    remId: string;
    titles: string[];
    remIds: string[];
    beforeTagIds: string[];
    tagIds: string[];
    verification: { directTags: true };
  }> {
    this.assertWriteEnabled();
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const addTagRemIds = this.optionalStringArray(params.addTagRemIds, 'addTagRemIds');
    const removeTagRemIds = this.optionalStringArray(params.removeTagRemIds, 'removeTagRemIds');
    if (!addTagRemIds.length && !removeTagRemIds.length)
      throw new Error('update_tags requires addTagRemIds or removeTagRemIds');
    if (removeTagRemIds.length > 0 && !this.settings.acceptReplaceOperation)
      throw new Error('Destructive operation requires --allow-destructive');
    const rem = await this.plugin.rem.findOne(remId);
    if (!rem || rem._id !== remId) throw new Error('Note not found: ' + remId);
    const beforeTagIds = [...new Set((await rem.getTagRems()).map((tag) => tag._id))].sort();
    const expected = new Set(beforeTagIds);
    for (const id of addTagRemIds) expected.add(id);
    for (const id of removeTagRemIds) expected.delete(id);
    const expectedTagIds = [...expected].sort();
    return this.runJournaledWrite(
      'destructive',
      'update_tags',
      params,
      async (remember) => {
        await remember([remId]);
        try {
          for (const id of addTagRemIds) {
            this.assertWriteEnabled();
            await rem.addTag(id);
          }
          for (const id of removeTagRemIds) {
            this.assertWriteEnabled();
            await rem.removeTag(id);
          }
          const written = await this.plugin.rem.findOne(remId);
          if (!written || written._id !== remId)
            throw new Error('Updated Rem disappeared or changed identity');
          const tagIds = [...new Set((await written.getTagRems()).map((tag) => tag._id))].sort();
          if (JSON.stringify(tagIds) !== JSON.stringify(expectedTagIds))
            throw new Error('Direct tag set verification failed');
          return {
            status: 'verified' as const,
            remId,
            titles: [],
            remIds: [remId],
            beforeTagIds,
            tagIds,
            verification: { directTags: true as const },
          };
        } catch (cause) {
          throw new CliFailure(
            'unknown_outcome',
            'tags_update_unverified',
            'Tag associations could not be verified; inspect the exact Rem before another write.',
            { retryable: false, details: { remId, beforeTagIds, expectedTagIds }, cause }
          );
        }
      },
      undefined,
      false,
      { directTagIds: beforeTagIds, expectedTagIds }
    );
  }

  /**
   * Read table data from a RemNote table (tagged rems with properties).
   */
  async readTable(params: ReadTableParams): Promise<ReadTableResult> {
    const limit = params.limit ?? 50;
    const offset = params.offset ?? 0;

    // 1. Resolve table rem from one explicit identifier
    const tableRem = await this.resolveTableRem(params);

    // 2. Extract columns: get children, filter by isProperty()
    const propertyChildren = await this.getTablePropertyChildren(tableRem);

    // Check for no properties BEFORE applying filter
    if (propertyChildren.length === 0) {
      throw new Error(`Rem '${tableRem._id}' has no properties — not a table`);
    }

    // Get property names for filtering
    const propertyNames = await Promise.all(
      propertyChildren.map((prop) => this.extractText(prop.text))
    );

    // Apply propertyFilter if provided (matches by property NAME)
    let columns: TableColumn[] = [];
    if (params.propertyFilter && params.propertyFilter.length > 0) {
      const filterSet = new Set(params.propertyFilter.map((f) => f.toLowerCase()));
      columns = await Promise.all(
        propertyChildren
          .filter((prop, idx) => filterSet.has(propertyNames[idx].toLowerCase()))
          .map(async (prop) => {
            const propType = await prop.getPropertyType();
            return {
              propertyId: prop._id,
              name: await this.extractText(prop.text),
              type: propType ? String(propType) : 'unknown',
            };
          })
      );
    } else {
      columns = await Promise.all(
        propertyChildren.map(async (prop) => {
          const propType = await prop.getPropertyType();
          return {
            propertyId: prop._id,
            name: await this.extractText(prop.text),
            type: propType ? String(propType) : 'unknown',
          };
        })
      );
    }

    // 3. Extract rows: get tagged rems
    // TODO: Replace this full fetch + slice with SDK-level pagination or chunked iteration once available.
    // Large tables currently require loading every tagged row before applying limit/offset here.
    const allTaggedRems =
      'taggedRem' in tableRem && typeof tableRem.taggedRem === 'function'
        ? await tableRem.taggedRem()
        : [];

    const totalRows = allTaggedRems.length;
    const slicedRows = allTaggedRems.slice(offset, offset + limit);

    // 4. Build row data
    const rows: TableRow[] = await Promise.all(
      slicedRows.map(async (row) => {
        const name = await this.extractText(row.text);
        const values: Record<string, string> = {};

        for (const column of columns) {
          const propValue = await row.getTagPropertyValue(column.propertyId);
          values[column.propertyId] = await this.extractText(propValue);
        }

        return {
          remId: row._id,
          name,
          values,
        };
      })
    );

    return {
      tableId: tableRem._id,
      tableName: await this.extractText(tableRem.text),
      columns,
      rows,
      totalRows,
      rowsReturned: rows.length,
    };
  }

  async setOutlineCollapsed(params: OutlineParams): Promise<OutlineResult> {
    const selectorCount =
      (params.rootRemId !== undefined ? 1 : 0) + (params.today === true ? 1 : 0);
    if (selectorCount !== 1) {
      throw new Error('Provide exactly one of rootRemId or today=true');
    }

    const collapsed = this.requireBoolean(params.collapsed, 'collapsed');
    const dryRun = params.dryRun ?? true;
    if (!dryRun && !this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }

    const rootRemId =
      params.today === true ? undefined : this.requireNonEmptyString(params.rootRemId, 'rootRemId');
    const root =
      params.today === true
        ? await this.plugin.date.getTodaysDoc()
        : await this.plugin.rem.findOne(rootRemId!);
    if (!root) {
      throw new Error(
        params.today ? "Today's daily document was not found" : `Root not found: ${rootRemId}`
      );
    }

    const descendants = await this.getOutlineRemContexts(root);
    const candidates: Array<{ rem: PluginRem; context: PluginRem; item: OutlineItem }> = [];
    for (const { rem, context, remType } of descendants) {
      if (remType === 'portal' || rem._id === context._id) continue;
      if ((await rem.getChildrenRem()).length === 0) continue;
      const oldIsCollapsed = await rem.isCollapsed(context._id);
      candidates.push({
        rem,
        context,
        item: {
          remId: rem._id,
          title: (await this.getTitleAndDetail(rem)).title,
          oldIsCollapsed,
          newIsCollapsed: collapsed,
          changed: oldIsCollapsed !== collapsed,
        },
      });
    }

    if (!dryRun) {
      for (const candidate of candidates) {
        if (!candidate.item.changed) continue;
        await candidate.rem.setIsCollapsed(collapsed, candidate.context._id);
        if ((await candidate.rem.isCollapsed(candidate.context._id)) !== collapsed) {
          throw new Error(
            `Failed to update collapsed state for Rem ${candidate.rem._id} in context ${candidate.context._id}`
          );
        }
      }
    }

    return {
      rootRemId: root._id,
      rootTitle: (await this.getTitleAndDetail(root)).title,
      collapsed,
      dryRun,
      scanned: descendants.length,
      eligible: candidates.length,
      changed: candidates.filter((candidate) => candidate.item.changed).length,
      items: candidates.map((candidate) => candidate.item),
    };
  }

  async listTodos(params: ListTodosParams): Promise<ListTodosResult> {
    const status = params.status ?? 'unfinished';
    const rootRemId = this.requireNonEmptyString(params.rootRemId, 'rootRemId');
    const scope = await this.plugin.rem.findOne(rootRemId);
    if (!scope) throw new Error(`Root not found: ${rootRemId}`);
    const rems = [scope, ...(await scope.getDescendants())];
    if (!Array.isArray(rems) || rems.some((rem) => !rem || typeof rem._id !== 'string' || !rem._id))
      throw new Error('Malformed SDK Rem list');
    const tasks = rems.map((rem) => async () => await rem.isTodo());
    const flags = this.readSession
      ? await this.readSession.all(tasks)
      : await Promise.all(tasks.map((task) => task()));
    const todos: TodoItem[] = [];
    for (const [index, rem] of rems.entries()) {
      if (!flags[index]) continue;
      const [{ title }, parentContext, todoStatus] = await Promise.all([
        this.getTitleAndDetail(rem),
        this.getParentContext(rem),
        rem.getTodoStatus(),
      ]);
      if (!todoStatus) throw new Error(`Native TODO status unavailable for Rem ${rem._id}`);
      if (status !== 'all' && todoStatus !== (status === 'finished' ? 'Finished' : 'Unfinished'))
        continue;
      todos.push({
        remId: rem._id,
        title,
        todoStatus,
        ...parentContext,
      });
    }

    return { status, scanned: rems.length, todos };
  }

  async updateTodo(params: UpdateTodoParams): Promise<UpdateTodoResult> {
    const remId = this.requireNonEmptyString(params.remId, 'remId');
    const finished = this.requireBoolean(params.finished, 'finished');
    const dryRun = params.dryRun ?? true;
    if (!dryRun && !this.settings.acceptWriteOperations) {
      throw new Error('Write operations are disabled in Automation Bridge settings');
    }

    const rem = await this.plugin.rem.findOne(remId);
    if (!rem) throw new Error(`Note not found: ${remId}`);

    const [{ title }, parentContext, isTodo] = await Promise.all([
      this.getTitleAndDetail(rem),
      this.getParentContext(rem),
      rem.isTodo(),
    ]);
    if (!isTodo) throw new Error(`Rem ${remId} is not a native RemNote TODO`);
    const oldTodoStatus = await rem.getTodoStatus();
    if (!oldTodoStatus) throw new Error(`Native TODO status unavailable for Rem ${remId}`);
    const newTodoStatus: TodoStatus = finished ? 'Finished' : 'Unfinished';
    const changed = oldTodoStatus !== newTodoStatus;

    let todoStatus = oldTodoStatus;
    if (!dryRun && changed) {
      await rem.setTodoStatus(newTodoStatus);
      todoStatus = (await rem.getTodoStatus()) ?? oldTodoStatus;
      if (todoStatus !== newTodoStatus)
        throw new Error(`Failed to update native TODO status for Rem ${remId}`);
    }

    return {
      remId,
      title,
      todoStatus,
      ...parentContext,
      dryRun,
      changed,
      oldTodoStatus,
      newTodoStatus,
    };
  }
}
