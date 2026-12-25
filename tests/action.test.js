// Runs the action's entry point as the runner does, with a fake npm on PATH.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { test } from 'node:test';

const ENTRY = resolve(import.meta.dirname, '../src/index.js');
const FAKE_NPM = resolve(import.meta.dirname, 'fakeNpm.js');

const SECRET = 'top-secret-value';

const PLAN = {
  has_changes: true,
  changes: [
    { logical_id: 'Bot', resource_type: 'agent', action: 'create' },
    {
      logical_id: 'Tool',
      resource_type: 'tool',
      action: 'update',
      changed_properties: [{ path: 'config.url', before: SECRET, after: SECRET }],
      diff: { desired: { url: SECRET }, current: { url: SECRET } },
    },
    { logical_id: 'Same', resource_type: 'policy', action: 'no_change' },
  ],
};
const PLAN_WITH_DELETE = {
  ...PLAN,
  changes: [
    ...PLAN.changes,
    { logical_id: 'Gone', resource_type: 'collection', action: 'delete' },
  ],
};
const DEPLOYED = {
  id: 'form_1',
  status: 'active',
  error: null,
  outputs: { agent_id: 'agent_1' },
};

const runAction = ({ inputs = {}, env = {}, plan = PLAN, deploy } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'formation-action-'));
  mkdirSync(join(dir, 'bin'));
  symlinkSync(FAKE_NPM, join(dir, 'bin/npm'));
  const paths = {
    calls: join(dir, 'calls'),
    scenario: join(dir, 'scenario.json'),
    summary: join(dir, 'summary.md'),
    output: join(dir, 'output'),
  };
  writeFileSync(
    paths.scenario,
    JSON.stringify({
      'plan-formation': { stdout: plan },
      'update-formation': deploy ?? { stdout: DEPLOYED },
      'apply-formation': deploy ?? { stdout: DEPLOYED },
    })
  );
  const defaults = {
    mode: 'plan',
    'formation-id': 'form_1',
    template: 'naturali/formation.yaml',
    parameters: '',
    'allow-deletes': 'false',
    'wait-minutes': '0',
    'cli-version': '1.2.3',
  };
  const result = spawnSync(process.execPath, [ENTRY], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
      RUNNER_TEMP: dir,
      GITHUB_STEP_SUMMARY: paths.summary,
      GITHUB_OUTPUT: paths.output,
      FAKE_CALLS: paths.calls,
      FAKE_SCENARIO: paths.scenario,
      NATURALI_TOKEN: 'nat_sk_test',
      NATURALI_PROJECT_ID: 'proj_1',
      ...Object.fromEntries(
        Object.entries({ ...defaults, ...inputs }).map(([name, value]) => {
          return [`INPUT_${name.toUpperCase()}`, value];
        })
      ),
      ...env,
    },
  });
  const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
  const calls = read(paths.calls)
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return {
    status: result.status,
    log: result.stdout + result.stderr,
    summary: read(paths.summary),
    output: read(paths.output),
    calls,
    commands: calls.flatMap(({ command }) => command ?? []),
  };
};

test('plan writes the changes to the summary and applies nothing', () => {
  const result = runAction();
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(result.commands, ['plan-formation']);
  assert.match(result.summary, /1 to create, 1 to update, 0 to delete/);
  assert.match(result.summary, /\| Create \| Bot \| agent \|/);
  assert.match(result.summary, /\| Update \| Tool \| tool \| <code>config\.url<\/code> \|/);
  assert.doesNotMatch(result.summary, /Same/);
  assert.match(result.output, /has-changes<<.*\ntrue\n/);
});

test('plan sends the project, the formation and the template', () => {
  const { calls } = runAction();
  assert.deepEqual(calls.at(-1).args, [
    '--project-id',
    'proj_1',
    '--formation-id',
    'form_1',
    '--template',
    '@naturali/formation.yaml',
  ]);
});

test('a plan that deletes warns and succeeds', () => {
  const result = runAction({ plan: PLAN_WITH_DELETE });
  assert.equal(result.status, 0, result.log);
  assert.match(result.log, /::warning::.*Gone/);
  assert.match(result.summary, /This plan deletes resources/);
});

test('no property value reaches the log or the summary', () => {
  const { log, summary, output } = runAction({ inputs: { mode: 'deploy' } });
  assert.ok(!`${log}${summary}${output}`.includes(SECRET));
});

test('deploy plans, applies and returns the outputs', () => {
  const result = runAction({ inputs: { mode: 'deploy' } });
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(result.commands, ['plan-formation', 'update-formation']);
  assert.match(result.output, /formation-id<<.*\nform_1\n/);
  assert.match(result.output, /outputs<<.*\n\{"agent_id":"agent_1"\}\n/);
});

const BY_NAME = { name: 'my stack', 'formation-id': '' };

test('plan by name sends the name', () => {
  const result = runAction({ inputs: BY_NAME });
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(result.commands, ['plan-formation']);
  const { args } = result.calls.at(-1);
  assert.equal(args[args.indexOf('--name') + 1], 'my stack');
  assert.ok(!args.includes('--formation-id'));
});

test('deploy by name plans, then applies', () => {
  const result = runAction({ inputs: { ...BY_NAME, mode: 'deploy' } });
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(result.commands, ['plan-formation', 'apply-formation']);
  const { args } = result.calls.at(-1);
  assert.equal(args[args.indexOf('--name') + 1], 'my stack');
});

