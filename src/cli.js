import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MAX_BUFFER = 256 * 1024 * 1024;

export class CliError extends Error {
  constructor({ message, code }) {
    super(message);
    this.code = code;
  }
}

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** Installs the CLI and returns the path of its entry file. */
export const installCli = ({ version, env }) => {
  const prefix = mkdtempSync(join(env.RUNNER_TEMP || tmpdir(), 'naturali-'));
  const { NATURALI_TOKEN: _token, ...npmEnv } = env;
  const result = spawnSync(
    'npm',
    [
      'install',
      '--prefix',
      prefix,
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      `@naturali/cli@${version}`,
    ],
    { cwd: prefix, env: npmEnv, encoding: 'utf8', maxBuffer: MAX_BUFFER }
  );
  if (result.status !== 0) {
    throw new Error(
      `Could not install @naturali/cli@${version}: ${result.error?.message ?? result.stderr}`
    );
  }
  return join(prefix, 'node_modules', '@naturali', 'cli', 'bin', 'naturali');
};

/**
 * Writes the parameters file. It names the variables instead of holding their
 * values, so no secret reaches the disk or the command line.
 */
export const writeParameters = ({ parameters, env }) => {
  const entries = Object.entries(parameters);
  const omitted = entries.filter(([, variable]) => !env[variable]);
  const given = entries.filter(([, variable]) => env[variable]);
  if (given.length === 0) return { omitted };

  const file = join(
    mkdtempSync(join(env.RUNNER_TEMP || tmpdir(), 'naturali-')),
    'parameters.json'
  );
  writeFileSync(
    file,
    JSON.stringify(
      Object.fromEntries(given.map(([name, variable]) => [name, { env: variable }]))
    )
  );
  return { omitted, file };
};

/** Builds the two calls the action makes, each returning the parsed response. */
export const createCli = ({ entry, inputs, parametersFile, env }) => {
  const run = (command) => {
    const result = spawnSync(
      process.execPath,
      [
        entry,
        command,
        '--project-id',
        inputs.projectId,
        ...(inputs.name
          ? ['--name', inputs.name]
          : ['--formation-id', inputs.formationId]),
        '--template',
        `@${inputs.template}`,
        ...(parametersFile ? ['--parameters', `@${parametersFile}`] : []),
      ],
      { env, encoding: 'utf8', maxBuffer: MAX_BUFFER }
    );
    if (result.status === 0) {
      const body = parseJson(result.stdout);
      if (body) return body;
      throw new CliError({ message: `${command} did not answer JSON.` });
    }
    const message =
      result.stderr?.trim() || result.error?.message || `${command} failed.`;
    throw new CliError({ message, code: parseJson(message)?.error?.code });
  };

  return {
    plan: () => run('plan-formation'),
    deploy: () => run(inputs.name ? 'apply-formation' : 'update-formation'),
  };
};
