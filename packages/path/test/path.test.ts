import type { Condition, ModelEdge, ModelNode, Variable } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import {
  PathError,
  procedurePath,
  type Answers,
  type Choice,
  type Item,
  type Notebook,
  type NotebookStep,
  type PathGraph,
} from '../src/index.ts';

const urlOf = (id: string): string => `https://example.org/${id}`;

const node = (id: string, type: string, extra: Record<string, string> = {}): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: urlOf(id),
  locator: 'page',
  status: 'ok',
  ...extra,
});

const edge = (from: string, type: string, to: string, one_of?: string): ModelEdge =>
  one_of === undefined ? { from, type, to } : { from, type, to, one_of };

const flag = (id: string): Variable => ({ id, question: `Question ${id}?`, type: 'boolean' });

const graphOf = (
  nodes: ModelNode[],
  edges: ModelEdge[],
  variables: Variable[] = [],
): PathGraph => ({ graph_version: '9.8.7', nodes, edges, variables });

const equals = (name: string, value: boolean | string = true): Condition => ({
  op: 'equals',
  var: name,
  value,
});

// `target` applies only when `condition` holds.
function gate(graph: PathGraph, target: string, condition: Condition): PathGraph {
  const id = `gate-${target}`;
  return {
    ...graph,
    nodes: [...graph.nodes, { id, type: 'Requirement', status: 'ok', condition }],
    edges: [...graph.edges, edge(target, 'applies_if', id)],
  };
}

const patch = (graph: PathGraph, id: string, fields: Record<string, string>): PathGraph => ({
  ...graph,
  nodes: graph.nodes.map((n): ModelNode => (n.id === id ? { ...n, ...fields } : n)),
});

// One element of each kind.
const full = (): PathGraph =>
  graphOf(
    [
      node('proc', 'Procedure', { fallback_url: urlOf('proc-fallback') }),
      node('pre', 'Procedure'),
      node('opt-a', 'Procedure'),
      node('opt-b', 'Procedure'),
      node('step', 'Step'),
      node('doc', 'Document'),
      node('form', 'FormOrFee'),
      node('chan', 'Channel', { kind: 'online' }),
      node('page', 'OfficialPage', { fallback_url: urlOf('page-fallback') }),
      node('duty', 'Procedure'),
    ],
    [
      edge('proc', 'requires', 'pre'),
      edge('proc', 'requires', 'opt-a', 'way'),
      edge('proc', 'requires', 'opt-b', 'way'),
      edge('proc', 'has_step', 'step'),
      edge('step', 'requires', 'doc'),
      edge('step', 'requires', 'form'),
      edge('step', 'via', 'chan'),
      edge('step', 'done_at', 'page'),
      edge('proc', 'triggers_obligation', 'duty'),
    ],
    [flag('flag')],
  );

const run = (graph: PathGraph, answers: Answers = {}): Notebook =>
  procedurePath(graph, 'proc', answers);

const ids = (list: { id: string }[]): string[] => list.map((element) => element.id);

const choices = (list: Choice[]): [string | null, string][] =>
  list.map((choice) => [choice.one_of, ids(choice.options).join(' ')]);

const allItems = (notebook: Notebook): (Item | NotebookStep)[] => [
  ...notebook.prerequisites.flatMap((choice) => choice.options),
  ...notebook.steps,
  ...notebook.steps.flatMap((step) => step.requirements.flatMap((choice) => choice.options)),
  ...notebook.steps.flatMap((step) => step.channels),
  ...notebook.obligations,
];

const element = (notebook: Notebook, id: string): Item | NotebookStep | undefined =>
  allItems(notebook).find((item) => item.id === id);

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function thrownBy(call: () => unknown): unknown {
  try {
    call();
  } catch (error) {
    return error;
  }
  return undefined;
}

const keys = (value: object): string[] => Object.keys(value).sort();
const sorted = (...list: string[]): string[] => list.sort();

const PROCEDURE_KEYS = [
  'id',
  'type',
  'title',
  'description',
  'url',
  'fallback_url',
  'locator',
  'status',
  'last_verified',
];
const ITEM_KEYS = [...PROCEDURE_KEYS, 'applies', 'pending'];

