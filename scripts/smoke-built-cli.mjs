#!/usr/bin/env node
/* global console, process */
import { constants } from 'node:fs';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const execute = promisify(execFile);
const repository = dirname(dirname(fileURLToPath(import.meta.url)));
const binary = join(repository, 'dist', 'remnote-cli', 'index.js');
const packageJson = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'));
const temporary = await mkdtemp(join(tmpdir(), 'remnote-cli-smoke-'));

async function run(args, env = process.env) {
  return execute(process.execPath, [binary, ...args], {
    cwd: repository,
    env,
    encoding: 'utf8',
  });
}

function envelope(text) {
  const value = JSON.parse(text);
  if (!value || value.schemaVersion !== 2)
    throw new Error('Built CLI returned an unexpected envelope');
  return value;
}

try {
  await access(binary, constants.X_OK);

  const version = await run(['--version']);
  if (version.stdout.trim() !== packageJson.version)
    throw new Error('Built CLI version does not match package.json');

  const help = await run(['--help']);
  if (!/^\s+card\s+Create, update, delete, and query review cards/m.test(help.stdout))
    throw new Error('Built CLI does not expose card CRUD');
  if (/^\s+(?:task|flashcards|apply)(?:\s|$)/m.test(help.stdout))
    throw new Error('Built CLI still exposes a removed task command');
  for (const args of [
    ['card', 'create', '--help'],
    ['card', 'delete', '--help'],
    ['card', 'update', '--help'],
    ['card', 'query', '--help'],
    ['rem', 'create', '--help'],
    ['rem', 'update', '--help'],
    ['rem', 'inspect', '--help'],
    ['sdk', 'card', '--help'],
    ['batch', '--help'],
  ]) {
    const output = await run(args);
    if (!output.stdout.includes(`Usage: remnote-cli ${args.slice(0, -1).join(' ')}`))
      throw new Error('Built CLI lost a retained command: ' + args.join(' '));
  }

  try {
    await run(['card', 'apply', '--plan', '-', '--idempotency-key', 'removed']);
    throw new Error('Built CLI accepted the removed card apply command');
  } catch (error) {
    if (error.code !== 2 || envelope(error.stderr).error.subtype !== 'unknown_subcommand')
      throw error;
  }

  const contract = envelope((await run(['contract'])).stdout);
  if (
    contract.ok !== true ||
    contract.data.output.schemaVersion !== 2 ||
    contract.data.commands.length === 0
  )
    throw new Error('Built CLI contract is incomplete');
  if (
    'plans' in contract.data ||
    'requiredCapabilities' in contract.data ||
    !contract.data.commands.some(
      ({ path, kind, risk, bridge }) =>
        path === 'card create' && kind === 'action' && risk === 'write' && bridge === 'required'
    )
  )
    throw new Error('Built CLI contract is missing card create or still exposes task plans');

  for (const path of ['rem assert', 'rem children replace', 'rem property set']) {
    if (contract.data.commands.some((command) => command.path === path))
      throw new Error('Built CLI retained removed command: ' + path);
    try {
      await run(['schema', path]);
      throw new Error('Built CLI discovered removed command: ' + path);
    } catch (error) {
      if (error.code !== 2 || envelope(error.stderr).error.subtype !== 'unknown_command_schema')
        throw error;
    }
  }
  for (const path of ['rem delete', 'card delete', 'tag delete']) {
    const schema = envelope((await run(['schema', path])).stdout).data;
    if (
      schema.destructiveAuthorization !== 'exact-target' ||
      'allowDestructive' in schema.input.properties
    )
      throw new Error('Built CLI advertised a flag for exact deletion: ' + path);
  }
  const update = envelope((await run(['schema', 'rem update'])).stdout).data;
  if (!['content', 'expectedTextHash'].every((name) => update.input.required.includes(name)))
    throw new Error('Built CLI lost mandatory content guards');
  if (['title', 'addAliases', 'removeAliases'].some((name) => name in update.input.properties))
    throw new Error('Built CLI retained metadata update options');
  const cardUpdate = envelope((await run(['schema', 'card update'])).stdout).data;
  if (cardUpdate.input.constraints[0]?.type !== 'exactly-one-of')
    throw new Error('Built CLI lost card update constraints');
  const tagKind = envelope((await run(['schema', 'tag create'])).stdout).data.input.properties.kind
    .enum;
  if (JSON.stringify(tagKind) !== JSON.stringify(['concept', 'folder']))
    throw new Error('Built CLI lost Tag enum choices');
  const inspectHelp = (await run(['rem', 'inspect', '--help'])).stdout;
  if (!inspectHelp.includes('textHash') || /--expect|--strict/.test(inspectHelp))
    throw new Error('Built CLI inspect fields or options are stale');
  const rootTree = envelope((await run(['schema', '--tree'])).stdout).data.tree;
  if (rootTree.some((row) => row.name === 'sdk'))
    throw new Error('Built CLI default tree includes raw SDK');
  const sdkTree = envelope((await run(['schema', 'sdk', '--tree'])).stdout).data.tree;
  if (!sdkTree.some((row) => row.name === 'rem'))
    throw new Error('Built CLI explicit SDK tree is empty');
  const doctor = envelope(
    (
      await run(['doctor', '--offline'], {
        ...process.env,
        REMNOTE_CLI_STATE_HOME: join(temporary, 'state'),
      })
    ).stdout
  );
  if (doctor.ok !== true || doctor.data.offline !== true || doctor.data.summary.fail !== 0)
    throw new Error('Built CLI offline doctor failed');

  console.log('Built CLI smoke passed at version ' + packageJson.version);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
