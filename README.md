# ventanilla

Working name. Guidance on Spanish public-administration procedures: a versioned knowledge graph of procedures pointing to official sources, navigated by an open-weight LLM that cites every claim, plus a client-only step checklist ("libreta").

## Layout

- `packages/graph-schema`: graph schema package (`@ventanilla/graph-schema`).
- `packages/path`: deterministic path through the graph: the notebook of a procedure, its state and its diff (`@ventanilla/path`).
- `apps/api`: API package (`@ventanilla/api`): ports and configuration, no behaviour yet.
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

## Commands

- `make test` (alias `make tests`): run the Vitest suite.
- `make harness`: lint, typecheck, validate `graph/`, and test.
- `pnpm graph validate [--json] <dir|file>...`: validate graphs and print one `OK` line per valid graph, or one line per error (`<file>:<line> <path>: <message>`). A directory is read as one graph, using its own `vocabulary.yaml` if it has one and `graph/vocabulary.yaml` otherwise; a file uses `graph/vocabulary.yaml`. `--json` prints all errors as one JSON array. Exits 1 on any error or missing path.

- `pnpm path <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--json]`: print the notebook of a procedure: its pending questions, prerequisites, steps and obligations. Text by default; `--json` prints the notebook. `--answers` is repeatable; a boolean takes `true` or `false`, an enum one of its values. `--graph` defaults to the repo's `graph/`.
- `pnpm path diff <old-graph> <new-graph> <procedure> [--answers <variable>=<value>]... [--json]`: print the steps of a procedure that changed between two graph directories. `--json` prints the diff (`{"steps": []}` when there are none).
- `pnpm path encode <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--checked <step>]...`: print the state of a notebook as one line of text: the answers and the steps ticked with `--checked`, repeatable.
- `pnpm path decode <state>`: print the state from `encode` as JSON. Takes no options.

Any mistake prints one message on stderr and exits 1.

- `pnpm path:bench`: time `procedurePath` on the seed graph and on the synthetic graph of `packages/path/test/synthetic.ts`. Prints one line per graph with its nodes, runs and median ms; exits 1 when a median is 300 ms or more. Not part of `make test` or `make harness`.

`make` runs `pnpm install --frozen-lockfile` first when `pnpm-lock.yaml` is newer than the last install.

## Licences

- `graph/` is under CC BY-SA 4.0: see [`graph/LICENSE`](graph/LICENSE).
- Everything else, documentation included, is under AGPL-3.0-or-later (version 3 or any later version): see [`LICENSE`](LICENSE).
