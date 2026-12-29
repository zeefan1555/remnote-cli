import { z } from 'zod';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ])
);

const MAX_SDK_ARGS_BYTES = 100 * 1024;

const ContentModeSchema = z.enum(['none', 'markdown', 'structured']);
const ViewSchema = z.enum(['compact', 'standard', 'full']);
const RemClassificationSchema = z.enum([
  'folder',
  'document',
  'dailyDocument',
  'concept',
  'descriptor',
  'portal',
  'text',
]);
const AncestorDepthSchema = z
  .number()
  .int()
  .min(0)
  .max(20)
  .default(0)
  .describe('Number of parent Rems to include, direct parent first');

const SearchContentShape = {
  contentMode: ContentModeSchema.default('none').describe(
    'Content rendering mode: "none" omits content, "markdown" renders child subtree, "structured" returns nested child objects with remIds'
  ),
  view: ViewSchema.default('standard').describe('Output detail level: compact, standard, or full'),
  ancestorDepth: AncestorDepthSchema,
  depth: z
    .number()
    .int()
    .min(0)
    .max(10)
    .default(1)
    .describe('Depth of child hierarchy to render when contentMode is markdown or structured'),
  childLimit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(20)
    .describe('Maximum children per level in rendered content'),
  maxContentLength: z
    .number()
    .int()
    .min(100)
    .max(200000)
    .default(3000)
    .describe('Maximum character length for rendered content'),
};

const normalizeAliasText = (value: string): string => value.trim().replace(/\s+/g, ' ');
const AliasArraySchema = z
  .array(
    z.string().refine((value) => normalizeAliasText(value).length > 0, {
      message: 'Aliases must not be empty after whitespace normalization',
    })
  )
  .optional();
const ExactTagRemIdsSchema = z
  .array(
    z.string().refine((value) => !/[,\s]/.test(value) && value.length > 0, {
      message:
        'Tag Rem IDs must be separate space-separated values such as --tag-ids <id1> <id2>; do not join them with commas or include whitespace',
    })
  )
  .optional()
  .describe('Exact tag Rem IDs to apply; pass multiple IDs as separate space-separated arguments');

export const CreateNoteSchema = z
  .object({
    title: z.string().optional().describe('The title of the note'),
    content: z
      .string()
      .optional()
      .describe(
        'Content as child bullets (markdown supported, including exact references as [[id:<remId>]])'
      ),
    sourceUrl: z
      .string()
      .url()
      .refine((value) => /^https?:\/\//i.test(value), {
        message: 'sourceUrl must be an absolute http(s) URL',
      })
      .optional()
      .describe('Attach this native web-link Source to every created card root'),
    parentId: z.string().optional().describe('Parent Rem ID'),
    tagRemIds: ExactTagRemIdsSchema,
    asDocument: z
      .boolean()
      .optional()
      .describe('Mark the created title/root Rem as a document without changing card status'),
    aliases: AliasArraySchema.describe('Alternate names to create on the explicit title/root Rem'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.title === undefined && value.content === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'create_note requires either title or content',
      });
    }
    if (value.title === undefined && (value.aliases?.length ?? 0) > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'create_note aliases requires title so the alias target is unambiguous',
        path: ['aliases'],
      });
    }
  });

const AliasTextSchema = z
  .string()
  .refine((value) => normalizeAliasText(value).length > 0, {
    message: 'Alias text must not be empty after whitespace normalization',
  })
  .describe('Exact native alias text');

const Sha256Schema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, 'Must be a lowercase SHA-256 hex string')
  .describe('Current raw-text SHA-256 for the containing Rem');

export const ListAliasesSchema = z
  .object({
    remId: z.string().trim().min(1).describe('Exact Rem ID whose native aliases should be read'),
  })
  .strict();

export const EnsureAliasSchema = z
  .object({
    remId: z.string().trim().min(1).describe('Exact Rem ID that owns the native alias'),
    text: AliasTextSchema,
  })
  .strict();

export const CreateReferenceSchema = z
  .object({
    remId: z.string().trim().min(1).describe('Exact Rem whose own text contains the label'),
    targetRemId: z.string().trim().min(1).describe('Exact card-generating Rem to reference'),
    label: AliasTextSchema,
    aliasId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional exact native alias ID; otherwise reuse an existing alias reference'),
    expectedTextHash: Sha256Schema,
  })
  .strict();

