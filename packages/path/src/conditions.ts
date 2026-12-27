import type { Condition, GraphModel, Variable } from '@ventanilla/graph-schema';

export type Answers = Record<string, boolean | string>;

export interface Applicability {
  applies: 'yes' | 'no' | 'unknown';
  pending: string[];
}

// Kleene combination: the absorbing value wins; otherwise any unknown part leaves the result open.
// Default sort compares strings by UTF-16 code unit.
function combine(
  parts: Applicability[],
  absorbing: Applicability['applies'],
  neutral: Applicability['applies'],
): Applicability {
  if (parts.some((part) => part.applies === absorbing)) return { applies: absorbing, pending: [] };
  const open = parts.filter((part) => part.applies === 'unknown');
  if (open.length === 0) return { applies: neutral, pending: [] };
  const pending = new Set(open.flatMap((part) => part.pending));
  return { applies: 'unknown', pending: [...pending].sort() };
}

export const allOf = (parts: Applicability[]): Applicability => combine(parts, 'no', 'yes');
export const anyOf = (parts: Applicability[]): Applicability => combine(parts, 'yes', 'no');

function negate(part: Applicability): Applicability {
  const applies = part.applies === 'unknown' ? 'unknown' : part.applies === 'yes' ? 'no' : 'yes';
  return { applies, pending: [...part.pending] };
}

function answerIs(
  id: string,
  answers: Answers,
  holds: (value: boolean | string) => boolean,
): Applicability {
  if (!Object.hasOwn(answers, id)) return { applies: 'unknown', pending: [id] };
  return { applies: holds(answers[id]) ? 'yes' : 'no', pending: [] };
}

export function evaluate(condition: Condition, answers: Answers): Applicability {
  switch (condition.op) {
    case 'equals': {
      const expected = condition.value;
      return answerIs(condition.var, answers, (value) => value === expected);
    }
    case 'in': {
      const allowed = condition.values;
      return answerIs(condition.var, answers, (value) => allowed.includes(value));
    }
    case 'and':
      return allOf(condition.conditions.map((part) => evaluate(part, answers)));
    case 'or':
      return anyOf(condition.conditions.map((part) => evaluate(part, answers)));
    case 'not':
      return negate(evaluate(condition.condition, answers));
  }
}

export function applicability(graph: GraphModel, nodeId: string, answers: Answers): Applicability {
  const plain: Applicability[] = [];
  const groups = new Map<string, Applicability[]>();
  for (const edge of graph.edges) {
    if (edge.from !== nodeId || edge.type !== 'applies_if') continue;
    const target = graph.nodes.find((node) => node.id === edge.to);
    if (target?.type !== 'Requirement' || target.status === 'withdrawn') continue;
    const result = evaluate(target.condition as Condition, answers);
    const group = edge.one_of;
    if (typeof group === 'string') groups.set(group, [...(groups.get(group) ?? []), result]);
    else plain.push(result);
  }
  return allOf([...plain, ...[...groups.values()].map((results) => anyOf(results))]);
}

function accepts(variable: Variable, value: boolean | string): boolean {
  if (variable.type === 'boolean') return typeof value === 'boolean';
  return typeof value === 'string' && variable.values.includes(value);
}

export function usableAnswers(
  variables: Variable[],
  answers: Answers,
): { answers: Answers; ignored_answers: string[] } {
  const declared = new Map(variables.map((variable) => [variable.id, variable] as const));
  const kept: Answers = {};
  const ignored: string[] = [];
  for (const id of Object.keys(answers).sort()) {
    const variable = declared.get(id);
    const value = answers[id];
    if (variable !== undefined && accepts(variable, value)) kept[id] = value;
    else ignored.push(id);
  }
  return { answers: kept, ignored_answers: ignored };
}
