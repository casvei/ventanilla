# Delivery Comprehension Pack

Base: `9c1da0b5113161536f9f77b9eceff1d694a8affa` (`9c1da0b5113161536f9f77b9eceff1d694a8affa`)
Head: `32ca80af8cafbff94fe62781eb707d13aa6897da` (`32ca80af8cafbff94fe62781eb707d13aa6897da`)

Command: `python -m delivery.pack --base 9c1da0b5113161536f9f77b9eceff1d694a8affa --head 32ca80af8cafbff94fe62781eb707d13aa6897da --out . --source-root packages --source-root apps --examples examples-draft.json --tour tour.json --architecture-prose ARCHITECTURE.md --levels .git/delivery/levels-ir.json --business .git/delivery/business-ir.json --zoom-page ../epics/E04-v0.3.0.html --repo .`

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

- A new check looks only at the reference links that a change adds or edits, and fails if one is broken.
- A new command watches for dead web pages, and reports one only after two matching readings two days apart.
- A new command reads the daily summary of the official state gazette, marks the linked articles for review and lists the procedures affected.
- A new command shows the latest watch runs, the results of the link checks and how many items are in each current status.
- When access to GitHub is set up, a watch run that finds changes now opens an issue in the chosen project space.
- A new command waits for the chosen time and runs both watch jobs, day after day, until it is stopped.
- Larger official pages are now accepted: a page of about 10 million bytes, refused under the old limit, can now be read.
- The way a change in one item affects the status of related items was added as groundwork for the watch features.
- A way to check whether web links still respond was added.
- What is observed about each source is now recorded and kept.
- Watch runs can now produce a summary notice, together with a list of checks to be done by hand.
- Testing tools that imitate official websites were added, along with a guide to the watch features.

### Examples

**Command:** `python -m delivery.examples --base 9c1da0b5113161536f9f77b9eceff1d694a8affa --head 32ca80af8cafbff94fe62781eb707d13aa6897da --repo . --input examples-input.json --out examples-out --setup pnpm install --frozen-lockfile --path-dir bin`

Base: `9c1da0b5113161536f9f77b9eceff1d694a8affa`
Head: `32ca80af8cafbff94fe62781eb707d13aa6897da`

#### Setup

Command:
```
pnpm install --frozen-lockfile
```

- base: exit 0
- head: exit 0

#### check-pointers -- A new check-pointers command checks only the pointers a graph change adds or edits, and fails on a broken one.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { readFileSync, cpSync, writeFileSync, mkdtempSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const site = await import('./test/simulated-server.ts').catch(() => {});
const pg = new PGlite(), scenarios = {};
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = (u) => site?.answer(u.hostname, u.pathname + u.search, scenarios) ?? { status: 404 };
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
const dir = mkdtempSync('/tmp/graph-');
cpSync('../../graph', dir, { recursive: true });
const file = `${dir}/self-employed-obligations.yaml`;
writeFileSync(file, readFileSync(file, 'utf8').replace('G414.shtml\n', 'MISSING.shtml\n'));
await run('check-pointers --base graph --head graph', { args: ['check-pointers', '--base', '../../graph', '--head', '../../graph'] });
await run('check-pointers --base graph --head <copy with one broken url>', { args: ['check-pointers', '--base', '../../graph', '--head', dir] });
EOF
```

**Before (base)**
```
$ ventanilla check-pointers --base graph --head graph
$ ventanilla check-pointers --base graph --head <copy with one broken url>
--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla check-pointers --base graph --head graph
No new pointers
$ ventanilla check-pointers --base graph --head <copy with one broken url>
FAIL self-employed-obligations.yaml vat-quarterly-return https://sede.agenciatributaria.gob.es/Sede/procedimientoini/MISSING.shtml gone
```
exit code: 1 (timed out: False)

**Verdict:** changed

#### watch-links -- A new watch links command reports a dead page only after two equal readings two days apart.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const site = await import('./test/simulated-server.ts').catch(() => {});
const pg = new PGlite(), scenarios = {};
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = (u) => site?.answer(u.hostname, u.pathname + u.search, scenarios) ?? { status: 404 };
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
await run('graph load', { quiet: true });
scenarios['vat-quarterly-return'] = '404';
await run('watch links');
now += 2 * 86400000;
await run('watch links');
EOF
```

