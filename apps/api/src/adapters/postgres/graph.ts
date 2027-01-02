import type { ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import { subgraphFor, type PathGraph } from '@ventanilla/path';
import { reloaded, statusFrom, withStatus, type Directions } from '../../app/observations.ts';
import { dependentsOf } from '../../app/propagation.ts';
import type { Cause, GraphPort } from '../../ports/graph.ts';
import type { Db } from './db.ts';
import { readTracked, saveReloaded, toCause, type CauseRow } from './observation-rows.ts';

type Row = Record<string, unknown> & { fields: Record<string, unknown> };
type Variable = PathGraph['variables'][number];

// The common fields of the vocabulary, plus the type: the columns of `nodes`.
const NODE_COLUMNS = [
  'id',
  'type',
  'title',
  'description',
  'url',
  'fallback_url',
  'locator',
  'scope',
  'status',
  'last_verified',
  'reviewer',
];

const NODE_NAMES = ['position', ...NODE_COLUMNS, 'fields'];
const NODE_RECORD = NODE_NAMES.map(
  (name) => `${name} ${name === 'position' ? 'integer' : name === 'fields' ? 'jsonb' : 'text'}`,
).join(', ');

const UPSERT_NODES = `
  insert into nodes (${NODE_NAMES.join(', ')})
  select ${NODE_NAMES.join(', ')} from jsonb_to_recordset($1::jsonb) as r(${NODE_RECORD})
  on conflict (id) do update
  set ${NODE_NAMES.map((name) => `${name} = excluded.${name}`).join(', ')}`;

const nodeRow = (node: ModelNode, position: number) => {
  const entries = Object.entries(node);
  return {
    ...Object.fromEntries(entries.filter(([name]) => NODE_COLUMNS.includes(name))),
    position,
    fields: Object.fromEntries(entries.filter(([name]) => !NODE_COLUMNS.includes(name))),
  };
};

// An absent optional field is an absent key, never null.
const toNode = (row: Row): ModelNode =>
  ({
    ...row.fields,
    ...Object.fromEntries(
      NODE_COLUMNS.filter((name) => row[name] !== null).map((name) => [name, row[name]]),
    ),
  }) as ModelNode;

// The observations that reach the node `n`, read in the same statement as the node.
export const WITH_CAUSES = `to_jsonb(n) || jsonb_build_object('causes', (
  select coalesce(jsonb_agg(to_jsonb(o) order by o.id), '[]')
    from observations o
   where o.node = n.id
      or exists (select 1 from derived_statuses d
                  where d.observation = o.id and d.node = n.id and not d.settled)))`;

export type ReadRow = Row & { causes: CauseRow[] };

const causesOf = (row: ReadRow): Cause[] => row.causes.map(toCause);
export const readNode = (row: ReadRow): ModelNode => withStatus(toNode(row), causesOf(row));

const toEdge = (row: Row): ModelEdge =>
  ({ ...row.fields, from: row.source, type: row.type, to: row.target }) as ModelEdge;

const toVariable = (row: Row): Variable => ({ id: row.id, ...row.fields }) as Variable;

async function loadGraph(db: Db, graph: PathGraph, directions: Directions): Promise<void> {
  // Refuses an edge without a direction, also when nothing is observed.
  dependentsOf(graph.edges, directions, []);
  const nodes = JSON.stringify(graph.nodes.map(nodeRow));
  const edges = JSON.stringify(
    graph.edges.map(({ from, type, to, ...fields }, position) => ({
      position,
      source: from,
      type,
      target: to,
      fields,
    })),
  );
  const variables = JSON.stringify(
    graph.variables.map(({ id, ...fields }, position) => ({ id, position, fields })),
  );

  await db.transaction(async (tx) => {
    // First, so that the lock on this row makes concurrent loads wait for each other.
    await tx.query(
      `insert into graph_meta (graph_version) values ($1)
       on conflict (only_row) do update
       set graph_version = excluded.graph_version, loaded_at = now()`,
      [graph.graph_version],
    );
    // Before the nodes change: what was observed goes with a deleted node.
    const observations = await readTracked(tx);
    const { rows: previous } = await tx.query<Row>('select * from nodes');
    await tx.query('delete from propagation');
    await tx.query(
      `insert into propagation (relation, direction)
       select key, value from jsonb_each_text($1::jsonb)`,
      [JSON.stringify(directions)],
    );
    await tx.query('delete from edges');
    // Nodes that stay are updated, not replaced: deleting one would delete what was observed.
    await tx.query(
      `delete from nodes
        where id not in (select id from jsonb_to_recordset($1::jsonb) as r(id text))`,
      [nodes],
    );
    await tx.query(UPSERT_NODES, [nodes]);
    await tx.query(
      `insert into edges (position, source, type, target, fields)
       select position, source, type, target, fields from jsonb_to_recordset($1::jsonb)
           as r(position integer, source text, type text, target text, fields jsonb)`,
      [edges],
    );
    await tx.query('delete from variables');
    await tx.query(
      `insert into variables (id, position, fields)
       select id, position, fields
         from jsonb_to_recordset($1::jsonb) as r(id text, position integer, fields jsonb)`,
      [variables],
    );
    await saveReloaded(tx, reloaded(observations, previous.map(toNode), graph, directions));
  });
}

// The hosts a source may be read from: those of the URLs that the loaded nodes declare.
export async function sourceHosts(db: Db): Promise<Set<string>> {
  const { rows } = await db.query<{ url: string | null }>(
    'select url from nodes union select fallback_url from nodes',
  );
  const hosts = rows.map(({ url }) => URL.parse(url ?? '')?.hostname);
  return new Set(hosts.filter((host) => host !== undefined));
}

async function readRow(db: Db, id: string): Promise<ReadRow | undefined> {
  const { rows } = await db.query<{ node: ReadRow }>(
    `select ${WITH_CAUSES} as node from nodes n where n.id = $1`,
    [id],
  );
  return rows[0]?.node;
}

export function createPostgresGraph(db: Db): GraphPort {
  return {
    loadGraph: (graph, directions) => loadGraph(db, graph, directions),

    async getNode(id) {
      const row = await readRow(db, id);
      return row && readNode(row);
    },

    async statusOf(id) {
      const row = await readRow(db, id);
      return row && statusFrom(toNode(row), causesOf(row));
    },

    async neighbors(id, relation, direction = 'out') {
      const [near, far] = direction === 'out' ? ['source', 'target'] : ['target', 'source'];
      const { rows } = await db.query<{ edge: Row; node: ReadRow }>(
        `select to_jsonb(e) as edge, ${WITH_CAUSES} as node
           from edges e join nodes n on n.id = e.${far}
          where e.${near} = $1 and ($2::text is null or e.type = $2)
          order by e.position`,
        [id, relation ?? null],
      );
      return rows.map((row) => ({ edge: toEdge(row.edge), node: readNode(row.node) }));
    },

    async nodesOfType(type) {
      const { rows } = await db.query<{ node: ReadRow }>(
        `select ${WITH_CAUSES} as node from nodes n where n.type = $1 order by n.position`,
        [type],
      );
      return rows.map((row) => readNode(row.node));
    },

    async subgraph(procedureId) {
      // One statement, so a load running at the same time cannot mix two graphs.
      const { rows } = await db.query<{
        graph_version: string | null;
        nodes: ReadRow[];
        edges: Row[];
        variables: Row[];
      }>(
        `with recursive reached(id) as (
           select id from nodes where id = $1
           union
           select e.target from reached r join edges e on e.source = r.id
         )
         select
           (select graph_version from graph_meta) as graph_version,
           (select coalesce(jsonb_agg(${WITH_CAUSES} order by n.position), '[]')
              from nodes n join reached r on r.id = n.id) as nodes,
           (select coalesce(jsonb_agg(to_jsonb(e) order by e.position), '[]')
              from edges e join reached r on r.id = e.source) as edges,
           (select coalesce(jsonb_agg(to_jsonb(v) order by v.position), '[]')
              from variables v) as variables`,
        [procedureId],
      );
      const [found] = rows;
      return subgraphFor(
        {
          graph_version: found.graph_version ?? '',
          nodes: found.nodes.map(readNode),
          edges: found.edges.map(toEdge),
          variables: found.variables.map(toVariable),
        },
        procedureId,
      );
    },
  };
}
