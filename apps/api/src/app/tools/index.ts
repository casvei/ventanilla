// The graph tools of contract 1.0.0 (docs/tools/tools-1.0.0.json) and the record of a session.
import type { ModelNode } from '@ventanilla/graph-schema';
import { PathError, procedurePath, type Answers, type PathGraph } from '@ventanilla/path';
import type { ClockPort } from '../../ports/clock.ts';
import type { Direction, GraphPort, NodeStatus } from '../../ports/graph.ts';
import type { SearchPort } from '../../ports/search.ts';
import type { SourceErrorCode } from '../../ports/source-reader.ts';
import type { createReadSource } from '../read-source.ts';
import { fits, PARAMETERS, type ToolName } from './arguments.ts';
import { createEvidenceStore, nodeText, type Evidence } from './evidence.ts';
import { createReadLimit } from './read-limit.ts';

const MAX_NODES = 20;

export type ToolErrorCode = 'unknown_node' | 'invalid_arguments' | SourceErrorCode;

export interface ToolError {
  code: ToolErrorCode;
  detail?: string;
  url?: string;
}

export type ToolOutcome = { ok: true; result: object } | { ok: false; error: ToolError };

export interface TraceEntry {
  tool: ToolName | 'unknown';
  node_ids: string[];
  code: 'ok' | ToolErrorCode;
  ms: number;
}

export interface ToolSession {
  /** A failure that is not an error of the contract, such as the database, is thrown. */
  call(name: string, args: unknown): Promise<ToolOutcome>;
  evidence(id: string): Evidence | undefined;
  trace(): TraceEntry[];
}

// Thrown inside a tool and returned as its error. A detail never repeats an argument.
class Refusal {
  readonly error: ToolError;

  constructor(error: ToolError) {
    this.error = error;
  }
}

const invalid = (detail: string) => new Refusal({ code: 'invalid_arguments', detail });

const shown = ({ id, type, title, scope, status }: ModelNode) => ({
  id,
  type,
  title: title as string,
  ...(typeof scope === 'string' ? { scope } : {}),
  ...(typeof status === 'string' ? { status } : {}),
});