describe('shape of the notebook', () => {
  test('AC-1: exact keys, plain JSON, from deep-frozen input', () => {
    const graph = deepFreeze(full());
    const answers = deepFreeze<Answers>({ flag: true, zzz: true });
    const notebook = run(graph, answers);

    expect(notebook).toStrictEqual(JSON.parse(JSON.stringify(notebook)));
    expect(keys(notebook)).toEqual(
      sorted(
        'graph_version',
        'fingerprint',
        'procedure',
        'applies',
        'pending',
        'answers',
        'ignored_answers',
        'prerequisites',
        'steps',
        'obligations',
        'withdrawn_steps',
        'pending_questions',
      ),
    );
    expect(notebook.graph_version).toBe('9.8.7');
    expect(keys(notebook.procedure)).toEqual(sorted(...PROCEDURE_KEYS));
    expect([notebook.applies, notebook.pending]).toEqual(['yes', []]);
    expect([notebook.answers, notebook.ignored_answers]).toEqual([{ flag: true }, ['zzz']]);

    for (const choice of [...notebook.prerequisites, ...notebook.steps[0].requirements]) {
      expect(keys(choice)).toEqual(['one_of', 'options']);
    }
    expect(keys(notebook.steps[0])).toEqual(
      sorted(
        'id',
        'title',
        'description',
        'deadline_text',
        'requirements',
        'channels',
        'official_pages',
        'status',
        'last_verified',
        'applies',
        'pending',
        'content_hash',
        'status_hash',
      ),
    );
    expect(keys(notebook.steps[0].official_pages[0])).toEqual(
      sorted('id', 'title', 'url', 'fallback_url', 'status'),
    );
    const extra: Record<string, string> = { form: 'code', chan: 'kind' };
    for (const id of ['pre', 'opt-a', 'opt-b', 'doc', 'form', 'chan', 'duty']) {
      const expected = [...ITEM_KEYS, ...(Object.hasOwn(extra, id) ? [extra[id]] : [])];
      expect(keys(element(notebook, id) ?? {}), id).toEqual(expected.sort());
    }
  });

  test('AC-1: texts and links are copied, and missing optional fields are null', () => {
    const notebook = run(full());
    expect(notebook.procedure).toEqual({
      id: 'proc',
      type: 'Procedure',
      title: 'Title of proc',
      description: 'Description of proc',
      url: urlOf('proc'),
      fallback_url: urlOf('proc-fallback'),
      locator: 'page',
      status: 'ok',
      last_verified: null,
    });
    expect(element(notebook, 'form')).toEqual({
      id: 'form',
      type: 'FormOrFee',
      title: 'Title of form',
      description: 'Description of form',
      url: urlOf('form'),
      fallback_url: null,
      locator: 'page',
      status: 'ok',
      last_verified: null,
      code: null,
      applies: 'yes',
      pending: [],
    });
    expect(element(notebook, 'chan')).toMatchObject({ kind: 'online' });
    expect([notebook.steps[0].deadline_text, notebook.steps[0].last_verified]).toEqual([
      null,
      null,
    ]);
  });

  test('AC-1: present optional fields are copied', () => {
    const graph = patch(
      patch(full(), 'form', { code: '000', last_verified: '2001-02-03' }),
      'step',
      { deadline_text: 'Before.', last_verified: '2001-02-04' },
    );
    const notebook = run(graph);
    expect(element(notebook, 'form')).toMatchObject({ code: '000', last_verified: '2001-02-03' });
    expect(notebook.steps[0]).toMatchObject({
      deadline_text: 'Before.',
      last_verified: '2001-02-04',
    });
  });
});

describe('unknown procedure', () => {
  test.each(['nowhere', 'step'])('AC-2: %s throws unknown_procedure', (id) => {
    const error = thrownBy(() => procedurePath(full(), id, {}));
    expect(error instanceof PathError).toBe(true);
    expect((error as PathError).code).toBe('unknown_procedure');
  });
});

describe('step order', () => {
  test('AC-3: ordered over all the steps and filtered afterwards', () => {
    const graph = gate(
      graphOf(
        [node('proc', 'Procedure'), node('c', 'Step'), node('m', 'Step'), node('z', 'Step')],
        [
          edge('proc', 'has_step', 'c'),
          edge('proc', 'has_step', 'm'),
          edge('proc', 'has_step', 'z'),
          edge('z', 'precedes', 'm'),
          edge('m', 'precedes', 'c'),
        ],
        [flag('flag')],
      ),
      'm',
      equals('flag'),
    );
    expect(ids(run(graph, { flag: false }).steps)).toEqual(['z', 'c']);
  });
});

