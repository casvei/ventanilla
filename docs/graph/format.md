# Graph file format

A graph file is YAML that lists nodes and, for each node, its outgoing edges. It may also
declare situation variables, which conditions refer to.
The validator (`packages/graph-schema/src/validate.ts`) checks the files against
`graph/vocabulary.yaml`; the node and relation pages under `docs/graph/` describe the
types in detail.

## Files

- Top-level keys: `nodes` (mandatory) and `variables` (optional). Any other top-level key is an error (`unknown_key`).
- `nodes` is a list of node mappings. `nodes: []` is valid, for example in a file that only declares variables; omitting the list is `missing_nodes`.
- Split the graph across as many files as needed. The validator reads all files together, so an edge in one file may point to a node in another.

## Nodes

Every node has these fields:

- `id` (required): kebab-case, unique across all files.
- `type` (required): a node type from the vocabulary.
- `title`, `description` (required): text.
- `url` (required): HTTPS URL of the official pointer.
- `fallback_url` (optional): HTTPS URL used when `url` degrades. Must differ from `url`. Required for `Procedure` and `OfficialPage`.
- `locator` (required): where in the official page the information is (see Locators).
- `scope` (required): where the rule applies (see Scope).
- `status` (required): `ok`, `needs_review`, `link_degraded`, `unverifiable` or `withdrawn`.
- `last_verified`, `reviewer` (optional): text. Required when `status` is `ok` (see The `ok` status).

Fields of each node type beyond the common ones:

- `Step`: `deadline_text` (optional).
- `FormOrFee`: `code` (optional, text).
- `Requirement`: `condition` (required, a condition; see Conditions).
- `Channel`: `kind` (required): `clave`, `certificate`, `appointment`, `in_person`, `online`, `phone` or `post`.
- `Norm`: `boe_id` (optional).
- `LifeEvent`, `Procedure`, `Document`, `Agency`, `Article`, `OfficialPage`: no own fields.

Any other field on a node is an error (`unknown_field`).

## Relations and edges

Outgoing edges go under `relations`, a mapping from relation type name to a list of edges:

```
relations:
  <relation-type>:
    - {to: <id>, <edge field>: <value>}
```

- Relation type names come from `graph/vocabulary.yaml` (`involves`, `has_step`, `precedes`, `requires`, `applies_if`, `triggers_obligation`, `via`, `done_at`, `competence_of`, `regulated_by`, `part_of`).
- Each edge is a mapping with `to` (required): the id of the target node. The endpoint pair (source type, target type) must be allowed by the relation type in the vocabulary.
- Edge fields: `to` and the relation fields. The only relation field is `one_of` (see `one_of`). Any other edge field is an error (`unknown_edge_field`).
- `many_to_one` relations (`part_of`) allow one distinct target per source node.

## Cycles

Every relation type with `cycles_allowed: false` in the vocabulary (`precedes`, `requires`) must have no cycles. Each relation type is checked on its own.

- All edges count, including those with `one_of`. Edges with a dangling target or disallowed endpoints do not count.
- A node with an edge to itself gives one error, with the chain `a → a`.
- Apart from that, each group of mutually reachable nodes gives one error, even if it holds several cycles. The chain is the shortest cycle through the smallest id of the group (code unit order); between equally short ones, the first by their ids in that order.
- The error is `cycle`, with a message such as `cycle a → b → a`, placed at the first edge of the chain.

## Situation variables

A variable is a question about the situation of a person. Declare it in the `variables` list of any file; conditions in any file may use it.

```
variables:
  - id: has-number
    question: ¿Tienes número?
    type: boolean
  - id: tax-regime
    question: ¿En qué régimen tributas?
    type: enum
    values: [estimación directa, estimación objetiva]
nodes: []
```

- `id` (required): kebab-case, unique among variables across all files. Node ids and variable ids are separate. A repeated id is `duplicate_variable`.
- `question` (required): text.
- `type` (required): `boolean` or `enum`. Anything else is `unknown_variable_type`.
- `values` (required for `enum` only): a non-empty list of non-blank texts.
- Other fields are `unknown_field`. A variable that no condition uses is valid.

## Conditions

Every field of type `condition` holds a mapping in exactly one of five forms, nested to any depth:

```
{var: <id>, equals: <value>}
{var: <id>, in: [<value>, ...]}
{and: [<condition>, ...]}
{or: [<condition>, ...]}
{not: <condition>}
```

A `boolean` value is YAML `true` or `false` (the text `"true"` is not). An `enum` value is one of the declared `values`. The validator does not evaluate conditions.

| Error | Meaning |
|---|---|
| `bad_condition` | Not one of the five forms, a list was expected, or the condition contains itself. |
| `unknown_operator` | A key other than `var`, `equals`, `in`, `and`, `or`, `not`. |
| `empty_condition` | `and`, `or` or `in` with no items. |
| `wrong_type` | `var` is not text. |
| `undeclared_variable` | `var` names no declared variable. |
| `bad_variable_value` | A value that the variable does not allow. |

## Identifiers

`id` and `to` must match `^[a-z0-9]+(-[a-z0-9]+)*$`: lowercase letters and digits, single hyphens between parts. Examples: `renew-id-card`, `step-2`.

Ids are unique across all files. A repeated id is `duplicate_id`. A `to` that names no node is `dangling_reference`.

## Locators

`locator` takes one of:

