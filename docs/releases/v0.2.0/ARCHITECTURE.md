# Procedure path

## What changed

This release adds the package in `packages/path`. Given the procedure graph, one procedure and a person's answers, it returns a notebook: open questions, prerequisites, ordered steps with their official pages, and obligations. It also adds:

- A state text that stores answers and ticked steps, meant for the URL fragment.
- A diff that says which steps changed since a state or an earlier notebook.
- A command line (pnpm path) and a benchmark (pnpm path:bench).
- The contract in `docs/path/README.md`.

## Why

The graph says what exists and how it connects. A person needs what applies to their case, in order. A stored link also has to reveal later that a step's wording or reliability has changed.

The root `README.md` layout line for the package still says it holds only error and graph types. That is out of date at this commit.

## How the pieces fit

- **Library and callers.** The library in `packages/path/src/index.ts` reads no files, network or clock, and imports only types from the graph schema package. The command line and the benchmark load the graph and pass it in as a `PathGraph`. Tests guard this purity and browser use.
- **Evaluation.** `applicability` in `packages/path/src/conditions.ts` returns yes, no or unknown. Unknown carries the variables still needed, which become the pending questions.
- **Assembly.** `procedurePath` uses `indexGraph` to read nodes, `prerequisites` for the required procedures and `orderSteps` for a deterministic order.
- **Change detection.** `subgraphFor` selects what one procedure's notebook can read, and the notebook fingerprint is a hash of it. Per step, one hash covers what the step says and another covers statuses that are not ok. `hash` is not cryptographic and must not be used for integrity or access control.
- **Persistence.** `notebookState`, `encodeState` and `decodeState` handle state format 1. `diffNotebook` reports steps as added, removed, withdrawn, modified or status changed.
- **Errors.** The library throws `PathError` for an unknown procedure, a cycle, a malformed state or an unsupported state version.

## Limits to keep in mind

- A state holds personal answers. Keep it after the # of a URL, never in a query string or a log.
- Statuses such as needs review do not change what applies. Only withdrawn nodes are left out.
- A new target type for a requirement is ignored until `TARGETS` is updated.

<!-- generated:codemap:start -->

<!-- generated:codemap:end -->
<!-- generated:layers:start -->

<!-- generated:layers:end -->