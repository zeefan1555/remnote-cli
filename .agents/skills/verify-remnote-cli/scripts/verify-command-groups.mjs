#!/usr/bin/env node
/* global console, process */

import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const MODULE_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = resolve(MODULE_DIRECTORY, '../../../..');
const MANIFEST_PATH = '.agents/skills/verify-remnote-cli/command-surface.json';
const DEFAULT_CLI = 'dist/remnote-cli/index.js';
const CONCURRENCY = 16;
const ROOT_HELP_HEADINGS = new Map([
  ['Knowledge commands:', 'knowledge'],
  ['Diagnostics and tooling:', 'diagnostics'],
  ['Raw SDK commands:', 'raw-sdk'],
]);

export class VerificationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VerificationError';
  }
}

function fail(message) {
  throw new VerificationError(message);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function pathDepth(path) {
  return path === '' ? 0 : path.split(' ').length;
}

function isWithin(path, root) {
  if (root === '') return true;
  return path === root || path.startsWith(root + ' ');
}

function selectExpected(expected, selection) {
  if (selection === 'all' || selection === 'contract') return expected;
  return expected.filter((command) => isWithin(command.path, selection));
}

function directChildren(expected, parent) {
  const expectedDepth = pathDepth(parent) + 1;
  return expected.filter(
    (command) =>
      command.path !== parent &&
      isWithin(command.path, parent) &&
      pathDepth(command.path) === expectedDepth
  );
}

function roots(expected) {
  return expected.filter((command) => command.path !== '' && !command.path.includes(' '));
}

function publicRootCommands(expected) {
  return roots(expected).filter((command) => command.hidden !== true);
}

function groupPaths(expected) {
  return expected
    .filter((command) => command.kind === 'group')
    .map((command) => command.path)
    .sort();
}

function projectCommand(command) {
  const projected = {
    path: command.path,
    kind: command.kind,
    helpSection: command.helpSection,
  };
  if (command.kind === 'action') {
    projected.risk = command.risk;
    projected.destructiveAuthorization = command.destructiveAuthorization ?? null;
    projected.bridge = command.bridge;
    projected.dynamic = command.dynamic;
  }
  return projected;
}

function compareCommands(label, actualCommands, expectedCommands) {
  const actual = new Map(
    asArray(actualCommands).map((command) => [command.path, projectCommand(command)])
  );
  const expected = new Map(
    expectedCommands.map((command) => [command.path, projectCommand(command)])
  );
  const missing = [...expected.keys()].filter((path) => !actual.has(path));
  const extra = [...actual.keys()].filter((path) => !expected.has(path));
  if (missing.length > 0) fail(label + ' is missing commands: ' + missing.join(', '));
  if (extra.length > 0) fail(label + ' has unexpected commands: ' + extra.join(', '));

  for (const [path, wanted] of expected) {
    const found = actual.get(path);
    for (const key of Object.keys(wanted)) {
      if (!isDeepStrictEqual(found[key], wanted[key])) {
        fail(
          label +
            ' disagrees for ' +
            path +
            ' on ' +
            key +
            ': expected ' +
            String(wanted[key]) +
            ', received ' +
            String(found[key])
        );
      }
    }
  }
}

function parseRootHelp(text) {
  const sections = {
    knowledge: [],
    diagnostics: [],
    'raw-sdk': [],
  };
  let section;
  for (const line of text.split(/\r?\n/)) {
    const heading = ROOT_HELP_HEADINGS.get(line.trim());
    if (heading) {
      section = heading;
      continue;
    }
    if (!section) continue;
    if (line.trim() === 'Commands:') {
      section = undefined;
      continue;
    }
    const match = line.match(/^ {2}([a-z][a-z0-9-]*)(?:\s|$)/);
    if (match) sections[section].push(match[1]);
  }
  return sections;
}

function parseGroupHelp(text) {
  const commandsIndex = text.indexOf('Commands:');
  if (commandsIndex < 0) fail('group help has no Commands section');
  const names = [];
  for (const line of text.slice(commandsIndex).split(/\r?\n/)) {
    const match = line.match(/^ {2}([a-z][a-z0-9-]*)(?:\s|$)/);
    if (match && match[1] !== 'Commands') names.push(match[1]);
  }
  return names.sort();
}

function optionPresent(help, option) {
  return help.split(/\r?\n/).some((line) => /^ {2}/.test(line) && line.includes(option));
}

function compareRootHelp(text, expected, selection) {
  const actualSections = parseRootHelp(text);
  const expectedRoots = publicRootCommands(expected);
  const wanted = new Map(expectedRoots.map((command) => [command.path, command.helpSection]));

  if (selection === 'all' || selection === 'completion' || selection === 'contract') {
    for (const section of Object.keys(actualSections)) {
      const actual = [...new Set(actualSections[section])].sort();
      const expectedNames = expectedRoots
        .filter((command) => command.helpSection === section)
        .map((command) => command.path)
        .sort();
      if (!isDeepStrictEqual(actual, expectedNames)) {
        fail(
          'root help section ' +
            section +
            ' differs: expected [' +
            expectedNames.join(', ') +
            '], received [' +
            actual.join(', ') +
            ']'
        );
      }
    }
    return;
  }

  const selectedRoot = roots(expected).find((command) => command.path === selection);
  if (!selectedRoot) fail('selection has no root command: ' + selection);
  const advertised = Object.entries(actualSections).find(([, names]) =>
    names.includes(selectedRoot.path)
  );
  if (selectedRoot.hidden === true) {
    if (advertised) fail('hidden command ' + selectedRoot.path + ' is advertised in root help');
    return;
  }
  if (!advertised || wanted.get(selectedRoot.path) !== advertised[0]) {
    fail(
      'root help places ' +
        selectedRoot.path +
        ' in ' +
        (advertised?.[0] ?? 'no section') +
        '; expected ' +
        selectedRoot.helpSection
    );
  }
}

function flattenTree(rows, output = []) {
  for (const row of asArray(rows)) {
    output.push(row);
    flattenTree(row.children, output);
  }
  return output;
}

function compareCompletions(label, actual, expectedParent, allExpected) {
  const wanted = directChildren(allExpected, expectedParent)
    .filter((command) => command.hidden !== true)
    .map((command) => ({
      name: command.path.split(' ').at(-1) ?? command.path,
      path: command.path,
      kind: command.kind,
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
  const received = asArray(actual)
    .map((candidate) => ({
      name: candidate.name,
      path: candidate.path,
      kind: candidate.kind,
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
  if (!isDeepStrictEqual(received, wanted)) {
    fail(label + ' completion differs from the expected command children');
  }
}

function expectedChildrenForHelp(allExpected, parent) {
  return directChildren(allExpected, parent)
    .filter((command) => command.hidden !== true)
    .map((command) => command.path.split(' ').at(-1))
    .sort();
}

function compareUsage(path, help) {
  const usage = help
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith('Usage: remnote-cli '));
  if (!usage || !usage.startsWith('Usage: remnote-cli ' + path)) {
    fail(path + ' help usage does not name the command path');
  }
}

function verifyCommandHelp(command, help) {
  if (command.kind === 'group') {
    compareUsage(command.path, help);
    return;
  }
  compareUsage(command.path, help);
  const wantsDestructiveFlag = command.destructiveAuthorization === 'flag';
  if (optionPresent(help, '--allow-destructive') !== wantsDestructiveFlag) {
    fail(
      command.path +
        ' help destructive flag does not match destructiveAuthorization=' +
        String(command.destructiveAuthorization)
    );
  }
  const wantsKbId = command.bridge !== 'none';
  if (optionPresent(help, '--kb-id') !== wantsKbId) {
    fail(command.path + ' help --kb-id presence does not match bridge=' + command.bridge);
  }
}

function readEnvelope(text, label) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    fail(label + ' did not return JSON: ' + error.message);
  }
  if (value?.schemaVersion !== 2 || value?.ok !== true || !('data' in value)) {
    fail(label + ' did not return a remnote-cli/v2 success envelope');
  }
  return value.data;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function kebab(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

function cliGroupName(group) {
  return group.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function capabilitySuffix(id) {
  const slug = kebab(id)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug + '-' + sha256(id).slice(0, 8);
}

function navigationCommand(capability) {
  if (capability.target === 'rem' || capability.target === 'card') {
    return { group: capability.target, command: 'object-' + kebab(capability.method) };
  }
  if (capability.target === 'query') {
    return { group: 'search', command: 'query-' + kebab(capability.method) };
  }
  if (capability.namespace === 'richText.builder') {
    return { group: 'richText', command: 'builder-' + kebab(capability.method) };
  }
  if (capability.namespace === 'plugin') {
    return { group: 'app', command: 'plugin-' + kebab(capability.method) };
  }
  if (!capability.namespace) fail('SDK capability has no navigation group: ' + capability.id);
  return { group: capability.namespace, command: kebab(capability.method) };
}

export function expectedSdkCommands(sdkFacts) {
  const catalog = {
    catalogSchemaVersion: sdkFacts.catalogSchemaVersion,
    sdkVersion: sdkFacts.sdkVersion,
    capabilities: sdkFacts.capabilities,
  };
  const actualHash = sha256(JSON.stringify(catalog));
  if (actualHash !== sdkFacts.sdkCatalogHash) {
    fail(
      'SDK facts catalog hash mismatch: expected ' +
        sdkFacts.sdkCatalogHash +
        ', computed ' +
        actualHash
    );
  }
  const ids = new Set();
  for (const capability of sdkFacts.capabilities) {
    if (ids.has(capability.id)) fail('SDK facts contain duplicate capability ' + capability.id);
    ids.add(capability.id);
  }

  const initial = sdkFacts.capabilities.map((capability) => ({
    capability,
    ...navigationCommand(capability),
  }));
  const counts = new Map();
  for (const entry of initial) {
    const key = entry.group + ':' + entry.command;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const commands = [
    { path: 'sdk', kind: 'group', helpSection: 'raw-sdk', hidden: false },
    {
      path: 'sdk capabilities',
      kind: 'action',
      helpSection: 'raw-sdk',
      hidden: false,
      risk: 'read',
      bridge: 'required',
      dynamic: false,
    },
    {
      path: 'sdk call',
      kind: 'action',
      helpSection: 'raw-sdk',
      hidden: false,
      risk: 'destructive',
      destructiveAuthorization: 'flag',
      bridge: 'required',
      dynamic: false,
    },
  ];

  const groups = new Set(initial.map((entry) => entry.group));
  for (const group of [...groups].sort()) {
    commands.push({
      path: 'sdk ' + cliGroupName(group),
      kind: 'group',
      helpSection: 'raw-sdk',
      hidden: false,
    });
  }

  const navigationPaths = new Set();
  for (const entry of initial) {
    const baseCommand = entry.command;
    const key = entry.group + ':' + baseCommand;
    const command =
      counts.get(key) === 1
        ? baseCommand
        : baseCommand + '--' + capabilitySuffix(entry.capability.id);
    const path = 'sdk ' + cliGroupName(entry.group) + ' ' + command;
    if (navigationPaths.has(path)) fail('SDK navigation generated duplicate path ' + path);
    navigationPaths.add(path);
    const risk =
      entry.capability.mode === 'destructive'
        ? 'destructive'
        : entry.capability.mode === 'read'
          ? 'read'
          : 'write';
    commands.push({
      path,
      kind: 'action',
      helpSection: 'raw-sdk',
      hidden: false,
      risk,
      ...(risk === 'destructive' ? { destructiveAuthorization: 'flag' } : {}),
      bridge: 'required',
      dynamic: false,
      capabilityId: entry.capability.id,
      capabilityMode: entry.capability.mode,
      capabilityStatus: entry.capability.status,
      capabilityTarget: entry.capability.target,
    });
  }

  return commands.sort((left, right) => left.path.localeCompare(right.path));
}

export function expectedCommands(manifest, sdkFacts) {
  const commands = [...manifest.commands, ...expectedSdkCommands(sdkFacts)];
  const paths = new Set();
  for (const command of commands) {
    if (paths.has(command.path))
      fail('Expected surface contains duplicate command ' + command.path);
    paths.add(command.path);
  }
  for (const group of manifest.groups) {
    if (!commands.some((command) => command.path === group)) {
      fail('Expected surface has no command for group ' + group);
    }
  }
  const expectedRoots = [...new Set(roots(commands).map((command) => command.path))].sort();
  const configuredRoots = [...manifest.groups].sort();
  if (!isDeepStrictEqual(expectedRoots, configuredRoots)) {
    fail(
      'Manifest roots differ: expected [' +
        configuredRoots.join(', ') +
        '], received [' +
        expectedRoots.join(', ') +
        ']'
    );
  }
  return commands.sort((left, right) => left.path.localeCompare(right.path));
}

export function verifySnapshot(snapshot, options) {
  const { selection, expected, generatedContract, requireGeneratedContract = false } = options;
  if (!expected.some((command) => command.path === selection) && selection !== 'all') {
    fail('Unknown verification selection ' + selection);
  }

  const selected = selectExpected(expected, selection);
  const selectedPaths = new Set(selected.map((command) => command.path));
  const contractCommands = asArray(snapshot.contract?.commands).filter((command) =>
    selectedPaths.has(command.path)
  );
  const schemaCommands = asArray(snapshot.schemaSummary?.commands).filter((command) =>
    selectedPaths.has(command.path)
  );
  compareCommands('contract', contractCommands, selected);
  compareCommands('schema summary', schemaCommands, selected);

  if (requireGeneratedContract && !isDeepStrictEqual(generatedContract, snapshot.contract)) {
    fail('docs/guides/cli-contract.generated.json is stale relative to the built contract command');
  }

  compareRootHelp(snapshot.rootHelp, expected, selection);

  const selectedCommandMap = new Map(selected.map((command) => [command.path, command]));
  for (const [path, command] of selectedCommandMap) {
    const actualSchema = snapshot.commands?.[path]?.schema;
    if (!actualSchema) fail('command schema was not collected for ' + path);
    compareCommands('schema ' + path, [actualSchema], [command]);
    const help = snapshot.commands?.[path]?.help;
    if (typeof help !== 'string') fail('help was not collected for ' + path);
    verifyCommandHelp(command, help);

    if (path.startsWith('sdk ') && path.split(' ').length === 3) {
      if (!help.includes('Capability: ' + command.capabilityId)) {
        fail(path + ' help does not name SDK capability ' + command.capabilityId);
      }
      if (!help.includes('Mode: ' + command.capabilityMode)) {
        fail(path + ' help does not expose SDK mode ' + command.capabilityMode);
      }
      if (!help.includes('Status: ' + command.capabilityStatus)) {
        fail(path + ' help does not expose SDK status ' + command.capabilityStatus);
      }
      const requiresTarget =
        command.capabilityTarget === 'rem' || command.capabilityTarget === 'card';
      const schemaRequiresTarget = asArray(actualSchema.input?.required).includes('targetId');
      if (schemaRequiresTarget !== requiresTarget) {
        fail(path + ' target requirement does not match SDK target ' + command.capabilityTarget);
      }
    }
  }

  const snapshotGroups = snapshot.groups ?? {};
  const expectedGroupPaths = groupPaths(selected);
  if (selection === 'completion' || selection === 'all' || selection === 'contract') {
    const allGroupPaths = groupPaths(expected);
    if (!isDeepStrictEqual(Object.keys(snapshotGroups).sort(), allGroupPaths)) {
      fail('completion verification did not collect every command group');
    }
  } else {
    if (!isDeepStrictEqual(Object.keys(snapshotGroups).sort(), expectedGroupPaths)) {
      fail('command verification did not collect every group below ' + selection);
    }
  }

  for (const [path, group] of Object.entries(snapshotGroups)) {
    const command = expected.find((candidate) => candidate.path === path);
    if (!command || command.kind !== 'group') fail('collected unknown group ' + path);
    compareCommands('schema ' + path, [group.schema], [command]);
    const helpChildren = parseGroupHelp(group.help);
    const expectedChildren = expectedChildrenForHelp(expected, path);
    if (!isDeepStrictEqual(helpChildren, expectedChildren)) {
      fail(
        path +
          ' help children differ: expected [' +
          expectedChildren.join(', ') +
          '], received [' +
          helpChildren.join(', ') +
          ']'
      );
    }
    compareCompletions(path + ' completion', group.completion?.candidates, path, expected);
    const descendants = flattenTree(group.tree?.tree).filter((row) => row.path !== path);
    const wantedDescendants = expected.filter(
      (candidate) => candidate.path !== path && isWithin(candidate.path, path)
    );
    compareCommands('schema tree ' + path, descendants, wantedDescendants);
  }

  if (selection === 'all' || selection === 'completion' || selection === 'contract') {
    compareCompletions('root completion', snapshot.rootCompletion?.candidates, '', expected);
  } else {
    const selectedRoot = roots(expected).find((command) => command.path === selection);
    const candidates = asArray(snapshot.rootCompletion?.candidates);
    const advertised = candidates.some((candidate) => candidate.path === selection);
    if (selectedRoot.hidden === true && advertised) {
      fail('hidden command ' + selection + ' appears in root completion');
    }
    if (selectedRoot.hidden !== true && !advertised) {
      fail('root completion omits ' + selection);
    }
  }

  return {
    selection,
    commands: selected.length,
    groups: Object.keys(snapshotGroups).length,
    rootCommands: publicRootCommands(expected).length,
  };
}

function parseArguments(argv) {
  const options = { build: true, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--all') options.selection = 'all';
    else if (argument === '--group') options.selection = argv[++index];
    else if (argument === '--repo') options.repo = resolve(argv[++index]);
    else if (argument === '--cli') options.cli = resolve(argv[++index]);
    else if (argument === '--evidence') options.evidence = resolve(argv[++index]);
    else if (argument === '--no-build') options.build = false;
    else if (argument === '--json') options.json = true;
    else if (argument === '--help' || argument === '-h') options.help = true;
    else fail('Unknown argument: ' + argument);
  }
  return options;
}

function printHelp() {
  console.log(
    [
      'Usage: verify-command-groups.mjs (--group <command> | --all) [options]',
      '',
      'Options:',
      '  --group <command>  Verify one top-level command family',
      '  --all              Verify the complete command surface',
      '  --repo <path>      Repository root (default: this checkout)',
      '  --cli <path>       Built CLI entry (default: dist/remnote-cli/index.js)',
      '  --evidence <path>  Write manifest.json evidence to this directory',
      '  --no-build         Reuse the current dist build',
      '  --json             Print a machine-readable receipt',
    ].join('\n')
  );
}

async function runProcess(command, args, options = {}) {
  return new Promise((resolveResult) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => resolveResult({ code: -1, stdout, stderr: error.message }));
    child.on('close', (code) => resolveResult({ code: code ?? -1, stdout, stderr }));
  });
}

async function mapConcurrent(items, limit, callback) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await callback(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function buildCli(repo, env) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = await runProcess(npm, ['run', 'build'], { cwd: repo, env });
  if (result.code !== 0) {
    fail('build failed\n' + result.stdout + result.stderr);
  }
}

function createRunner(repo, cli, stateHome) {
  return async function run(args) {
    const result = await runProcess(process.execPath, [cli, ...args], {
      cwd: repo,
      env: { ...process.env, REMNOTE_CLI_STATE_HOME: stateHome },
    });
    if (result.code !== 0) {
      fail(
        'remnote-cli ' +
          args.join(' ') +
          ' exited ' +
          result.code +
          '\nstdout:\n' +
          result.stdout +
          '\nstderr:\n' +
          result.stderr
      );
    }
    return result.stdout;
  };
}

async function collectSnapshot({ repo, cli, selection, expected }) {
  const stateHome = await mkdtemp(join(tmpdir(), 'remnote-verify-command-groups.'));
  const run = createRunner(repo, cli, stateHome);
  try {
    const [contractText, schemaSummaryText, rootHelp, rootCompletionText] = await Promise.all([
      run(['contract']),
      run(['schema']),
      run(['--help']),
      run(['completion']),
    ]);
    const contract = readEnvelope(contractText, 'contract');
    const schemaSummary = readEnvelope(schemaSummaryText, 'schema');
    const rootCompletion = readEnvelope(rootCompletionText, 'completion');
    const selected = selectExpected(expected, selection);
    const selectedGroups =
      selection === 'all' || selection === 'completion' || selection === 'contract'
        ? groupPaths(expected)
        : groupPaths(selected);

    const commandResults = await mapConcurrent(selected, CONCURRENCY, async (command) => {
      const pathParts = command.path.split(' ');
      const [schemaText, help] = await Promise.all([
        run(['schema', ...pathParts]),
        run([...pathParts, '--help']),
      ]);
      return [command.path, { schema: readEnvelope(schemaText, 'schema ' + command.path), help }];
    });
    const groups = Object.fromEntries(
      await mapConcurrent(selectedGroups, 8, async (path) => {
        const pathParts = path.split(' ');
        const [schemaText, help, completionText, treeText] = await Promise.all([
          run(['schema', ...pathParts]),
          run([...pathParts, '--help']),
          run(['completion', ...pathParts]),
          run(['schema', ...pathParts, '--tree']),
        ]);
        return [
          path,
          {
            schema: readEnvelope(schemaText, 'schema ' + path),
            help,
            completion: readEnvelope(completionText, 'completion ' + path),
            tree: readEnvelope(treeText, 'schema tree ' + path),
          },
        ];
      })
    );
    return {
      contract,
      schemaSummary,
      rootHelp,
      rootCompletion,
      commands: Object.fromEntries(commandResults),
      groups,
    };
  } finally {
    await rm(stateHome, { recursive: true, force: true });
  }
}

async function currentHead(repo, env) {
  const result = await runProcess('git', ['rev-parse', 'HEAD'], { cwd: repo, env });
  return result.code === 0 ? result.stdout.trim() : 'unknown';
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  if (!options.selection) fail('Pass --group <command> or --all');

  const repo = options.repo ?? DEFAULT_REPO;
  const cli = options.cli ?? join(repo, DEFAULT_CLI);
  if (options.build) await buildCli(repo, process.env);

  const manifest = JSON.parse(await readFile(join(repo, MANIFEST_PATH), 'utf8'));
  const sdkConfig = manifest.sdk;
  const sdkFacts = JSON.parse(await readFile(join(repo, sdkConfig.factsPath), 'utf8'));
  const generatedContract = JSON.parse(
    await readFile(join(repo, sdkConfig.generatedContractPath), 'utf8')
  );
  const expected = expectedCommands(manifest, sdkFacts);
  const snapshot = await collectSnapshot({ repo, cli, selection: options.selection, expected });
  const requireGeneratedContract = options.selection === 'all' || options.selection === 'contract';
  const result = verifySnapshot(snapshot, {
    selection: options.selection,
    expected,
    generatedContract,
    requireGeneratedContract,
  });

  const receipt = {
    schemaVersion: 1,
    outcome: 'passed',
    selection: result.selection,
    commands: result.commands,
    groups: result.groups,
    rootCommands: result.rootCommands,
    syncCommit: manifest.syncCommit,
    head: await currentHead(repo, process.env),
    node: process.version,
    time: new Date().toISOString(),
  };
  if (options.evidence) {
    await mkdir(options.evidence, { recursive: true });
    await writeFile(
      join(options.evidence, 'manifest.json'),
      JSON.stringify(receipt, null, 2) + '\n'
    );
  }
  if (options.json) console.log(JSON.stringify(receipt));
  else {
    console.log(
      'outcome=passed selection=' +
        result.selection +
        ' commands=' +
        result.commands +
        ' groups=' +
        result.groups +
        ' rootCommands=' +
        result.rootCommands
    );
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((error) => {
    if (error instanceof VerificationError) console.error('Verification failed: ' + error.message);
    else console.error(error);
    process.exitCode = 1;
  });
}
