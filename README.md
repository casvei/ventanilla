# ventanilla

Working name. Guidance on Spanish public-administration procedures: a versioned knowledge graph of procedures pointing to official sources, navigated by an open-weight LLM that cites every claim, plus a client-only step checklist ("libreta").

Tooling and layout are set by the monorepo skeleton below. Product stack decisions are left to the first epic.

## Layout

- `packages/graph-schema`: graph schema package (`@ventanilla/graph-schema`).
- Root: pnpm workspace (`pnpm-workspace.yaml`), ESLint flat config (`eslint.config.mjs`), `Makefile`.

## Setup

Requires Node 24. pnpm 12 is pinned by the `packageManager` field; enable Corepack to use it.

```sh
corepack enable
pnpm install
```

## Commands

- `make test` (alias `make tests`): run the Vitest suite.
- `make harness`: lint, typecheck and test.

`make` runs `pnpm install --frozen-lockfile` first when `pnpm-lock.yaml` is newer than the last install.
