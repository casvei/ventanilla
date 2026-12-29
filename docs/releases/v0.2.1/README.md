# Delivery Comprehension Pack

Base: `90a8d00db0f89c87be141116782226d6edc10960` (`90a8d00db0f89c87be141116782226d6edc10960`)
Head: `c61547462b5dac2da9b3d9993125d19eebb61b9a` (`c61547462b5dac2da9b3d9993125d19eebb61b9a`)

Command: `python -m delivery.pack --base 90a8d00db0f89c87be141116782226d6edc10960 --head c61547462b5dac2da9b3d9993125d19eebb61b9a --out . --source-root packages --source-root apps --examples examples-draft.json --tour tour.json --architecture-prose ARCHITECTURE.md --levels .git/delivery/levels-ir.json --business .git/delivery/business-ir.json --zoom-page ../epics/E03-v0.2.1.html --repo .`

Tool versions:
- griffe==2.4.1
- coverage==7.18.0
- diff-cover==11.0.5
- radon==5.1.0
- import-linter==2.17
- pydeps==3.0.9
- archify==3.3.4 (pinned 3dccf81688933b5a019b2487c806ccf2c54e840b)

## Section Status

| Section | Status | Reason |
| --- | --- | --- |
| Diagram | unavailable | No analysed source module changed in this range, so the levels diagram has no boxes to draw. |
| Business level | ok |  |
| Functional level | ok |  |
| Technical level | ok |  |

## Diagram

**Status:** unavailable -- No analysed source module changed in this range, so the levels diagram has no boxes to draw.

No analysed source module changed in this range, so the levels diagram has no boxes to draw.

## Business level

<a id="level-business"></a>

- The groundwork for the new service is in place. An invalid source setting is rejected with a message that names the setting without repeating its value.
- Two planning documents were added, one on the shared vocabulary for procedures and one on the library of procedure paths.
- Procedure information can now be stored in a database, and the structure of that database can be checked.
- When an official website's rules disallow a page, it is reported as blocked and is never requested.
- A new command-line tool shows its three available commands when run with no instructions.
- Articles from the Spanish official state gazette can now be read and shown as text.
- The relevant section of an official web page can now be extracted, leaving the rest of the page aside.
- A source that has been read once can be served again from a saved copy.
- A database check now fails if stored information holds anything unexpected, such as text copied from a source. The message does not reveal the content.
- A quick health check reports one line for each official source and fails when too few articles can be read.
- New written guidance describes how official sources are read and records the measurements taken on them.

### Examples

**Command:** `python -m delivery.examples --base 90a8d00db0f89c87be141116782226d6edc10960 --head c61547462b5dac2da9b3d9993125d19eebb61b9a --repo . --input examples-input.json --out examples-out --setup pnpm install --frozen-lockfile --path-dir bin`

Base: `90a8d00db0f89c87be141116782226d6edc10960`
Head: `c61547462b5dac2da9b3d9993125d19eebb61b9a`

#### Setup

Command:
```
pnpm install --frozen-lockfile
```

- base: exit 0
- head: exit 0

#### cli-usage -- The new ventanilla command line lists its three commands when run without arguments.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
node apps/api/bin/ventanilla.ts
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```

--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**Verdict:** changed

#### config-check -- An invalid source setting is rejected with a message that names the variable and does not echo its value.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
SOURCE_TIMEOUT_MS=soon node apps/api/bin/ventanilla.ts read-source rdl-8-2015-art-307
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```