- `boe:<anchor>`: the anchor of an article or block inside the consolidated text of a law in the Spanish official gazette (BOE). `<anchor>` is letters, digits and hyphens, for example `boe:a299`, `boe:a1-3` or `boe:ddunica`. The id of the law does not go here: it belongs in `url` or in the `boe_id` field of `Norm`.
- `css:<selector>`: a CSS selector on the page, for example `css:main #content`.
- `heading:<text>`: the text of a heading on the page, for example `heading:Submit the application`.
- `page`: the whole page. Exactly this word.

Anything else is `bad_locator`.

## Scope

`scope` takes one of:

- `state`: the whole country.
- `community:01` to `community:19`: an autonomous community, by two-digit INE code. `01` to `19` only.
- `municipality:` followed by five digits: an INE municipality code. The first two digits are the province, `01` to `52`; the last three are the municipality within the province. For example `municipality:28079`.

Anything else is `bad_scope`.

## URLs

- `url` and `fallback_url` must start with `https://` and contain no whitespace. Otherwise `url_not_https`.
- `fallback_url` must differ from `url` (`fallback_equals_url`).
- `fallback_url` is required for `Procedure` and `OfficialPage` (`missing_fallback_url`).

## The `ok` status

A node with `status: ok` must also have a non-blank `reviewer` and `last_verified`. Otherwise `ok_without_reviewer` or `ok_without_last_verified`. Use `needs_review` or `unverifiable` when no reviewer has checked the node.

## `one_of`

`one_of` is an optional text field on an edge. Edges from the same source node, with the same relation type and the same `one_of` value form a group. One target of the group is enough: the requirement is satisfied by any one of them.

- A group needs at least two different targets. A group with one target is `single_target_one_of`. Repeating the same target does not count as a second one.
- The name is local to the source node and relation type. The same name may be reused on another node.
- Edges without `one_of` each count on their own: every such target is required.

## Splitting across files

Any split works, as long as ids are unique and each file has its own `nodes` list. Keep a procedure with its steps where that helps reading; the validator does not care.

## Quoting values

YAML reads some plain values differently from the text the validator expects. Quote them:

- Always quote `css:` and `heading:` locators. In YAML a `#` preceded by a space starts a comment, so `css:main #content` is read as `css:main`. That value is still a valid locator, so no error appears, but the selector is wrong. Write `"css:main #content"`.
- Quote codes that look like numbers, such as `"036"`. Unquoted, `036` is read as the number 36, which is not text (`wrong_type`).

`municipality:28079` and `boe:a299` need no quotes: the colon is not followed by a space.

## Example

The example validates against `graph/vocabulary.yaml` with no errors. It shows a procedure, its steps, a `one_of` group with two Document targets (the step needs one proof of identity), and a `FormOrFee` with a quoted code.

```yaml
nodes:
  - id: renew-id-card
    type: Procedure
    title: Renew the national identity card
    description: Renewal of the national identity card when it expires.
    url: https://www.example.org/renew-id-card
    fallback_url: https://www.example.org/renew-id-card-fallback
    locator: "css:main #content"
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
    relations:
      has_step:
        - {to: submit-application}
        - {to: pay-fee}
      competence_of:
        - {to: interior-ministry}
  - id: submit-application
    type: Step
    title: Submit the application
    description: Present the application with proof of identity.
    url: https://www.example.org/submit-application
    locator: "heading:Submit the application"
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
    deadline_text: Within 30 days
    relations:
      requires:
        - {to: application-form}
        - {to: expired-id-card, one_of: proof-of-identity}
        - {to: passport, one_of: proof-of-identity}
      via:
        - {to: police-station}
      precedes:
        - {to: pay-fee}
  - id: pay-fee
    type: Step
    title: Pay the fee
    description: Pay the fee before the application is filed.
    url: https://www.example.org/pay-fee
    locator: "heading:Pay the fee"
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
    relations:
      requires:
        - {to: fee-form}
  - id: expired-id-card
    type: Document
    title: Expired identity card
    description: The identity card being renewed.
    url: https://www.example.org/expired-id-card
    locator: page
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
  - id: passport
    type: Document
    title: Passport
    description: Valid passport, an alternative proof of identity.
    url: https://www.example.org/passport
    locator: page
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
  - id: application-form
    type: FormOrFee
    title: Application form
    description: Form to complete for the renewal.
    url: https://www.example.org/application-form
    locator: "heading:Forms"
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
    code: "036"
  - id: fee-form
    type: FormOrFee
    title: Fee form
    description: Form that settles the fee.
    url: https://www.example.org/fee-form
    locator: "heading:Fees"
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
    code: "790"
  - id: police-station
    type: Channel
    title: Police station
    description: In-person filing at the police station of the municipality.
    url: https://www.example.org/police-station
    locator: "heading:Offices"
    scope: municipality:28079
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
    kind: in_person
  - id: interior-ministry
    type: Agency
    title: Interior ministry
    description: Ministry responsible for the identity card.
    url: https://www.example.org/interior-ministry
    locator: "heading:Ministry"
    scope: state
    status: ok
    reviewer: review-team
    last_verified: "2026-12-01"
```

## Regenerating the schema

`docs/graph/schema-1.0.0.json` is generated from `graph/vocabulary.yaml`. The test in `packages/graph-schema/test/schema.test.ts` compares the generated text with the committed file using `toMatchFileSnapshot`. To rewrite the file after a vocabulary change, run from the repository root:

```bash
pnpm vitest run packages/graph-schema -t "T20 AC-2:" -u
```

Without `-u`, a stale or missing file makes the test fail.
