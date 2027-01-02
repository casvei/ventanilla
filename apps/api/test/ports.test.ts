import type { ModelEdge, ModelNode, Propagation, Variable } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import { expect, test } from 'vitest';
import {
  SOURCE_ERROR_CODES,
  type ClockPort,
  type Direction,
  type GraphPort,
  type Neighbor,
  type ObservationsPort,
  type SourceError,
  type SourcePointer,
  type SourceReaderPort,
  type SourceText,
} from '../src/index.ts';

// The type assertions below are checked by `typecheck` (AC-3), not by Vitest.
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const same = <T extends true>(value: T): T => value;

same<Equals<Direction, 'out' | 'in'>>(true);
same<Equals<Neighbor, { edge: ModelEdge; node: ModelNode }>>(true);
same<Equals<GraphPort['getNode'], (id: string) => Promise<ModelNode | undefined>>>(true);
same<
  Equals<
    GraphPort['neighbors'],
    (id: string, relation?: string, direction?: Direction) => Promise<Neighbor[]>
  >
>(true);
same<Equals<GraphPort['subgraph'], (procedureId: string) => Promise<PathGraph>>>(true);
same<
  Equals<
    Parameters<GraphPort['loadGraph']>,
    [graph: PathGraph, directions: Readonly<Record<string, Propagation>>]
  >
>(true);
same<Equals<ReturnType<GraphPort['loadGraph']>, Promise<void>>>(true);
same<Equals<GraphPort['nodesOfType'], (type: string) => Promise<ModelNode[]>>>(true);
same<Equals<GraphPort['variables'], () => Promise<Variable[]>>>(true);
same<
  Equals<
    keyof GraphPort,
    'getNode' | 'neighbors' | 'nodesOfType' | 'subgraph' | 'loadGraph' | 'statusOf' | 'variables'
  >
>(true);
same<Equals<keyof ObservationsPort, 'record' | 'lift' | 'list'>>(true);
same<Equals<SourcePointer, { url: string; locator: string }>>(true);
same<
  Equals<
    keyof SourceText,
    'ok' | 'trust' | 'text' | 'url' | 'fetched_at' | 'from_cache' | 'content_hash'
  >
>(true);
same<Equals<SourceText['ok'], true>>(true);
same<Equals<SourceText['trust'], 'untrusted'>>(true);
same<Equals<SourceText['text' | 'url' | 'fetched_at' | 'content_hash'], string>>(true);
same<Equals<SourceText['from_cache'], boolean>>(true);
same<Equals<keyof SourceError, 'ok' | 'code' | 'url' | 'detail'>>(true);
same<Equals<SourceError['ok'], false>>(true);
same<Equals<SourceError['code'], (typeof SOURCE_ERROR_CODES)[number]>>(true);
same<Equals<SourceError['url' | 'detail'], string>>(true);
same<
  Equals<SourceReaderPort['read'], (pointer: SourcePointer) => Promise<SourceText | SourceError>>
>(true);
same<Equals<keyof SourceReaderPort, 'read'>>(true);
same<Equals<ClockPort['now'], () => Date>>(true);
same<Equals<ClockPort['sleep'], (ms: number, signal?: AbortSignal) => Promise<void>>>(true);
same<Equals<keyof ClockPort, 'now' | 'sleep'>>(true);

const graph: GraphPort = {
  getNode: async () => undefined,
  neighbors: async () => [],
  nodesOfType: async () => [],
  subgraph: async () => ({ nodes: [], edges: [], variables: [], graph_version: 'v0' }),
  loadGraph: async () => {},
  statusOf: async () => undefined,
  variables: async () => [],
};

const reader: SourceReaderPort = {
  read: async ({ url }) =>
    url.startsWith('https:')
      ? {
          ok: true,
          trust: 'untrusted',
          text: 'text',
          url,
          fetched_at: '2026-01-01T00:00:00.000Z',
          from_cache: false,
          content_hash: 'hash',
        }
      : { ok: false, code: 'unavailable', url, detail: 'detail' },
};

const clock: ClockPort = {
  now: () => new Date(0),
  sleep: async () => {},
};

test('AC-3: each port can be implemented with a small fake', async () => {
  expect(await graph.getNode('a')).toBeUndefined();
  expect(await graph.neighbors('a', 'requires', 'in')).toEqual([]);
  expect((await graph.subgraph('a')).graph_version).toBe('v0');
  expect(clock.now().getTime()).toBe(0);
  await clock.sleep(1, new AbortController().signal);
});

test('AC-4: SOURCE_ERROR_CODES is exactly the five codes', () => {
  expect([...SOURCE_ERROR_CODES]).toEqual([
    'unavailable',
    'timeout',
    'blocked_by_robots',
    'zone_not_found',
    'too_large',
  ]);
});

test('AC-4: SourceText and SourceError are told apart by ok', async () => {
  const describeResult = async (url: string): Promise<string> => {
    const result = await reader.read({ url, locator: 'main' });
    return result.ok ? result.content_hash : result.code;
  };
  expect(SOURCE_ERROR_CODES).toContain(await describeResult('http://example.invalid'));
  expect(await describeResult('https://example.invalid')).toBe('hash');
});
