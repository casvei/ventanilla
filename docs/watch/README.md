# Link watch

Two jobs compare the official sources with the graph: `watch links` reads every pointer and `fallback_url`, and `watch boe` crosses the BOE daily summaries with the linked laws. Neither changes the curated `status` of a node. They record observed statuses beside it, and the effective status a reader of the graph gets is the most severe of the two: `withdrawn`, `needs_review`, `link_degraded`, `unverifiable`, `ok`.

How sources are requested (`robots.txt`, pace, visiting hours, size limit) is in the [source contract](../sources/README.md).

## Outcomes and readings

`watch links` gives each link one outcome per run. A pointer is read down to the zone of its locator; a `fallback_url` is only requested.

A status changes after equal readings in a row:

| Outcome | What gives it | Equal readings | Observed status of the node |
|---|---|---|---|
| `ok` | The page answers and, for a pointer, has its zone | - | none |
| `gone` | The server answers 404 or 410 | 2 | `link_degraded` |
| `moved` | A permanent redirect (301 or 308) to another page | 2 | `link_degraded` |
| `redirected_to_home` | A redirect to the root of a host, or to a one-segment path from a deeper one | 2 | `link_degraded` |
| `blocked` | The server answers 401, 403 or 429, or `robots.txt` disallows the page | 2 | `unverifiable` |
| `unavailable` | Any other failure: another status, no answer in time, a network or TLS error, a page over `SOURCE_MAX_BYTES` | 3 | `link_degraded` |
| `zone_missing` | The page is read and the zone of the pointer is not in it | 3 | `link_degraded` |
| `not_checked` | The turn of the request fell outside the visiting hours of the host | never counted | none |

- A reading counts only 20 hours or more after the last one that counted for that link. An earlier one is ignored, whatever it says.
- A counted reading with another outcome starts the count again.
- Only pointers change the status of a node. A broken or blocked `fallback_url` is listed in the summary.
- Changed content: two equal counted readings of a new text, 20 hours or more apart, give `needs_review` with the cause `new_content_<YYYYMMDD>`. The first good reading of a node gives the text that later ones are compared with, as does a curator's `last_verified` that covers the current text.
- A count that is not yet enough is listed as a pending reading.

## `watch boe`

One run of `watch boe` is enough: there is no count of readings. For each pointer on `www.boe.es` with a law identifier it records `needs_review` when:

- the law is repealed or annulled (`law_repealed`, `law_annulled`), for every node of that law;
- a later reference of the law is in the summaries read and the block of a `boe:` pointer has a version of it. The cause is the identifier of that norm.

The daily run reads the summaries of the last 15 days in Madrid and skips what was published before the `last_verified` of the node. `--date` reads one day and `--summary` one saved file.

## Host outages

A host has an outage in a run when its checked pointers cover two pages or more and every one of them is `unavailable` or `zone_missing`. No reading of that host counts in that run, fallback links included.

Three outages in a row, each 20 hours or more after the last one, give `link_degraded` (`host_outage`) to every node with a pointer on the host, and so does each further one. A counted reading of a pointer of the host, in a run without an outage, starts the outage count again.

## Recovery and what clears a status

The watch itself lifts only what a failed link gave: two good readings in a row of the pointer, 20 hours or more apart, lift its `link_degraded` or `unverifiable`, a `host_outage` included.

Everything else needs a curator and a `graph load`:

- `needs_review` is cleared by a `last_verified` newer than the one the node had when it was observed, and not before the day in Madrid of the observation. The watch never lifts it.
- `link_degraded` and `unverifiable` are also cleared that way, or by a new `url` or `locator` of the node.
- A load that removes the node, or changes its `url` or `locator`, drops every observation of it.
- A curated status in the graph, `needs_review` or `unverifiable` included, is only changed by editing the graph.

## Propagation

Only `needs_review` propagates to other nodes, along the relations the vocabulary declares. In all of them the status of the target affects the source: `has_step`, `requires`, `applies_if`, `done_at`, `regulated_by` and `part_of`. The other relations propagate nothing. Confirming the origin clears its dependents; confirming a dependent clears it for that node only.

## Schedule

