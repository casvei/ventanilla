# ventanilla

Working name. Guidance on Spanish public-administration procedures: a versioned knowledge graph of procedures pointing to official sources, navigated by an open-weight LLM that cites every claim, plus a client-only step checklist ("libreta").

## Layout

- `packages/graph-schema`: graph schema package (`@ventanilla/graph-schema`).
- `packages/path`: deterministic path through the graph; error and graph types only so far (`@ventanilla/path`).
- Root: pnpm workspace (`pnpm-workspace.yaml`), ESLint flat config (`eslint.config.mjs`), `Makefile`.
- [`docs/field-analysis.md`](docs/field-analysis.md): field analysis of real procedures against the initial vocabulary.
- [`docs/graph/`](docs/graph/): graph vocabulary, format, and schema.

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

`make` runs `pnpm install --frozen-lockfile` first when `pnpm-lock.yaml` is newer than the last install.

## Licences

- `graph/` is under CC BY-SA 4.0: see [`graph/LICENSE`](graph/LICENSE).
- Everything else, documentation included, is under AGPL-3.0-or-later (version 3 or any later version): see [`LICENSE`](LICENSE).