describe('applicability', () => {
  test.each([
    ['step', 'step'],
    ['prerequisite', 'pre'],
    ['option of a group', 'opt-a'],
    ['requirement', 'doc'],
    ['channel', 'chan'],
    ['obligation', 'duty'],
  ])('AC-4: a %s is absent, unknown or yes', (_kind, id) => {
    const graph = gate(full(), id, equals('flag'));
    expect(element(run(graph, { flag: false }), id)?.id).toBeUndefined();
    expect(element(run(graph), id)).toMatchObject({ applies: 'unknown', pending: ['flag'] });
    expect(element(run(graph, { flag: true }), id)).toMatchObject({ applies: 'yes', pending: [] });
  });
});

describe('pending questions', () => {
  const colour: Variable = {
    id: 'colour',
    question: 'Which colour?',
    type: 'enum',
    values: ['red', 'blue'],
  };
  const graph = (): PathGraph => {
    let built: PathGraph = {
      ...full(),
      variables: [flag('zeta'), colour, flag('beta'), flag('mu'), flag('unused')],
    };
    built = gate(built, 'proc', equals('zeta'));
    built = gate(built, 'doc', equals('colour', 'red'));
    built = gate(built, 'chan', equals('mu'));
    built = gate(built, 'duty', equals('beta'));
    return gate(built, 'pre', equals('mu'));
  };

  test('AC-5: the union of every pending, as declarations sorted by id', () => {
    expect(run(graph()).pending_questions).toStrictEqual([
      flag('beta'),
      colour,
      flag('mu'),
      flag('zeta'),
    ]);
  });

  test('AC-5: with every question answered nothing is unknown', () => {
    const notebook = run(graph(), { beta: true, colour: 'red', mu: true, zeta: true });
    expect(notebook.pending_questions).toEqual([]);
    expect(notebook.pending).toEqual([]);
    expect(JSON.stringify(notebook).includes('"unknown"')).toBe(false);
  });
});

describe('applicability of the procedure', () => {
  const graph = (): PathGraph => gate(gate(full(), 'proc', equals('flag')), 'doc', equals('other'));
  const withOther = (): PathGraph => ({ ...graph(), variables: [flag('flag'), flag('other')] });

  test('AC-6: a procedure that does not apply has empty lists', () => {
    const notebook = run(withOther(), { flag: false });
    expect(notebook.applies).toBe('no');
    expect([
      notebook.prerequisites,
      notebook.steps,
      notebook.obligations,
      notebook.pending_questions,
    ]).toEqual([[], [], [], []]);
  });

  test('AC-6: an unknown procedure has its lists filled', () => {
    const notebook = run(withOther());
    expect([notebook.applies, notebook.pending]).toEqual(['unknown', ['flag']]);
    expect(ids(notebook.steps)).toEqual(['step']);
    expect(ids(notebook.obligations)).toEqual(['duty']);
    expect(choices(notebook.prerequisites)).toEqual([
      ['way', 'opt-a opt-b'],
      [null, 'pre'],
    ]);
    expect(ids(notebook.pending_questions)).toEqual(['flag', 'other']);
  });
});

describe('requirements of a step', () => {
  const graph = (): PathGraph =>
    graphOf(
      [
        node('proc', 'Procedure'),
        node('step', 'Step'),
        ...['a', 'b', 'c', 'e', 'f'].map((id) => node(id, 'Document')),
        node('d', 'FormOrFee'),
      ],
      [
        edge('proc', 'has_step', 'step'),
        edge('step', 'requires', 'e'),
        edge('step', 'requires', 'e'),
        edge('step', 'requires', 'd', 'g'),
        edge('step', 'requires', 'b', 'g'),
        edge('step', 'requires', 'a', 'y'),
        edge('step', 'requires', 'f', 'y'),
        edge('step', 'requires', 'c', 'x'),
        edge('step', 'requires', 'a', 'x'),
      ],
      [flag('flag')],
    );

  test('AC-7: singles and groups, sorted by first option and then by group name', () => {
    expect(choices(run(graph()).steps[0].requirements)).toEqual([
      ['x', 'a c'],
      ['y', 'a f'],
      ['g', 'b d'],
      [null, 'e'],
    ]);
  });

  test('AC-7: a group whose options are all left out disappears', () => {
    const gated = gate(gate(graph(), 'b', equals('flag')), 'd', equals('flag'));
    expect(choices(run(gated, { flag: false }).steps[0].requirements)).toEqual([
      ['x', 'a c'],
      ['y', 'a f'],
      [null, 'e'],
    ]);
  });
});