**Before (base)**
```
$ ventanilla watch links
$ ventanilla watch links
--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla watch links
Readings: ok 59, gone 1

Pending readings:
- https://sede.agenciatributaria.gob.es/Sede/procedimientoini/G414.shtml heading:Modelo 303. IVA. Autoliquidación. -> gone
$ ventanilla watch links
Watch run "link", <time> to <time>
Changes: 1. Lifted: 0. Untouched nodes: 84.

Changed: vat-quarterly-return (Autoliquidación trimestral del IVA)
  Pointer: https://sede.agenciatributaria.gob.es/Sede/procedimientoini/G414.shtml heading:Modelo 303. IVA. Autoliquidación.
  Status: ok -> link_degraded (gone)
  Working link: https://sede.agenciatributaria.gob.es/Sede/todas-gestiones/impuestos-tasas/iva/modelo-303-iva-autoliquidacion_/instrucciones-2026.html

Manual check, listed:
- dgt-fee-4-1: The amount of the fee is filled in by script, so the reader does not see it.
- dgt-fee-1-5: The amount of the fee is filled in by script, so the reader does not see it.

Readings: ok 59, gone 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### watch-boe -- A new watch boe command marks linked articles for review from a BOE daily summary and lists the affected procedures.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const site = await import('./test/simulated-server.ts').catch(() => {});
const pg = new PGlite(), scenarios = {};
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = (u) => site?.answer(u.hostname, u.pathname + u.search, scenarios) ?? { status: 404 };
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
await run('graph load', { quiet: true });
const fixture = (name) => ({ headers: { 'content-type': 'application/xml' }, body: readFileSync(`test/fixtures/boe/${name}`, 'utf8') });
const xml = (data) => ({ headers: { 'content-type': 'application/xml' }, body: `<response><data>${data}</data></response>` });
const law = 'BOE-A-1996-4447';
page = (u) => {
  if (u.pathname === '/robots.txt') return site.answer(u.hostname, u.pathname, {});
  const kind = u.pathname.split('/').pop();
  if (u.pathname.includes(law) && kind === 'analisis') return fixture(`${law}_analisis.xml`);
  if (u.pathname.includes(law) && kind === 'a32') return fixture(`${law}_a32.xml`);
  if (kind === 'analisis') return xml('<analisis/>');
  if (kind === 'metadatos') return xml('<metadatos/>');
  return site.answer(u.hostname, u.pathname + u.search, {});
};
await run('watch boe --summary test/fixtures/boe/sumario-20260730.xml');
EOF
```

**Before (base)**
```
$ ventanilla watch boe --summary test/fixtures/boe/sumario-20260730.xml
--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla watch boe --summary test/fixtures/boe/sumario-20260730.xml
Watch run "boe", <time> to <time>
Changes: 1. Lifted: 0. Untouched nodes: 83.

Changed: rd-84-1996-art-32 (Real Decreto 84/1996, artículo 32)
  Pointer: https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447 boe:a32
  Status: ok -> needs_review (BOE-A-2026-16557)
  Effective date: <day>
  Affected procedures:
  - self-employed-registration (Alta como trabajador autónomo)

Manual check, listed:
- dgt-fee-4-1: The amount of the fee is filled in by script, so the reader does not see it.
- dgt-fee-1-5: The amount of the fee is filled in by script, so the reader does not see it.

BOE summaries read: 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### watch-status -- A new watch status command shows the last runs, link outcomes and nodes by effective status.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const site = await import('./test/simulated-server.ts').catch(() => {});
const pg = new PGlite(), scenarios = {};
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = (u) => site?.answer(u.hostname, u.pathname + u.search, scenarios) ?? { status: 404 };
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
await run('graph load', { quiet: true });
scenarios['obtain-digital-certificate'] = 'changed';
scenarios['modelo-036'] = '404';
await run('watch links', { quiet: true });
now += 2 * 86400000;
await run('watch links', { quiet: true });
await run('watch status');
EOF
```

