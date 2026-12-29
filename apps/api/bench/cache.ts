// Latency of a cache hit of readSource, on a fake transport: no network. Run: pnpm --filter
// @ventanilla/api bench:cache. The first read stores the text; the measured reads after it are hits.
// Prints one line: hits=<n> median_ms=<ms>. Exits 1 when the median is 50 ms or more.
// Database: PGlite in memory, or TEST_DATABASE_URL server in a schema of its own, dropped at the end.
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { createFetcher, type Transport } from '../src/adapters/sources/fetch-source.ts';
import { createSourceReader } from '../src/adapters/sources/reader.ts';
import { pgDb, pgliteDb, type Db } from '../src/adapters/postgres/db.ts';
import { createPostgresGraph, sourceHosts } from '../src/adapters/postgres/graph.ts';
import { createPostgresHostAccess } from '../src/adapters/postgres/host-access.ts';
import { migrate } from '../src/adapters/postgres/migrate.ts';
import { createPostgresSourceCache } from '../src/adapters/postgres/source-cache.ts';
import { systemClock } from '../src/adapters/system-clock.ts';
import { createReadSource } from '../src/app/read-source.ts';
import { loadConfig } from '../src/config.ts';

const WARM_UP_READS = 5;
const HITS = 100;
const LIMIT_MS = 50;
const NODE_ID = 'bench';
const PAGE = 'https://bench.example/procedure';
const HTML = '<html><body><main><p>Texto de prueba para la medida.</p></main></body></html>';

const empty = async function* () {};

// Answers robots.txt with 404 and every other URL with one HTML page.
const transport: Transport = async (url) =>
  url.endsWith('/robots.txt')
    ? { status: 404, headers: new Headers(), body: empty() }
    : {
        status: 200,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        body: (async function* () {
          yield new TextEncoder().encode(HTML);
        })(),
      };

// Opens the database and returns it with the function that closes it.
async function openDatabase(): Promise<{ db: Db; close: () => Promise<void> }> {
  const server = process.env.TEST_DATABASE_URL;
  if (!server) {
    const pglite = await PGlite.create();
    return { db: pgliteDb(pglite), close: () => pglite.close() };
  }
  const schema = `bench_${randomUUID().replaceAll('-', '')}`;
  const pool = new Pool({ connectionString: server, options: `-c search_path=${schema}` });
  await pool.query(`create schema ${schema}`);
  return {
    db: pgDb(pool),
    close: async () => {
      try {
        await pool.query(`drop schema if exists ${schema} cascade`);
      } finally {
        await pool.end();
      }
    },
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const { db, close } = await openDatabase();
try {
  await migrate(db);
  await createPostgresGraph(db).loadGraph({
    graph_version: '1.0.0',
    nodes: [
      {
        id: NODE_ID,
        type: 'Procedure',
        title: 'Procedimiento de prueba',
        description: 'Nodo de la medida',
        url: PAGE,
        locator: 'page',
        scope: 'state',
        status: 'ok',
      },
    ],
    edges: [],
    variables: [],
  }, {});

  const config = loadConfig({});
  const fetchSource = createFetcher({
    transport,
    clock: systemClock,
    hosts: createPostgresHostAccess(db),
    allowedHosts: () => sourceHosts(db),
    config,
  });
  const readSource = createReadSource({
    graph: createPostgresGraph(db),
    cache: createPostgresSourceCache(db),
    openReader: createSourceReader({ fetchSource, clock: systemClock }).openReader,
    clock: systemClock,
    ttlSeconds: config.sourceCacheTtlSeconds,
  });

  // The first read fetches the source and stores it; the reads below find it in the cache.
  const first = await readSource(NODE_ID);
  if (!first?.source.ok || first.source.from_cache) throw new Error('the first read is not a miss');

  const times: number[] = [];
  for (let i = 0; i < WARM_UP_READS + HITS; i++) {
    const start = performance.now();
    const result = await readSource(NODE_ID);
    const elapsed = performance.now() - start;
    if (!result?.source.ok || !result.source.from_cache) throw new Error('a read is not a hit');
    if (i >= WARM_UP_READS) times.push(elapsed);
  }

  const ms = median(times);
  console.log(`hits=${times.length} median_ms=${ms.toFixed(2)}`);
  if (ms >= LIMIT_MS) process.exitCode = 1;
} finally {
  await close();
}
