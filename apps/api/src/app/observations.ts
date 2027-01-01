// The rules of the observations, shared by every adapter.
import type { ModelNode, Propagation } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import type { Cause, NodeStatus } from '../ports/graph.ts';
import type { Observation, StoredObservation } from '../ports/observations.ts';
import { effectiveStatus, isSettled, type Status } from './effective-status.ts';
import { dependentsOf, type Edge } from './propagation.ts';

export type Directions = Readonly<Record<string, Propagation>>;

export interface Derived {
  node: string;
  last_verified?: string;
  settled: boolean;
}

export interface Tracked extends StoredObservation {
  derived: Derived[];
}

const curatedDate = (node: ModelNode | undefined) => node?.last_verified as string | undefined;

const OBSERVABLE: readonly string[] = ['needs_review', 'link_degraded', 'unverifiable'];
// A code, an HTTP status or a BOE identifier.
const CODE = /^([a-z][a-z0-9_]*|[1-5]\d\d|BOE-[A-Z]-\d{4}-\d+)$/;

// Drops the absent optional fields: they are absent keys, never `undefined` or null.
export const present = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, field]) => field != null)) as T;

function check({ status, cause, reason, effective_date, observed_at }: Observation): void {
  if (!OBSERVABLE.includes(status)) throw new Error(`status ${status} cannot be observed`);
  if (!CODE.test(cause) || !CODE.test(reason)) {
    throw new Error('cause and reason must be a code, an HTTP status or a BOE identifier');
  }
  if (effective_date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(effective_date)) {
    throw new Error('effective_date must be a YYYY-MM-DD date');
  }
  if (Number.isNaN(observed_at.getTime())) throw new Error('observed_at is not a date');
}

function storedTarget(target: string, nodes: readonly ModelNode[]): string {
  const host = URL.parse(target)?.hostname;
  if (!host) throw new Error('target is not a URL with a host');
  const declared = nodes.some(({ url, fallback_url }) =>
    [url, fallback_url].some((known) => URL.parse(String(known ?? ''))?.hostname === host),
  );
  return declared ? target : host;
}

// The observation to store for `next`, given the one already stored for its node, pointer and cause.
export function recorded<T extends Tracked>(
  stored: T | undefined,
  next: Observation,
  graph: { nodes: readonly ModelNode[]; edges: readonly Edge[] },
  directions: Directions,
): T | Tracked {
  check(next);
  const { node, status, cause, reason, effective_date, observed_at } = next;
  const dates = new Map(graph.nodes.map((found) => [found.id, curatedDate(found)]));
  if (!dates.has(node)) throw new Error(`node ${node} is not in the graph`);
  if (stored && stored.status !== status) {
    throw new Error(`${cause} of node ${node} is already observed as ${stored.status}`);
  }
  const target = next.target === undefined ? undefined : storedTarget(next.target, graph.nodes);
  if (stored) {
    return present({ ...stored, reason, effective_date, target });
  }
  // Only needs_review propagates.
  const reached =
    status === 'needs_review' ? dependentsOf(graph.edges, directions, [node]).get(node)! : [];
  const { url, locator } = next.pointer;
  return present({
    node,
    pointer: { url, locator },
    status,
    cause,
    reason,
    effective_date,
    observed_at,
    target,
    last_verified: dates.get(node),
    derived: [...reached].map((id) =>
      present({ node: id, last_verified: dates.get(id), settled: false }),
    ),
  });
}

// What is left of the observations once `next` replaces the graph whose nodes are `previous`.
export function reloaded<T extends Tracked>(
  observations: readonly T[],
  previous: readonly ModelNode[],
  next: PathGraph,
  directions: Directions,
): T[] {
  const before = new Map(previous.map((node) => [node.id, node]));
  const after = new Map(next.nodes.map((node) => [node.id, node]));
  const settled = (at: Date, then: string | undefined, id: string): boolean =>
    isSettled({ at, last_verified: then }, curatedDate(after.get(id)));

  const kept = observations.filter(({ node, observed_at, last_verified }) => {
    const now = after.get(node);
    const then = before.get(node);
    return (
      now !== undefined &&
      now.url === then?.url &&
      now.locator === then?.locator &&
      !settled(observed_at, last_verified, node)
    );
  });
  const propagating = kept.filter(({ status }) => status === 'needs_review');
  const reached = dependentsOf(
    next.edges,
    directions,
    propagating.map(({ node }) => node),
  );

  return kept.map((observation) => {
    const dependents = reached.get(observation.node);
    if (!dependents || observation.status !== 'needs_review') return observation;
    const known = observation.derived.filter(
      (derived) => after.has(derived.node) && (derived.settled || dependents.has(derived.node)),
    );
    const ids = new Set(known.map((derived) => derived.node));
    const added = [...dependents].filter((id) => !ids.has(id));
    return {
      ...observation,
      derived: [...known, ...added.map((node): Derived => ({ node, settled: false }))].map(
        (derived) => ({
          ...derived,
          settled:
            derived.settled ||
            settled(observation.observed_at, derived.last_verified, derived.node),
        }),
      ),
    };
  });
}

export function causeOf(observation: StoredObservation): Cause {
  const { node, status, reason, effective_date, observed_at } = observation;
  return present({ origin: node, status, reason, effective_date, observed_at });
}

export function statusFrom(node: ModelNode, causes: Cause[]): NodeStatus {
  const curated = node.status as Status;
  const effective = effectiveStatus(
    curated,
    causes.map((cause) => cause.status),
  );
  return { curated, effective, causes };
}

// The node as a reader of the graph sees it.
export const withStatus = (node: ModelNode, causes: Cause[]): ModelNode =>
  causes.length === 0 ? node : { ...node, status: statusFrom(node, causes).effective };
