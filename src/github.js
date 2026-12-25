import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';

const escape = (message) => {
  return message
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
};

export const createGithub = (env) => {
  return {
    // Resource names come from the template: a token pair keeps one from being
    // read as a workflow command.
    info: (message) => {
      const token = randomUUID();
      console.log(`::stop-commands::${token}\n${message}\n::${token}::`);
    },
    warning: (message) => console.log(`::warning::${escape(message)}`),
    error: (message) => console.log(`::error::${escape(message)}`),
    summary: (markdown) => {
      if (env.GITHUB_STEP_SUMMARY) {
        appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
      }
    },
    output: ({ name, value }) => {
      if (!env.GITHUB_OUTPUT) return;
      const delimiter = randomUUID();
      appendFileSync(
        env.GITHUB_OUTPUT,
        `${name}<<${delimiter}\n${value}\n${delimiter}\n`
      );
    },
  };
};
