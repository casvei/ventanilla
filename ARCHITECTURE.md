# apps/api: the watch over the official sources

## What changed

Before this release the command line could load the graph, read one source and audit the database. It now also checks whether the sources the graph points at still answer and still say the same.

- **check-pointers** reads the pointers that a graph change adds or edits, without a database. A CI job (`.github/workflows/graph-pointers.yml`) runs it on pull requests that touch the graph.
- **watch links** reads every pointer and fallback link of the loaded graph.
- **watch boe** crosses the BOE daily summaries with the linked laws.
- **watch daily** runs both once a day; `deploy/compose.dev.yaml` adds a service for it, built from `deploy/watch.Dockerfile`.
- **watch status** prints the last runs, link outcomes, nodes by effective status, recent errors and manual checks.
- A run with news writes a summary and, with a GitHub token set, opens an issue.
- The default page size limit goes from 5 MiB to 16 MiB, because an official page of the seed graph was refused.

## Why

The graph points at official content and does not copy it, so a page that disappears, moves or changes makes a node wrong without anyone editing it. The watch finds this and marks the node. The curator still decides what the graph says.

## How the pieces fit

### Observed and effective status

- The curated status comes from the graph files. The watch only records observations: needs_review, link_degraded or unverifiable.
- `effectiveStatus` takes the most severe of the curated and observed statuses.
- `dependentsOf` carries needs_review to dependent nodes. The other two statuses stay on their node.
- `GraphPort` now returns nodes with their effective status and can explain its causes. Loading a graph also takes the propagation direction of each relation type.
- A load drops the observations that a newer verification date clears, and all observations of a node that is removed or gets another url or locator.

### The two jobs

- `createWatchLinks` reads through `LinkCheckerPort`, implemented by `createLinkChecker`. It changes a status only after repeated readings, treats a whole host being down as an outage, and lifts link failures after two good readings.
- `createWatchBoe` reads the BOE through `createBoeChanges`. One run is enough: a repealed or annulled law, or a new version of a linked block, gives needs_review.
- Neither job lifts needs_review. A curator does, with a newer verification date and a graph load.

### Telling the news

- `createWatchSummary` compares observations with the notices already told, so a change is told once.
- `createNotifier` writes to standard output and, if a report directory is set, to files. `createGithubIssueNotifier` runs after it, so the reports exist even when GitHub fails.
- A notice that fails is sent by the next run.
- Trial runs against a local server or a saved summary open no issue.

### Running and storage

- `apps/api/src/cli.ts` wires the adapters. Each watch job holds a database lock (`withJobLock`), so it runs in one process at a time.
- `watchDaily` waits for the configured GMT time. It does not run on start and does not catch up on a missed day.
- New migrations: `apps/api/migrations/0003_observations.sql` (observations), `apps/api/migrations/0004_watch_links.sql` (memory of the link watch), `apps/api/migrations/0005_notice_keys.sql` (told notices) and `apps/api/migrations/0006_watch_runs.sql` (runs).

The full rules are in `docs/watch/README.md`, and `docs/watch/first-pass.md` records how the official sites answered the first real pass.

## Limits to know

- No JavaScript is run, and text outside the zone of a pointer is not compared.
- Content that differs on every reading never gives needs_review; the summary reports it instead.
- The link watch compares only its own readings, not the fingerprints stored by read-source.
- watch boe matches norms by identifier only, and the daily run looks back 15 days.

<!-- generated:codemap:start -->

<!-- generated:codemap:end -->
<!-- generated:layers:start -->

<!-- generated:layers:end -->