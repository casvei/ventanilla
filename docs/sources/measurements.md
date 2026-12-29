# Source measurements

Measured 2026-12-29 on a development machine: five runs of `make smoke` and one run of `bench:cache`.

Method: each run reads the 13 `boe:` pointers, then the first non-`boe:` pointer of each of the 7 hosts, one after another. Cold latency is the time from each page request to the end of its body; the smoke run uses no source cache. Samples: one per run, 5 in all. Size: characters of the returned text. Median and maximum are over the samples.

## Structured sources: BOE consolidated legislation

Structured: read through the BOE consolidated-legislation API. Each `boe:` pointer has its own row.

| Law | Locator | Date | Samples | Median (ms) | Max (ms) | Size (chars) |
|---|---|---|---|---|---|---|
| BOE-A-1999-1826 | boe:anxiv | 2026-12-29 | 5 | 106 | 124 | 12688 |
| BOE-A-2007-15984 | boe:a9 | 2026-12-29 | 5 | 13 | 73 | 7341 |
| BOE-A-1999-1826 | boe:a32 | 2026-12-29 | 5 | 80 | 96 | 8741 |
| BOE-A-1995-15071 | boe:a102 | 2026-12-29 | 5 | 34 | 73 | 1871 |
| BOE-A-1996-4447 | boe:a32 | 2026-12-29 | 5 | 43 | 70 | 4318 |
| BOE-A-1996-4447 | boe:a46 | 2026-12-29 | 5 | 48 | 66 | 7631 |
| BOE-A-2015-11724 | boe:a305 | 2026-12-29 | 5 | 121 | 140 | 4752 |
| BOE-A-2015-11724 | boe:a307 | 2026-12-29 | 5 | 112 | 118 | 415 |
| BOE-A-1993-25359 | boe:a11 | 2026-12-29 | 5 | 59 | 88 | 1759 |
| BOE-A-1993-25359 | boe:a7 | 2026-12-29 | 5 | 66 | 91 | 4388 |
| BOE-A-1993-25359 | boe:a8 | 2026-12-29 | 5 | 59 | 73 | 1008 |
| BOE-A-2004-4214 | boe:a99 | 2026-12-29 | 5 | 55 | 60 | 1017 |
| BOE-A-2004-18911 | boe:a2 | 2026-12-29 | 5 | 1089 | 1534 | 12060 |

All 13 article reads returned ok in all five runs.

## Pages extracted from HTML

Extracted from HTML: the first page of each host, read by its `heading:` or `css:` locator. Each host has one row.

| Host | Locator | Date | Samples | Median (ms) | Max (ms) | Size (chars) |
|---|---|---|---|---|---|---|
| sede.agenciatributaria.gob.es | heading:Cómo y dónde presentar la declaración censal | 2026-12-29 | 5 | 73 | 77 | 1854 |
| portal.seg-social.gob.es | heading:Qué necesitas | 2026-12-29 | 5 | 458 | 515 | 733 |
| www.dgt.es | heading:Comprar un vehículo de segunda mano | 2026-12-29 | 5 | 22 | 30 | - |
| clave.gob.es | heading:¿Cómo puedo registrarme? | 2026-12-29 | 5 | 19 | 112 | 1900 |
| administracion.gob.es | heading:Obligación de aseguramiento en los vehículos a motor | 2026-12-29 | 5 | 11 | 423 | 1358 |
| www.sede.fnmt.gob.es | heading:Certificado Electrónico de Ciudadano | 2026-12-29 | 5 | 143 | 199 | 3460 |
| www.boe.es | css:h3.documento-tit | 2026-12-29 | 5 | 73 | 93 | 249 |

www.dgt.es returned zone_not_found in all five runs, detail "no heading matches the text"; no text was read, so its size is not measured.

## Not readable live

- `administracion.gob.es` accepts visits from 01:00 to 06:45 GMT only, one visit per minute (spec). Observed: read in all five runs, all of which ran before 02:38 UTC, inside that window.
- `www.consorseguros.es`: its robots.txt disallows the page that the seed uses only as `fallback_url` (spec). The smoke run reads only `url`, so this host appears in none of the five runs.
- `www.dgt.es`: observed only, see above. Not readable in these runs; the cause is not established.

## Zones that depend on JavaScript

### Fee nodes

Zone depends on JavaScript. Missing from each: the fee amount, shown as `XX,XX€`.

- dgt-fee-4-1: fee amount missing
- dgt-fee-1-5: fee amount missing

### Other nodes sharing those zones

Same url and locator as a fee node above, so they lack the same amount. The amount is not what they are about.

- notify-sale
- online-sale-notice
- in-person-sale-notice
- request-title-change
- online-title-change
- in-person-title-change

Checked against `graph/`: the sale nodes share the url and locator of the 4.1 fee node, and the title-change nodes share those of the 1.5 fee node.

## Cache hit

Cache hit: median 2.70 ms over 100 hits (`bench:cache`, fake transport and PGlite in memory; no network).

## Proposed TTL and timeout

Proposed TTL 21600 seconds (`SOURCE_CACHE_TTL_SECONDS`) because a 6-hour reuse limits each pointer (`url` and `locator`) to at most four successful reads in any 24 hours. Errors are not cached, so a failing pointer is requested again on every call; nodes that share a pointer share its entry. Proposed timeout 10000 ms (`SOURCE_TIMEOUT_MS`) because the slowest measured cold read was 1534 ms, so 10000 ms leaves about six times that margin. Both equal the defaults of `loadConfig`.
