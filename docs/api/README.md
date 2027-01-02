# HTTP API

`pnpm ventanilla serve` answers health, search and graph as JSON over HTTP. It is stateless: it sets no cookie, logs no request and keeps nothing between requests. It has no authentication, rate limit, CORS or TLS.

Like the other commands that connect to the database, `serve` waits for it, applies the pending migrations and deletes the expired cache rows. Once it accepts connections it prints `Listening on http://<host>:<port>`. It exits 1 when the database cannot be reached or it cannot listen. On SIGTERM it refuses new connections, answers the requests in progress and exits 0.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `API_HOST` | `127.0.0.1` | Address to listen on. An unusable one makes `serve` exit 1. |
| `API_PORT` | `8080` | Port, a whole number from 1 to 65535. Any other value is an error. |

## Model spend

No command or route calls a model yet. These two settings are for the code that does, and `serve` does not read them.

| Variable | Default | Meaning |
|---|---|---|
| `LLM_MONTHLY_LIMIT_EUR` | `0` | Limit of each GMT month in euros, over all models. At `0` no paid call is made. Digits, with a dot and at most 6 decimals. |
| `LLM_PRICES` | empty | Entries separated by commas: `<model>=<input>/<output>` in EUR per million tokens, or `<model>=free`. Example: `some-model=0.10/0.45,other-model=free`. |

Before a paid call, its worst case (from the size of the input and `max_output_tokens`) is added to the month; a call that could pass the limit, a model without a price and a paid call without `max_output_tokens` are refused with the code `spend_limit`. A free model is not stopped by the limit. When the answer ends, the worst case is replaced with the reported cost, or with the tokens by price. A call that fails, is cancelled or never ends keeps its worst case until the month ends. A cost reported above the worst case is stored as reported, so the month can pass the limit.

The table `llm_usage` has one row per GMT day and model: calls, input, output and reasoning tokens, and cost in euros. The token columns add up only what the provider reported, so they are a minimum. No text of a question or answer and no client data is stored. Read it from the database.

## Routes

Every route takes `GET` only. A body of up to 16 KiB (16384 bytes) is ignored.

A node summary is:

```json
{"id": "…", "type": "…", "title": "…", "url": "…", "status": "ok", "last_verified": null}
```

`status` is the effective status: the curated one and what the watch observed. `last_verified` is a date, or `null` when the node has none.

### `GET /health`

No parameters. `200` with `{"status": "ok"}` when the database answers. `503` with `{"status": "unavailable"}` when it fails or has not answered after 2 seconds. It does not check that a graph is loaded.

### `GET /search`

| Parameter | Meaning |
|---|---|
| `q` | Required, once, not blank and without U+0000. The words to search. |
| `limit` | Optional, once, from 1 to 20. Default 20. |

Other parameters are ignored. `200` with `{"nodes": [summary, …]}`, best match first, at most `limit`, of any type. Withdrawn nodes are not found. A `q` of stop words only gives an empty list.

### `GET /graph/life-events`

No parameters. `200` with `{"life_events": [{…summary, "procedures": [summary, …]}, …]}`: life events in the order of the graph load, procedures in the order of their relations. Withdrawn nodes are included, with their status. The list is empty when no graph is loaded.

### `GET /graph/procedures/:id/subgraph`

`:id` is the percent-encoded id of a procedure. `200` with its `PathGraph`, with no wrapper: `graph_version`, `nodes`, `edges` and `variables`. The nodes carry all their fields and the effective status. An unknown id, or one that is not a procedure, is `not_found`.

## Errors

The body is `{"error": {"code": "…", "message": "…"}}`. The messages are fixed and repeat nothing of the request.

| Code | Status | When |
|---|---|---|
| `invalid_request` | 400 | A bad parameter, malformed percent-encoding in the path, or U+0000 in the id. |
| `not_found` | 404 | Unknown path, with any method, or unknown procedure. |
| `method_not_allowed` | 405 | Known path with a method other than `GET`, `HEAD` and `OPTIONS` included. The `Allow` header names `GET`. |
| `too_large` | 413 | Body over 16 KiB. The connection is closed. |
| `internal` | 500 | Any other failure. Nothing is printed. |

The checks go in this order: path encoding, path, method, body size, parameters. A request that Node's HTTP server rejects on its own gets Node's default response.