`watch daily` runs `watch links` and then `watch boe` each day at `WATCH_DAILY_AT` GMT (default `01:30`). It does not run on start and does not catch up on a missed day. A job that fails runs again the next day. Each job runs in one process at a time: a second one exits 1 and runs nothing.

## Reports

A run with changes or lifted statuses prints a summary: the changes with their pointers and affected procedures, what was lifted, pending readings, host outages, the manual checks, broken fallback links, nodes with no working link and content that varies on every reading. With `WATCH_REPORT_DIR`, a directory outside the clone, the same summary is also written as a Markdown and a JSON file. A change is told once; a notice that fails is sent by the next run.

Without news `watch links` prints its readings and the pending ones. `watch boe` also prints what it could not read. [Notices as issues](#notices-as-issues) adds a GitHub issue.

## `watch status`

`pnpm ventanilla watch status` reads the database only: it requests nothing, changes no status, count or notice, and answers while a job runs. It prints counts, codes and times:

- the last run of each job: start, end and `ok` or `failed`; `never`, or `not finished` for a run that is going or was cut off;
- the pointers and, apart, the fallback links by the outcome of their last counted reading, with `no counted reading` for those without one;
- the nodes by effective status;
- per job, the failed runs and the notices not sent of the last 7 days. A run failed when it did not exit 0;
- the manual checks: unverifiable nodes, blocked fallback links and the entries of [`manual-checks.yaml`](../sources/manual-checks.yaml).

Runs are recorded from the version that has `watch status` on: runs and errors from before it are unknown, not zero. A refused run is not recorded, and neither is one that could not reach the database. A run that was cut off is not counted as an error.

## Limits

- No JavaScript is run, and text outside the zone of a pointer is not compared.
- Content that differs on every reading never repeats, so it gives no `needs_review`; the summary reports it.
- A page over `SOURCE_MAX_BYTES` (default 16777216) is `unavailable`.
- A host with a single checked page has no outage: its pointers degrade by themselves.
- `watch boe` matches norms by identifier only. A daily run that has not run for more than 15 days misses what was published before them.
- `watch boe` fails only when a summary could not be read and none was read. A law or a block that could not be read is a printed line and exit code 0.
- A page that `robots.txt` disallows, and the entries of `manual-checks.yaml`, have to be checked by hand.

The [first real pass](first-pass.md) shows how the official sites of the seed answered.

## Manual verification

Runs `pnpm ventanilla watch links` against the simulated server, so no official site is touched. Requires Node 24, Corepack and Docker with Compose.

### Set up

From a clean clone:

```sh
git clone https://github.com/casvei/ventanilla.git
cd ventanilla
corepack enable
pnpm install
docker compose up -d --wait db
docker compose exec db createdb -U ventanilla ventanilla_watch
export DATABASE_URL=postgres://ventanilla:ventanilla@localhost:55432/ventanilla_watch
unset WATCH_REPORT_DIR
pnpm ventanilla graph load
```

`ventanilla_watch` is a database of its own, apart from the development one. If you set `VENTANILLA_DB_PORT`, use that port in `DATABASE_URL`.

Run the server in a second terminal, from the clone. To change the scenarios, stop it with Ctrl+C and start it again on the same port.

The runs below are two days apart: a reading counts only 20 hours or more after the last one that counted, and a saved `robots.txt` expires after 24 hours.

### First good run

Server:

```sh
node apps/api/test/simulated-server.ts --port 8080
```

Command:

```sh
pnpm ventanilla watch links --against http://127.0.0.1:8080 --as-of 2027-01-10T12:00:00Z
```

Expected: exit code 0 and one line, `Readings: ok <N>`. `<N>` is the number of distinct pointers and fallback links of the graph.

### 404, redirect to home, changed content, Disallow and no change

Restart the server:

```sh
node apps/api/test/simulated-server.ts --port 8080 \
  --scenario vat-quarterly-return=404 \
  --scenario income-tax-instalment=home \
  --scenario obtain-digital-certificate=changed \
  --scenario modelo-036=disallow
```

First broken run:

```sh
pnpm ventanilla watch links --against http://127.0.0.1:8080 --as-of 2027-01-12T12:00:00Z
```

Expected:

- No summary: no line starts with `Watch run`.
- `Readings:` has `ok <N-3>`, `gone 1`, `redirected_to_home 1` and `blocked 1`, in any order.
- `Pending readings:` has four lines, ending in `-> gone`, `-> redirected_to_home`, `-> new_content` and `-> blocked`.

Second broken run:

```sh
pnpm ventanilla watch links --against http://127.0.0.1:8080 --as-of 2027-01-14T12:00:00Z
```

Expected: the same `Readings:`, no pending readings, and a summary with `Changes: 4. Lifted: 0.` and these changes:

| Node | Status line |
| --- | --- |
| `vat-quarterly-return` | `ok -> link_degraded (gone)` |
| `income-tax-instalment` | `ok -> link_degraded (redirected_to_home)` |
| `obtain-digital-certificate` | `ok -> needs_review (new_content_20270114)` |
| `modelo-036` | `ok -> unverifiable (blocked)` |

`modelo-036` is also under `Manual check, unverifiable`. No other node is a change.

Database:

```sh
docker compose exec db psql -U ventanilla -d ventanilla_watch \
  -c 'select node, status, cause from observations order by node' \
  -c "select d.node from derived_statuses d join observations o on o.id = d.observation where o.status = 'needs_review' and not d.settled order by 1"
```

Expected:

- The first query gives the four nodes of the table, with those statuses and causes.
- The second gives the dependents of the changed node, which take `needs_review` through the graph: `digital-certificate`, `self-employed-registration` and `used-car-transfer` (the last two are already `needs_review` in the graph).
- The dependents of the other three nodes keep their status.

### 503, no answer and outage

These need three broken runs. Restart the server with the earlier scenarios and three more:

```sh
node apps/api/test/simulated-server.ts --port 8080 \
  --scenario vat-quarterly-return=404 \
  --scenario income-tax-instalment=home \
  --scenario obtain-digital-certificate=changed \
  --scenario modelo-036=disallow \
  --scenario rdleg-1-1993-art-8=503 \
  --scenario rd-84-1996-art-46=no-answer \
  --scenario rd-2822-1998-art-32=outage
```

```sh
pnpm ventanilla watch links --against http://127.0.0.1:8080 --as-of 2027-01-16T12:00:00Z
pnpm ventanilla watch links --against http://127.0.0.1:8080 --as-of 2027-01-18T12:00:00Z
pnpm ventanilla watch links --against http://127.0.0.1:8080 --as-of 2027-01-20T12:00:00Z
```

Expected:

- Every run: `Readings:` has `ok <N-6>`, `gone 1`, `redirected_to_home 1`, `blocked 1`, `unavailable 2` and `zone_missing 1`. The run waits about ten seconds for the page that does not answer.
- First and second run: no summary, and three pending readings, two ending in `-> unavailable` and one in `-> zone_missing`.
- Third run: a summary with `Changes: 3. Lifted: 0.`: `rdleg-1-1993-art-8` and `rd-84-1996-art-46` are `ok -> link_degraded (unavailable)`, and `rd-2822-1998-art-32` is `ok -> link_degraded (zone_missing)`.
- The first query above now gives seven nodes. The dependents of the three new ones keep their status.

### Clean up

Stop the server, then drop the database:

```sh
docker compose exec db dropdb -U ventanilla ventanilla_watch
unset DATABASE_URL
```

## Notices as issues

With `WATCH_GITHUB_TOKEN` set, a run of `watch links` or `watch boe` with changes or lifted statuses opens one issue in the repository of `WATCH_GITHUB_REPO`, given as `owner/name`. The reports and standard output are written first. Without a token no issue is opened.

### Token

Use a fine-grained personal access token with access to this repository only (the one in `WATCH_GITHUB_REPO`) and the permission Issues set to read and write. Set it in the environment, or in `.env` for Compose. It must never go into the repository.

The issues of a public repository are public.

### E-mail

GitHub does not notify you of your own activity. If the token is your own, turn on the option to include your own updates in the e-mail notification settings of GitHub, and watch the repository.

### Accepted limits

- If the token expires, no issue is opened and the file report repeats the notice every day until the token is renewed.
- A retry on another day can open a second issue for the same notice.
- The notice issues are not added to the project board.

### Trial runs

Runs with `--against` or `--summary` open no issue, but they still mark their changes as told. Run them on a separate database.
