import type { ModelNode, Variable } from '@ventanilla/graph-schema';
import { usableAnswers, type Answers, type Applicability } from './conditions.ts';
import { PathError } from './errors.ts';
import type { PathGraph } from './index.ts';
import {
  byId,
  compare,
  indexGraph,
  isLive,
  items,
  procedureInfo,
  text,
  type Choice,
  type Index,
  type Notebook,
  type NotebookStep,
  type OfficialPage,
} from './notebook.ts';
import { orderSteps } from './order.ts';
import { prerequisites } from './prerequisites.ts';

function requirements(index: Index, stepId: string): Choice[] {
  const targets = index.targets(stepId, 'requires', 'Document', 'FormOrFee');
  const edges = index.edges(stepId, 'requires');
  const alone = new Set<string>();
  const groups = new Map<string, Set<string>>();
  for (const { to, one_of } of edges) {
    if (typeof one_of !== 'string') alone.add(to);
    else groups.set(one_of, (groups.get(one_of) ?? new Set()).add(to));
  }
  const singles = items(index, targets.filter((node) => alone.has(node.id))).map((option) => ({
    one_of: null,
    options: [option],
  }));
  const grouped = [...groups].map(([name, ids]) => ({
    one_of: name,
    options: items(index, targets.filter((node) => ids.has(node.id))),
  }));
  return [...singles, ...grouped.filter((choice) => choice.options.length > 0)].sort(
    (a, b) => byId(a.options[0], b.options[0]) || compare(a.one_of ?? '', b.one_of ?? ''),
  );
}

// The `done_at` pages of a step, or the step itself when it has none.
function officialPages(index: Index, step: ModelNode, procedure: ModelNode): OfficialPage[] {
  const pages = index.targets(step.id, 'done_at', 'OfficialPage').filter(isLive);
  return (pages.length > 0 ? pages : [step]).map((page) => {
    const url = page.url as string;
    const fallbacks = [
      text(page, 'fallback_url'),
      text(step, 'fallback_url'),
      text(procedure, 'url'),
      text(procedure, 'fallback_url'),
    ];
    return {
      id: page.id,
      title: page.title as string,
      url,
      fallback_url: fallbacks.find((fallback) => fallback && fallback !== url) ?? null,
      status: page.status as string,
    };
  });
}

function notebookStep(
  index: Index,
  step: ModelNode,
  procedure: ModelNode,
  { applies, pending }: Applicability,
): NotebookStep {
  return {
    id: step.id,
    title: step.title as string,
    description: step.description as string,
    deadline_text: text(step, 'deadline_text'),
    requirements: requirements(index, step.id),
    channels: items(index, index.targets(step.id, 'via', 'Channel')),
    official_pages: officialPages(index, step, procedure),
    status: step.status as string,
    last_verified: text(step, 'last_verified'),
    applies,
    pending,
  };
}

// The live steps that are not ruled out, ordered over all the steps of the procedure.
function steps(index: Index, graph: PathGraph, procedure: ModelNode): NotebookStep[] {
  const all = index.targets(procedure.id, 'has_step', 'Step');
  const order = orderSteps(
    all.map((step) => step.id),
    graph.edges,
  );
  return order.flatMap((id) => {
    const step = index.nodes.get(id);
    if (!step || !isLive(step)) return [];
    const result = index.applies(id);
    return result.applies === 'no' ? [] : [notebookStep(index, step, procedure, result)];
  });
}

// The declarations of every variable that something in the notebook waits for.
function questions(
  variables: Variable[],
  notebook: Omit<Notebook, 'pending_questions'>,
): Variable[] {
  const elements = [
    notebook,
    ...notebook.steps,
    ...notebook.obligations,
    ...notebook.steps.flatMap((step) => step.channels),
    ...[...notebook.prerequisites, ...notebook.steps.flatMap((step) => step.requirements)].flatMap(
      (choice) => choice.options,
    ),
  ];
  const waited = new Set(elements.flatMap((element) => element.pending));
  return variables
    .filter((variable) => waited.has(variable.id))
    .map((variable) =>
      variable.type === 'enum' ? { ...variable, values: [...variable.values] } : { ...variable },
    )
    .sort(byId);
}

export function procedurePath(graph: PathGraph, procedureId: string, answers: Answers): Notebook {
  const usable = usableAnswers(graph.variables, answers);
  const index = indexGraph(graph, usable.answers);
  const procedure = index.nodes.get(procedureId);
  if (procedure?.type !== 'Procedure') {
    throw new PathError('unknown_procedure', `not a procedure: ${procedureId}`);
  }

  const live = isLive(procedure);
  const own: Applicability = live ? index.applies(procedureId) : { applies: 'no', pending: [] };
  const filled = own.applies !== 'no';
  const obligations = index.targets(procedureId, 'triggers_obligation', 'Procedure');

  const notebook: Omit<Notebook, 'pending_questions'> = {
    graph_version: graph.graph_version,
    procedure: procedureInfo(procedure),
    applies: own.applies,
    pending: own.pending,
    ...usable,
    prerequisites: filled ? prerequisites(index, procedureId) : [],
    steps: filled ? steps(index, graph, procedure) : [],
    obligations: filled ? items(index, obligations) : [],
    withdrawn_steps: index
      .targets(procedureId, 'has_step', 'Step')
      .filter((step) => !live || !isLive(step))
      .map((step) => step.id),
  };
  return { ...notebook, pending_questions: questions(graph.variables, notebook) };
}
