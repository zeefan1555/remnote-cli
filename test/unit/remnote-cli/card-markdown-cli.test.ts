import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { splitCardMarkdown } from '../../../src/business/card-markdown.js';
import { DirectClient } from '../../../src/remnote-cli/client/direct-client.js';
import { EXIT } from '../../../src/remnote-cli/output/errors.js';
import { parseFailure, parseSuccess, runCliForTest } from '../../helpers/run-cli.js';

const tempDirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeTempCardFile(content: string, filename = 'card.md'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'remnote-cli-card-md-'));
  tempDirs.push(dir);
  const filePath = join(dir, filename);
  await writeFile(filePath, content, 'utf8');
  return filePath;
}

describe('card CRUD CLI with local .md files and inline Markdown', () => {
  it('card create --file uses frontmatter fallbacks and writes kb_id/rem_id/card_id/parent_id back atomically', async () => {
    const body = [
      '# 概念｜什么是飞轮？',
      '',
      '## What',
      '',
      '持续蓄力形成的自增强循环。',
      '',
      '```text',
      'A -> B',
      '  └──► A',
      '```',
      '',
    ].join('\n');
    const filePath = await makeTempCardFile(
      [
        '---',
        'kb_id: kb-fm',
        'parent_id: parent-fm',
        'source_url: https://example.com/flywheel',
        'tag_ids:',
        '  - tag-a',
        '  - tag-b',
        '---',
        '',
        body,
      ].join('\n')
    );

    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      remIds: ['new-rem', 'ans-1'],
      titles: ['概念｜什么是飞轮？', 'What'],
      kbId: 'kb-live',
      cards: [
        {
          remId: 'new-rem',
          question: '概念｜什么是飞轮？',
          parentId: 'parent-fm',
          cardIds: ['new-card-1'],
          answerRemIds: ['ans-1'],
          answers: [],
          nonCardChildrenRemIds: [],
        },
      ],
    });

    const result = await runCliForTest(['card', 'create', '--file', filePath]);
    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('create_card', {
      content: body,
      parentId: 'parent-fm',
      sourceUrl: 'https://example.com/flywheel',
      tagRemIds: ['tag-a', 'tag-b'],
    });
    expect(parseSuccess(result.stdout)).toMatchObject({
      filePath,
      remIds: ['new-rem', 'ans-1'],
    });

    const updated = splitCardMarkdown(await readFile(filePath, 'utf8'));
    expect(updated.frontmatter).toEqual({
      kb_id: 'kb-live',
      rem_id: 'new-rem',
      card_id: 'new-card-1',
      parent_id: 'parent-fm',
      source_url: 'https://example.com/flywheel',
      tag_ids: ['tag-a', 'tag-b'],
    });
    expect(updated.body).toBe(body);
  });

  it('card create --file fails closed when frontmatter rem_id is already present', async () => {
    const filePath = await makeTempCardFile(
      '---\nrem_id: existing-rem\n---\n\n# Question\n\nAnswer\n'
    );
    const execute = vi.spyOn(DirectClient.prototype, 'execute');

    const result = await runCliForTest(['card', 'create', '--file', filePath]);
    expect(result.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(result.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'card_already_bound',
    });
    expect(result.stderr).toContain('card update --file');
    expect(execute).not.toHaveBeenCalled();
  });

  it('card create --content supports human-readable Markdown with fenced code blocks', async () => {
    const md = '# Question\n\n## What\n\n```text\n  line 1\n```\n';
    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      remIds: ['r1', 'a1'],
      titles: ['Question', 'What'],
      cards: [],
    });

    const result = await runCliForTest(['card', 'create', '--content', md, '--parent-id', 'p1']);
    expect(result.exitCode).toBe(0);
    expect(execute).toHaveBeenCalledWith('create_card', {
      content: md,
      parentId: 'p1',
    });
  });

  it('card update supports --content and --file (reading rem_id from frontmatter, rejecting mismatches, honoring --dry-run)', async () => {
    const filePath = await makeTempCardFile(
      '---\nkb_id: kb-1\nrem_id: card-from-fm\n---\n\n# 新题面\n\n## What\n\n新答案\n'
    );

    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockImplementation(async function (
      this: DirectClient,
      action
    ) {
      expect(this.allowsDestructive()).toBe(true);
      if (action === 'inspect_state') {
        return {
          complete: true,
          errors: [],
          rems: [{ id: 'card-from-fm', cards: [{ id: 'native-card' }] }],
        };
      }
      return {
        status: 'preview',
        dryRun: true,
        cardRemId: 'card-from-fm',
        updatedCount: 1,
        unchangedCount: 0,
        createdCount: 1,
        deletedCount: 0,
        preservedProtectedIds: [],
      };
    });

    // 1. --file without positional ID reads rem_id from frontmatter
    const fromFile = await runCliForTest([
      'card',
      'update',
      '--file',
      filePath,
      '--update-question',
      '--dry-run',
    ]);
    expect(fromFile.exitCode).toBe(0);
    expect(execute).toHaveBeenNthCalledWith(2, 'replace_card_answers', {
      cardId: 'card-from-fm',
      content: await readFile(filePath, 'utf8'),
      updateQuestion: true,
      dryRun: true,
    });

    // 2. Mismatched positional ID vs frontmatter rem_id fails closed before connecting
    execute.mockClear();
    const mismatch = await runCliForTest(['card', 'update', 'other-id', '--file', filePath]);
    expect(mismatch.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(mismatch.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'card_rem_id_mismatch',
    });
    expect(execute).not.toHaveBeenCalled();

    // 3. --content requires positional <card-rem-id>
    const missingId = await runCliForTest(['card', 'update', '--content', '## What\n\nBody']);
    expect(missingId.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(missingId.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'missing_card_rem_id',
    });
    expect(execute).not.toHaveBeenCalled();

    // 4. --content with positional ID calls replace_card_answers
    const inlineUpdate = await runCliForTest([
      'card',
      'update',
      'card-from-fm',
      '--content',
      '## What\n\nInline body',
      '--dry-run',
    ]);
    expect(inlineUpdate.exitCode).toBe(0);
    expect(execute).toHaveBeenNthCalledWith(2, 'replace_card_answers', {
      cardId: 'card-from-fm',
      content: '## What\n\nInline body',
      dryRun: true,
    });
  });

  it('card query supports --markdown and --out <path>, and rejects multiple IDs in markdown mode', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'remnote-cli-query-md-'));
    tempDirs.push(dir);
    const outPath = join(dir, 'nested', 'exported.md');
    const rendered = '---\nrem_id: card-1\ncard_id: c-1\n---\n\n# Question\n\n## What\n\nBody\n';

    const execute = vi.spyOn(DirectClient.prototype, 'execute').mockResolvedValue({
      remId: 'card-1',
      cardId: 'c-1',
      tagIds: [],
      markdown: rendered,
    });

    // Reject multiple IDs before connecting
    const multi = await runCliForTest(['card', 'query', 'card-1', 'card-2', '--markdown']);
    expect(multi.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(multi.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'invalid_markdown_query',
    });
    expect(execute).not.toHaveBeenCalled();

    // --markdown --text outputs raw Markdown
    const textOut = await runCliForTest(['card', 'query', 'card-1', '--markdown', '--text']);
    expect(textOut.exitCode).toBe(0);
    expect(textOut.stdout).toBe(rendered);
    expect(execute).toHaveBeenCalledWith('query_card_markdown', { cardRemId: 'card-1' });

    // --out implies --markdown and writes atomically
    const fileOut = await runCliForTest(['card', 'query', 'card-1', '--out', outPath]);
    expect(fileOut.exitCode).toBe(0);
    expect(parseSuccess(fileOut.stdout)).toMatchObject({
      remId: 'card-1',
      outPath,
    });
    expect(await readFile(outPath, 'utf8')).toBe(rendered);
  });

  it('card delete --file preserves local .md body, clears rem_id/card_id on real delete, and leaves file untouched on --dry-run', async () => {
    const body = '# Question\n\n## What\n\nKeep local notes\n';
    const filePath = await makeTempCardFile(
      `---\nkb_id: kb-1\nrem_id: card-1\ncard_id: native-1\nparent_id: p1\n---\n\n${body}`
    );

    const execute = vi
      .spyOn(DirectClient.prototype, 'execute')
      .mockImplementation(async (action, payload) => {
        if (action === 'inspect_state') {
          return {
            complete: true,
            errors: [],
            rems: [{ id: 'card-1', cards: [{ id: 'native-1' }] }],
          };
        }
        return { remId: payload.remId, title: 'Question', dryRun: payload.dryRun };
      });

    // 1. Mismatch rejects before connecting
    const mismatch = await runCliForTest(['card', 'delete', 'wrong-id', '--file', filePath]);
    expect(mismatch.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(mismatch.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'card_rem_id_mismatch',
    });
    expect(execute).not.toHaveBeenCalled();

    // 2. --dry-run leaves file untouched
    const beforeDry = await readFile(filePath, 'utf8');
    const dryRes = await runCliForTest(['card', 'delete', '--file', filePath, '--dry-run']);
    expect(dryRes.exitCode).toBe(0);
    expect(await readFile(filePath, 'utf8')).toBe(beforeDry);

    // 3. Real delete clears rem_id & card_id while keeping parent_id, kb_id, and body verbatim
    const realRes = await runCliForTest(['card', 'delete', '--file', filePath]);
    expect(realRes.exitCode).toBe(0);
    expect(parseSuccess(realRes.stdout)).toMatchObject({
      remId: 'card-1',
      dryRun: false,
      filePath,
    });
    const afterDelete = splitCardMarkdown(await readFile(filePath, 'utf8'));
    expect(afterDelete.frontmatter).toEqual({
      kb_id: 'kb-1',
      parent_id: 'p1',
    });
    expect(afterDelete.body).toBe(body);

    // 4. Deleting again with no rem_id in frontmatter and no positional ID fails closed
    execute.mockClear();
    const missing = await runCliForTest(['card', 'delete', '--file', filePath]);
    expect(missing.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(missing.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'missing_card_rem_id',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('card create --file fails closed before calling Bridge when official Markdown contains multiple cards', async () => {
    const filePath = await makeTempCardFile(
      '- First Q >>>\n  - Answer 1\n- Second Q >>>\n  - Answer 2\n'
    );
    const execute = vi.spyOn(DirectClient.prototype, 'execute');

    const result = await runCliForTest(['card', 'create', '--file', filePath]);
    expect(result.exitCode).toBe(EXIT.USAGE);
    expect(parseFailure(result.stderr)).toMatchObject({
      type: 'usage',
      subtype: 'single_card_file_required',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('card create --file reports unknown_outcome with created remId, cardIds, and filePath when frontmatter writeback fails', async () => {
    const filePath = await makeTempCardFile('# Question\n\n## What\n\nAnswer\n');
    vi.spyOn(DirectClient.prototype, 'execute').mockImplementation(async () => {
      await rm(filePath);
      return {
        remIds: ['created-rem-1', 'ans-1'],
        titles: ['Question', 'What'],
        kbId: 'kb-live',
        cards: [
          {
            remId: 'created-rem-1',
            question: 'Question',
            cardIds: ['created-card-1'],
            answerRemIds: ['ans-1'],
            answers: [],
            nonCardChildrenRemIds: [],
          },
        ],
      };
    });

    const result = await runCliForTest(['card', 'create', '--file', filePath]);
    expect(result.exitCode).toBe(EXIT.UNKNOWN_OUTCOME);
    expect(parseFailure(result.stderr)).toMatchObject({
      type: 'unknown_outcome',
      subtype: 'card_file_writeback_failed',
      retryable: false,
      details: {
        remId: 'created-rem-1',
        cardIds: ['created-card-1'],
        filePath,
      },
    });
  });

  it('card delete --file reports unknown_outcome with deleted remId, cardIds, and filePath when frontmatter writeback fails', async () => {
    const filePath = await makeTempCardFile(
      '---\nkb_id: kb-1\nrem_id: del-rem-1\ncard_id: del-card-1\n---\n\n# Question\n\nBody\n'
    );
    vi.spyOn(DirectClient.prototype, 'execute').mockImplementation(async (action, payload) => {
      if (action === 'inspect_state') {
        return {
          complete: true,
          errors: [],
          rems: [{ id: 'del-rem-1', cards: [{ id: 'del-card-1' }] }],
        };
      }
      await rm(filePath);
      return { remId: payload.remId, title: 'Question', dryRun: false };
    });

    const result = await runCliForTest(['card', 'delete', '--file', filePath]);
    expect(result.exitCode).toBe(EXIT.UNKNOWN_OUTCOME);
    expect(parseFailure(result.stderr)).toMatchObject({
      type: 'unknown_outcome',
      subtype: 'card_file_writeback_failed',
      retryable: false,
      details: {
        remId: 'del-rem-1',
        cardIds: ['del-card-1'],
        filePath,
      },
    });
  });
});
