#!/usr/bin/env node
// Stands in for npm: "installs" a CLI that records its calls and answers from
// the scenario file, one answer per command.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
appendFileSync(
  process.env.FAKE_CALLS,
  `${JSON.stringify({ npm: args, hasToken: 'NATURALI_TOKEN' in process.env })}\n`
);

const root = join(
  args[args.indexOf('--prefix') + 1],
  'node_modules/@naturali/cli'
);
mkdirSync(join(root, 'bin'), { recursive: true });
writeFileSync(join(root, 'package.json'), '{"type":"module"}');
writeFileSync(
  join(root, 'bin/naturali'),
  `import { appendFileSync, readFileSync } from 'node:fs';
const [command, ...args] = process.argv.slice(2);
const at = args.indexOf('--parameters');
const parameters = at < 0 ? null : JSON.parse(readFileSync(args[at + 1].slice(1), 'utf8'));
appendFileSync(process.env.FAKE_CALLS, JSON.stringify({ command, args, parameters }) + '\\n');
const { status = 0, stdout, stderr } = JSON.parse(readFileSync(process.env.FAKE_SCENARIO, 'utf8'))[command];
if (stdout) process.stdout.write(JSON.stringify(stdout));
if (stderr) process.stderr.write(stderr);
process.exitCode = status;
`
);
