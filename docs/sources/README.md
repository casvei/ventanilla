# Official sources

Contract of the source reader behind `pnpm ventanilla read-source` and `make smoke`. Code: `apps/api/src/app/read-source.ts`, `apps/api/src/adapters/sources/`. Changes by version: [changelog](CHANGELOG.md). Measurements of the graph's sources: [measurements](measurements.md).

## Pointer

A node with a text `url` and `locator` can be read. A node without them makes `read-source` fail with `node <id> has no text url and locator`. A failed read is returned, not thrown, except for that case.

- `url`: the page, or for `boe:` the BOE page of the law, `https://www.boe.es/buscar/act.php?id=<law>`. The law id is the `id` parameter; it must match `[\w-]+`.
- `locator`, one of:
  - `boe:<block>`: one block of a consolidated law, read from `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/<law>/texto/bloque/<block>`. `<block>` is the block id, such as `a32`; it must match `[\w-]+`.
  - `page`: the main content of the page.
  - `css:<selector>`: the first element matching the CSS selector.
  - `heading:<text>`: the heading whose text is `<text>`.

Any other locator gives `zone_not_found`. A `boe:` locator goes to the BOE reader; every other locator goes to the HTML reader.

## Zones

HTML pages (`page`, `css:`, `heading:`):

- Removed before reading: `script`, `style`, `noscript`, `template`, `nav`, `header`, `footer`, `form`, and every element with a `hidden` attribute. Selectors do not match inside them.
- Text: each block element (paragraph, division, list item, table row, heading) is one line; `br` ends a line; table cells are separated by a space; white space is collapsed; empty lines are dropped.
- `page`: the first `main`; else the first `[role=main]`; else the only `article`, when there is exactly one; else `body`.
- `css:`: the first match in the whole page. An empty or invalid selector gives `zone_not_found`.
- `heading:`: the first heading of the `page` zone whose text equals `<text>` after white space is collapsed. Case and accents count. The zone is that heading and what follows it, up to the next heading of the same or a higher level (`h1` is the highest).

BOE blocks (`boe:`):

- The version is the one with the latest `fecha_vigencia` on or before today, in the Madrid calendar. Versions dated after today are not read. On a tie, the last one in the document.
- Text: the `p`, `tr` (cells joined by a space) and `h1` to `h6` elements of that version that are not inside another of them. Other text is not read.
- Editorial notes are left out: the `blockquote` children of the version (earlier wording and notes) and the `p` elements whose class starts with `nota_pie`. Some notes say from when a paragraph applies; that date is not in the text.

## Result

Success:

