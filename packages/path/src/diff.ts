// What changed between a stored notebook and the current one, step by step.
import type { Notebook } from './notebook.ts';

export type StepChange = 'added' | 'removed' | 'withdrawn' | 'modified' | 'status_changed';

export type NotebookDiff = { steps: { id: string; changes: StepChange[] }[] };

export function diffNotebook(
  previous: { steps: { id: string; content_hash: string; status_hash: string }[] },
  current: Notebook,
): NotebookDiff {
  const before = new Map(previous.steps.map((step) => [step.id, step] as const));
  const now = new Set(current.steps.map((step) => step.id));
  const withdrawn = new Set(current.withdrawn_steps);

  const present = current.steps.map(({ id, content_hash, status_hash }) => {
    const old = before.get(id);
    const changes: StepChange[] = [];
    if (!old) changes.push('added');
    else {
      if (old.content_hash !== content_hash) changes.push('modified');
      if (old.status_hash !== status_hash) changes.push('status_changed');
    }
    return { id, changes };
  });
  const missing = previous.steps
    .filter((step) => !now.has(step.id))
    .map(({ id }) => ({
      id,
      changes: [withdrawn.has(id) ? 'withdrawn' : 'removed'] as StepChange[],
    }));

  return { steps: [...present, ...missing].filter((step) => step.changes.length > 0) };
}