**Before (base)**
```
$ ventanilla watch status
--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla watch status
Last runs
  watch links: <time> to <time>, ok
  watch boe: never
Pointers
  ok: 49
  gone: 1
Fallback links
  ok: 10
Nodes by effective status
  ok: 82
  link_degraded: 1
  needs_review: 2
Errors in the last 7 days
  watch links: 0 failed runs, 0 notices not sent
  watch boe: 0 failed runs, 0 notices not sent
Manual checks
  unverifiable nodes: 0
  blocked fallback links: 0
  listed: 2
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### issue-notice -- With a GitHub token set, a watch run with changes opens an issue in the configured repository.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const site = await import('./test/simulated-server.ts').catch(() => {});
const pg = new PGlite(), scenarios = {};
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = (u) => site?.answer(u.hostname, u.pathname + u.search, scenarios) ?? { status: 404 };
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
await run('graph load', { quiet: true });
deps.env.WATCH_GITHUB_REPO = 'example/repo';
deps.env.WATCH_GITHUB_TOKEN = 'dummy';
deps.github = async (url, { method, body }) => {
  if (method === 'GET') return new Response(JSON.stringify(url.endsWith('/user') ? { login: 'bot' } : []));
  const issue = JSON.parse(body);
  console.log(mask(`[fake GitHub] issue opened: ${issue.title}\n${issue.body.split('\n<!--')[0]}`));
  return new Response('{}', { status: 201 });
};
scenarios['modelo-036'] = '404';
await run('watch links', { show: () => '' });
now += 2 * 86400000;
await run('watch links', { show: () => '' });
EOF
```

**Before (base)**
```
$ ventanilla watch links
$ ventanilla watch links
--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla watch links
$ ventanilla watch links
[fake GitHub] issue opened: Watch "link" <day>: changes 1, lifted 0
### Changed: `modelo-036` (`Modelo 036`)

- Status: `ok` -> `link_degraded`
- Cause: `gone`
- Affected procedures:
  - `Alta como trabajador autónomo`
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### watch-daily -- A new watch daily command waits for the configured time and runs both watch jobs until stopped.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const site = await import('./test/simulated-server.ts').catch(() => {});
const pg = new PGlite(), scenarios = {};
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = (u) => site?.answer(u.hostname, u.pathname + u.search, scenarios) ?? { status: 404 };
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
await run('graph load', { quiet: true });
const stop = new AbortController();
let prints = 0;
const feed = page;
page = (u) => (u.pathname.includes('/boe/sumario/') ? { status: 404 } : feed(u));
deps.service = {
  print: ({ stdout, stderr }) => {
    const first = stdout.split('\n')[0];
    process.stdout.write(mask(`${first}\n`)); process.stderr.write(mask(stderr));
    if (++prints === 3) stop.abort();
  },
  stopSignal: () => stop.signal,
};
await run('watch daily');
EOF
```

