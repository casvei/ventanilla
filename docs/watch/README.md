# Link watch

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
