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

## Commands

- `make test` (alias `make tests`): run the Vitest suite.
- `make harness`: lint, typecheck, validate `graph/`, and test.
- `pnpm ventanilla graph load [--graph <dir>]`: run the migrations, then load a graph directory into the database at `DATABASE_URL`. `--graph` defaults to the repo's `graph/`. Prints the graph version and the counts of nodes, edges and variables. Exits 1 on an invalid graph or when the server cannot be reached.
- `pnpm graph validate [--json] <dir|file>...`: validate graphs and print one `OK` line per valid graph, or one line per error (`<file>:<line> <path>: <message>`). A directory is read as one graph, using its own `vocabulary.yaml` if it has one and `graph/vocabulary.yaml` otherwise; a file uses `graph/vocabulary.yaml`. `--json` prints all errors as one JSON array. Exits 1 on any error or missing path.

- `pnpm path <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--json]`: print the notebook of a procedure: its pending questions, prerequisites, steps and obligations. Text by default; `--json` prints the notebook. `--answers` is repeatable; a boolean takes `true` or `false`, an enum one of its values. `--graph` defaults to the repo's `graph/`.
- `pnpm path diff <old-graph> <new-graph> <procedure> [--answers <variable>=<value>]... [--json]`: print the steps of a procedure that changed between two graph directories. `--json` prints the diff (`{"steps": []}` when there are none).
- `pnpm path encode <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--checked <step>]...`: print the state of a notebook as one line of text: the answers and the steps ticked with `--checked`, repeatable.
- `pnpm path decode <state>`: print the state from `encode` as JSON. Takes no options.

Any mistake prints one message on stderr and exits 1.

- `pnpm path:bench`: time `procedurePath` on the seed graph and on the synthetic graph of `packages/path/test/synthetic.ts`. Prints one line per graph with its nodes, runs and median ms; exits 1 when a median is 300 ms or more. Not part of `make test` or `make harness`.

`make` runs `pnpm install --frozen-lockfile` first when `pnpm-lock.yaml` is newer than the last install.

## Environment

The `ventanilla` commands and the tests read the process environment and load no `.env` file. Docker Compose reads `.env` in the repository root, for `VENTANILLA_DB_PORT`. Copy [`.env.example`](.env.example) to `.env` to set values for Compose; export variables in the shell to set them for the commands.

Changing `VENTANILLA_DB_PORT` means changing `DATABASE_URL` too.

The four `SOURCE_*` variables are read by the configuration only; no command uses them yet.

| Variable | Default | Read by | Meaning |
|---|---|---|---|
| `DATABASE_URL` | `postgres://ventanilla:ventanilla@localhost:55432/ventanilla` | `ventanilla` commands | PostgreSQL server the commands use. |
| `VENTANILLA_DB_PORT` | `55432` | Docker Compose | Host port of the `db` service, on `127.0.0.1`. |
| `TEST_DATABASE_URL` | unset | `graph-port.pglite.test.ts`, CI | PostgreSQL server for the contract tests; unset, they are skipped. They create and drop `contract_<uuid>` schemas in it. |
| `SOURCE_CACHE_TTL_SECONDS` | `21600` | configuration | Seconds a source response stays cached. |
| `SOURCE_TIMEOUT_MS` | `10000` | configuration | Milliseconds before a source request times out. |
| `SOURCE_MIN_INTERVAL_MS` | `1000` | configuration | Minimum milliseconds between two source requests. |
| `SOURCE_MAX_BYTES` | `5242880` | configuration | Largest source response accepted, in bytes. |

## Licences

- `graph/` is under CC BY-SA 4.0: see [`graph/LICENSE`](graph/LICENSE).
- Everything else, documentation included, is under AGPL-3.0-or-later (version 3 or any later version): see [`LICENSE`](LICENSE).
