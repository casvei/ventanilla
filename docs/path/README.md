# Path

`@ventanilla/path` turns one procedure of the graph and a person's answers into a notebook: the questions still open, the prerequisites, the steps that apply and the obligations. For the same graph, procedure and answers it gives the same notebook, with the same order, ids and hashes. Changes by version: [changelog](CHANGELOG.md).

## Input and callers

- Input: a `PathGraph`, which is the `GraphModel` of `@ventanilla/graph-schema` plus a `graph_version` string. The CLI builds it from `loadGraph(dir)` and the `graph_version` of the directory's `vocabulary.yaml` (see `packages/path/bin/path.ts`). A `subgraphFor` result is also a `PathGraph`.
- The path never reads files, the network or the clock. Its `src/` imports only types from `@ventanilla/graph-schema`. Callers read the files: the `pnpm path` CLI in `packages/path/bin/` and the benchmark in `packages/path/bench/`.

## Functions

- `procedurePath`: `(graph: PathGraph, procedureId: string, answers: Answers) => Notebook`. Result: the notebook of the procedure. Errors: `unknown_procedure` when `procedureId` is not a node of type `Procedure`; `cycle` when the steps of the procedure, or the chain of its prerequisites, loop back on themselves.
- `subgraphFor`: `(graph: PathGraph, procedureId: string) => PathGraph`. Result: the part of the graph that the notebook of the procedure can read, sorted by id: the procedure, all its steps, and for a live procedure the requires, via and done_at targets of its live steps, the prerequisite chain with its group options, the obligations, and the `Requirement` nodes of every live node's `applies_if`. Errors: `unknown_procedure`.
- `diffNotebook`: `(previous: { steps: { id: string; content_hash: string; status_hash: string }[] }, current: Notebook) => NotebookDiff`. Result: the steps that changed since `previous`, which may be a stored `NotebookState`. No errors.
- `notebookState`: `(notebook: Notebook, checked: string[]) => NotebookState`. Result: what a link stores of the notebook: its procedure, its accepted answers and each step with its ticked flag and hashes. Ids in `checked` that are not steps of the notebook are dropped. No errors.
- `encodeState`: `(state: NotebookState) => string`. Result: the state text of [state format 1](#state-format-1). No errors; it does not validate its input, `decodeState` does.
- `decodeState`: `(text: string) => NotebookState`. Result: the state of a text. Errors: `malformed_state`, `unsupported_state_version`.

Every error the path throws is a `PathError` (`name` is `PathError`, `code` is one of the codes below).

- `unknown_procedure`: the id is not a procedure of the graph.
- `cycle`: the `precedes` edges among steps, or the `requires` edges of the prerequisite chain, form a loop. The message names the steps of the loop.
- `malformed_state`: the text is not state format 1 in canonical form, or its payload has the wrong shape.
- `unsupported_state_version`: the text starts with a version number other than `1`.

## Notebook

`procedurePath` returns a `Notebook`. Its keys:

| Key | Meaning |
| --- | --- |
| `graph_version` | `graph_version` of the input graph. |
| `fingerprint` | Hash of the subgraph of the procedure, see [hashes](#hashes). |
| `procedure` | The procedure, as `ProcedureInfo`. |
| `applies` | `yes`, `no` or `unknown` for the procedure itself. `no` when the procedure is withdrawn. |
| `pending` | Sorted ids of the variables that `applies` still waits for. |
| `answers` | The accepted answers: declared variables with a value of their type. |
| `ignored_answers` | Sorted ids of the answers that were not accepted. |
| `prerequisites` | `Choice` list. Empty when `applies` is `no`. |
| `steps` | `NotebookStep` list, in order. Empty when `applies` is `no`. |
| `obligations` | `Item` list, sorted by id. Empty when `applies` is `no`. |
| `withdrawn_steps` | Sorted ids of the steps of the procedure that are withdrawn. When the procedure is withdrawn, every step. |
| `pending_questions` | `Variable` declarations of the variables that any `pending` list of the notebook names, sorted by id. |

`ProcedureInfo` (`procedure`):

| Key | Meaning |
| --- | --- |
| `id` | Node id. |
| `type` | Node type. |
| `title` | Title from the graph. |
| `description` | Description from the graph. |
| `url` | Official address. |
| `fallback_url` | Second address, or `null`. |
| `locator` | Where on the page the information is. |
| `status` | Status from the graph: `ok`, `needs_review`, `link_degraded`, `unverifiable` or `withdrawn`. |
| `last_verified` | Date of the last check, or `null`. |

`Item` (documents, forms or fees, channels, prerequisites in a choice, obligations): the `ProcedureInfo` fields, plus:

| Key | Meaning |
| --- | --- |
| `code` | Only on `FormOrFee` items: the code of the form or fee, or `null`. |
| `kind` | Only on `Channel` items: the kind of channel, as written in the graph. |
| `applies` | `yes` or `unknown`. An item that is `no` is left out of the lists. |
| `pending` | Sorted ids of the variables that `applies` waits for. |

`Choice`:

| Key | Meaning |
| --- | --- |
| `one_of` | The name of the group of `one_of` edges, or `null` for a single option. |
| `options` | The `Item` list of the choice. A choice with a group name has one or more options, of which the person needs one. |

`NotebookStep`:

| Key | Meaning |
| --- | --- |
| `id` | Node id of the step. |
| `title` | Title from the graph. |
| `description` | Description from the graph. |
| `deadline_text` | Deadline as written in the graph, or `null`. |
| `requirements` | `Choice` list of the documents and forms the step requires. |
| `channels` | `Item` list of the channels of the step, sorted by id. |
| `official_pages` | `OfficialPage` list of the step. |
| `status` | Status of the step from the graph. |
| `last_verified` | Date of the last check, or `null`. |
| `applies` | `yes` or `unknown`. A step that is `no` is left out of `steps`. |
| `pending` | Sorted ids of the variables that `applies` waits for. |
| `content_hash` | Hash of what the step says, see [hashes](#hashes). |
| `status_hash` | Hash of the statuses that are not `ok`, see [hashes](#hashes). |

`OfficialPage` (`official_pages` of a step; the type is not exported):

| Key | Meaning |
| --- | --- |
| `id` | Node id of the page. The step's own id when the step has no live page. |
| `title` | Title of the page. |
| `url` | Official address. |
| `fallback_url` | The first of the fallback addresses below that is set and differs from `url`, or `null`. |
| `status` | Status of the page from the graph. |

Fallback order: the page's `fallback_url`, the step's `fallback_url`, the procedure's `url`, the procedure's `fallback_url`.

`Variable` (`pending_questions`, from the graph's `variables`):

| Key | Meaning |
| --- | --- |
| `id` | Variable id, the key of the answer. |
| `question` | The question to ask the person. |
| `type` | `boolean`, or `enum`. |
| `values` | Only on `enum` variables: the accepted answers. |

## State

`notebookState` builds a `NotebookState`. Its keys:

| Key | Meaning |
| --- | --- |
| `procedure` | Id of the procedure. |
| `answers` | The accepted answers of the notebook. |
| `steps` | One entry per step of the notebook. |
| `steps[].id` | Id of the step. |
| `steps[].checked` | Whether the person ticked the step. |
| `steps[].content_hash` | `content_hash` of the step when the state was made. |
| `steps[].status_hash` | `status_hash` of the step when the state was made. |

`NotebookDiff` (from `diffNotebook`): `steps`, a list of only the steps with at least one change, each with:

| Key | Meaning |
| --- | --- |
| `steps[].id` | Id of the step. |
| `changes` | `StepChange` list, one or more of the kinds below. |

Kinds of change:

- `added`: the step is in the current notebook and not in `previous`.
- `removed`: the step is in `previous` and not in the current steps, and it is not withdrawn. For example, it no longer applies.
- `withdrawn`: the step is in `previous` and not in the current steps, and its id is in `withdrawn_steps`.
- `modified`: `content_hash` differs.
- `status_changed`: `status_hash` differs.

A step can have both `modified` and `status_changed`. The present steps come first, in notebook order; the missing ones follow, in `previous` order.

## Rules

### Yes, no and unknown

- An answer makes a condition `yes` or `no`. A variable without an answer makes it `unknown` and adds the variable id to `pending`.
- `equals` holds when the answer is `===` the value; `in` holds when the answer is one of the values.
- `and`: any `no` gives `no`; all `yes` gives `yes`; otherwise `unknown`. `or`: any `yes` gives `yes`; all `no` gives `no`; otherwise `unknown`. `not` swaps `yes` and `no` and keeps `unknown`.
- An `unknown` result carries the sorted ids of the variables it waits for. A `yes` or `no` result carries none.
- The `applies` of a node combines its `applies_if` edges. Edges without a group name must all hold. Edges that share a `one_of` name count as one term: any of them holds. Edges to a `Requirement` that is withdrawn, missing or of another type are ignored. A node with no `applies_if` edges applies.

### Ignored answers

An answer is ignored when its id is not a variable of the graph, or when its value does not fit the variable: a boolean variable takes a boolean, an enum takes one of its `values`. Ignored answers are listed in `ignored_answers`, are not used, and are not in `answers` or in the state.

### Order and ties

- Steps are ordered by the `precedes` edges among the steps of the procedure, withdrawn and ruled-out steps included. When several steps are ready, the smallest id goes first, compared by UTF-16 code unit. The input order does not matter.
- Prerequisites use the same rule: a prerequisite comes before each procedure that asks for it. A group choice comes before the procedures that hold it. The sort key of a group is its option ids sorted and joined with a space, plus a final space.
- Lists of items (`channels`, `obligations`, `options`) are sorted by id. Step `requirements` are sorted by the first option id, then by `one_of`.

### Prerequisites, shared ones and groups

- Only `requires` edges without `one_of` are followed, from the procedure, transitively. A prerequisite reached from several procedures is listed once. Its `applies` holds when its own conditions hold and at least one procedure that asks for it applies.
- `requires` edges with `one_of` are read only from the procedures of the chain. Groups with the same option set are merged into one choice; its option applies when any holder gives it.
- A group is left out when one of its options is already required: a plain prerequisite of the chain that applies. The required one stands for the group.
- The needs of a group option are not lifted: the option's own `requires` edges are not followed. An option is one way of meeting its group, so its needs would be shown as required even when another option is chosen. The notebook lists the option only.

### Withdrawn nodes

- Withdrawn procedure: `applies` is `no`, the lists are empty, and `withdrawn_steps` lists all its steps.
- Withdrawn step: not in `steps`. Its id is in `withdrawn_steps`.
- Withdrawn prerequisite or group option: skipped, and the chain does not continue through it.
- Withdrawn `Requirement`: ignored, so it constrains nothing.
- Withdrawn document, form, channel, obligation or official page: left out. A step whose pages are all withdrawn lists the step itself as its official page.

### Fallback link

Each official page has a `fallback_url`, computed as in [Official page](#notebook). It is never equal to the page's `url`.

### Hashes

Hashes detect change. They are 64-bit, non-cryptographic, and protect nothing: they are not signatures, and collisions can be made on purpose. Do not use them as integrity checks or as access control.

- `fingerprint`: the subgraph of the procedure, all its fields (including `status` and `last_verified`), canonical JSON. It does not depend on the answers. It changes when anything the notebook can read changes.
- `content_hash` of a step: the canonical JSON of the step as shown in the notebook (its id, title, description, deadline, requirements, channels and official pages, with their fields), without the keys `status`, `last_verified`, `applies` and `pending` at any depth. Wording, addresses and the set of documents change it. Statuses, verification dates and applicability do not.
- `status_hash` of a step: the sorted, unique lines `<id> <status>` of the step, its requirement options, its channels and its official pages whose status is not `ok`. It changes when a non-ok status appears, changes, or goes back to `ok`.

### Other limits

- Callers pass only the answers of the procedure's own variables. The path accepts any declared variable of the graph and does not check which procedure uses it.
- Statuses are not propagated. `needs_review`, `link_degraded` and `unverifiable` do not change any `applies` value. They show in the `status` field of each node the notebook lists and, for a step or anything the step shows, in the `status_hash` of the step. `withdrawn` is different: see [Withdrawn nodes](#withdrawn-nodes).
- The path writes no texts of its own. Titles, descriptions, questions and addresses come from the graph. The messages of `PathError` are developer diagnostics, not wording for people.
- A small wording fix counts as a change. Any change to a title, description, address or document of a step changes its `content_hash`, so a stored state reports the step as `modified`.
- A new target type for `requires` needs a change in the path. The accepted targets are the `TARGETS` table in `src/notebook.ts`. A `requires` edge to any other type is ignored until that table changes.

## State format 1

A state is the text `1.` followed by the base64url encoding, without padding, of the UTF-8 JSON below. The JSON is written without spaces, in this key order:

```
{"p": procedure, "a": {answers, keys sorted}, "s": [{"i": step id, "c": checked, "h": content_hash, "t": status_hash}]}
```

| Key | Meaning |
| --- | --- |
| `p` | Procedure id. |
| `a` | Answers: variable id to boolean or string. |
| `s` | Steps, one object per step, no repeated id. |
| `i` | Step id. |
| `c` | Whether the step is ticked. |
| `h` | `content_hash` of the step when the state was made. |
| `t` | `status_hash` of the step when the state was made. |

`decodeState` accepts a text only when all of these hold: it starts with digits and a dot; the number is `1`; the rest is base64url with a length that is not 1 modulo 4; the bytes are UTF-8 JSON; the payload has the shape above with valid ids and hashes; and encoding the result again gives the same text. So extra keys, spacing, key order, repeated keys and stray bits in the last character are all rejected. `decodeState` checks the shape, not the content: `procedurePath` reports answers that do not fit the graph in `ignored_answers`.

Policy:

- Any change to what a text means takes a new number: a key, the meaning of a key, the encoding, or what `content_hash` or `status_hash` cover.
- A decoder that does not know the number throws `unsupported_state_version`. It never guesses.

Privacy: a state holds the person's answers and the steps they ticked. It belongs in the URL fragment (after `#`), which browsers do not send to the server. Never put it in a query string, which servers and proxies log and which can leak through referrers, and never write it to a log.

## Benchmark

`pnpm path:bench` runs `procedurePath` on the seed graph and on the synthetic graph of `packages/path/test/synthetic.ts` (over 1000 nodes). It prints one line per graph with the number of nodes, the number of runs and the median time, and exits 1 when a median reaches 300 ms. It is not part of `make test` or `make harness`.
