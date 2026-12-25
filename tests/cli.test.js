// Installs the published CLI the action pins, so a flag it renames fails here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { installCli } from '../src/cli.js';

const actionYml = readFileSync(
  join(import.meta.dirname, '../action.yml'),
  'utf8'
);

test('the pinned CLI has the commands and flags the action uses', () => {
  const [, version] = /default: (\d+\.\d+\.\d+)$/m.exec(actionYml);
  const entry = installCli({ version, env: process.env });
  for (const command of ['plan-formation', 'update-formation']) {
    const help = spawnSync(process.execPath, [entry, command, '--help'], {
      encoding: 'utf8',
    });
    assert.equal(help.status, 0, help.stderr);
    for (const flag of ['project-id', 'formation-id', 'template', 'parameters']) {
      assert.match(help.stdout, new RegExp(`--${flag} `));
    }
  }
});
