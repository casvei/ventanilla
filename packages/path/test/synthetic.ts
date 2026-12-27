// A fictitious graph of the shape of the real one, large enough to stress the path. It is the same
// on every call: no randomness, no clock. The acceptance tests and the benchmark both read it.
import type { Condition } from '@ventanilla/graph-schema';
import type { PathGraph } from '../src/index.ts';

type Node = PathGraph['nodes'][number];
type Edge = PathGraph['edges'][number];

// The procedure the graph is about: the one with the most steps.
export const SYNTHETIC_PROCEDURE = 'syn-main';

const STEPS = 520;
const PREREQUISITES = 120;
const ROUTES = ['syn-route-a', 'syn-route-b', 'syn-route-c'];
const OBLIGATIONS = 8;
const DOCUMENTS = 150;
const FORMS = 70;
const CHANNELS = 50;
const PAGES = 80;
const RULES = 40;

const pad = (n: number): string => String(n).padStart(4, '0');
const range = (count: number): number[] => Array.from({ length: count }, (_, k) => k + 1);
const url = (path: string): string => `https://example.org/${path}`;

const step = (i: number): string => `syn-step-${pad(i)}`;
const prerequisite = (k: number): string => `syn-prereq-${pad(k)}`;
const duty = (k: number): string => `syn-duty-${pad(k)}`;
const document = (k: number): string => `syn-doc-${pad(k)}`;
const form = (k: number): string => `syn-form-${pad(k)}`;
const channel = (k: number): string => `syn-channel-${pad(k)}`;
const page = (k: number): string => `syn-page-${pad(k)}`;
const rule = (k: number): string => `syn-rule-${pad(k)}`;

const node = (id: string, type: string, extra: Record<string, string> = {}): Node => ({
  id,
  type,
  title: `Synthetic ${type} ${id}`,
  description: `Synthetic ${type} ${id}, for tests and benchmarks.`,
  url: url(id),
  locator: 'page',
  status: 'ok',
  ...extra,
});

const variables: PathGraph['variables'] = [
  { id: 'resident', question: 'Is the applicant a resident?', type: 'boolean' },
  { id: 'employees', question: 'Does the business have employees?', type: 'boolean' },
  {
    id: 'region',
    question: 'In which region is the activity?',
    type: 'enum',
    values: ['north', 'south', 'east'],
  },
  {
    id: 'vehicle',
    question: 'Which vehicle is involved?',
    type: 'enum',
    values: ['car', 'van', 'truck'],
  },
  { id: 'registered', question: 'Was it registered before?', type: 'boolean' },
  { id: 'urgent', question: 'Is the request urgent?', type: 'boolean' },
];

const BASE: Condition[] = [
  { op: 'equals', var: 'resident', value: true },
  { op: 'equals', var: 'employees', value: false },
  { op: 'in', var: 'region', values: ['north', 'south'] },
  { op: 'in', var: 'vehicle', values: ['car', 'van'] },
  { op: 'not', condition: { op: 'equals', var: 'registered', value: true } },
  { op: 'equals', var: 'urgent', value: true },
];

// Rule k is a base condition, or a conjunction or a disjunction of two of them.
function ruleCondition(k: number): Condition {
  const base = BASE[k % BASE.length];
  const next = BASE[(k + 1) % BASE.length];
  const third = BASE[(k + 2) % BASE.length];
  if (k % 3 === 0) return { op: 'and', conditions: [base, next] };
  if (k % 3 === 1) return { op: 'or', conditions: [base, third] };
  return base;
}

export function syntheticGraph(): PathGraph {
  const nodes: Node[] = [
    node(SYNTHETIC_PROCEDURE, 'Procedure'),
    ...range(PREREQUISITES).map((k) => node(prerequisite(k), 'Procedure')),
    ...ROUTES.map((id) => node(id, 'Procedure')),
    ...range(OBLIGATIONS).map((k) => node(duty(k), 'Procedure')),
    ...range(STEPS).map((i) => node(step(i), 'Step')),
    ...range(DOCUMENTS).map((k) => node(document(k), 'Document')),
    ...range(FORMS).map((k) => node(form(k), 'FormOrFee', { code: `F-${pad(k)}` })),
    ...range(CHANNELS).map((k) => node(channel(k), 'Channel', { kind: 'online' })),
    ...range(PAGES).map((k) =>
      node(page(k), 'OfficialPage', k % 10 === 0 ? { status: 'needs_review' } : {}),
    ),
    ...range(RULES).map((k) => ({
      id: rule(k),
      type: 'Requirement',
      status: 'ok',
      condition: ruleCondition(k - 1),
    })),
  ];

  const edges: Edge[] = [];
  const plain = (from: string, type: string, to: string): void => {
    edges.push({ from, type, to });
  };
  const grouped = (from: string, type: string, to: string, one_of: string): void => {
    edges.push({ from, type, to, one_of });
  };

  // The procedure: its steps, its obligations and its prerequisites.
  for (const i of range(STEPS)) plain(SYNTHETIC_PROCEDURE, 'has_step', step(i));
  for (const k of range(OBLIGATIONS)) plain(SYNTHETIC_PROCEDURE, 'triggers_obligation', duty(k));
  plain(SYNTHETIC_PROCEDURE, 'requires', prerequisite(1));
  plain(SYNTHETIC_PROCEDURE, 'requires', prerequisite(2));
  for (const id of ROUTES) grouped(SYNTHETIC_PROCEDURE, 'requires', id, 'route');

  // A chain of prerequisites where each one asks for the next two: 120 deep, each shared.
  for (const k of range(PREREQUISITES)) {
    if (k + 1 <= PREREQUISITES) plain(prerequisite(k), 'requires', prerequisite(k + 1));
    if (k + 2 <= PREREQUISITES) plain(prerequisite(k), 'requires', prerequisite(k + 2));
    if (k % 4 === 0) plain(prerequisite(k), 'applies_if', rule((k % RULES) + 1));
  }
  // A prerequisite that holds the same group as the procedure: the two merge into one choice.
  for (const id of ROUTES) grouped(prerequisite(50), 'requires', id, 'route');

  // The steps. A step precedes the next one, and every fifth also precedes the one after that,
  // so the branch joins again.
  for (const i of range(STEPS)) {
    if (i < STEPS) plain(step(i), 'precedes', step(i + 1));
    if (i % 5 === 0 && i + 2 <= STEPS) plain(step(i), 'precedes', step(i + 2));
    plain(step(i), 'requires', document(((i - 1) % DOCUMENTS) + 1));
    if (i % 7 === 0) plain(step(i), 'requires', form(((Math.floor(i / 7) - 1) % FORMS) + 1));
    plain(step(i), 'via', channel(((i - 1) % CHANNELS) + 1));
    plain(step(i), 'done_at', page(((i - 1) % PAGES) + 1));
    plain(step(i), 'applies_if', rule(((i - 1) % RULES) + 1));
  }

  return {
    graph_version: '1.0.0',
    nodes,
    edges,
    variables,
  };
}
