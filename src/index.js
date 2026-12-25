import { createCli, installCli, writeParameters } from './cli.js';
import { createGithub } from './github.js';
import { readInputs } from './inputs.js';
import { run } from './run.js';

const { env } = process;
const github = createGithub(env);

try {
  const inputs = readInputs(env);
  const { omitted, file } = writeParameters({
    parameters: inputs.parameters,
    env,
  });
  if (omitted.length > 0) {
    const list = omitted.map(([name, variable]) => `${name} (${variable})`);
    github.info(`Left out, their variables are empty: ${list.join(', ')}`);
  }
  const entry = installCli({ version: inputs.cliVersion, env });
  await run({
    inputs,
    cli: createCli({ entry, inputs, parametersFile: file, env }),
    github,
  });
} catch (error) {
  github.error(error.message);
  process.exitCode = 1;
}
