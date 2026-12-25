import { deletesOf, renderPlan, renderPlanLog } from './report.js';

const RETRY_MS = 15_000;

const names = (changes) => {
  return changes.map(({ logical_id }) => logical_id).join(', ');
};

const review = ({ plan, inputs, github }) => {
  github.info(renderPlanLog(plan));

  const denied = plan.unauthorized_actions ?? [];
  if (denied.length > 0) {
    const list = denied.map(({ logical_id, action }) => {
      return `${action} (${logical_id})`;
    });
    throw new Error(`The API key may not perform: ${list.join(', ')}.`);
  }

  const deletes = deletesOf(plan);
  if (deletes.length === 0) return;
  const message = `The template no longer declares ${names(deletes)}: a deploy deletes them.`;
  if (inputs.mode === 'deploy' && !inputs.allowDeletes) {
    throw new Error(
      `${message} Nothing was applied. Set allow-deletes to true to deploy it.`
    );
  }
  github.warning(message);
};

const reportDeploy = ({ formation, github }) => {
  if (formation.status !== 'active') {
    const reason = formation.error
      ? `${formation.error.code}: ${formation.error.message}`
      : 'no reason given';
    throw new Error(`Deploy ${formation.status}: ${reason}`);
  }
  if (formation.error) {
    const { code, message } = formation.error;
    github.warning(`Deployed, with something left over. ${code}: ${message}`);
  }
  github.output({ name: 'formation-id', value: formation.id });
  github.output({
    name: 'outputs',
    value: JSON.stringify(formation.outputs ?? {}),
  });
  github.info(`Deployed ${formation.id}.`);
};

export const run = async ({
  inputs,
  cli,
  github,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
}) => {
  const deadline = now() + inputs.waitMs;
  let plan;

  const attempt = () => {
    try {
      return cli.deploy();
    } catch (error) {
      const waits =
        error.code === 'FORMATION_DEPLOY_IN_PROGRESS' &&
        now() + RETRY_MS <= deadline;
      if (waits) return undefined;
      throw error;
    }
  };

  try {
    for (;;) {
      // Planned on every attempt: the deploy waited for may have changed the stack.
      plan = cli.plan();
      review({ plan, inputs, github });
      if (inputs.mode === 'plan') return;

      const formation = attempt();
      if (formation) {
        reportDeploy({ formation, github });
        return;
      }
      github.info('Another deploy of this formation is running. Waiting.');
      await sleep(RETRY_MS);
    }
  } finally {
    // A refused deploy shows its plan too.
    if (plan) {
      github.summary(renderPlan({ plan, template: inputs.template }));
      github.output({ name: 'has-changes', value: String(plan.has_changes) });
    }
  }
};
