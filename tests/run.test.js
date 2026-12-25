import assert from 'node:assert/strict';
import { test } from 'node:test';

import { run } from '../src/run.js';

const busy = () => {
  throw Object.assign(new Error('running'), {
    code: 'FORMATION_DEPLOY_IN_PROGRESS',
  });
};

const setup = ({ waitMs, deploys, plans = [] }) => {
  const calls = [];
  let clock = 0;
  const github = Object.fromEntries(
    ['info', 'warning', 'error', 'summary', 'output'].map((name) => {
      return [name, (value) => name === 'summary' && calls.push('summary')];
    })
  );
  const promise = run({
    inputs: { mode: 'deploy', template: 't.yaml', allowDeletes: false, waitMs },
    github,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    cli: {
      plan: () => {
        calls.push('plan');
        return plans.shift() ?? { has_changes: false, changes: [] };
      },
      deploy: () => {
        calls.push('deploy');
        return (deploys.shift() ?? busy)();
      },
    },
  });
  return { promise, calls };
};

const deployed = () => ({ status: 'active', error: null, outputs: {} });

test('waits for a running deploy, planning again each time', async () => {
  const { promise, calls } = setup({
    waitMs: 60_000,
    deploys: [busy, busy, deployed],
  });
  await promise;
  assert.deepEqual(calls, [
    'plan',
    'deploy',
    'plan',
    'deploy',
    'plan',
    'deploy',
    'summary',
  ]);
});

test('gives up when the wait runs out', async () => {
  const { promise, calls } = setup({ waitMs: 30_000, deploys: [] });
  await assert.rejects(promise, { code: 'FORMATION_DEPLOY_IN_PROGRESS' });
  assert.equal(calls.filter((call) => call === 'deploy').length, 3);
});

test('a delete that appears while waiting is refused', async () => {
  const { promise, calls } = setup({
    waitMs: 60_000,
    deploys: [busy, deployed],
    plans: [
      { has_changes: false, changes: [] },
      { has_changes: true, changes: [{ logical_id: 'Gone', action: 'delete' }] },
    ],
  });
  await assert.rejects(promise, /Nothing was applied/);
  assert.equal(calls.filter((call) => call === 'deploy').length, 1);
});

test('any other refusal is not retried', async () => {
  const { promise, calls } = setup({
    waitMs: 60_000,
    deploys: [
      () => {
        throw Object.assign(new Error('no'), { code: 'VALIDATION_FAILED' });
      },
    ],
  });
  await assert.rejects(promise, { code: 'VALIDATION_FAILED' });
  assert.equal(calls.filter((call) => call === 'deploy').length, 1);
});
