# apps/api: graph store, official source reader and database audit

## What changed

The release adds the workspace package under apps/api. It has a command line with three commands and no HTTP server.

- **graph load** stores the graph in PostgreSQL.
- **read-source** prints the text of the official source of a node.
- **db:audit** checks what the database holds.

Around it: a development database (`deploy/compose.dev.yaml`), a CI job that runs the graph port tests on a real PostgreSQL (`.github/workflows/ci.yml`), the make smoke run against the official sources (`apps/api/smoke/sources.ts`), a cache latency bench (`apps/api/bench/cache.ts`) and the source documents (`docs/sources/README.md`, `docs/sources/measurements.md`). The release also adds two release pages under docs/releases/epics and raises the Vitest time limits.

## Why

- The graph points at official content (a url and a locator) and does not copy it. Reading a node means fetching that zone when asked.
- Official text is kept only until it expires. What stays is a hash of each text and when it was seen.
- The sources are third-party sites, so requests follow their robots.txt, pace and visiting hours.
- The audit makes the no-copies rule checkable against the database itself.

## How the pieces fit

### Ports, use case, adapters

- The ports (`apps/api/src/ports/graph.ts`, `apps/api/src/ports/source-cache.ts`, `apps/api/src/ports/source-reader.ts`, `apps/api/src/ports/clock.ts`) define what the application needs.
- The use case, `createReadSource`, depends on those ports.
- The adapters implement them: PostgreSQL, in-memory twins, and the source readers.
- `apps/api/test/architecture.test.ts` fails if ports or the use case import an adapter, pg, cheerio, robots-parser or a Node module, or read the system time, set a timer or call fetch directly.
- One exception to the layout: the interface for per-host state lives in `apps/api/src/adapters/memory/host-access.ts`, not among the ports.

### A read, end to end

1. `createReadSource` gets the node from the graph and asks the cache.
2. On a miss, `createSourceReader` picks a reader by the locator: `createBoeReader` for boe: locators, `createHtmlReader` for the rest.
3. Both fetch through `createFetcher`, which keeps robots.txt and request slots per host in the database, so processes share them.
4. The BOE reader takes the version of the block in force today in Madrid. The HTML reader takes the whole page, a CSS match or a heading section.
5. `toText` normalises the text and `contentHash` fingerprints it. The result is marked untrusted: it is data, never instructions.

### Storage

- `apps/api/migrations/0001_initial.sql` creates the tables for the graph, observed statuses, fingerprints, the cache and per-host state.
- `apps/api/migrations/0002_source_cache_source_url.sql` empties the cache and adds the url of the result to it.
- `migrate` applies pending files and refuses one whose content changed after it was applied.
- Expired rows are removed by `purgeExpired` whenever a command connects.

### Settings

`loadConfig` reads the database URL, the cache lifetime (six hours by default), the request timeout, the minimum interval per host and the maximum body size. The file .env.example lists them; the commands do not load a .env file.

## Limits to know

- No JavaScript is run, so values that a page fills in by script are missing from the text.
- Fingerprints are recorded but nothing compares them yet.
- `migrate` takes no lock: if two processes migrate at once, one fails and rolls back.
- The smoke run uses the network and is not part of make harness.

<!-- generated:codemap:start -->

<!-- generated:codemap:end -->
<!-- generated:layers:start -->

<!-- generated:layers:end -->