test('a failed deploy the CLI answers with success fails the step', () => {
  const result = runAction({
    inputs: { ...BY_NAME, mode: 'deploy' },
    deploy: {
      stdout: {
        id: 'form_1',
        status: 'failed',
        error: { code: 'VALIDATION_FAILED', message: 'bad url' },
      },
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.log, /::error::Deploy failed: VALIDATION_FAILED: bad url/);
});

test('deploy refuses a plan that deletes, and shows it', () => {
  const result = runAction({
    inputs: { mode: 'deploy' },
    plan: PLAN_WITH_DELETE,
  });
  assert.equal(result.status, 1);
  assert.deepEqual(result.commands, ['plan-formation']);
  assert.match(result.log, /::error::.*Gone.*Nothing was applied/);
  assert.match(result.summary, /\| Delete \| Gone \|/);
});

test('deploy applies a plan that deletes with allow-deletes', () => {
  const result = runAction({
    inputs: { mode: 'deploy', 'allow-deletes': 'true' },
    plan: PLAN_WITH_DELETE,
  });
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(result.commands, ['plan-formation', 'update-formation']);
});

test('a plan the key may not apply fails', () => {
  const result = runAction({
    plan: {
      ...PLAN,
      unauthorized_actions: [
        { logical_id: 'Bot', resource_type: 'agent', action: 'agents:CreateAgent' },
      ],
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.log, /::error::.*agents:CreateAgent \(Bot\)/);
});

test('an active formation with an error succeeds with a warning', () => {
  const result = runAction({
    inputs: { mode: 'deploy' },
    deploy: {
      stdout: {
        ...DEPLOYED,
        error: {
          code: 'FORMATION_REMOVED_RESOURCE_NOT_DELETED',
          message: 'Gone is still live',
        },
      },
    },
  });
  assert.equal(result.status, 0, result.log);
  assert.match(
    result.log,
    /::warning::.*FORMATION_REMOVED_RESOURCE_NOT_DELETED: Gone is still live/
  );
});

test('a failed deploy fails the step', () => {
  const result = runAction({
    inputs: { mode: 'deploy' },
    deploy: {
      status: 1,
      stdout: { status: 'failed' },
      stderr: 'Deploy failed: VALIDATION_FAILED: bad url',
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.log, /::error::Deploy failed: VALIDATION_FAILED: bad url/);
});

test('parameters name their variables, and the empty ones are left out', () => {
  const result = runAction({
    inputs: {
      mode: 'deploy',
      parameters: 'BotToken=BOT_TOKEN\nClientId = CLIENT_ID\nOther=OTHER\n',
    },
    env: { BOT_TOKEN: SECRET, CLIENT_ID: '' },
  });
  assert.equal(result.status, 0, result.log);
  const sent = result.calls.filter(({ command }) => command);
  assert.equal(sent.length, 2);
  for (const { parameters, args } of sent) {
    assert.deepEqual(parameters, { BotToken: { env: 'BOT_TOKEN' } });
    assert.ok(!args.join(' ').includes(SECRET));
  }
  assert.match(result.log, /ClientId \(CLIENT_ID\), Other \(OTHER\)/);
});

test('without a value, no parameters are sent', () => {
  const { calls } = runAction({ inputs: { parameters: 'ClientId=CLIENT_ID' } });
  assert.equal(calls.at(-1).parameters, null);
});

test('npm never receives the API key', () => {
  const { calls } = runAction();
  assert.ok(calls[0].npm.includes('@naturali/cli@1.2.3'));
  assert.equal(calls[0].hasToken, false);
});

test('invalid inputs fail before anything runs', () => {
  const cases = [
    { env: { NATURALI_TOKEN: '' }, error: /NATURALI_TOKEN/ },
    { env: { NATURALI_PROJECT_ID: '' }, error: /NATURALI_PROJECT_ID/ },
    { inputs: { mode: 'apply' }, error: /"mode" must be plan or deploy/ },
    { inputs: { 'formation-id': '' }, error: /exactly one of/ },
    { inputs: { name: 'stack' }, error: /exactly one of/ },
    { inputs: { 'allow-deletes': 'yes' }, error: /"allow-deletes"/ },
    { inputs: { 'wait-minutes': 'soon' }, error: /"wait-minutes"/ },
    { inputs: { 'cli-version': 'latest' }, error: /"cli-version"/ },
    { inputs: { parameters: `Token=${SECRET}` }, error: /"parameters"/ },
  ];
  for (const { error, ...args } of cases) {
    const result = runAction(args);
    assert.equal(result.status, 1);
    assert.match(result.log, error);
    assert.ok(!result.log.includes(SECRET));
    assert.deepEqual(result.calls, []);
  }
});

test('a resource name cannot run a workflow command', () => {
  const { log } = runAction({
    plan: {
      has_changes: true,
      changes: [
        {
          logical_id: 'a\n::error::forged',
          resource_type: 'agent',
          action: 'create',
        },
      ],
    },
  });
  const [, token, body] = /::stop-commands::(\S+)\n([\s\S]*?)\n::\1::/.exec(log);
  assert.ok(token && body.includes('::error::forged'));
});
