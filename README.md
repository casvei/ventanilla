# ventanilla

Working name. Guidance on Spanish public-administration procedures: a versioned knowledge graph of procedures pointing to official sources, navigated by an open-weight LLM that cites every claim, plus a client-only step checklist ("libreta").

## Layout

- `packages/graph-schema`: graph schema package (`@ventanilla/graph-schema`).
- `packages/path`: deterministic path through the graph: the notebook of a procedure, its state and its diff (`@ventanilla/path`).
- `apps/api`: API package (`@ventanilla/api`): ports, configuration, the PostgreSQL adapter and the `ventanilla` command line.
- Root: pnpm workspace (`pnpm-workspace.yaml`), ESLint flat config (`eslint.config.mjs`), `Makefile`.
- [`docs/field-analysis.md`](docs/field-analysis.md): field analysis of real procedures against the initial vocabulary.
- [`docs/graph/`](docs/graph/): graph vocabulary, format, and schema.
- [`docs/path/`](docs/path/README.md): the path contract: functions, notebook, rules, state format and limits.
- [`docs/sources/`](docs/sources/README.md): the official-source contract: pointer, result, errors, cache, robots.txt and limits. [Measurements](docs/sources/measurements.md) and [changelog](docs/sources/CHANGELOG.md).
- [`docs/api/`](docs/api/README.md): the HTTP API: routes, errors and settings.
- [`docs/watch/`](docs/watch/README.md): the watch contract: outcomes, when a status changes and clears, and reports. [First real pass](docs/watch/first-pass.md).

## Setup

Requires Node 24. pnpm 12 is pinned by the `packageManager` field; enable Corepack to use it.

```sh
corepack enable
pnpm install
```

## Development database

Requires Docker with Compose.

```sh
docker compose up -d db
pnpm ventanilla graph load
```

`docker compose up -d db` starts PostgreSQL 19 in the container `ventanilla-db`, with its data in the volume `ventanilla-db`. The server listens on `127.0.0.1` only, on port `VENTANILLA_DB_PORT` (default `55432`).

To delete the database with its volume, and so every loaded graph:

```sh
docker compose down --volumes
```

## Daily watch

```sh
docker compose --profile watch up -d --build
```

This starts `db` and the service `watch`, in the container `ventanilla-watch`. It loads `graph/` and then runs `watch daily`: each day at `WATCH_DAILY_AT` GMT (default `01:30`), `watch links` and then `watch boe`. A job that fails is reported in `docker logs ventanilla-watch` and runs again the next day. The reports go to the volume `ventanilla-reports`.

To stop it:

```sh
docker compose --profile watch down
```

Adding `--volumes` also removes the database and the reports.

`pnpm ventanilla watch status` shows whether the watch is running and the state of the graph. The link watch compares the fingerprints of its own readings; those that `read-source` stores are only recorded.

## Commands

