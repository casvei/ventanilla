# Source contract changelog

Changes of the source contract: the pointer, the result, the errors, the cache and the reading rules. Contract: [README](README.md).

## 1.0.1, 2026-12-31

- Limit: `SOURCE_MAX_BYTES` defaults to 16 MiB (16777216 bytes), up from 5 MiB, so the largest official page measured (9,991,168 bytes) is read whole.

## 1.0.0, 2026-12-29

First version of the contract.

- Pointer: `url` and `locator`, with the locators `boe:`, `css:`, `heading:` and `page`.
- Result: `ok`, `trust`, `text`, `url`, `fetched_at`, `from_cache` and `content_hash`; failures with `code`, `url` and `detail`.
- Error codes: `unavailable`, `timeout`, `blocked_by_robots`, `zone_not_found` and `too_large`.
- Cache: successful reads only, one entry per pointer, six hours by default.
- Fetching: robots.txt (Crawl-delay, Request-rate, Visit-time), a User-Agent, up to five redirects, a 2 MiB limit for robots.txt and 5 MiB by default for pages.
