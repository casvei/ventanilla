# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.1] - 2026-12-29

### Changed
- `apps/api` skeleton: ports, configuration, architecture guard
- docs(releases): add zoom pages for E01 and E02
- 🔧 chore(test): raise Vitest time limits for slow disks
- Graph store: migrations, `GraphPort` on PostgreSQL and in memory
- Polite fetcher: robots, rate limit, timeout, size, redirects
- `ventanilla graph load`, development database and CI job on real PostgreSQL
- BOE adapter over the open data API
- HTML adapter: the declared zone of a page
- Ephemeral cache, fingerprints and `ventanilla read-source`
- `ventanilla db:audit` and the no-copies test
- `make smoke`, measurement report and source contract docs

### Contract changes
- contract changes: unavailable (missing api section)
## [0.2.0] - 2026-12-27

### Added
- feat(path): add the packages/path skeleton with its purity and browser guards
- feat(path): add subgraphFor, fingerprints and diffNotebook
- feat(path): pnpm path command line

### Changed
- Condition evaluation and step ordering
- Notebook state codec for the URL fragment
- `procedurePath` and the `Notebook`
- test(path): epic acceptance, benchmark and contract docs

### Contract changes
- contract changes: unavailable (missing api section)
## [0.1.0] - 2026-12-25

### Changed
- Monorepo skeleton, Makefile and base CI
- Field analysis I: four domains, ≥ 16 procedures
- Field analysis II: ≥ 3 more domains, ≥ 30 total, gaps and life-event list
- Vocabulary registry 1.0.0 as data, with parser
- Vocabulary docs: one page per type, changelog
- Formal schema, position-aware loader, structural validation
- graph validate CLI, wired into the harness
- Graph rules: cycles, situation variables, conditions
- Seed: shared identity procedures and self-employed registration
- Seed: buying a used car
- ✅ test: open/closed regression and epic acceptance tests
- Licences: AGPL-3.0-or-later for the code, CC BY-SA 4.0 for the graph
- Human review sign-off of the seed: checklists, reviewer and status
- docs(graph): correct the seed texts that did not match their official page

### Contract changes
- contract changes: unavailable (missing api section)