--- stderr ---
SOURCE_TIMEOUT_MS must be a positive safe integer in decimal digits
```
exit code: 1 (timed out: False)

**Verdict:** changed

#### graph-load-audit -- The graph can be loaded into a PostgreSQL database (in-process PGlite here) and its schema audited.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
cd apps/api && node --input-type=module - <<'JS'
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const pg = await PGlite.create();
let t = Date.parse('2030-01-01T00:00:00Z');
const clock = { now: () => new Date(t), sleep: (ms) => ms >= 10000 ? new Promise(() => {}) : (t += ms, Promise.resolve()) };
const connect = async () => ({ db: pgliteDb(pg), close: async () => {} });

const transport = async () => { throw new Error('no network'); };

const run = async (...argv) => {
  const r = await runCli(argv, { env: {}, clock, connect, transport });
  const out = (r.stdout + r.stderr).trimEnd().split('\n').map((l) => l.length > 100 ? l.slice(0, 100) + '...' : l);
  console.log(['$ ventanilla ' + argv.join(' '), ...out.slice(0, 9), 'exit ' + r.exitCode].join('\n'));
};
await run('graph', 'load');
await run('db:audit');
JS
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla graph load
Loaded graph 1.0.0: 85 nodes, 108 edges, 3 variables
exit 0
$ ventanilla db:audit
edges 108 rows: metadata
graph_meta 1 rows: metadata
host_access 0 rows: expiring_cache, metadata
nodes 85 rows: metadata, own_description, pointer
observed_status 0 rows: metadata, observed_status
schema_migrations 2 rows: fingerprint, metadata
source_cache 0 rows: expiring_cache, fingerprint, metadata, pointer
source_fingerprints 0 rows: fingerprint, metadata, pointer
variables 3 rows: metadata
exit 0
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### read-boe -- read-source prints a BOE article from a recorded response and serves the second read from the cache.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
cd apps/api && node --input-type=module - <<'JS'
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const pg = await PGlite.create();
let t = Date.parse('2030-01-01T00:00:00Z');
const clock = { now: () => new Date(t), sleep: (ms) => ms >= 10000 ? new Promise(() => {}) : (t += ms, Promise.resolve()) };
const connect = async () => ({ db: pgliteDb(pg), close: async () => {} });

let pages = 0;
const transport = async (url) => {
  const isRobots = url.endsWith('/robots.txt');
  if (!isRobots) pages++;
  const body = isRobots ? Buffer.from("") : readFileSync('test/fixtures/boe/BOE-A-2015-11724_a307.xml');
  return { status: 200, headers: new Headers({ 'content-type': isRobots ? 'text/plain' : 'application/xml' }),
    body: (async function* () { yield body; })() };
};

const run = async (...argv) => {
  const r = await runCli(argv, { env: {}, clock, connect, transport });
  const out = (r.stdout + r.stderr).trimEnd().split('\n').map((l) => l.length > 100 ? l.slice(0, 100) + '...' : l);
  console.log(['$ ventanilla ' + argv.join(' '), ...out.slice(0, 9), 'exit ' + r.exitCode].join('\n'));
};
await run('graph', 'load');
await run('read-source', 'rdl-8-2015-art-307');
await run('read-source', 'rdl-8-2015-art-307');
console.log('page requests: ' + pages);
JS
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla graph load
Loaded graph 1.0.0: 85 nodes, 108 edges, 3 variables
exit 0
$ ventanilla read-source rdl-8-2015-art-307
Real Decreto Legislativo 8/2015, artículo 307
https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724#a307
last_verified: 2026-12-25 · status: ok
cache: miss (0 ms)

Artículo 307. Afiliación, altas, bajas y variaciones de datos.
Las personas trabajadoras autónomas están obligadas a solicitar su afiliación al sistema de la Segur...
exit 0
$ ventanilla read-source rdl-8-2015-art-307
Real Decreto Legislativo 8/2015, artículo 307
https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724#a307
last_verified: 2026-12-25 · status: ok
cache: hit (0 ms)

Artículo 307. Afiliación, altas, bajas y variaciones de datos.
Las personas trabajadoras autónomas están obligadas a solicitar su afiliación al sistema de la Segur...
exit 0
page requests: 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### read-html -- read-source extracts the declared zone of an official HTML page, using a recorded copy of the page.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
cd apps/api && node --input-type=module - <<'JS'
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const pg = await PGlite.create();
let t = Date.parse('2030-01-01T00:00:00Z');
const clock = { now: () => new Date(t), sleep: (ms) => ms >= 10000 ? new Promise(() => {}) : (t += ms, Promise.resolve()) };
const connect = async () => ({ db: pgliteDb(pg), close: async () => {} });

let pages = 0;
const transport = async (url) => {
  const isRobots = url.endsWith('/robots.txt');
  if (!isRobots) pages++;
  const body = isRobots ? Buffer.from("") : readFileSync('test/fixtures/html/clave-registro.html');
  return { status: 200, headers: new Headers({ 'content-type': isRobots ? 'text/plain' : 'text/html; charset=utf-8' }),
    body: (async function* () { yield body; })() };
};

const run = async (...argv) => {
  const r = await runCli(argv, { env: {}, clock, connect, transport });
  const out = (r.stdout + r.stderr).trimEnd().split('\n').map((l) => l.length > 100 ? l.slice(0, 100) + '...' : l);
  console.log(['$ ventanilla ' + argv.join(' '), ...out.slice(0, 9), 'exit ' + r.exitCode].join('\n'));
};
await run('graph', 'load');
await run('read-source', 'clave-registration');
console.log('page requests: ' + pages);
JS
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla graph load
Loaded graph 1.0.0: 85 nodes, 108 edges, 3 variables
exit 0
$ ventanilla read-source clave-registration
Registro en Cl@ve
https://clave.gob.es/registro/como-puedo-registrarme
last_verified: 2026-12-25 · status: ok
cache: miss (0 ms)

¿Cómo puedo registrarme?
Cl@ve es el sistema común de identificación electrónica que permite a los ciudadanos autenticarse de...
Para utilizar Cl@ve, es necesario registrarse previamente. Existen cuatro modalidades de registro, o...
Registro básico
exit 0
page requests: 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### robots-block -- A source that robots.txt disallows is reported as blocked and its page is never requested.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
cd apps/api && node --input-type=module - <<'JS'
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const pg = await PGlite.create();
let t = Date.parse('2030-01-01T00:00:00Z');
const clock = { now: () => new Date(t), sleep: (ms) => ms >= 10000 ? new Promise(() => {}) : (t += ms, Promise.resolve()) };
const connect = async () => ({ db: pgliteDb(pg), close: async () => {} });

let pages = 0;
const transport = async (url) => {
  const isRobots = url.endsWith('/robots.txt');
  if (!isRobots) pages++;
  const body = isRobots ? Buffer.from("User-agent: *\nDisallow: /\n") : readFileSync('test/fixtures/html/clave-registro.html');
  return { status: 200, headers: new Headers({ 'content-type': isRobots ? 'text/plain' : 'text/html' }),
    body: (async function* () { yield body; })() };
};

const run = async (...argv) => {
  const r = await runCli(argv, { env: {}, clock, connect, transport });
  const out = (r.stdout + r.stderr).trimEnd().split('\n').map((l) => l.length > 100 ? l.slice(0, 100) + '...' : l);
  console.log(['$ ventanilla ' + argv.join(' '), ...out.slice(0, 9), 'exit ' + r.exitCode].join('\n'));
};
await run('graph', 'load');
await run('read-source', 'clave-registration');
console.log('page requests: ' + pages);
JS
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla graph load
Loaded graph 1.0.0: 85 nodes, 108 edges, 3 variables
exit 0
$ ventanilla read-source clave-registration
source_blocked_by_robots: https://clave.gob.es/registro/como-puedo-registrarme: disallowed by robots...
exit 1
page requests: 0
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### audit-copy -- db:audit fails, without printing the value, when a node row holds an undeclared field such as copied source text.

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
cd apps/api && node --input-type=module - <<'JS'
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const pg = await PGlite.create();
let t = Date.parse('2030-01-01T00:00:00Z');
const clock = { now: () => new Date(t), sleep: (ms) => ms >= 10000 ? new Promise(() => {}) : (t += ms, Promise.resolve()) };
const connect = async () => ({ db: pgliteDb(pg), close: async () => {} });

const transport = async () => { throw new Error('no network'); };

const run = async (...argv) => {
  const r = await runCli(argv, { env: {}, clock, connect, transport });
  const out = (r.stdout + r.stderr).trimEnd().split('\n').map((l) => l.length > 100 ? l.slice(0, 100) + '...' : l);
  console.log(['$ ventanilla ' + argv.join(' '), ...out.slice(0, 9), 'exit ' + r.exitCode].join('\n'));
};

await run('graph', 'load');
await pg.query(`update nodes set fields = fields || '{"body_copy":"copied text"}'::jsonb where id = 'clave-registration'`);
await run('db:audit');
JS
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla graph load
Loaded graph 1.0.0: 85 nodes, 108 edges, 3 variables
exit 0
$ ventanilla db:audit
nodes.fields node "clave-registration" has key "body_copy" its type does not declare
exit 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### smoke -- make smoke logic reports one line per official source and fails when too few articles can be read (every page answers 404 here instead of using the network).

Command:
```
test -f apps/api/src/cli.ts || { echo 'this checkout has no ventanilla command' >&2; exit 1; }
cd apps/api && node --input-type=module - <<'JS'
import { loadGraph } from '@ventanilla/graph-schema';
import { loadConfig } from './src/config.ts';
import { runSmoke } from './smoke/sources.ts';
const loaded = await loadGraph('../../graph');
let t = 0;
const clock = { now: () => new Date(t), sleep: (ms) => ms >= 10000 ? new Promise(() => {}) : (t += ms, Promise.resolve()) };
const transport = async (url) => ({ status: 404, headers: new Headers(), body: (async function* () {})() });
const { exitCode, stdout } = await runSmoke({ graph: loaded.model, transport, clock, config: loadConfig({}) });
const lines = stdout.trimEnd().split('\n');
console.log(lines.slice(0, 4).join('\n'));
console.log(`sources reported: ${lines.length}\nsmoke exit code: ${exitCode}`);
JS
```

**Before (base)**
```