describe('channels', () => {
  test('AC-7: sorted by id, and a repeated edge counts once', () => {
    const graph = full();
    const notebook = run({
      ...graph,
      nodes: [...graph.nodes, node('aaa', 'Channel', { kind: 'post' })],
      edges: [...graph.edges, edge('step', 'via', 'aaa'), edge('step', 'via', 'chan')],
    });
    expect(ids(notebook.steps[0].channels)).toEqual(['aaa', 'chan']);
  });
});

describe('official pages', () => {
  const graph = (
    page: Record<string, string>,
    step: Record<string, string>,
    proc: Record<string, string>,
  ): PathGraph =>
    graphOf(
      [
        node('proc', 'Procedure', proc),
        node('step', 'Step', step),
        node('page', 'OfficialPage', page),
      ],
      [edge('proc', 'has_step', 'step'), edge('step', 'done_at', 'page')],
    );
  const same = urlOf('page');

  test.each<[string, PathGraph, string]>([
    [
      "the page's fallback_url",
      graph(
        { fallback_url: urlOf('one') },
        { fallback_url: urlOf('two') },
        { fallback_url: urlOf('four') },
      ),
      urlOf('one'),
    ],
    [
      "the step's fallback_url",
      graph({ fallback_url: same }, { fallback_url: urlOf('two') }, {}),
      urlOf('two'),
    ],
    ["the procedure's url", graph({}, { fallback_url: same }, {}), urlOf('proc')],
    [
      "the procedure's fallback_url",
      graph({}, {}, { url: same, fallback_url: urlOf('four') }),
      urlOf('four'),
    ],
  ])('AC-8: fallback_url is %s', (_name, built, expected) => {
    expect(run(built).steps[0].official_pages).toEqual([
      { id: 'page', title: 'Title of page', url: same, fallback_url: expected, status: 'ok' },
    ]);
  });

  test('AC-8: done_at targets come sorted by id', () => {
    const built = graph({}, {}, {});
    const notebook = run({
      ...built,
      nodes: [...built.nodes, node('about', 'OfficialPage')],
      edges: [...built.edges, edge('step', 'done_at', 'about')],
    });
    expect(ids(notebook.steps[0].official_pages)).toEqual(['about', 'page']);
  });

  test('AC-8: a step without pages gives one entry made from itself', () => {
    const notebook = run(
      graphOf(
        [node('proc', 'Procedure'), node('step', 'Step')],
        [edge('proc', 'has_step', 'step')],
      ),
    );
    expect(notebook.steps[0].official_pages).toEqual([
      {
        id: 'step',
        title: 'Title of step',
        url: urlOf('step'),
        fallback_url: urlOf('proc'),
        status: 'ok',
      },
    ]);
  });
});

describe('obligations', () => {
  test('AC-10: the targets sorted by id, with their pointers', () => {
    const notebook = run(
      graphOf(
        [
          node('proc', 'Procedure'),
          node('vv', 'Procedure', { fallback_url: urlOf('vv-fallback'), locator: 'heading:V' }),
          node('bb', 'Procedure', { fallback_url: urlOf('bb-fallback'), locator: 'heading:B' }),
        ],
        [edge('proc', 'triggers_obligation', 'vv'), edge('proc', 'triggers_obligation', 'bb')],
      ),
    );
    expect(
      notebook.obligations.map((o) => [o.id, o.url, o.fallback_url, o.locator]),
    ).toEqual([
      ['bb', urlOf('bb'), urlOf('bb-fallback'), 'heading:B'],
      ['vv', urlOf('vv'), urlOf('vv-fallback'), 'heading:V'],
    ]);
  });
});