export const CreateTagSchema = z
  .object({
    title: z
      .string()
      .refine((value) => value.trim().length > 0, {
        message: 'Tag title must not be empty',
      })
      .describe('Tag title'),
    parentId: z.string().min(1).optional().describe('Parent Rem ID'),
    kind: z
      .enum(['concept', 'folder'])
      .default('concept')
      .describe('Create a Concept Tag or taxonomy Folder'),
  })
  .strict();

export const UpdateTagSchema = z
  .object({
    remId: z.string().min(1).describe('Exact Tag Rem ID'),
    title: z
      .string()
      .refine((value) => value.trim().length > 0, {
        message: 'Tag title must not be empty',
      })
      .optional()
      .describe('New Tag title'),
    parentId: z.string().min(1).optional().describe('New parent Rem ID'),
    kind: z.enum(['concept', 'folder']).optional().describe('New Tag kind'),
    expectedTitle: z.string().optional().describe('Require this exact current title'),
  })
  .strict()
  .refine(
    (value) =>
      [value.title, value.parentId, value.kind].filter((field) => field !== undefined).length === 1,
    { message: 'Provide exactly one of title, parentId, or kind' }
  );

export const DeleteTagSchema = z
  .object({
    remId: z.string().min(1).describe('Exact Tag Rem ID'),
    dryRun: z.boolean().default(false).describe('Preview deletion without mutating RemNote'),
    expectedTitle: z.string().optional().describe('Require this exact current title'),
  })
  .strict();

export const SearchSchema = z
  .object({
    query: z.string().describe('Search query text'),
    parentRemId: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Optional non-empty Rem ID. Scope the search to within this Rem's subtree. The Rem itself is excluded from results."
      ),
    cardsOnly: z.boolean().optional().describe('Return only Rems that generate cards'),
    includeReviewStats: z
      .boolean()
      .optional()
      .describe('Include native review facts for cards generated from each result'),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum results'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque cursor returned by a previous remnote_search page'),
    ...SearchContentShape,
  })
  .strict();

export const SearchByTagSchema = z
  .object({
    tagRemId: z.string().min(1).describe('Exact tag Rem ID to search'),
    resultMode: z
      .enum(['context', 'tagged'])
      .default('context')
      .describe(
        '"context" returns resolved ancestor context targets with matchedRems; "tagged" returns directly tagged Rems with context metadata'
      ),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum results'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque cursor returned by a previous remnote_search_by_tag page'),
    ...SearchContentShape,
  })
  .strict();

export const ReadNoteSchema = z
  .object({
    remId: z.string().optional().describe('The Rem ID to read'),
    remIds: z
      .array(z.string().min(1))
      .min(1)
      .max(50)
      .optional()
      .describe('Read these Rem IDs in one call; results are keyed by ID'),
    depth: z
      .number()
      .int()
      .min(0)
      .max(10)
      .default(5)
      .describe('Depth of child hierarchy to render'),
    contentMode: ContentModeSchema.default('markdown').describe(
      'Content rendering mode: "none" omits content, "markdown" renders child subtree, "structured" returns nested child objects with remIds'
    ),
    view: ViewSchema.default('standard').describe(
      'Output detail level: compact, standard, or full'
    ),
    ancestorDepth: AncestorDepthSchema,
    childLimit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(100)
      .describe('Maximum children per level in rendered content'),
    maxContentLength: z
      .number()
      .int()
      .min(100)
      .max(200000)
      .default(100000)
      .describe('Maximum character length for rendered content'),
    includeMediaMetadata: z
      .boolean()
      .default(false)
      .describe('Include ordered image metadata from the root Rem text and backText fields'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.remId !== undefined ? 1 : 0) + (value.remIds !== undefined ? 1 : 0) !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide exactly one of remId or remIds',
      });
    }
    if (value.remIds && new Set(value.remIds).size !== value.remIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Duplicate Rem IDs',
        path: ['remIds'],
      });
    }
  });

export const SetOutlineCollapsedSchema = z
  .object({
    rootRemId: z.string().min(1).optional().describe('Document or portal root Rem ID'),
    today: z.literal(true).optional().describe("Use today's daily document as the root"),
    collapsed: z.boolean().describe('True to collapse, false to expand'),
    dryRun: z.boolean().default(true).describe('Preview without changing RemNote'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.rootRemId === undefined ? 0 : 1) + (value.today === true ? 1 : 0) !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide exactly one of rootRemId or today=true',
      });
    }
  });

