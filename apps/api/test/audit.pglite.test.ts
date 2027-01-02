import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { parseVocabulary } from '@ventanilla/graph-schema';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { runCli } from '../src/cli.ts';
import {
  createFakeLlm,
  createLimitedLlm,
  createPostgresLlmUsage,
  createPostgresObservations,
  loadLlmConfig,
  migrate,
  pgliteDb,
  type Db,
} from '../src/index.ts';
import { setup } from './fetcher-fakes.ts';
import { emptySchema, PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';

const CLASSES = [
  'pointer',
  'metadata',
  'own_description',
  'fingerprint',
  'observed_status',
  'expiring_cache',
];
const TTL_MS = 21_600_000;

// The modules under test are imported per case, so each scenario fails on its own.
interface Policy {
  [table: string]: { columns: Record<string, string>; expiry?: string };
}
const policy = async (): Promise<Policy> =>
  (await import('../src/adapters/postgres/schema-policy.ts')).SCHEMA_POLICY;

const audit = async (): Promise<string[]> => {
  const { auditDatabase } = await import('../src/adapters/postgres/audit.ts');
  const vocabulary = parseVocabulary(
    readFileSync(new URL('../../../graph/vocabulary.yaml', import.meta.url), 'utf8'),
  );
  if (!vocabulary.ok) throw new Error('the vocabulary of the repo is invalid');
  const { findings } = await auditDatabase(db, vocabulary.registry);
  return findings.map((finding: unknown) => JSON.stringify(finding));
};

let pglite: PGlite;
let db: Db;

beforeAll(async () => {
  pglite = await startPglite();
}, PGLITE_TIMEOUT_MS);

afterAll(async () => {
  if (pglite && !pglite.closed) await pglite.close();
});

beforeEach(async () => {
  await emptySchema(pglite);
  db = pgliteDb(pglite);
});

const fixture = (path: string) =>
  readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8');

const SOURCES = [
  {
    node: 'rd-84-1996-art-32',
    url: 'https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1996-4447/texto/bloque/a32',
    type: 'application/xml',
    file: 'boe/BOE-A-1996-4447_a32.xml',
  },
  {
    node: 'clave-registration',
    url: 'https://clave.gob.es/registro/como-puedo-registrarme',
    type: 'text/html',
    file: 'html/clave-registro.html',
  },
];

// `runCli` on the test database, with the fake transport and clock of the fetcher tests.
function cli() {
  const fakes = setup(
    Object.fromEntries(
      SOURCES.map(({ url, type, file }) => [
        url,
        { headers: { 'content-type': type }, body: fixture(file) },
      ]),
    ),
  );
  const run = (...argv: string[]) =>
    fakes.run(
      runCli(argv, {
        env: {},
        clock: fakes.clock,
        transport: fakes.transport,
        connect: async () => ({ db, close: async () => {} }),
      }),
    );
  return { ...fakes, run };
}

const loaded = async () => {
  const commands = cli();
  expect(await commands.run('graph', 'load')).toMatchObject({ exitCode: 0, stderr: '' });
  return commands;
};

interface Column {
  table: string;
  column: string;
  type: string;
}

const catalogue = async (): Promise<Column[]> =>
  (
    await db.query<Column>(
      `select table_name as "table", column_name as "column", data_type as type
         from information_schema.columns where table_schema = current_schema()`,
    )
  ).rows;

const count = async (table: string): Promise<number> =>
  (await db.query<{ n: number }>(`select count(*)::int as n from "${table}"`)).rows[0].n;

const lines = (text: string): string[] => text.split('\n').filter((line) => line !== '');

// The number as a word of its own: not part of another number or of a name.
const number = (n: number) => new RegExp(`(?<![\\w.-])${n}(?![\\w-])`);

describe('AC-1: the policy', () => {
  test('AC-1: every column of every table has exactly one class', async () => {
    await migrate(db);
    const declared = Object.entries(await policy()).flatMap(([table, { columns }]) =>
      Object.keys(columns).map((column) => `${table}.${column}`),
    );
    const real = (await catalogue()).map(({ table, column }) => `${table}.${column}`);
    expect(declared.sort()).toEqual(real.sort());
    const classes = Object.values(await policy()).flatMap(({ columns }) => Object.values(columns));
    expect(classes.filter((name) => !CLASSES.includes(name))).toEqual([]);
  });

  test('AC-1: a table with an expiring_cache column names its expiry column', async () => {
    const tables = await policy();
    for (const [table, { columns, expiry }] of Object.entries(tables)) {
      if (!Object.values(columns).includes('expiring_cache')) continue;
      expect(Object.keys(columns), table).toContain(expiry);
    }
    expect(tables.source_cache?.columns.text).toBe('expiring_cache');
    expect(tables.source_cache?.columns.source_url).toBe('pointer');
    expect(tables.source_cache?.expiry).toBe('expires_at');
    expect(tables.host_access?.columns.robots_body).toBe('expiring_cache');
    expect(tables.host_access?.expiry).toBe('robots_expires_at');
  });
});

describe('AC-2: the policy against the catalogue', () => {
  beforeEach(async () => {
    await migrate(db);
  });

  test('AC-2: an empty migrated database has no finding, whatever other schemas hold', async () => {
    await db.exec('create schema if not exists elsewhere; create table if not exists elsewhere.copies (body text)');
    try {
      expect(await audit()).toEqual([]);
    } finally {
      await db.exec('drop schema elsewhere cascade');
    }
  });

  test.each([
    ['a text column without a class', 'alter table nodes add column body text', ['nodes.body']],
    [
      'a table without classes',
      'create table "Odd Copies" (id integer, body text)',
      ['Odd Copies.id', 'Odd Copies.body'],
    ],
    ['a column of the policy that does not exist', 'alter table nodes drop column reviewer', ['nodes.reviewer']],
    [
      'an expiry column that allows NULL',
      'alter table source_cache alter column expires_at drop not null',
      ['source_cache.expires_at'],
    ],
  ])('AC-2: reports %s', async (_, sql, names) => {
    await db.exec(sql);
    const findings = await audit();
    expect(findings).toHaveLength(names.length);
    for (const name of names) {
      expect(findings.filter((finding) => finding.includes(name))).toHaveLength(1);
    }
  });

  test('AC-2: reports a missing expiry column', async () => {
    await db.exec('alter table host_access drop column robots_expires_at');
    expect((await audit()).join('\n')).toContain('host_access.robots_expires_at');
  });
});

describe('AC-3: the keys of nodes.fields', () => {
  test('AC-3: the seed has only declared keys', async () => {
    await loaded();
    const { rows } = await db.query(`select id from nodes where fields <> '{}'`);
    expect(rows.length).toBeGreaterThan(0);
    expect(await audit()).toEqual([]);
  });

  test.each([
    ['a key no type declares', 'official_text'],
    ['a key of another type', 'deadline_text'],
  ])('AC-3: reports %s with the node and the key, never the value', async (_, key) => {
    const { run } = await loaded();
    const value = 'Frase oficial que no debe aparecer en ningún informe.';
    await db.query(
      `update nodes set fields = fields || jsonb_build_object($1::text, $2::text)
        where id = 'rd-84-1996-art-32'`,
      [key, value],
    );
    const result = await run('db:audit');
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(result.stderr).toContain('rd-84-1996-art-32');
    expect(result.stderr).toContain(key);
    expect(result.stderr).not.toContain(value);
  });
});

describe('AC-4: db:audit', () => {
  test('AC-4: prints each table, the cache and OK', async () => {
    const { run, clock } = await loaded();
    const now = clock.now().getTime();
    // Three entries alive and two expired, plus an expired host, which is not a cache entry.
    for (const [i, expires] of [now + TTL_MS, now + TTL_MS, now + TTL_MS, now, now - 1].entries()) {
      await db.query(
        `insert into source_cache (url, locator, text, content_hash, fetched_at, expires_at, source_url)
         values ('u', $1, 't', 'h', $2, $3, 'u')`,
        [String(i), new Date(now).toISOString(), new Date(expires).toISOString()],
      );
    }
    await db.query(
      `insert into host_access (host, next_slot_at, robots_body, robots_expires_at)
       values ('old.example', $1, '', $1)`,
      [new Date(now - 1).toISOString()],
    );

    const result = await run('db:audit');
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    const tables = [...new Set((await catalogue()).map(({ table }) => table))].sort();
    const output = lines(result.stdout);
    expect(output).toHaveLength(tables.length + 2);
    const declared = await policy();
    for (const [i, table] of tables.entries()) {
      expect(output[i]).toMatch(new RegExp(`\\b${table}\\b`));
      expect(output[i]).toMatch(number(await count(table)));
      for (const name of new Set(Object.values(declared[table]!.columns))) {
        expect(output[i], table).toContain(name);
      }
    }
    expect(output.at(-2)).toMatch(number(3));
    expect(output.at(-2)).toMatch(number(2));
    expect(output.at(-1)).toBe('OK');
  });

  test('AC-4: with findings, one line on stderr, nothing on stdout, exit 1', async () => {
    const { run } = await loaded();
    await db.exec('alter table nodes add column body text; alter table edges add column note text');
    const result = await run('db:audit');
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(lines(result.stderr)).toHaveLength(1);
    expect(result.stderr).toContain('nodes.body');
    expect(result.stderr).toContain('edges.note');
    expect(result.stderr).toContain('; ');
    expect(result.stderr).not.toMatch(/\bOK\b/);
  });
});

// Per sentence, the text and jsonb columns that hold it; the columns come from the catalogue.
async function holding(sentences: string[]): Promise<Record<string, string[]>> {
  const found: Record<string, string[]> = Object.fromEntries(sentences.map((s) => [s, []]));
  for (const { table, column, type } of await catalogue()) {
    if (type !== 'text' && type !== 'jsonb') continue;
    // jsonb shows quotes and backslashes escaped.
    const needles = sentences.map((s) => (type === 'jsonb' ? JSON.stringify(s).slice(1, -1) : s));
    const { rows } = await db.query<{ sentence: string }>(
      `select sentence from unnest($1::text[], $2::text[]) as wanted(sentence, needle)
        where exists (select 1 from "${table}" where position(needle in "${column}"::text) > 0)`,
      [sentences, needles],
    );
    for (const { sentence } of rows) found[sentence]!.push(`${table}.${column}`);
  }
  return found;
}

describe('AC-5: no copy of official content outside what expires', () => {
  test('AC-5: the sentences of the sources are in source_cache only, then nowhere', async () => {
    const { run, advance } = await loaded();
    const sentences: string[] = [];
    for (const { node } of SOURCES) {
      const result = await run('read-source', node);
      expect(result).toMatchObject({ exitCode: 0, stderr: '' });
      // Four header lines and an empty one come before the text.
      const zone = result.stdout
        .split('\n')
        .slice(5)
        .filter((line) => line.length >= 60 && line.endsWith('.'));
      expect(zone.length, node).toBeGreaterThanOrEqual(3);
      sentences.push(...zone);
    }
    expect(await holding(sentences)).toEqual(
      Object.fromEntries(sentences.map((s) => [s, ['source_cache.text']])),
    );

    advance(TTL_MS);
    expect(await run('db:audit')).toMatchObject({ exitCode: 0, stderr: '' });
    expect(await count('source_cache')).toBe(0);
    expect(await holding(sentences)).toEqual(Object.fromEntries(sentences.map((s) => [s, []])));
  });
});

describe('#81: the observations', () => {
  test('#81 AC-8: with observations stored, every column has a class and db:audit prints OK', async () => {
    const { run } = await loaded();
    const { rows } = await db.query<{ url: string; locator: string }>(
      `select url, locator from nodes where id = 'rd-84-1996-art-32'`,
    );
    const observations = createPostgresObservations(db);
    await observations.record({
      node: 'rd-84-1996-art-32',
      pointer: rows[0]!,
      status: 'needs_review',
      cause: 'moved',
      reason: 'BOE-A-2026-12345',
      effective_date: '2027-01-01',
      target: 'https://www.boe.es/buscar/act.php?id=BOE-A-2026-12345',
      observed_at: new Date('2026-03-02T12:00:00.000Z'),
    });
    expect(await observations.list()).toHaveLength(1);
    const declared = Object.entries(await policy()).flatMap(([table, { columns }]) =>
      Object.keys(columns).map((column) => `${table}.${column}`),
    );
    const real = (await catalogue()).map(({ table, column }) => `${table}.${column}`);
    expect(declared.sort()).toEqual(real.sort());
    const result = await run('db:audit');
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(lines(result.stdout).at(-1)).toBe('OK');
  });
});

describe('#115: the model usage', () => {
  const COLUMNS = [
    'calls',
    'cost_eur',
    'day',
    'input_tokens',
    'model',
    'output_tokens',
    'reasoning_tokens',
  ];

  test('#115 AC-1: with usage stored, db:audit prints OK and lists llm_usage', async () => {
    const { run, clock } = await loaded();
    const question = 'Pregunta que no debe quedar guardada en ninguna columna.';
    const answer = 'Respuesta que no debe quedar guardada en ninguna columna.';
    const usage = createPostgresLlmUsage(db);
    const config = loadLlmConfig({ LLM_PRICES: 'free-model=free,other-model=free' });
    for (const model of ['free-model', 'free-model', 'other-model']) {
      const llm = createFakeLlm([
        {
          events: [
            { type: 'text', text: answer },
            {
              type: 'end',
              usage: { input_tokens: 10, output_tokens: 5, reasoning_tokens: 2, cost_eur: null },
              duration_ms: 1,
              finish_reason: 'stop',
            },
          ],
        },
      ]);
      const port = createLimitedLlm({ llm, model, usage, clock, config });
      const given: string[] = [];
      for await (const event of port.chat([{ role: 'user', content: question }], [])) given.push(event.type);
      expect(given).toEqual(['text', 'end']);
    }
    expect(await count('llm_usage')).toBe(2);
    const { rows } = await db.query<{ model: string; calls: string }>(
      'select model, calls::text as calls from llm_usage order by model',
    );
    expect(rows).toEqual([
      { model: 'free-model', calls: '2' },
      { model: 'other-model', calls: '1' },
    ]);

    const columns = (await catalogue()).filter(({ table }) => table === 'llm_usage');
    expect(columns.map(({ column }) => column).sort()).toEqual(COLUMNS);
    expect(Object.keys((await policy()).llm_usage?.columns ?? {}).sort()).toEqual(COLUMNS);
    expect(await holding([question, answer])).toEqual({ [question]: [], [answer]: [] });

    const result = await run('db:audit');
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    const output = lines(result.stdout);
    expect(output.filter((line) => /\bllm_usage\b/.test(line))).toHaveLength(1);
    expect(output.at(-1)).toBe('OK');
  });
});
