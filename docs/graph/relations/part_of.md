# part_of

The article belongs to the norm.

## Endpoints

| From | To |
|---|---|
| `Article` | `Norm` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_one` | yes | `target_to_source` |

Each source has at most one target. Cycles are allowed. `target_to_source`: the target's status affects the source.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

```yaml
nodes:
  - id: rdl-8-2015-art-305
    type: Article
    title: Royal Legislative Decree 8/2015, article 305
    description: Who must join the self-employed scheme.
    url: https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724
    status: needs_review
    relations:
      part_of:
        - {to: rdl-8-2015}
  - id: rdl-8-2015
    type: Norm
    title: Royal Legislative Decree 8/2015
    description: Consolidated text of the General Social Security Law.
    url: https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724
    status: needs_review
```
