// Entry point of `pnpm ventanilla`: gives the command line the real environment, clock and database.
import pg from 'pg';
import { githubHttp } from '../src/adapters/github-http.ts';
import { pgDb } from '../src/adapters/postgres/db.ts';
import { transport } from '../src/adapters/sources/transport.ts';
import { systemClock } from '../src/adapters/system-clock.ts';
import { runCli, type Connection } from '../src/cli.ts';

// Connects once before returning, so that an unreachable server fails here and is waited for.
async function connect(url: string): Promise<Connection> {
  // The timeout ends the wait for a server that accepts the connection and never answers.
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 30_000 });
  // A dropped idle connection is not fatal: the next query reports the problem.
  pool.on('error', () => {});
  try {
    (await pool.connect()).release();
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { db: pgDb(pool), close: () => pool.end() };
}

let stop: AbortSignal | undefined;

const { exitCode, stdout, stderr } = await runCli(process.argv.slice(2), {
  env: process.env,
  clock: systemClock,
  connect,
  transport,
  github: githubHttp,
  service: {
    print: (output) => {
      process.stdout.write(output.stdout);
      process.stderr.write(output.stderr);
    },
    // Listens only when asked, so SIGTERM ends every other command as usual.
    stopSignal: () => {
      const controller = new AbortController();
      process.once('SIGTERM', () => controller.abort());
      stop = controller.signal;
      return stop;
    },
  },
});
process.stdout.write(stdout);
process.stderr.write(stderr);
process.exitCode = exitCode;
// A job left in progress keeps its sockets open, and they would keep the process alive.
if (stop?.aborted) process.exit(exitCode);
