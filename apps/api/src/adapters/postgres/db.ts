import type { Pool } from 'pg';

export interface Db {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  // Several statements and no values: only migrations use it.
  exec(sql: string): Promise<void>;
  transaction<T>(run: (db: Db) => Promise<T>): Promise<T>;
}

// What a pool, a pool client and PGlite share.
interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

interface PgliteSession extends Queryable {
  exec(sql: string): Promise<unknown>;
}

// PGlite is a development dependency, so only the part of it used here is described.
interface Pglite extends PgliteSession {
  transaction<T>(run: (tx: PgliteSession) => Promise<T>): Promise<T>;
}

const querying =
  (target: Queryable): Db['query'] =>
  async <T>(sql: string, params?: unknown[]) => ({
    rows: (await target.query(sql, params)).rows as T[],
  });

const executing =
  (run: (sql: string) => Promise<unknown>): Db['exec'] =>
  async (sql) => {
    await run(sql);
  };

// The database handed to a transaction.
// ponytail: a nested transaction joins the outer one; use savepoints if a caller needs its own.
function inTransaction(query: Db['query'], exec: Db['exec']): Db {
  const db: Db = { query, exec, transaction: (run) => run(db) };
  return db;
}

export function pgDb(pool: Pool): Db {
  return {
    query: querying(pool),
    exec: executing((sql) => pool.query(sql)),
    transaction: async (run) => {
      const client = await pool.connect();
      // A client that could not roll back is destroyed instead of going back to the pool.
      let broken: Error | undefined;
      try {
        await client.query('begin');
        const result = await run(
          inTransaction(
            querying(client),
            executing((sql) => client.query(sql)),
          ),
        );
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch((failure: Error) => {
          broken = failure;
        });
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
}

export function pgliteDb(pglite: Pglite): Db {
  return {
    query: querying(pglite),
    exec: executing((sql) => pglite.exec(sql)),
    transaction: (run) =>
      pglite.transaction((tx) =>
        run(
          inTransaction(
            querying(tx),
            executing((sql) => tx.exec(sql)),
          ),
        ),
      ),
  };
}