describe('withdrawn nodes', () => {
  const withSteps = (): PathGraph => {
    const graph = full();
    return {
      ...graph,
      nodes: [
        ...graph.nodes,
        node('old-z', 'Step', { status: 'withdrawn' }),
        node('old-a', 'Step', { status: 'withdrawn' }),
      ],
      edges: [...graph.edges, edge('proc', 'has_step', 'old-z'), edge('proc', 'has_step', 'old-a')],
    };
  };

  test('AC-11: none appears in the lists and withdrawn steps are listed', () => {
    let graph = withSteps();
    for (const id of ['pre', 'opt-a', 'doc', 'form', 'chan', 'page', 'duty']) {
      graph = patch(graph, id, { status: 'withdrawn' });
    }
    const notebook = run(graph);
    expect(choices(notebook.prerequisites)).toEqual([['way', 'opt-b']]);
    expect(ids(notebook.steps)).toEqual(['step']);
    expect(notebook.steps[0].requirements).toEqual([]);
    expect(notebook.steps[0].channels).toEqual([]);
    expect(ids(notebook.steps[0].official_pages)).toEqual(['step']);
    expect(notebook.obligations).toEqual([]);
    expect(notebook.withdrawn_steps).toEqual(['old-a', 'old-z']);
  });

  test('AC-11: a withdrawn condition does not restrict', () => {
    const graph = patch(gate(full(), 'step', equals('flag')), 'gate-step', { status: 'withdrawn' });
    expect(run(graph, { flag: false }).steps.map((s) => [s.id, s.applies])).toEqual([
      ['step', 'yes'],
    ]);
  });

  test('AC-11: a withdrawn procedure has no lists and every step withdrawn', () => {
    const graph = patch(gate(withSteps(), 'proc', equals('flag')), 'proc', {
      status: 'withdrawn',
    });
    const notebook = run(graph);
    expect([notebook.procedure.status, notebook.applies, notebook.pending]).toEqual([
      'withdrawn',
      'no',
      [],
    ]);
    expect([
      notebook.prerequisites,
      notebook.steps,
      notebook.obligations,
      notebook.pending_questions,
    ]).toEqual([[], [], [], []]);
    expect(notebook.withdrawn_steps).toEqual(['old-a', 'old-z', 'step']);
  });
});

describe('other statuses', () => {
  test.each(['needs_review', 'link_degraded', 'unverifiable'])(
    'AC-12: %s is copied to its own element and changes nothing else',
    (status) => {
      const targets = ['proc', 'pre', 'opt-a', 'step', 'doc', 'form', 'chan', 'page', 'duty'];
      for (const id of targets) {
        const expected = structuredClone(run(full()));
        const own = [
          expected.procedure,
          ...expected.steps.flatMap((step) => step.official_pages),
          ...allItems(expected),
        ].find((item) => item.id === id);
        expect(own?.id).toBe(id);
        Object.assign(own ?? {}, { status });
        const actual = run(patch(full(), id, { status }));
        // By design a status changes the fingerprint, and the status hash of the steps that show it.
        expect(actual.fingerprint, id).not.toBe(expected.fingerprint);
        expected.fingerprint = actual.fingerprint;
        expected.steps.forEach((step, i) => {
          const shown = [
            step,
            ...step.requirements.flatMap((choice) => choice.options),
            ...step.channels,
            ...step.official_pages,
          ].some((element) => element.id === id);
          if (!shown) return;
          expect(actual.steps[i].status_hash, id).not.toBe(step.status_hash);
          step.status_hash = actual.steps[i].status_hash;
        });
        expect(actual, id).toEqual(expected);
      }
    },
  );
});

describe('unknown types', () => {
  test('AC-14: unknown node and relation types, and unexpected targets, are ignored', () => {
    const graph = full();
    const noisy: PathGraph = {
      ...graph,
      nodes: [...graph.nodes, node('widget', 'Widget'), node('stray', 'Step')],
      edges: [
        ...graph.edges,
        edge('proc', 'has_step', 'widget'),
        edge('proc', 'requires', 'widget'),
        edge('proc', 'requires', 'widget', 'way'),
        edge('proc', 'triggers_obligation', 'widget'),
        edge('step', 'requires', 'widget'),
        edge('step', 'via', 'widget'),
        edge('step', 'done_at', 'widget'),
        edge('step', 'applies_if', 'widget'),
        edge('pre', 'requires', 'widget'),
        edge('proc', 'mentions', 'stray'),
        edge('step', 'mentions', 'doc'),
        edge('widget', 'requires', 'duty'),
        // Known types, but not the ones the relation is read towards.
        edge('proc', 'requires', 'doc'),
        edge('step', 'requires', 'pre'),
        edge('step', 'via', 'doc'),
        edge('proc', 'has_step', 'chan'),
      ],
    };
    expect(run(noisy)).toEqual(run(graph));
  });
});