**Before (base)**
```
$ ventanilla watch daily
--- stderr ---
Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla watch daily
Next run: <time>
Readings: ok 60
There was no BOE summary for the days asked
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### page-limit -- read-source now accepts an official page of 9,991,168 bytes, which the old 5 MiB default refused.

Command:
```
cd apps/api && node --input-type=module <<'EOF'
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb } from './src/adapters/postgres/db.ts';
import { runCli } from './src/cli.ts';
const pg = new PGlite();
let now = Date.parse('2027-01-10T12:00:00Z');
const clock = { now: () => new Date(now), sleep: async (ms) => { if (ms === 10000 || ms > 1e9) return new Promise(() => {}); now += ms; } };
let page = () => ({ status: 404 });
const transport = async (url) => { const { status = 200, headers, body = '' } = page(new URL(url)); return { status, headers: new Headers(headers), body: (async function* () { yield Buffer.from(body); })() }; };
const deps = { env: { DATABASE_URL: 'postgres://u:p@localhost/db' }, clock, transport, connect: async () => ({ db: pgliteDb(pg), close: async () => {} }) };
const mask = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replace(/\d{4}-\d\d-\d\d|(?<![-\d])20\d{6}(?!\d)/g, '<day>');
const run = async (line, { args = line.split(' '), show = (text) => text, quiet } = {}) => {
  if (!quiet) console.log(`$ ventanilla ${line}`);
  const { exitCode, stdout, stderr } = await runCli(args, deps);
  if (!quiet) process.stdout.write(mask(show(stdout)));
  process.stderr.write(mask(stderr));
  if (exitCode) process.exitCode = exitCode;
};
await run('graph load', { quiet: true });
const html = '<!doctype html><html><body><main><h2>Modelo 303. IVA. Autoliquidación.</h2><p>Text.</p></main>';
page = (u) => (u.pathname === '/robots.txt'
  ? { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow:\n' }
  : { headers: { 'content-type': 'text/html; charset=utf-8' }, body: html + ' '.repeat(9991168 - Buffer.byteLength(html) - 14) + '</body></html>' });
await run('read-source vat-quarterly-return', { show: (text) => text.replace(/^cache:.*\n/m, '') });
EOF
```

**Before (base)**
```
$ ventanilla read-source vat-quarterly-return
--- stderr ---
source_too_large: https://sede.agenciatributaria.gob.es/Sede/procedimientoini/G414.shtml: over 5242880 bytes
```
exit code: 1 (timed out: False)

**After (head)**
```
$ ventanilla read-source vat-quarterly-return
Autoliquidación trimestral del IVA
https://sede.agenciatributaria.gob.es/Sede/procedimientoini/G414.shtml
last_verified: <day> · status: ok

Modelo 303. IVA. Autoliquidación.
Text.
```
exit code: 0 (timed out: False)

**Verdict:** changed


##### PR coverage

**Command:** `python -m app.vcs.release_range --repo . --params release-range-params.json`

Executed: 12/13 PRs have an executed example or verified new-surface evidence; 1/13 no behaviour change or no executable example; 0/13 not covered.

| PR | Title | Example id(s) / reason |
| --- | --- | --- |
| 91 | feat: link checker, one classified reading of a pointer | check-pointers, watch-links |
| 92 | feat: propagation and effective status as pure functions | watch-boe, watch-status |
| 93 | ci: check the pointers a pull request adds or changes | check-pointers |
| 95 | feat: observation store and effective status in GraphPort | watch-status |
| 96 | feat: link watch job with confirmation, host outages and recovery | watch-links |
| 97 | feat: watch run summary and notifier (file, standard output) | watch-links, watch-boe |
| 98 | feat: ventanilla watch links and the simulated server | watch-links |
| 99 | feat: ventanilla watch boe, daily summary against the linked articles | watch-boe |
| 100 | feat: daily watch schedule and compose service | watch-daily |
| 101 | feat: watch notices as a repository issue | issue-notice |
| 103 | feat: ventanilla watch status, first real pass and watch docs | watch-status |
| 104 | fix: accept official pages of up to 16 MiB | page-limit |
| 107 | test: do not depend on the text of the release files | It only changes which text the tests check, so nothing a user runs behaves differently. |

Next: [Functional level](#level-functional).

## Functional level

<a id="level-functional"></a>


New dependencies:
- `yaml` (`apps/api/package.json`)

Next: [Technical level](#level-technical).

## Technical level

<a id="level-technical"></a>

**other files**

- `.dockerignore` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-2f754321d62f08ba8392b9b168b83e24ea2852bb5d815d63e767f6c3d23c6ac5)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `.env.example` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-a3046da0d15a27e89f2afe639b25748a7ad4d9290af3e7b1b6c1a5533c8f0a8c)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `.github/workflows/graph-pointers.yml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-a4b1cd4faf02938c16adfa9357b3b873ecf1bdb4d34607831af34a3bb664d086)) ([PR #93](https://github.com/casvei/ventanilla/pull/93))
- `ARCHITECTURE.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-8f6366fd8e7a5fa30f7f05879999195b7cf5fa1e3d157822eb37f0e91d226cfd)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `README.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-b335630551682c19a781afebcf4d07bf978fb1f8ac04c6bf87428ed5106870f5)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/bench/cache.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-509b272c1a08eab8cc74c3af4c1c0930482d76cdd4ae66230daa12a64318ff04)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/bin/ventanilla.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-fd665f181f35775c39a8a8e8529a80dfacb1a7972a0d63bdf7fb9ac0d255f0db)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/migrations/0003_observations.sql` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-b6696b16bf6278c846d397959bac6e6388ff7f03b8c86187022f51a97e033bd1)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/migrations/0004_watch_links.sql` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-324563406748f83036af79f1227f99efa136f557e2338fc25aa9401d073f81c3)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/migrations/0005_notice_keys.sql` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-4b02d668bc84da994b6c9660bdbadb26b139348c4a6155a7a7d6cc554245d926)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/migrations/0006_watch_runs.sql` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-3fb9c1f402e52fa7597d55b496080d96b21bf60304a45ac0ce4a15c576b2cdb6)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `apps/api/package.json` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-2c40985d6d91eed8ae85ec1c8e754a85984ee32e156a600d2b7a467423d7e338)) ([PR #93](https://github.com/casvei/ventanilla/pull/93))
- `apps/api/src/adapters/github-http.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-f1111ebfbb52830cb4cbc9a4ae4c1f56b1b44b4cc76a4b4ee76dd43a3f8e47c2)) ([PR #101](https://github.com/casvei/ventanilla/pull/101))
- `apps/api/src/adapters/memory/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-1eafcf679ebd6e79fc91b0938bafef9199de63c18291c4a9bfee2625fa3d6c0a)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/adapters/memory/notice-store.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-aad0adcf1366541c55aad46b47732fe1e186146380828db954b4677c531a77e6)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/adapters/memory/observations.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-1f9c5108d4780256d5dab91705cb3386c2dabcac85e92fb29461719ca2202e92)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/adapters/memory/watch-store.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-f4ef6a2398049b939ac35ae4ec3eafe9c542b32d275ffc111561e04ea81f5fab)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/src/adapters/notifier/github-issue.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-c1c072e02d423c56a78d7bd0358a746fa9d449f7dfd45d91e5e67f7f29d52fbf)) ([PR #101](https://github.com/casvei/ventanilla/pull/101))
- `apps/api/src/adapters/notifier/manual-checks.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-c8f268aae482871275d874ee4aa32648fa8e12f26bcfdc6a63590d6a3f6d372b)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/adapters/notifier/notifier.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-9b021ed82ee4e404b77b66f666e3e5c6af1f1ee6c04ed4675d08c350ca14c10b)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/adapters/postgres/db.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-9024ca7dd79d29124cbfcf5934af78912666359b8d86f225b9989abb11b56233)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/src/adapters/postgres/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-19f478ed8d62036d03c90da971faa8d3af6de0da75052efb1737fcbfa364adf1)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/adapters/postgres/job-lock.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-005431a26b003081d209d2e61407ed8805e9fed24182b01bf33ff31f9a46b4d3)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/src/adapters/postgres/notice-store.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-85eda4c7f202d91106bd06edcc68cea31db78e17b0776b82fca9bbd7f7452590)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/adapters/postgres/observation-rows.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-eb64e81da9f8a46cddd3e20a434016dd35d7eb9396d14cf0071148a9ba6178e2)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/adapters/postgres/observations.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-19cf910cd5274a71f4a1e1db78e06ade660d0daff9a7b73ed743f7b5e273c774)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/adapters/postgres/schema-policy.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-483f95059ab35d1a569279464374ef27fb8fab259909838f3af8de0907be22b5)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/adapters/postgres/watch-runs.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-c8b6f75ab36c9f254abbe033064edc895d940eb3cc9349eb7598d9ef90881262)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `apps/api/src/adapters/postgres/watch-store.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-491d0285f9f45d049448c377508d4499cddbd2179992517c8d37e25ea17d0a26)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/src/adapters/sources/against.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-08cd80bfe47ab099077c0703ff09061fd06030c2f8b8107cc3c61e48e5e7a5de)) ([PR #98](https://github.com/casvei/ventanilla/pull/98))
- `apps/api/src/adapters/sources/boe-changes.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-7df9751f2fe141f6204f05f09d6eb60e79dcf114f5a7653121d14abafc2c306a)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/src/adapters/sources/link-checker.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-971e2b1c689f779bde2e0544dfcc30d677eaf7b16a78b420ebb29ab2f0163ee8)) ([PR #91](https://github.com/casvei/ventanilla/pull/91))
- `apps/api/src/app/effective-status.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-640b7beb367464af9ae1f0c12badbc3287319de218f84fb5977f3ee47e1b9849)) ([PR #92](https://github.com/casvei/ventanilla/pull/92))
- `apps/api/src/app/observations.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-9b37ce3b295062cabff11c1abd77ab1edf01d03662acf162a2d1b64537f3af63)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/app/propagation.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-25017c90ffc252659f39c671990da61c41207fdfaa0515196213f3aa5923dc4c)) ([PR #92](https://github.com/casvei/ventanilla/pull/92))
- `apps/api/src/app/summary-text.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-b031a1f1872278cdc4f26f6d8d1a9e793507512eff3d6a4eff1bbbd91ddcf482)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/app/watch-boe.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-e19f05ae82d20c7a680853725dd8e25b0fe5bab2ada4fd322b427641cbf73ffa)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/src/app/watch-daily.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-a7ebe2fbcb40126207017451b75d5eff28641b2f211f46449b5768d8c58400e9)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/src/app/watch-links.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-36c67f6b6c2e5d35b28b1c31268b5cc6f8863108cbb53447e605b6cf523648ab)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/src/app/watch-status.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-483b6c2aadf20aab206fac3b51e1d9153144f150f494d5a277c5dadb15b957f3)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `apps/api/src/app/watch-summary.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-e7a8f9ec09830ef68551fdb506152774963b534db86f884bd1e809f8b22f1ffa)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/cli.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-0547e2a242dd4c51d0c0a49a19cfd1d10668420d77f4199267bc01d221b7aa6c)) ([PR #93](https://github.com/casvei/ventanilla/pull/93))
- `apps/api/src/config.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-0bf09b27fe4cf3218f2cd7d3c85853046afebca78b35ecdff8eef9374394456d)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/index.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-55a96a3cad00af7af702aeea23e5691e713c4898618aaa8de6eb97c32c851538)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/ports/boe-changes.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-ed226d986f934bad6e4da9b8a6d91ebb986d92b9873cf31d816518a105af382b)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/src/ports/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-32f3d3f5c7c43cef4eafbe3afd2206d63c14e1123de2b6a43ec496b6253ba109)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/ports/link-checker.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-714d5130e482aa078e96d41c1efe02afce6af133850f21b2ccb87ef682845395)) ([PR #91](https://github.com/casvei/ventanilla/pull/91))
- `apps/api/src/ports/notice-store.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-062b727f4161e0110800c57ffa80f2ddfe4f2b1fcb57cd0dde1a7e7163e56b66)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/ports/notifier.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-9bafbcfe16fed7baee76a2a0c04455f35fb2c88584d5470b0b2d89a5d5a5c870)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/src/ports/observations.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-f9b7b06c55c75cc3fb4f90570d6d5ae3ae85259e9c970563b65429107ee7204b)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/src/ports/watch-store.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-271d495859c53945db396cf2b260a682ba561b54ea541e6d1f10dc5b0a078aab)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/test/architecture.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-099926e91d93d40b5c7fc8da154dea100339afd27993e4c57869b4cde14aabbc)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/test/audit.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-354ba41d27388e4f29112b9fec151e14de9b74bdaec3768432e45e69687ef215)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/test/check-pointers.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-dadfb85349f8d99be4d782fcacb429d60ab9132d29c29f5a79994112192ae217)) ([PR #93](https://github.com/casvei/ventanilla/pull/93))
- `apps/api/test/cli.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-c50f7c89933eb49efb36543e8fdd9c1d5b9ae9e3ed97ab23f8ee7b3426b1f6aa)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/test/config.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-e6f8e09189d2e3c1e7c323f4217c95ef5ef00c709a197bc3c25ced27c8363312)) ([PR #101](https://github.com/casvei/ventanilla/pull/101))
- `apps/api/test/dev-setup.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-65d2da6356b24b5f0f5da33e75ee2e650de598e1f6ffbfb9cccdb51dbfc6323c)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/test/effective-status.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-0042d1da0256eb5f19732159664982d1065fd0152dd4ab576345c7bcb2991452)) ([PR #92](https://github.com/casvei/ventanilla/pull/92))
- `apps/api/test/fetch-source.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-ab9a52cf66591ab9c1a2ab3ac9278646dab9534a5a45fd8a147757a2f7b2b5b3)) ([PR #104](https://github.com/casvei/ventanilla/pull/104))
- `apps/api/test/fetcher-fakes.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-1f9c75927e8dd286819f72a4b59b6cbd86d67bb22b24f94899d9b17308bdb4ea)) ([PR #98](https://github.com/casvei/ventanilla/pull/98))
- `apps/api/test/fixtures/boe/BOE-A-1996-4447_analisis.xml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-d56d9e8afcf7be227afe2d6a0a0e8785c5465288592deaeb57901b5719ba731c)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/test/fixtures/boe/BOE-A-1996-4447_metadatos.xml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-14475c035c9a4579cf498f18019d66f64e4042b99cbb9fc62e865e254a7c80bc)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/test/fixtures/boe/README.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-21d51290d8c8d3dc422cc980d6d5707c9fad5b1919490ceaffe5fb7f3b9f31c2)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/test/fixtures/boe/sumario-20260730.xml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-5c1e9839ed48064d967d30e44e5968224471f29422625dc979203e736bde8700)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/test/github-issue.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-0b10f5e2773a5b77d0286bee6054ac4e6a2f41364bb641e74395fefb686b3867)) ([PR #101](https://github.com/casvei/ventanilla/pull/101))
- `apps/api/test/graph-port.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-5bdbd1151d786775388f060aa5cd964b285921bbcb3bbc8e12aeb1b083775eed)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/test/link-checker.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-fe898eb6fd770c59a44218bd69d010fc8f67dad742208a9b6378d6542984eead)) ([PR #91](https://github.com/casvei/ventanilla/pull/91))
- `apps/api/test/manifest.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-6b2ac22adc12f1f321fb6c106ecc099644d404a0c5a2e4f38425e6ce4cdf330f)) ([PR #93](https://github.com/casvei/ventanilla/pull/93))
- `apps/api/test/migrate.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-0503edf587a27111f76fe8f2b4bb75bf386ef90f077b4b047849bfe32930d24c)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/test/notifier.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-32fc3a2521780985dd9e7c69303ebf6232af22ae9461f4c3bd765e6eddd8e99c)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/test/open-types.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-b10271d7a3e70858fcdde9716aed1187aedf66f42848ab209da9c00ee2560a3c)) ([PR #92](https://github.com/casvei/ventanilla/pull/92))
- `apps/api/test/ports.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-807829ef67d6f154838c56067c8bea708b93a321e4ec585c772fa15f63490e7e)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/test/propagation.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-5cc6057d76efcd58bf775921dfc6c4806f2cb489b9241eb7293db8fc74edeaf1)) ([PR #92](https://github.com/casvei/ventanilla/pull/92))
- `apps/api/test/read-source.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-2982ce1725f6db252bfbd1a6c7a024d1b771471500e84d912cece08cd57dca45)) ([PR #95](https://github.com/casvei/ventanilla/pull/95))
- `apps/api/test/simulated-server.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-3f7d26775f5deeebdf07a172623dc76671312a26dc792f0317492fe4f37d2b38)) ([PR #98](https://github.com/casvei/ventanilla/pull/98))
- `apps/api/test/simulated-server.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-4d73bbd8dfa02564c570b7b0c251ce0bec6c18078da7abdd25387af62579ae50)) ([PR #98](https://github.com/casvei/ventanilla/pull/98))
- `apps/api/test/source-docs.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-e05d0a00ffbce62a5c5b709bf1f41fa1341242c0e0c66a9706c697050b9299e2)) ([PR #104](https://github.com/casvei/ventanilla/pull/104))
- `apps/api/test/summary-scenarios.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-5bb984a8ebbac340c65df5cb89dbebc129db7486a99e20f6cf19032779093c8f)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/test/summary-world.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-37918c6f001d2ac046489241f9d55856ba4d25f1d3fde7e8639fd60514e1cbc5)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/test/vitest-projects.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-fb24f35b9b14dbb8f6c67b39b4f52d792e1788631e8e482412f7c249dd36ef70)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/test/wait.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-22d529cacca0a580ae432953882c93661418728fdf5d424155fb09347c90f205)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/test/watch-boe.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-aa73f1cc0414ee2c003307da72b1a032ce1ef86eac5575ccc7e392eada89c05a)) ([PR #99](https://github.com/casvei/ventanilla/pull/99))
- `apps/api/test/watch-daily.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-580626af156e06dbd90741a66e5f6c2081081cd8f495f4feb40bc24d4e100cbd)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `apps/api/test/watch-docs.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-4f6c693d8fa44e997059436067e7e018cdea8402c62503fdb1ef81e4b74b2b98)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `apps/api/test/watch-links-cli.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-63de2d33c21a6b0d56a40cf2ac7d94178ae1f8d947aeb671c2b324727a1d6a5b)) ([PR #98](https://github.com/casvei/ventanilla/pull/98))
- `apps/api/test/watch-links.pglite.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-eee7682dd83bb3651d7968b942b374891016db0bc84e3efa1dfa98ff9bc527ef)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/test/watch-links.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-e505c963bd8699c0cfaa31d2c469de74ed1bbd0ccd71de53275ae9bf84d9d08b)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/test/watch-scenarios.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-260d701cd306ec6f6669b7ece11062f81c63363b3ccc2aff63f047d54296d5bf)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `apps/api/test/watch-summary.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-06cd3ccf77bcefc4b071cc0aefd4f98d080717828a5f899fce6ac3af1246b119)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `apps/api/test/watch-world.ts` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-942330ee5d8d2b5968c9a5ba3b9fc2545dfeb802784932c5dfcf67790d06c469)) ([PR #96](https://github.com/casvei/ventanilla/pull/96))
- `deploy/compose.dev.yaml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-6288889b437577a576dc327afc71022443270a23fcc9bf1016b1ab21a95e7a67)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `deploy/watch.Dockerfile` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-8c51563a7b278649157d27da7cac3a8fc77b1649a3c99a9ea0168a55279aebba)) ([PR #100](https://github.com/casvei/ventanilla/pull/100))
- `docs/sources/CHANGELOG.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-3400a1549e0de706132cf0a66f7193b64b315c59a9189b17f8fe808750603817)) ([PR #104](https://github.com/casvei/ventanilla/pull/104))
- `docs/sources/README.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-e07cc30709aa1962e0a6dd546b516cff310d313106b08cf01ca5e77b9e3f7fd0)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `docs/sources/manual-checks.yaml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-88e5dbc249f7729b75486a53b975477a52099442e499846d249874680b6388dd)) ([PR #97](https://github.com/casvei/ventanilla/pull/97))
- `docs/watch/README.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-2b991dbac6261a7c329ef0b9de6df3aafef20e3381962c514c6902a1f7169a4f)) ([PR #98](https://github.com/casvei/ventanilla/pull/98))
- `docs/watch/first-pass.md` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-5a0437b455e59d2ddcaa74017dc89355d855fe0f3190fb49f94f7756b709622f)) ([PR #103](https://github.com/casvei/ventanilla/pull/103))
- `pnpm-lock.yaml` ([diff](https://github.com/casvei/ventanilla/compare/9c1da0b5113161536f9f77b9eceff1d694a8affa...32ca80af8cafbff94fe62781eb707d13aa6897da#diff-32824c984905bb02bc7ffcef96a77addd1f1602cff71a11fbbfdd7f53ee026bb)) ([PR #93](https://github.com/casvei/ventanilla/pull/93))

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

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs tour --base 9c1da0b5113161536f9f77b9eceff1d694a8affa --head 32ca80af8cafbff94fe62781eb707d13aa6897da --repo . --tour tour.json --source-root packages --source-root apps`

- `apps/api/src/adapters/sources/link-checker.ts:31`
- `apps/api/src/app/effective-status.ts:13`
- `apps/api/src/app/watch-links.ts:134`
- `apps/api/src/app/watch-summary.ts:42`
- `apps/api/src/cli.ts:128`

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs architecture --base 9c1da0b5113161536f9f77b9eceff1d694a8affa --head 32ca80af8cafbff94fe62781eb707d13aa6897da --repo . --out ARCHITECTURE.md --existing ARCHITECTURE.md --source-root packages --source-root apps`

`ARCHITECTURE.md` generated at `ARCHITECTURE.md`.

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs claims --base 9c1da0b5113161536f9f77b9eceff1d694a8affa --head 32ca80af8cafbff94fe62781eb707d13aa6897da --repo . --file ARCHITECTURE.md --source-root packages --source-root apps`

`ARCHITECTURE.md` claim check: all claims verified.

### Module dependency diagram

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

