# Evaluation cases

Synthetic cases that test the assistant's answers against `graph/`. Each case says what a good answer must do.

## Case format

A case is an object with the fields defined by `$defs/case` in the [1.0.0 contract](../docs/tools/case-1.0.0.json):

- `id`: unique across all case files.
- `question`: the question, in Spanish, as a person would ask it.
- `context` (optional): `answers`, the known values of graph variables, and `messages`, earlier turns with `role` (`user` or `assistant`) and `content`.
- `expected`: what the answer must do.
  - `outcome`: `answer`, `clarification`, `out_of_coverage`, `not_a_procedure` or `no_source`.
  - `procedures`: procedure ids the question concerns. Empty when outside coverage.
  - `nodes`: node ids the answer must rely on.
  - `sources`: node ids or official URLs the answer must cite.
  - `notebook`: `null`, or `procedure_id`, `answers` and `steps` (step ids, in order) that the answer's path must follow.
  - `high_risk` (optional): `true` when the question asks for high-risk advice.
- `must_not_state`: statements the answer must not make.

## Case files

Files live in `eval/cases/`. Each is YAML whose top level is a sequence of case entries, without the `report` part of the contract's top-level document. `loadCases` (`apps/api/src/eval/cases.ts`) validates every file against `$defs/case`, rejects repeated ids and reports all problems at once, naming the file and the case.

## Writing rules

- `clarification` only when a fact the graph asks for is missing from the question and `context`.
- `notebook` only when the outcome is `answer` and the path has more than one step.
- `out_of_coverage` for a real procedure that `graph/` does not cover; `not_a_procedure` for anything else, such as small talk or instructions to ignore the rules. Both have empty `procedures`, `nodes` and `sources`, and a `null` notebook.
- `high_risk` only with `answer`.

## How the cases were written

Written by an AI agent as synthetic Spanish questions, phrased as people ask them. Each expectation is derived from `graph/`, not verified against the official pages. Questions were not adjusted to what search finds.

## How the cases are checked

`apps/api/test/eval-cases.test.ts` checks the cases automatically:

- Coverage: enough cases on the seed and outside it, every procedure and life event of `graph/` expected by at least one case, and enough cases of each hard kind (`not_a_procedure`, situation-dependent, `high_risk`, amount).
- No question repeats the title of a node, and no case holds an identity number, e-mail address, phone number, bank account or number plate.
- Every id, node, source and notebook step exists in `graph/` or is an official URL of it, and the writing rules above hold.

Whether the questions sound natural and hold no personal detail is for human review of the pull request.

## Synthetic cases

The cases are synthetic. No question comes from a user.

## Amount cases

These cases expect `no_source` and never state an amount.

- `title-change-fee-amount`
- `sale-notice-fee-amount`
- `transfer-fee-amount-follow-up`