--- stderr ---
this checkout has no ventanilla command
```
exit code: 1 (timed out: False)

**After (head)**
```
https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826 boe:anxiv | zone_not_found | 0 ms | the law or the block does not exist
https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984 boe:a9 | zone_not_found | 0 ms | the law or the block does not exist
https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826 boe:a32 | zone_not_found | 0 ms | the law or the block does not exist
https://www.boe.es/buscar/act.php?id=BOE-A-1995-15071 boe:a102 | zone_not_found | 0 ms | the law or the block does not exist
sources reported: 20
smoke exit code: 1
```
exit code: 0 (timed out: False)

**Verdict:** changed


##### PR coverage

**Command:** `python -m app.vcs.release_range --repo . --params release-range-params.json`

Executed: 9/11 PRs have an executed example or verified new-surface evidence; 2/11 no behaviour change or no executable example; 0/11 not covered.

| PR | Title | Example id(s) / reason |
| --- | --- | --- |
| 68 | `apps/api` skeleton: ports, configuration, architecture guard | cli-usage, config-check |
| 69 | docs(releases): add zoom pages for E01 and E02 | Only adds release documentation pages; no program behaviour changes. |
| 70 | 🔧 chore(test): raise Vitest time limits for slow disks | Only raises test time limits; users see no behaviour change. |
| 71 | Graph store: migrations, `GraphPort` on PostgreSQL and in memory | graph-load-audit |
| 72 | Polite fetcher: robots, rate limit, timeout, size, redirects | robots-block |
| 73 | `ventanilla graph load`, development database and CI job on real PostgreSQL | graph-load-audit |
| 74 | BOE adapter over the open data API | read-boe |
| 75 | HTML adapter: the declared zone of a page | read-html |
| 76 | Ephemeral cache, fingerprints and `ventanilla read-source` | read-boe |
| 77 | `ventanilla db:audit` and the no-copies test | audit-copy, graph-load-audit |
| 78 | `make smoke`, measurement report and source contract docs | smoke |

Next: [Functional level](#level-functional).

## Functional level

<a id="level-functional"></a>


New dependencies:
- `@electric-sql/pglite` (`apps/api/package.json`)
- `@types/node` (`apps/api/package.json`)
- `@types/pg` (`apps/api/package.json`)
- `@ventanilla/graph-schema` (`apps/api/package.json`)
- `@ventanilla/path` (`apps/api/package.json`)
- `cheerio` (`apps/api/package.json`)
- `pg` (`apps/api/package.json`)
- `robots-parser` (`apps/api/package.json`)

Next: [Technical level](#level-technical).

## Technical level

<a id="level-technical"></a>

**other files**

- `.env.example` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-a3046da0d15a27e89f2afe639b25748a7ad4d9290af3e7b1b6c1a5533c8f0a8c)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `.github/workflows/ci.yml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-b803fcb7f17ed9235f1e5cb1fcd2f5d3b2838429d4368ae4c57ce4436577f03f)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `.gitignore` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-bc37d034bad564583790a46f19d807abfe519c5671395fd494d8cce506c42947)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `Makefile` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-76ed074a9305c04054cdebb9e9aad2d818052b07091de1f20cad0bbac34ffb52)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `README.md` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-b335630551682c19a781afebcf4d07bf978fb1f8ac04c6bf87428ed5106870f5)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/bench/cache.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-509b272c1a08eab8cc74c3af4c1c0930482d76cdd4ae66230daa12a64318ff04)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/bin/ventanilla.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-fd665f181f35775c39a8a8e8529a80dfacb1a7972a0d63bdf7fb9ac0d255f0db)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/migrations/0001_initial.sql` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-597c665a06a4c837556033b074a5bec381f289424fe9378c9cf75968a776f6ae)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/migrations/0002_source_cache_source_url.sql` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-5e6a022b00a339bfdfcdad00d1b12532e4eb9adbe78b0f6b979dcdc8efa7f73f)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/package.json` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-2c40985d6d91eed8ae85ec1c8e754a85984ee32e156a600d2b7a467423d7e338)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/smoke/sources.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-8fa32d6e0113a2ee4b6d168c97f21282850e8672228d31bdae9ca098afad9045)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `apps/api/src/adapters/memory/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-1eafcf679ebd6e79fc91b0938bafef9199de63c18291c4a9bfee2625fa3d6c0a)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/src/adapters/memory/host-access.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-561639510772953ee79d67044f3d43ef14b5ceaec4d9ac0e26159bbe86170aba)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/src/adapters/memory/source-cache.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-99c8c46b8628ceb70072c4dacd4a3bad9967901a8cda06bb1cec80b364e79d50)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/src/adapters/postgres/audit.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-2bb3d09566ed0aebdac14dae7c3d79abae94063ca352ed47874d0b06ac30d848)) ([PR #77](https://github.com/casvei/ventanilla/pull/77))
- `apps/api/src/adapters/postgres/db.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-9024ca7dd79d29124cbfcf5934af78912666359b8d86f225b9989abb11b56233)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/src/adapters/postgres/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-19f478ed8d62036d03c90da971faa8d3af6de0da75052efb1737fcbfa364adf1)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/src/adapters/postgres/host-access.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-a61370845bc68c99b294684701d91bbca5fa389388ff03a1ae1e6e4db0354f02)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/src/adapters/postgres/migrate.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-145604c386543541a7530773b1b1f204333f88e4fb6d95f50247e7c183c46e6c)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/src/adapters/postgres/schema-policy.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-483f95059ab35d1a569279464374ef27fb8fab259909838f3af8de0907be22b5)) ([PR #77](https://github.com/casvei/ventanilla/pull/77))
- `apps/api/src/adapters/postgres/source-cache.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-06b524bf2dedc28e0f9c03c74eea0c8beabd8869f3f876b11ff064d6a8c74ecd)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/src/adapters/postgres/wait.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-70f13dd9c00c001f50305a3f2d1d48c34ed7986542400419ae2449664efde724)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/src/adapters/sources/boe.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-cd3545fd5944180de62ea9dc77e836f389cfb078177a75039ef4d72a403462d3)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/src/adapters/sources/fetch-source.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-3a9e5baa8ea176b1f17a60bdf28ec9465ceef15499de8cba23cbce0334c45972)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/src/adapters/sources/html.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-760c83197720260f872b3d43474cfd9b9076593c05f8021c5cead6913c8a05c7)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/src/adapters/sources/reader.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-35a79346e5c243575df8789b600945f60e000892c3bec5986c52e4332cb38bb3)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/src/adapters/sources/robots.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-baa331d02ddca4d9fbf4fb80907bfba67bfcd5274821be195a45150bf21a8865)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/src/adapters/sources/text.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-cedba4981ef37a65864f763264ce922516e8cdf0666f504e0303d1c3c186b9bf)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/src/adapters/sources/transport.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-03b93a63617dbf312214c3dfeeafa08dfb420bc0eabc63c0eaa295093f9596ef)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/src/adapters/system-clock.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-8387f595c79ab754956a871db2195fefc3f9e754b5282c467340074bea7a6c5c)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/src/app/read-source.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-5d9de519bf1291e413702a6c9e558c33210a1b5058d80b698c0dc6c81f3fe442)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/src/cli.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-0547e2a242dd4c51d0c0a49a19cfd1d10668420d77f4199267bc01d221b7aa6c)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/src/config.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-0bf09b27fe4cf3218f2cd7d3c85853046afebca78b35ecdff8eef9374394456d)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/src/index.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-55a96a3cad00af7af702aeea23e5691e713c4898618aaa8de6eb97c32c851538)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/src/ports/clock.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-34b8217ebf15ed25c2cf8617b672287b686aa02f6b57928d0bdefd2ac82279e6)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/src/ports/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-32f3d3f5c7c43cef4eafbe3afd2206d63c14e1123de2b6a43ec496b6253ba109)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/src/ports/source-cache.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-4ac4eb26693b758cfa3c503ff355e9b5af6a9eb8fea4eb979c4e531bc220937f)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/src/ports/source-reader.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-0e5760dc7f2a15e84291b0d8497ce673b2a2f5e3cfff61c2e0b3518e82a6bd8e)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/architecture.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-099926e91d93d40b5c7fc8da154dea100339afd27993e4c57869b4cde14aabbc)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/audit.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-354ba41d27388e4f29112b9fec151e14de9b74bdaec3768432e45e69687ef215)) ([PR #77](https://github.com/casvei/ventanilla/pull/77))
- `apps/api/test/boe.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-7c0b9af76227d1df43c06dbaaaa2485c5164e1f0c04691aa2696e2c1398dd71e)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/cli.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-c50f7c89933eb49efb36543e8fdd9c1d5b9ae9e3ed97ab23f8ee7b3426b1f6aa)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/test/config.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-e6f8e09189d2e3c1e7c323f4217c95ef5ef00c709a197bc3c25ced27c8363312)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/dev-setup.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-65d2da6356b24b5f0f5da33e75ee2e650de598e1f6ffbfb9cccdb51dbfc6323c)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/test/engine.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-dd9ccc2e6a3ee7a66625ebe357ce1440fd935c9ec610bc19790f93b99b937c08)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/fetch-source.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-ab9a52cf66591ab9c1a2ab3ac9278646dab9534a5a45fd8a147757a2f7b2b5b3)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/test/fetcher-fakes.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-1f9c75927e8dd286819f72a4b59b6cbd86d67bb22b24f94899d9b17308bdb4ea)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/test/fixtures/boe/BOE-A-1993-25359_a8.xml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-8ed118b0a45a7dbbf5175498b6937360a9cc5e601a3d7714c2d1ac4db5db0d9f)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/boe/BOE-A-1995-15071_a102.xml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-2eae9a666ed4f1538d05680229149b3625dd1203bbcbdc778c03f8682889e535)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/boe/BOE-A-1996-4447_a32.xml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-1aac89e52320ca44e9c82fc70cbbb7a18221a78bdc40e51dd36823dbbcf97940)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/boe/BOE-A-1999-1826_anxiv.xml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-1b3d21f7ed1f09c98ba51aa9ecffc202bb9c23d6ad83fc8802898089c029ec38)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/boe/BOE-A-2004-4214_a99.xml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-5e57fb6a268c3e7e58c263d815bef2676d609473b4e6fd6ac7ae61e6625c1963)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/boe/BOE-A-2015-11724_a307.xml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-ca4aa884565df187b8cc88b3194d806635f5d71f6cb8eecc0f9c6112bf814194)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/boe/README.md` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-21d51290d8c8d3dc422cc980d6d5707c9fad5b1919490ceaffe5fb7f3b9f31c2)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/fixtures/html/README.md` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-fb853fb70543c74cc85e3e575b0bae2cd091362318d40fb7fb310f4d3c652997)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/fixtures/html/aeat-pagos-fraccionados.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-25a46827d9a84037c2724a817fb6ba53446a47399e90a538b209d4b2dab46d1d)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/fixtures/html/clave-registro.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-9a04d74174d194806bf5d06cfd25fd8b9498c676d4a7c274456593000455d980)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/fixtures/html/dgt-comprar-vehiculo.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-d5149f05bfc0509ab967a06eb782bb2a6e99a6bbe8a463d7ddaa6830ec1f706b)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/fixtures/html/expected.json` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-4db8ab233010414a1188b60946d9c3a5b7450d4ee96218367fdec28a4efb4b8b)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/fixtures/html/fnmt-persona-fisica.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-ca6412310c9a9bd894b6b5dfc16f9764f5c3800a62f6e7c08362ae2553426bf0)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/fixtures/html/seg-social-alta-autonomo.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-a4d233a3df24bc3e8182f15e55fc41e766667a035d9a80f8f8f979440824a550)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/graph-port.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-5bdbd1151d786775388f060aa5cd964b285921bbcb3bbc8e12aeb1b083775eed)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/test/html.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-dd5fbd6c77e75b37146f836ee91334dffb65b26d818921b28d9f3041db46b5e4)) ([PR #75](https://github.com/casvei/ventanilla/pull/75))
- `apps/api/test/manifest.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-6b2ac22adc12f1f321fb6c106ecc099644d404a0c5a2e4f38425e6ce4cdf330f)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/migrate.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-0503edf587a27111f76fe8f2b4bb75bf386ef90f077b4b047849bfe32930d24c)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/test/open-types.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-b10271d7a3e70858fcdde9716aed1187aedf66f42848ab209da9c00ee2560a3c)) ([PR #71](https://github.com/casvei/ventanilla/pull/71))
- `apps/api/test/pglite.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-b99547596fd6ada527613912ea4044d4297527786f9a1cc733dde665dc168c85)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/ports.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-807829ef67d6f154838c56067c8bea708b93a321e4ec585c772fa15f63490e7e)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/read-source.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-2982ce1725f6db252bfbd1a6c7a024d1b771471500e84d912cece08cd57dca45)) ([PR #76](https://github.com/casvei/ventanilla/pull/76))
- `apps/api/test/robots.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-1572e37ca228ec1bd6b7f030b036a2d983915a312b3dd3541672802d7b40e90a)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/test/smoke.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-5eb7a8cf3c1b06c0029fb54bf498abae4c2b014ed0d744f59178ade9eda00e3d)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `apps/api/test/source-docs.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-e05d0a00ffbce62a5c5b709bf1f41fa1341242c0e0c66a9706c697050b9299e2)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `apps/api/test/text.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-be96c3f037fe070f7faf982bf63907804b64a9fb42ca2e0d026629a203a2fc29)) ([PR #74](https://github.com/casvei/ventanilla/pull/74))
- `apps/api/test/transport.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-5219e4007a81b9ebf82ac1550fc1429d41f738325d85d0c6872e917e17ccfc12)) ([PR #72](https://github.com/casvei/ventanilla/pull/72))
- `apps/api/test/vitest-projects.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-fb24f35b9b14dbb8f6c67b39b4f52d792e1788631e8e482412f7c249dd36ef70)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `apps/api/test/wait.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-22d529cacca0a580ae432953882c93661418728fdf5d424155fb09347c90f205)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `apps/api/tsconfig.json` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-75f36bcfc07eb004dd5015da827f52384b8a46ce57462fa0f50296a162123b00)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `compose.yaml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-facaded51b7d1c9656ae43b449b69aa398fee9129321a0001d97048c00c8cc1c)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `deploy/compose.dev.yaml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-6288889b437577a576dc327afc71022443270a23fcc9bf1016b1ab21a95e7a67)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `docs/releases/epics/E01-graph-vocabulary.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-9d126115d1b1fd56a6e51cd130dfc1249dad7519cb7cf0186b3b1a1d5bcbba26)) ([PR #69](https://github.com/casvei/ventanilla/pull/69))
- `docs/releases/epics/E02-procedure-path-library.html` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-d9c109ced8d89091332229bc0b96b9772b502551212fe979b23a1b8e1e37c299)) ([PR #69](https://github.com/casvei/ventanilla/pull/69))
- `docs/sources/CHANGELOG.md` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-3400a1549e0de706132cf0a66f7193b64b315c59a9189b17f8fe808750603817)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `docs/sources/README.md` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-e07cc30709aa1962e0a6dd546b516cff310d313106b08cf01ca5e77b9e3f7fd0)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `docs/sources/measurements.md` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-d474e3b91dff946c44138e90dd89b23dbbfa80c50a713fd080de36a71d811deb)) ([PR #78](https://github.com/casvei/ventanilla/pull/78))
- `package.json` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-7ae45ad102eab3b6d7e7896acd08c427a9b25b346470d7bc6507b6481575d519)) ([PR #73](https://github.com/casvei/ventanilla/pull/73))
- `pnpm-lock.yaml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-32824c984905bb02bc7ffcef96a77addd1f1602cff71a11fbbfdd7f53ee026bb)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `pnpm-workspace.yaml` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-18ae0a0fab29a7db7aded913fd05f30a2c8f6c104fadae86c9d217091709794c)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))
- `vitest.config.ts` ([diff](https://github.com/casvei/ventanilla/compare/90a8d00db0f89c87be141116782226d6edc10960...c61547462b5dac2da9b3d9993125d19eebb61b9a#diff-2ee894bf23aa44ff4ce12a3da8af19ab20180474ebf2176dbe5f2eea3f96dc92)) ([PR #68](https://github.com/casvei/ventanilla/pull/68))

### API Changes

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Diff Coverage

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Complexity Delta

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Layers

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Reading Tour and ARCHITECTURE.md

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs tour --base 90a8d00db0f89c87be141116782226d6edc10960 --head c61547462b5dac2da9b3d9993125d19eebb61b9a --repo . --tour tour.json --source-root packages --source-root apps`

- `apps/api/src/cli.ts:176`
- `apps/api/src/app/read-source.ts:29`
- `apps/api/src/adapters/sources/fetch-source.ts:47`
- `apps/api/src/adapters/postgres/graph.ts:58`
- `apps/api/src/adapters/postgres/audit.ts:39`

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs architecture --base 90a8d00db0f89c87be141116782226d6edc10960 --head c61547462b5dac2da9b3d9993125d19eebb61b9a --repo . --out ARCHITECTURE.md --existing ARCHITECTURE.md --source-root packages --source-root apps`

`ARCHITECTURE.md` generated at `ARCHITECTURE.md`.

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs claims --base 90a8d00db0f89c87be141116782226d6edc10960 --head c61547462b5dac2da9b3d9993125d19eebb61b9a --repo . --file ARCHITECTURE.md --source-root packages --source-root apps`

`ARCHITECTURE.md` claim check: all claims verified.

### Module dependency diagram

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