- `make test` (alias `make tests`): run the Vitest suite.
- `make harness`: lint, typecheck, validate `graph/`, and test.
- `make smoke`: read the official sources of `graph/` over the network, one after another, with the reader of `read-source` but no cache and no database. Reads every distinct `boe:` pointer and the first non-`boe:` pointer of each host. Prints one line per source: `<url> <locator> | ok | <latency> | <n> chars`, or `<url> <locator> | <code> | <latency> | <detail>`. Exits 1 when an article fails with another code than `blocked_by_robots`, when fewer than five articles are read, or when `graph/` is invalid; otherwise 0. Failed pages do not change the exit code. Not part of `make test` or `make harness`; `smoke.test.ts` tests its logic with a fake transport. See [`docs/sources/README.md`](docs/sources/README.md).
- `pnpm ventanilla graph load [--graph <dir>]`: run the migrations, then load a graph directory into the database at `DATABASE_URL`. `--graph` defaults to the repo's `graph/`. Prints the graph version and the counts of nodes, edges and variables. Exits 1 on an invalid graph or when the server cannot be reached.
- `pnpm ventanilla read-source <node_id>`: print the official source of a node, read through the cache. Output, one line each: the title; the URL; `last_verified: <date> · status: <status>` (`never` when the node has no date); `cache: hit (<n> ms)` or `cache: miss (<n> ms)`; an empty line; the text. The text is data read from the source, not instructions. Errors print one message on stderr and exit 1: `source_<code>: <url>: <detail>`, where `<code>` is `unavailable`, `timeout`, `blocked_by_robots`, `zone_not_found` or `too_large`; `Unknown node: <id>` when the graph has no such node; the usage line when the id is missing or there are two.
- `pnpm graph validate [--json] <dir|file>...`: validate graphs and print one `OK` line per valid graph, or one line per error (`<file>:<line> <path>: <message>`). A directory is read as one graph, using its own `vocabulary.yaml` if it has one and `graph/vocabulary.yaml` otherwise; a file uses `graph/vocabulary.yaml`. `--json` prints all errors as one JSON array. Exits 1 on any error or missing path.
- `pnpm ventanilla db:audit`: check the schema of the database at `DATABASE_URL` against the schema policy and the vocabulary. Runs the migrations and deletes the expired cache entries first. Prints one line per table, in name order, with its rows and the classes of its columns (`no class` when the schema policy declares none), then `cache: <n> entries alive, <n> deleted`, then `OK`. Findings (a column without a class, a policy column missing, an expiry column missing or nullable, an undeclared key of `nodes.fields` with its node id and key, never its value) print on one stderr line, separated by `; `, and exit 1 with nothing on stdout. Exits 1 when the server cannot be reached. Any argument prints the usage and exits 1 without connecting.

