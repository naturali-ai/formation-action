const LABELS = { create: 'Create', update: 'Update', delete: 'Delete' };

const cell = (text) => {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\|/g, '&#124;')
    .replace(/`/g, '&#96;')
    .replace(/\s+/g, ' ');
};

const details = (change) => {
  const parts = [];
  if (change.action === 'update') {
    parts.push(
      (change.changed_properties ?? [])
        .map(({ path }) => `<code>${cell(path)}</code>`)
        .join(', ')
    );
  }
  if (change.drifted) parts.push('changed outside the formation');
  if (change.deletion_blocker) {
    parts.push(`will be refused: ${cell(change.deletion_blocker.code)}`);
  }
  return parts.filter(Boolean).join('; ');
};

const changesOf = (plan) => {
  return plan.changes.filter(({ action }) => action !== 'no_change');
};

export const deletesOf = (plan) => {
  return plan.changes.filter(({ action }) => action === 'delete');
};

/** The plan as markdown: property paths only, never a value. */
export const renderPlan = ({ plan, template }) => {
  const changes = changesOf(plan);
  const lines = [`### Formation plan: <code>${cell(template)}</code>`, ''];
  if (changes.length === 0) return [...lines, 'No changes.', ''].join('\n');

  const counts = Object.keys(LABELS).map((action) => {
    const count = changes.filter((change) => change.action === action).length;
    return `${count} to ${action}`;
  });
  lines.push(`${counts.join(', ')}.`, '');
  if (deletesOf(plan).length > 0) {
    lines.push('> [!WARNING]', '> This plan deletes resources.', '');
  }
  lines.push('| Action | Resource | Type | Details |', '| --- | --- | --- | --- |');
  // Deletes first, so a long plan never buries them.
  const order = ['delete', 'create', 'update'];
  const sorted = changes.toSorted((a, b) => {
    return order.indexOf(a.action) - order.indexOf(b.action);
  });
  for (const change of sorted) {
    lines.push(
      `| ${LABELS[change.action] ?? cell(change.action)} | ${cell(change.logical_id)} | ${cell(change.resource_type)} | ${details(change)} |`
    );
  }
  return [...lines, ''].join('\n');
};

/** The same plan for the log, one line per change. */
export const renderPlanLog = (plan) => {
  const changes = changesOf(plan);
  if (changes.length === 0) return 'No changes.';
  return changes
    .map((change) => {
      const paths = (change.changed_properties ?? []).map(({ path }) => path);
      const suffix = paths.length > 0 ? `: ${paths.join(', ')}` : '';
      return `${change.action} ${change.logical_id} (${change.resource_type})${suffix}`;
    })
    .join('\n');
};