export function createTools(deps: {
  graph: GraphPort;
  search: SearchPort;
  readSource: ReturnType<typeof createReadSource>;
  clock: ClockPort;
  sourceTimeoutMs: number;
}): { openSession(): ToolSession } {
  const { graph, search, readSource, clock } = deps;
  // Shared by all sessions.
  const startRead = createReadLimit(clock, deps.sourceTimeoutMs);

  function openSession(): ToolSession {
    const store = createEvidenceStore();
    const trace: TraceEntry[] = [];

    // `seen` takes the ids of the nodes of the graph that the call touches, for the trace.
    async function find(id: string, seen: Set<string>): Promise<ModelNode> {
      const node = await graph.getNode(id);
      if (!node) throw new Refusal({ code: 'unknown_node' });
      seen.add(node.id);
      return node;
    }

    const statusOf = (id: string) => async (): Promise<NodeStatus> => {
      const status = await graph.statusOf(id);
      if (!status) throw new Error(`node ${id} has no status`);
      return status;
    };

    const tools: Record<
      ToolName,
      (args: Record<string, unknown>, seen: Set<string>) => Promise<object>
    > = {
      async search_nodes(args, seen) {
        const { query, types, scope, limit = MAX_NODES } = args as {
          query: string;
          types?: string[];
          scope?: string;
          limit?: number;
        };
        // Always asks for the most, to know whether a lower limit leaves something out.
        const hits = await search.search(query, {
          ...(types ? { types } : {}),
          ...(scope === undefined ? {} : { scope }),
          limit: MAX_NODES,
        });
        const nodes = hits.slice(0, limit).map((hit) => shown(hit.node));
        for (const { id } of nodes) seen.add(id);
        return { nodes, truncated: hits.length >= MAX_NODES || hits.length > limit };
      },

      async get_node(args, seen) {
        const node = await find(args.id as string, seen);
        const out = store.result();
        await out.add(node, nodeText(node), node.url as string, statusOf(node.id));
        return { node: shown(node), evidence: out.evidence, truncated: out.truncated };
      },

      async neighbors(args, seen) {
        const { id, relation, direction } = args as {
          id: string;
          relation?: string;
          direction?: Direction;
        };
        await find(id, seen);
        const found = [];
        for (const way of direction ? [direction] : (['out', 'in'] as const)) {
          for (const { edge, node } of await graph.neighbors(id, relation, way)) {
            found.push({ relation: edge.type, direction: way, node: shown(node) });
          }
        }
        const neighbors = found.slice(0, MAX_NODES);
        for (const { node } of neighbors) seen.add(node.id);
        return { neighbors, truncated: found.length > MAX_NODES };
      },

      async procedure_path(args, seen) {
        const { procedure_id: id, answers } = args as { procedure_id: string; answers: Answers };
        await find(id, seen);
        let subgraph: PathGraph;
        try {
          subgraph = await graph.subgraph(id);
        } catch (error) {
          if (error instanceof PathError && error.code === 'unknown_procedure') {
            throw invalid('the node has no path');
          }
          throw error;
        }
        const used = new Set(subgraph.variables.map((variable) => variable.id));
        const notebook = procedurePath(
          subgraph,
          id,
          Object.fromEntries(Object.entries(answers).filter(([key]) => used.has(key))),
        );
        const steps = notebook.steps.map((step) => step.id);
        const cited = new Set([
          id,
          ...steps,
          ...notebook.prerequisites.flatMap((choice) => choice.options.map((item) => item.id)),
          ...notebook.steps.flatMap((step) => [
            ...step.requirements.flatMap((choice) => choice.options.map((item) => item.id)),
            ...step.channels.map((item) => item.id),
            ...step.official_pages.map((page) => page.id),
          ]),
          ...notebook.obligations.map((item) => item.id),
        ]);
        const nodes = new Map(subgraph.nodes.map((node) => [node.id, node]));
        const out = store.result();
        for (const citedId of cited) {
          const node = nodes.get(citedId)!;
          seen.add(citedId);
          await out.add(node, nodeText(node), node.url as string, statusOf(citedId));
        }
        return {
          procedure_id: id,
          steps,
          pending_questions: notebook.pending_questions.map((variable) => variable.id),
          evidence: out.evidence,
          truncated: out.truncated,
        };
      },

      async read_source(args, seen) {
        // The limit counts from here.
        const timer = startRead();
        try {
          const node = await find(args.node_id as string, seen);
          const read = await timer.run(() => readSource(node.id));
          if (read === 'late') throw new Refusal({ code: 'timeout', url: node.url as string });
          if (!read) throw new Refusal({ code: 'unknown_node' });
          const { source } = read;
          // The detail of the reader is left out: it may carry the id that was asked for.
          if (!source.ok) throw new Refusal({ code: source.code, url: source.url });
          const out = store.result();
          await out.add(read.node, source.text, source.url, statusOf(node.id), {
            trust: source.trust,
            ...(String(read.node.locator).startsWith('boe:') ? { informative_only: true } : {}),
          });
          return { evidence: out.evidence, truncated: out.truncated };
        } finally {
          timer.cancel();
        }
      },
    };

    return {
      async call(name, args) {
        const startedAt = clock.now().getTime();
        const tool = Object.hasOwn(PARAMETERS, name) ? (name as ToolName) : 'unknown';
        const seen = new Set<string>();
        let outcome: ToolOutcome;
        try {
          if (tool === 'unknown') throw invalid('there is no such tool');
          if (!fits(tool, args)) throw invalid('the arguments do not fit the parameters');
          outcome = { ok: true, result: await tools[tool](args, seen) };
        } catch (error) {
          if (!(error instanceof Refusal)) throw error;
          outcome = { ok: false, error: error.error };
        }
        trace.push({
          tool,
          node_ids: [...seen],
          code: outcome.ok ? 'ok' : outcome.error.code,
          ms: clock.now().getTime() - startedAt,
        });
        return outcome;
      },
      evidence: store.get,
      trace: () => structuredClone(trace),
    };
  }

  return { openSession };
}
