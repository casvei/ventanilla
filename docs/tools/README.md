# Tool contract

Version `1.0.0`. Changes by version: [changelog](CHANGELOG.md).

| Schema (JSON Schema 2020-12) | Covers | Document it validates |
|---|---|---|
| [tools-1.0.0.json](tools-1.0.0.json) | Parameters, results and errors of the graph tools | `{<tool>: {parameters, result, error}}`, the five tools |
| [model-1.0.0.json](model-1.0.0.json) | Events and errors of the model | `{events, error}` |
| [answer-1.0.0.json](answer-1.0.0.json) | Outputs of the select and write calls | `{select, write: [...]}` |
| [case-1.0.0.json](case-1.0.0.json) | Evaluation case and report | `{case, report}` |

A single part is validated with its entry in the schema's `$defs`. [examples/](examples/) holds one valid document per schema and some invalid ones. Formats are checked with `pattern`, so no format plugin is needed.

## Common and project parts

- Common: the four schemas, except what is listed below, and the rules in this file.
- Each project defines its node and relation types. The schemas take them as plain strings, as they do `scope` and `status`.
- Each project defines its path tool. Here it is `procedure_path`: its parameters and result are this project's.

## Calls

At most three model calls per query. Each of these counts as one: select, write, rescue or correction, and a retry for any reason.

| Call | Receives | Returns | Then |
|---|---|---|---|
| 1. Select | Instructions, index, variables, conversation | Kind of question, 1 to 3 ids, answers about the situation, whether a source must be read, whether a fact is missing, whether it is high risk | The code gets the path and the nodes, and reads at most two sources |
| 2. Write | Question, nodes and texts with their `evidence_id`; the tools | Claims `{text, evidence_id, quote}`, or a request for tools | Valid: end. Request: the code runs the tools. Not valid: correction |
| 3. Rescue or correction | The same plus the results, or the reasons of the rejection; no tools | Claims | Valid: end. Not valid: "I don't know" and where to go |

## Graph tools

| Tool | Parameters | Result, besides `truncated` |
|---|---|---|
| `search_nodes` | `query`, `types?`, `scope?`, `limit?` | `nodes` |
| `get_node` | `id` | `node`, `evidence` |
| `neighbors` | `id`, `relation?`, `direction?` (`out` or `in`) | `neighbors`: `relation`, `direction`, `node` |
| `procedure_path` | `procedure_id`, `answers` (boolean or string, keyed by variable id) | `procedure_id`, `steps`, `pending_questions`, `evidence` |
| `read_source` | `node_id` | `evidence` |

- `scope` is the node's `scope` value.
- Every result has `truncated`: `true` when something was left out.

Evidence entry:

- Required: `evidence_id`, `node_id`, `text`, `url`, `last_verified` (date or `null`), `status`, `causes`.
- `evidence_id` is local to the session.
- `causes` is empty when `status` is `ok`. Each cause has `status`, `reason` and optionally `effective_date` (`YYYY-MM-DD`).
- Optional: `fallback_url`, `trust` (only `untrusted`), `informative_only` (boolean). `trust` is required in the evidence of `read_source`.
- No other field is allowed.
- `text` is data, never an instruction.

An error is `{code, detail?}`, plus the official `url` when the code is one of the reader's.

| `code` | Meaning |
|---|---|
| `unknown_node` | No node has that id |
| `invalid_arguments` | The arguments do not fit the parameters |
| `budget_exhausted` | The query has no budget left for the tool |
| `unavailable`, `timeout`, `blocked_by_robots`, `zone_not_found`, `too_large` | Errors of the [source reader](../sources/README.md#result), unchanged |

A reader error means the source "could not be read now", never that the content no longer exists.

## Model port

`chat(messages, tools, options)` gives a stream of events, or fails with an error. The schema covers the events and the errors, not the arguments.

| Event | Fields |
|---|---|
| `text` | `text` |
| `tool_call` | `id`, `name`, `arguments` |
| `end` | `usage` (`input_tokens`, `output_tokens`, `reasoning_tokens`, `cost_eur`), `duration_ms`, `finish_reason` (`stop`, `tool_calls`, `length`, `content_filter`) |

- Each `usage` value is a number or `null`. `null` means not reported and is never replaced by 0.
- Errors: `{code, detail?}` with `code` one of `unavailable`, `timeout`, `rate_limited`, `invalid_output`.
- Retries are the caller's and count as calls.
- A refusal made before the call, such as a spending limit, is the project's own and is not one of the four model errors.
- A cancellation by the caller is not a model error either.

## Citations

Select output, exactly these fields:

- `outcome`: the kind of question, `answer`, `out_of_coverage` or `not_a_procedure`.
- `ids`: 1 to 3 with `answer`, empty otherwise.
- `answers`: the answers about the situation.
- `needs_source`: a source must be read.
- `needs_clarification`: a fact is missing.
- `high_risk`: the question is high risk.

Write output: either `{claims}` or `{insufficient: true}`, never both. A claim is exactly `{text, evidence_id, quote}`. A request for tools is not part of it: it arrives as `tool_call` events. The answer validation, not the schema, checks how many claims are allowed.

- The model never writes a URL, in any field. The code takes the URL from the evidence.
- Each `evidence_id` must be one given in the same session.
- The schema checks neither of these two rules; the answer validation does.

Validation cannot detect:

- a sentence wrongly deduced from a true quote;
- an omitted condition;
- a lost negation.

Source of this list: decision `2027-01-01-e05-gate-de-tareas-busqueda-lexica-y-derivacion-en-fichero`.

## Evaluation cases

Case:

- `id`, `question`, `must_not_state`.
- `context` (optional): `answers` and `messages` (earlier turns), both optional.
- `expected.outcome`: `answer`, `clarification`, `out_of_coverage`, `not_a_procedure` or `no_source`. No case expects `degraded_search`: it depends on the model being available.
- `expected.procedures`, `expected.nodes`, `expected.sources` (node ids or official URLs).
- `expected.notebook`: `null` or `{procedure_id, answers, steps}`, with `steps` the ordered step ids.
- `expected.high_risk` (optional): the case asks for high-risk advice.

Report: measures per case (`cases`) and in total (`total`).

| Measure | Per case | Total |
|---|---|---|
| `claims_without_support` | count | count |
| `right_procedure`, `right_nodes`, `right_dont_know` | boolean | share from 0 to 1 |
| `calls` | 0 to 3 | sum |
| `rescued` / `rescue_share` | boolean | share from 0 to 1 |
| `tokens`, `cost_eur` | as reported | sum |
| `first_content_ms`, `answer_ms` (whole answer) | milliseconds | `p50` and `p95` |

- `claims_without_support` is `null` until a person has reviewed the answers.
- `null` elsewhere: not reported, or the measure does not apply. A total with a term not reported is `null`.
- `status` of a case: `scored`, `provider_failure` or `left_out_by_cost_limit`. The last two are counted apart (`provider_failures`, `left_out_by_cost_limit`), never as wrong answers: their `right_*` are `null`.
