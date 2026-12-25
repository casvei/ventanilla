# Graph vocabulary

`graph_version`: `1.0.0`

Node and relation types of the procedure graph. The data source is [`graph/vocabulary.yaml`](../../graph/vocabulary.yaml); these pages describe it. Changes by version: [changelog](CHANGELOG.md).

The content under `graph/` is written in Spanish. The examples here are illustrations in English, not entries of `graph/`. They are excerpts that leave out `locator` and `scope`, which are both required in real graph files.

## Node types

- [`LifeEvent`](nodes/LifeEvent.md)
- [`Procedure`](nodes/Procedure.md)
- [`Step`](nodes/Step.md)
- [`Document`](nodes/Document.md)
- [`FormOrFee`](nodes/FormOrFee.md)
- [`Requirement`](nodes/Requirement.md)
- [`Agency`](nodes/Agency.md)
- [`Channel`](nodes/Channel.md)
- [`Norm`](nodes/Norm.md)
- [`Article`](nodes/Article.md)
- [`OfficialPage`](nodes/OfficialPage.md)

## Relation types

[Relation fields](relations/README.md), including `one_of`.

- [`involves`](relations/involves.md)
- [`has_step`](relations/has_step.md)
- [`precedes`](relations/precedes.md)
- [`requires`](relations/requires.md)
- [`applies_if`](relations/applies_if.md)
- [`triggers_obligation`](relations/triggers_obligation.md)
- [`via`](relations/via.md)
- [`done_at`](relations/done_at.md)
- [`competence_of`](relations/competence_of.md)
- [`regulated_by`](relations/regulated_by.md)
- [`part_of`](relations/part_of.md)

## Common fields

Every node has these fields.

| Field | Type | Required | Values |
|---|---|---|---|
| `id` | text | yes | - |
| `title` | text | yes | - |
| `description` | text | yes | - |
| `url` | text | yes | - |
| `fallback_url` | text | by type | - |
| `locator` | text | yes | - |
| `scope` | text | yes | - |
| `status` | enum | yes | `ok`, `needs_review`, `link_degraded`, `unverifiable`, `withdrawn` |
| `last_verified` | text | no | - |
| `reviewer` | text | no | - |

## Statuses

- `ok`: reviewed by a person; needs `reviewer` and `last_verified`. How a person reviews a life event: [review procedure](../review/README.md).
- `needs_review`: waiting for a person to review it, because it is new or because something it depends on changed.
- `link_degraded`: its official link is broken or has moved; the fallback link is used, with a notice.
- `unverifiable`: the official site blocks automatic checks; it is checked by hand.
- `withdrawn`: what the node describes no longer exists (a procedure that was abolished, a form that was retired, a norm repealed with no replacement).

A curator sets `withdrawn` in the YAML, never an automatic job. It is final. The node is not deleted and keeps its `id` and `url`, so that a checklist saved earlier can still be resolved and can report the change. It carries the `reviewer` and `last_verified` of the change that withdraws it, and no later review is needed. It is left out of searches and of new routes, and a checklist that already contains it shows the step as withdrawn.

## Extending the vocabulary

The vocabulary follows semantic versioning:

- Adding a type is a minor version.
- Changing the meaning of an existing type is a major version with a documented migration.

To add a type:

1. Add its entry to [`graph/vocabulary.yaml`](../../graph/vocabulary.yaml) and raise `graph_version`. The parser needs no change.
2. Add its page under `nodes/` or `relations/`, named exactly like the type, with an example.
3. Link the page from this index and update the `graph_version` line above.
4. Add the version to [`CHANGELOG.md`](CHANGELOG.md), as the first entry.
5. Update the version and type lists pinned in [`vocabulary.test.ts`](../../packages/graph-schema/test/vocabulary.test.ts).

[`docs.test.ts`](../../packages/graph-schema/test/docs.test.ts) checks pages, examples, type tables, relation fields and version against the vocabulary. It does not check the common fields, the statuses, the links or the prose.
