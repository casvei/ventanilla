import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type { Db } from './db.ts';

const MIGRATIONS = new URL('../../../migrations/', import.meta.url);

// ponytail: no lock between two processes migrating at once; the second one fails and rolls
// back. Take an advisory lock if several instances ever start together.
export async function migrate(db: Db): Promise<void> {
  await db.exec(
    'create table if not exists schema_migrations (name text primary key, checksum text not null)',
  );
  const { rows } = await db.query<{ name: string; checksum: string }>(
    'select name, checksum from schema_migrations',
  );
  const applied = new Map(rows.map((row) => [row.name, row.checksum]));
  const names = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
  for (const name of names) {
    const content = await readFile(new URL(name, MIGRATIONS));
    const checksum = createHash('sha256').update(content).digest('hex');
    const recorded = applied.get(name);
    if (recorded === checksum) continue;
    if (recorded !== undefined) {
      throw new Error(`applied migration ${name} has changed: its checksum does not match`);
    }
    await db.transaction(async (tx) => {
      await tx.exec(content.toString('utf8'));
      await tx.query('insert into schema_migrations (name, checksum) values ($1, $2)', [
        name,
        checksum,
      ]);
    });
  }
}