export const ListTodosSchema = z
  .object({
    status: z
      .enum(['unfinished', 'finished', 'all'])
      .default('unfinished')
      .describe('Native TODO status to list'),
    rootRemId: z.string().min(1).describe('Inspect this native Rem and all of its descendants'),
  })
  .strict();

export const UpdateTodoSchema = z
  .object({
    remId: z.string().min(1).describe('Todo Rem ID'),
    finished: z.boolean().describe('True to complete, false to reopen'),
    dryRun: z.boolean().default(true).describe('Preview without changing RemNote'),
  })
  .strict();

export const GetSdkCapabilitiesSchema = z
  .object({ identityOnly: z.boolean().optional() })
  .strict()
  .default({});

export const SdkCallSchema = z
  .object({
    capability: z.string().min(1).describe('Capability ID returned by get_sdk_capabilities'),
    expectedCatalogHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    targetId: z.string().min(1).optional().describe('Target Rem or SDK object ID when required'),
    args: z.array(JsonValueSchema).max(100).default([]).describe('Positional JSON arguments'),
    allowDestructive: z
      .boolean()
      .default(false)
      .describe('Explicitly allow a capability marked destructive'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (Buffer.byteLength(JSON.stringify(value.args), 'utf8') > MAX_SDK_ARGS_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'sdk_call args exceed 100 KB limit',
        path: ['args'],
      });
    }
  });

export const GetMediaSchema = z
  .object({
    remId: z.string().min(1).describe('Root Rem ID containing the image'),
    field: z.enum(['text', 'backText']).describe('Rich-text field containing the image'),
    mediaId: z.string().min(1).describe('Stable media ID returned by remnote_read_note'),
    maxInlineBytes: z
      .number()
      .int()
      .min(1)
      .max(10 * 1024 * 1024)
      .default(5 * 1024 * 1024)
      .describe('Maximum image bytes to inline (default 5 MiB, hard maximum 10 MiB)'),
  })
  .strict();

export const ListChildrenSchema = z
  .object({
    parentRemId: z
      .string()
      .min(1)
      .optional()
      .describe('Parent Rem ID whose direct children should be listed'),
    parentRemIds: z
      .array(z.string().min(1))
      .min(1)
      .max(50)
      .optional()
      .describe(
        'List direct children for these parents in one call; results are keyed by parent ID'
      ),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum direct children'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque cursor returned by a previous remnote_list_children page'),
    view: ViewSchema.default('compact').describe(
      'Output detail level for child metadata: compact, standard, or full'
    ),
    ancestorDepth: AncestorDepthSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      (value.parentRemId !== undefined ? 1 : 0) + (value.parentRemIds !== undefined ? 1 : 0) !==
      1
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide exactly one of parentRemId or parentRemIds',
      });
    }
    if (value.parentRemIds && value.cursor !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'cursor pages one parent; omit it when passing parentRemIds',
        path: ['cursor'],
      });
    }
    if (value.parentRemIds && new Set(value.parentRemIds).size !== value.parentRemIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Duplicate Rem IDs',
        path: ['parentRemIds'],
      });
    }
  });

export const InsertChildrenPositionSchema = z.enum(['first', 'last', 'before', 'after']);

export const MoveNoteSchema = z
  .object({
    remId: z.string().min(1).describe('Rem ID to move'),
    newParentRemId: z.string().min(1).describe('New parent Rem ID'),
    position: InsertChildrenPositionSchema.default('last').describe(
      'Where to place the moved Rem under the new parent'
    ),
    siblingRemId: z.string().optional().describe('Sibling Rem ID required for before/after'),
    dryRun: z.boolean().default(true).describe('Preview the move without mutating RemNote'),
    expectedOldParentRemId: z
      .string()
      .optional()
      .describe('Reject if the Rem current direct parent is different from this Rem ID'),
    ancestorDepth: AncestorDepthSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.position === 'before' || value.position === 'after') && !value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId is required when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
    if ((value.position === 'first' || value.position === 'last') && value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId must not be provided when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
  });

const ExpectedTextHashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, 'Expected 64 lowercase SHA-256 hex characters');