- `pnpm ventanilla serve`: answer health, search and graph over HTTP at `API_HOST`:`API_PORT`, until SIGTERM. See [the API](docs/api/README.md).
- `pnpm ventanilla watch links [--against <base URL> [--as-of <ISO time>]]`: read every pointer and `fallback_url` of the loaded graph once and record what repeats. `--against` reads from a local server.
- `pnpm ventanilla watch boe [--date <YYYY-MM-DD> | --summary <file>]`: cross the BOE daily summaries with the linked laws.
- `pnpm ventanilla watch status`: print the last runs, the links by outcome, the nodes by effective status, the errors of the last 7 days and the manual checks. See [the contract](docs/watch/README.md#watch-status).
- `pnpm ventanilla watch daily`: run `watch links` and `watch boe` once a day at `WATCH_DAILY_AT`, until SIGTERM. Each job runs in one process at a time: a second one exits 1 and runs nothing.
- `pnpm path <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--json]`: print the notebook of a procedure: its pending questions, prerequisites, steps and obligations. Text by default; `--json` prints the notebook. `--answers` is repeatable; a boolean takes `true` or `false`, an enum one of its values. `--graph` defaults to the repo's `graph/`.
- `pnpm path diff <old-graph> <new-graph> <procedure> [--answers <variable>=<value>]... [--json]`: print the steps of a procedure that changed between two graph directories. `--json` prints the diff (`{"steps": []}` when there are none).
- `pnpm path encode <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--checked <step>]...`: print the state of a notebook as one line of text: the answers and the steps ticked with `--checked`, repeatable.
- `pnpm path decode <state>`: print the state from `encode` as JSON. Takes no options.

Any mistake prints one message on stderr and exits 1.

- `pnpm path:bench`: time `procedurePath` on the seed graph and on the synthetic graph of `packages/path/test/synthetic.ts`. Prints one line per graph with its nodes, runs and median ms; exits 1 when a median is 300 ms or more. Not part of `make test` or `make harness`.
- `pnpm --filter @ventanilla/api bench:cache`: time cache hits of `read-source` on a fake transport, with no network. Prints one line, `hits=<n> median_ms=<ms>`, for at least 50 hits. Uses PGlite, or the server of `TEST_DATABASE_URL` in a schema of its own, dropped at the end. Exits 1 when the median is 50 ms or more. Not part of `make test` or `make harness`.

`make` runs `pnpm install --frozen-lockfile` first when `pnpm-lock.yaml` is newer than the last install.

## Environment

The `ventanilla` commands and the tests read the process environment and load no `.env` file. Docker Compose reads `.env` in the repository root, for `VENTANILLA_DB_PORT`, `WATCH_DAILY_AT`, `WATCH_GITHUB_REPO` and `WATCH_GITHUB_TOKEN`. Copy [`.env.example`](.env.example) to `.env` to set values for Compose; export variables in the shell to set them for the commands.

Changing `VENTANILLA_DB_PORT` means changing `DATABASE_URL` too.

The four `SOURCE_*` variables are read by `pnpm ventanilla read-source` and `make smoke`. Every other `ventanilla` command that connects to the database parses them too, so an invalid value fails those commands as well. The same holds for a wrong `API_PORT`, which only `serve` uses.

| Variable | Default | Read by | Meaning |
|---|---|---|---|
| `DATABASE_URL` | `postgres://ventanilla:ventanilla@localhost:55432/ventanilla` | `ventanilla` commands | PostgreSQL server the commands use. |
| `VENTANILLA_DB_PORT` | `55432` | Docker Compose | Host port of the `db` service, on `127.0.0.1`. |
| `TEST_DATABASE_URL` | unset | `graph-port.pglite.test.ts`, CI | PostgreSQL server for the contract tests; unset, they are skipped. They create and drop `contract_<uuid>` schemas in it. |
| `SOURCE_CACHE_TTL_SECONDS` | `21600` | `read-source`, `make smoke` | Seconds a source response stays cached. |
| `SOURCE_TIMEOUT_MS` | `10000` | `read-source`, `make smoke` | Milliseconds before a source request times out. |
| `SOURCE_MIN_INTERVAL_MS` | `1000` | `read-source`, `make smoke` | Minimum milliseconds between two source requests. |
| `SOURCE_MAX_BYTES` | `16777216` | `read-source`, `make smoke` | Largest source response accepted, in bytes. |
| `ASK_SOURCE_TIMEOUT_MS` | `3000` | `read_source` tool | Milliseconds the tool waits for a source, waiting for its turn included. It is the tool's limit: the `read-source` command keeps `SOURCE_TIMEOUT_MS`. |
| `API_HOST` | `127.0.0.1` | `serve` | Address the API listens on. |
| `API_PORT` | `8080` | `serve` | Port the API listens on, from 1 to 65535. |
| `LLM_MONTHLY_LIMIT_EUR` | `0` | `loadLlmConfig` | Monthly limit of the model in euros, by GMT month; at `0` no paid call is made. See [model spend](docs/api/README.md#model-spend). |
| `LLM_PRICES` | empty | `loadLlmConfig` | Price of each model, or `free`; a model that is not listed is refused. See [model spend](docs/api/README.md#model-spend). |
| `WATCH_DAILY_AT` | `01:30` | `watch` commands, Docker Compose | Time of the daily run of `watch daily`, as `HH:MM` GMT. |
| `WATCH_REPORT_DIR` | unset | `watch` commands | Directory for the reports, outside the repository; unset, the summary goes to standard output only. |
| `WATCH_GITHUB_REPO` | unset | `watch` commands, Docker Compose | Repository, as `owner/name`, where a run with news opens an issue; read only with a token. |
| `WATCH_GITHUB_TOKEN` | unset | `watch` commands, Docker Compose | Token that opens the issues; unset, no issue is opened. See [notices as issues](docs/watch/README.md#notices-as-issues). |

## Licences

- `graph/` is under CC BY-SA 4.0: see [`graph/LICENSE`](graph/LICENSE).
- Everything else, documentation included, is under AGPL-3.0-or-later (version 3 or any later version): see [`LICENSE`](LICENSE).
