const read = ({ env, name }) => {
  return (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
};

const readRequired = ({ env, name }) => {
  const value = read({ env, name });
  if (!value) throw new Error(`The input "${name}" is required.`);
  return value;
};

const readChoice = ({ env, name, choices }) => {
  const value = read({ env, name });
  if (!choices.includes(value)) {
    throw new Error(`The input "${name}" must be ${choices.join(' or ')}.`);
  }
  return value;
};

/** Maps each parameter to the environment variable holding its value. */
const parseParameters = (text) => {
  const parameters = {};
  for (const line of text.split('\n').map((item) => item.trim())) {
    if (!line) continue;
    const match = /^([^\s=]+)\s*=\s*([A-Za-z_][A-Za-z0-9_]*)$/.exec(line);
    // The line is not echoed: a value written in place of a name may be a secret.
    if (!match) {
      throw new Error(
        'Each line of the input "parameters" must be Parameter=ENVIRONMENT_VARIABLE.'
      );
    }
    parameters[match[1]] = match[2];
  }
  return parameters;
};

/** The formation the calls name: by its name, or by its id. */
const readFormation = (env) => {
  const name = read({ env, name: 'name' });
  const formationId = read({ env, name: 'formation-id' });
  if (Boolean(name) === Boolean(formationId)) {
    throw new Error('Give exactly one of the inputs "name" and "formation-id".');
  }
  return { name, formationId };
};

export const readInputs = (env) => {
  for (const name of ['NATURALI_TOKEN', 'NATURALI_PROJECT_ID']) {
    if (!env[name]) {
      throw new Error(
        `Set ${name} in the step's env. A secret is empty when it is not saved, and in a pull request from a fork or from Dependabot.`
      );
    }
  }

  const waitMinutes = Number(readRequired({ env, name: 'wait-minutes' }));
  if (!Number.isFinite(waitMinutes) || waitMinutes < 0) {
    throw new Error('The input "wait-minutes" must be a number of minutes.');
  }

  const cliVersion = readRequired({ env, name: 'cli-version' });
  if (!/^\d+\.\d+\.\d+$/.test(cliVersion)) {
    throw new Error('The input "cli-version" must be an exact version.');
  }

  return {
    mode: readChoice({ env, name: 'mode', choices: ['plan', 'deploy'] }),
    projectId: env.NATURALI_PROJECT_ID,
    ...readFormation(env),
    template: readRequired({ env, name: 'template' }),
    parameters: parseParameters(read({ env, name: 'parameters' })),
    allowDeletes:
      readChoice({ env, name: 'allow-deletes', choices: ['true', 'false'] }) ===
      'true',
    waitMs: waitMinutes * 60_000,
    cliVersion,
  };
};