export const UpdateAnswerSchema = z
  .object({
    remId: z.string().min(1).describe('The answer Rem ID to update'),
    cardId: z
      .string()
      .min(1)
      .describe('Exact card-generating parent Rem ID, not a generated CardID'),
    content: z
      .string()
      .describe('Replacement own text with Markdown and [[id:<remId>]] references'),
    expectedTextHash: ExpectedTextHashSchema,
  })
  .strict();

export const QueryCardMarkdownSchema = z
  .object({
    cardRemId: z.string().min(1).describe('Exact card-generating Rem ID, not a generated CardID'),
  })
  .strict();

export const ReplaceCardAnswersSchema = z
  .object({
    cardId: z
      .string()
      .min(1)
      .describe('Exact card-generating parent Rem ID, not a generated CardID'),
    content: z
      .string()
      .min(1)
      .describe('Human-readable or official card Markdown with replacement answers'),
    updateQuestion: z
      .boolean()
      .optional()
      .describe('Also replace the card question when present in the Markdown'),
    expectedTextHash: ExpectedTextHashSchema.optional(),
    dryRun: z.boolean().optional().describe('Preview replacement plan without writing'),
  })
  .strict();

export const UpdateNoteSchema = z
  .object({
    remId: z.string().min(1),
    content: z.string().describe('Replace only this Rem own text and preserve children'),
    expectedTextHash: ExpectedTextHashSchema,
  })
  .strict();

export const SetDocumentStatusSchema = z
  .object({
    remId: z.string().min(1).describe('The Rem ID whose document status should change'),
    isDocument: z.boolean().describe('Whether the Rem should be marked as a document'),
    dryRun: z.boolean().default(true).describe('Preview the change without mutating RemNote'),
    expectedOldRemType: RemClassificationSchema.optional().describe(
      'Reject if the current bridge remType differs from this stale-context guard'
    ),
  })
  .strict();

export const DeleteRemSchema = z
  .object({
    remId: z.string().min(1).describe('Exact Rem ID to delete with all descendants'),
    dryRun: z.boolean().default(true).describe('Preview the deletion without mutating RemNote'),
    expectedTitle: z
      .string()
      .optional()
      .describe('Require this exact current title before deletion'),
  })
  .strict();

export const InsertChildrenSchema = z
  .object({
    parentRemId: z.string().describe('Parent Rem ID that will receive the new children'),
    content: z
      .string()
      .describe(
        'Markdown content to insert as child Rems; use [[id:<remId>]] for exact Rem references'
      ),
    position: InsertChildrenPositionSchema.describe('Where to insert the new child Rems'),
    siblingRemId: z.string().optional().describe('Sibling Rem ID required for before/after'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.position === 'before' || value.position === 'after') && !value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId is required when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
    if ((value.position === 'first' || value.position === 'last') && value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId must not be provided when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
  });

export const UpdateTagsSchema = z
  .object({
    remId: z.string().describe('The Rem ID whose tags should change'),
    addTagRemIds: z.array(z.string()).optional().describe('Exact tag Rem IDs to add'),
    removeTagRemIds: z.array(z.string()).optional().describe('Exact tag Rem IDs to remove'),
  })
  .strict()
  .refine((value) => Boolean(value.addTagRemIds?.length || value.removeTagRemIds?.length), {
    message: 'remnote_update_tags requires addTagRemIds or removeTagRemIds',
    path: ['addTagRemIds'],
  });

export const AppendJournalSchema = z
  .object({
    content: z
      .string()
      .describe(
        "Content to append to today's daily document; use [[id:<remId>]] for exact Rem references"
      ),
    timestamp: z.boolean().default(true).describe('Include timestamp'),
    tagRemIds: ExactTagRemIdsSchema,
  })
  .strict();

export const ReadTableSchema = z
  .object({
    tableRemId: z.string().min(1).optional().describe('Table Rem ID'),
    tableTitle: z.string().min(1).optional().describe('Exact Advanced Table title'),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum rows to return'),
    offset: z.number().int().min(0).default(0).describe('0-based row offset for pagination'),
    propertyFilter: z.array(z.string()).optional().describe('Only return these property names'),
  })
  .superRefine((value, ctx) => {
    const provided = [value.tableRemId, value.tableTitle].filter(
      (entry) => typeof entry === 'string' && entry.length > 0
    );
    if (provided.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide exactly one of tableRemId or tableTitle',
      });
    }
  });