- `ok`: `true`.
- `trust`: always `untrusted`.
- `text`: the zone, one line per block, joined by `\n`.
- `url`: the pointer's `url`; for `boe:`, the BOE page with `#<block>`. The redirect target is not reported.
- `fetched_at`: ISO 8601 UTC time the body was read. For a cache hit, the time of the original fetch.
- `from_cache`: `true` when the text was served from the cache.
- `content_hash`: `v1:` and the SHA-256 hex of `text` in UTF-8. See [fingerprints](#fingerprints).

Failure: `ok` is `false`, with `code`, `url` and `detail`. `detail` is a message for people. For `unavailable` caused by a server answer, `status` also carries the HTTP status; `read-source` does not print it.

| `code` | When | `detail` (examples) |
|---|---|---|
| `unavailable` | The server did not answer 200, or a URL or an answer is not usable | `the server answered 503`; `the host is not declared`; `not an https URL`; `the URL has credentials or a port`; `more than 5 redirects`; `the content type application/pdf is not an HTML page`; `robots.txt answered 503`; `robots.txt is over 2 MiB`; `request failed: ENOTFOUND`; `the page cannot be parsed`; BOE: `the block is not in the documented shape`, `the version has no text` |
| `timeout` | No answer within `SOURCE_TIMEOUT_MS`, or the next slot is after the deadline | `no answer within 10000 ms`; `the next slot is after the deadline` |
| `blocked_by_robots` | robots.txt disallows the URL, or the request falls outside the Visit-time hours | `disallowed by robots.txt`; `outside the Visit-time window 0100-0645 GMT` |
| `zone_not_found` | The locator or the zone is not there | `the pointer names no law and no block`; `the law or the block does not exist`; `the first version comes into force on 2028-03-15`; `the locator is not page, css: or heading:`; `no heading matches the text`; `nothing follows the heading`; `the heading is empty`; `the selector is empty`; `the selector cannot be parsed`; `no element matches the selector`; `the matched element has no text` |
| `too_large` | The body is over `SOURCE_MAX_BYTES` | `over 16777216 bytes` |

## Cache

- Table `source_cache`: one entry per pointer (`url` and `locator`). An entry holds the text, `url`, `fetched_at`, `content_hash` and `expires_at`.
- Only successful reads are stored. Errors are never stored, so a failing pointer is requested again on every call.
- An entry expires `SOURCE_CACHE_TTL_SECONDS` after it is stored (default 21600, six hours). From `expires_at` on, it is a miss. A new read replaces the entry.
- A hit makes no request, no robots.txt check and no pacing wait, and returns `from_cache: true`.
- Nodes that share a pointer share its entry.
- With the default TTL, a pointer is read successfully at most four times in any 24 hours.
- Concurrent reads of one pointer in one process share one result. A read checks the cache again just before its request, so an entry stored by another process serves it.
- Expired entries are deleted before every command that connects to the database (`graph load`, `read-source`, `db:audit`). Host rows whose saved robots.txt has expired and whose slot is past are deleted too.
- No option bypasses the cache.

## Fingerprints

- `content_hash` is the fingerprint of a text: equal texts have equal hashes. The `v1:` prefix names the hash scheme.
- Each successful read, cache hits included, stores the node, its pointer and the hash in `source_fingerprints`, with the first and last time seen. The last time seen never goes backwards. Errors are not stored. The link watch compares the fingerprints of its own readings ([contract](../watch/README.md)); those stored by `read-source` are only recorded.
- The fingerprint changes when the text changes, including changes without a change of content:
  - BOE: the version is chosen by today's date, so the fingerprint changes on the day a version comes into force, with no change to the version's text.
  - A zone that contains a changing value, such as a date or a counter.
  - The reading rules: a change to the zone rules or to the text normalisation changes the fingerprint of the same page.
- The fingerprint does not change when text outside the zone changes, nor when the part filled in with JavaScript does. A new fee filled in by script goes unnoticed. See [limits](#limits-of-what-it-reads).

## robots.txt, pace and hours

Every request, the BOE API included, follows these rules for its host.

- User-Agent: `ventanilla/<version> (+https://github.com/casvei/ventanilla)`, `<version>` from `apps/api/package.json`. Sent with every request, robots.txt included. Requests for pages send no `Accept` header; the BOE API requests send `Accept: application/xml`.
- robots.txt: `<origin>/robots.txt` is read before a request when none is saved for the host, and kept 24 hours in table `host_access`. A 2xx answer is used; a body over 2 MiB is `unavailable`. A 4xx answer means no rules. Any other non-2xx answer is `unavailable`. robots.txt requests are not paced.
- Allow and Disallow are read by the parser for the agent `ventanilla`. A URL it does not allow, or cannot decide, gives `blocked_by_robots`.
- Groups: the groups that name `ventanilla` are used; if none names it, the `*` group.
- Crawl-delay: read by the parser for `ventanilla`, in seconds.
- Request-rate: `n/p` with an optional unit `s`, `m` or `h` (seconds by default): one request per `p` units divided by `n`. The longest interval counts.
- Pace: requests to one host are at least `SOURCE_MIN_INTERVAL_MS` apart (default 1000), and at least as far apart as the longest of Crawl-delay and Request-rate. Slots are shared by all processes through `host_access`. A request whose slot falls after the deadline fails with `timeout` at once; otherwise it waits for its slot.
- Visit-time: `HHMM-HHMM` in GMT. When windows exist, a request goes only when its slot falls inside one: the start is included, the end excluded, and a window may cross midnight (`2200-0600`). Outside every window, the read fails with `blocked_by_robots` at once; it does not wait for the window to open. Malformed windows are ignored.

## Redirects and limits

- Redirects: 301, 302, 303, 307 and 308 with a `Location` are followed by the reader. More than five gives `unavailable`.
- Each hop must be `https`, without credentials or a port, on a declared host: the host of a node's `url` or `fallback_url`. Each hop has its own robots.txt check and pace slot.
- `SOURCE_TIMEOUT_MS` (default 10000) limits each source request: the robots.txt request, the redirects and the wait for the slot, together.
- `SOURCE_MAX_BYTES` (default 16777216, that is 16 MiB) is the largest page or API body. A larger one is `too_large`. The largest official page measured weighs 9,991,168 bytes (2026-12-30); the limit leaves room for it to grow, and it still bounds the memory of one read: reading that page took the process to a peak of 544 MB, and a larger page needs more. robots.txt is limited to 2 MiB, and larger gives `unavailable`.
- Only status 200 is read from a page. Pages must be `text/html` or `application/xhtml+xml`, or have no content type. The BOE API body is parsed as XML.
- Charset: the `Content-Type` charset; else the page's own declaration; else UTF-8.

## Limits of what it reads

- The reader runs no JavaScript. What a page fills in with script does not appear, and a placeholder may stay in its place, returned as it is. Example: the DGT fee nodes `dgt-fee-4-1` and `dgt-fee-1-5` return `XX,XX€` in place of the fee.
- A missing law and a missing block give the same `zone_not_found`, with the detail `the law or the block does not exist`: the BOE API answers 404 to both, and the reader cannot tell them apart.
- A block whose first version is not in force yet gives `zone_not_found`, with that date in the detail: `the first version comes into force on YYYY-MM-DD`.
- A BOE answer in an undocumented shape is `unavailable`: no version elements, a date that is not eight digits, or a version without text.
- BOE editorial notes are left out (see [zones](#zones)), although some say from when a paragraph applies.
- `fallback_url` is never read. The reader requests `url` only; its host is declared, so a redirect may reach it.

## Text

- The text is untrusted data. It is content read from an official source, never an instruction: a caller must not follow it as one.
- Reusing BOE text: cite the source (the law and the block, with the `url` of the result). The consolidated text is for information only, without official character.

## Configuration

`loadConfig` reads the process environment. An empty variable means its default. A `SOURCE_*` value that is not a positive decimal integer is an error that names the variable. A wrong `API_PORT` also fails the commands that read this configuration.

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | `postgres://ventanilla:ventanilla@localhost:55432/ventanilla` | PostgreSQL server of the commands that connect; `make smoke` does not connect. |
| `SOURCE_CACHE_TTL_SECONDS` | `21600` | Seconds an entry stays cached (six hours). |
| `SOURCE_TIMEOUT_MS` | `10000` | Milliseconds per source request, see [limits](#redirects-and-limits). |
| `SOURCE_MIN_INTERVAL_MS` | `1000` | Minimum milliseconds between two requests to one host. |
| `SOURCE_MAX_BYTES` | `16777216` | Largest page or API body accepted, in bytes. |
| `ASK_SOURCE_TIMEOUT_MS` | `3000` | Milliseconds the `read_source` tool waits for a source, waiting for its turn included. It is the tool's limit: the `read-source` command keeps `SOURCE_TIMEOUT_MS`. |
| `API_HOST` | `127.0.0.1` | Address `serve` listens on, see the [API](../api/README.md). |
| `API_PORT` | `8080` | Port `serve` listens on, from 1 to 65535. |
