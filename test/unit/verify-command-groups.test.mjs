import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  VerificationError,
  expectedSdkCommands,
  verifySnapshot,
} from '../../.agents/skills/verify-remnote-cli/scripts/verify-command-groups.mjs';

function group(path, helpSection = 'knowledge') {
  return { path, kind: 'group', helpSection, hidden: false };
}

function action(path, risk, bridge, destructiveAuthorization) {
  return {
    path,
    kind: 'action',
    helpSection: 'knowledge',
    hidden: false,
    risk,
    bridge,
    dynamic: false,
    ...(destructiveAuthorization ? { destructiveAuthorization } : {}),
  };
}

const expected = [group('card'), action('card create', 'write', 'required')];

function validSnapshot() {
  return {
    contract: {
      commands: [group('card'), action('card create', 'write', 'required')],
    },
    schemaSummary: {
      commands: [
        { ...group('card'), hidden: false },
        { ...action('card create', 'write', 'required'), hidden: false },
      ],
    },
    rootHelp: [
      'Usage: remnote-cli',
      '',
      'Knowledge commands:',
      '  card                                Cards',
      '',
      'Diagnostics and tooling:',
      '',
      'Raw SDK commands:',
      '',
    ].join('\n'),
    rootCompletion: {
      candidates: [{ name: 'card', path: 'card', kind: 'group' }],
    },
    commands: {
      card: {
        schema: group('card'),
        help: 'Usage: remnote-cli card [options] [command]\n\nCommands:\n  create [options]\n',
      },
      'card create': {
        schema: {
          ...action('card create', 'write', 'required'),
          usage: 'card create',
        },
        help: 'Usage: remnote-cli card create [options]\n\nOptions:\n  --kb-id <id>  Require this exact active knowledge base\n',
      },
    },
    groups: {
      card: {
        schema: group('card'),
        help: 'Usage: remnote-cli card [options] [command]\n\nCommands:\n  create [options]\n',
        completion: { candidates: [{ name: 'create', path: 'card create', kind: 'action' }] },
        tree: { tree: [action('card create', 'write', 'required')] },
      },
    },
  };
}

function verify(snapshot) {
  return verifySnapshot(snapshot, {
    selection: 'card',
    expected,
    generatedContract: snapshot.contract,
  });
}

describe('verify-command-groups', () => {
  const sdkFacts = JSON.parse(
    readFileSync(
      new URL('../../src/remnote-cli/spec/sdk-facts.generated.json', import.meta.url),
      'utf8'
    )
  );

  it('passes a coherent command family', () => {
    expect(verify(validSnapshot())).toMatchObject({ selection: 'card', commands: 2, groups: 1 });
  });

  it('fails when an advertised action is missing from the schema summary', () => {
    const snapshot = validSnapshot();
    snapshot.schemaSummary.commands = snapshot.schemaSummary.commands.filter(
      (command) => command.path !== 'card create'
    );
    expect(() => verify(snapshot)).toThrow(/schema summary is missing commands: card create/);
  });

  it('fails when help points at a different command path than schema', () => {
    const snapshot = validSnapshot();
    snapshot.commands['card create'].help =
      'Usage: remnote-cli card update [options]\n\nOptions:\n  --kb-id <id>\n';
    expect(() => verify(snapshot)).toThrow(/card create help usage does not name the command path/);
  });

  it.each([
    ['risk', 'read', 'write'],
    ['bridge', 'none', 'required'],
  ])('fails when %s metadata drifts', (field, actual, expectedValue) => {
    const snapshot = validSnapshot();
    snapshot.commands['card create'].schema[field] = actual;
    expect(() => verify(snapshot)).toThrow(
      new RegExp(
        'schema card create disagrees for card create on ' + field + ': expected ' + expectedValue
      )
    );
  });

  it('exposes failures as a stable verification error', () => {
    const snapshot = validSnapshot();
    snapshot.rootCompletion.candidates = [];
    expect(() => verify(snapshot)).toThrow(VerificationError);
  });

  it('independently derives all 286 SDK navigation actions', () => {
    const commands = expectedSdkCommands(sdkFacts);
    const actions = commands.filter((command) => command.path.split(' ').length === 3);
    expect(commands).toHaveLength(308);
    expect(actions).toHaveLength(286);
    expect(new Set(actions.map((command) => command.path)).size).toBe(286);
  });

  it('rejects an SDK facts hash that does not cover the capabilities', () => {
    expect(() => expectedSdkCommands({ ...sdkFacts, sdkCatalogHash: '0'.repeat(64) })).toThrow(
      /SDK facts catalog hash mismatch/
    );
  });
});
