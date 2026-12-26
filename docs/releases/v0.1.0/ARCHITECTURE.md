# Architecture of this release

## What changed

The release adds a versioned knowledge graph of Spanish administrative procedures and the tooling that checks it.

- **Workspace and CI:** a pnpm monorepo with a Makefile, ESLint, type checking and Vitest. CI in `.github/workflows/ci.yml` runs the harness: lint, type check, validation of the seed graph and tests.
- **Field analysis:** `docs/field-analysis.md` tries the initial vocabulary against real procedures and names the gaps.
- **Vocabulary and format:** the registry, version 1.0.0, is in `graph/vocabulary.yaml`. Its documentation starts at `docs/graph/README.md`, and the file format is in `docs/graph/format.md`.
- **Validator:** the new package loads YAML with source positions, checks structure and graph rules, and has a command line.
- **Seed graph:** two life events, becoming self-employed and buying a used car, with 7 procedures and 13 steps. They share the electronic identification procedures.
- **Review:** a checklist per life event. At head, 83 nodes are ok and 2 still need review.
- **Licences:** AGPL-3.0-or-later for the code and documentation (`LICENSE`), CC BY-SA 4.0 for the graph (`graph/LICENSE`).

## Why

The project aims to guide people through public procedures with claims that point to official sources. That needs a graph whose shape is checked by a machine and whose content is checked by a person. This release builds that base. It does not include the language model navigation or the client checklist that the README describes.

## How the pieces fit

1. `parseVocabulary` in `packages/graph-schema/src/vocabulary.ts` turns the vocabulary file into a `Registry`.
2. `readSource` in `packages/graph-schema/src/source.ts` reads each graph file and keeps the line and path of every value. Malformed input becomes errors, not exceptions.
3. `validate` in `packages/graph-schema/src/validate.ts` combines the two. It uses `checkVariables` and `checkCondition` for situation variables and conditions, and `findCycles` for cycles. It returns a `GraphModel` or a sorted list of `GraphError` items.
4. There are two ways in. `loadGraph` in `packages/graph-schema/src/load.ts` reads a directory that must contain its own vocabulary. The command line in `packages/graph-schema/bin/graph.ts` also accepts single files and falls back to the seed vocabulary.
5. `buildSchema` in `packages/graph-schema/src/schema.ts` derives a JSON Schema from the registry. The published copy is `docs/graph/schema-1.0.0.json`, and a test keeps it in step. The validator does not run this schema; the two share the format patterns, and graph rules such as cycles and dangling references exist only in the validator.

## Rules worth knowing

- Unknown node types, relation types and fields are rejected.
- Procedure and OfficialPage nodes need a fallback URL that differs from the main URL.
- A node with status ok needs a reviewer and a verification date.
- Cycles are forbidden only over the precedes and requires relations.
- Edges that share a one-of group mean that one of their targets is enough. A group with a single target is rejected.

## How drift is caught

Tests compare the documentation pages with the vocabulary (`packages/graph-schema/test/docs.test.ts`), the review checklists with the graph (`packages/graph-schema/test/review.test.ts`), and the licence texts and manifests with each other (`packages/graph-schema/test/licenses.test.ts`). The review tests check that rows, statuses, URLs and dates match. They cannot check that a claim is true; that is the reviewer's work.

<!-- generated:codemap:start -->

<!-- generated:codemap:end -->
<!-- generated:layers:start -->

<!-- generated:layers:end -->