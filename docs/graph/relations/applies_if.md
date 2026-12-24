# applies_if

The source applies only if the condition holds.

## Endpoints

| From | To |
|---|---|
| `Step` | `Requirement` |
| `Procedure` | `Requirement` |
| `Document` | `Requirement` |
| `FormOrFee` | `Requirement` |
| `Channel` | `Requirement` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | yes | `target_to_source` |

Each source can have several targets and each target several sources. Cycles are allowed. `target_to_source`: the target's status affects the source.

## Source types

The source is one of five types: `Step`, `Procedure`, `Document`, `FormOrFee`, `Channel`.

A condition on a `Document`, `FormOrFee` or `Channel` holds wherever that node is used. A condition that belongs to one use needs its own node.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

```yaml
variables:
  - id: has-social-security-number
    question: ¿Tienes ya número de la Seguridad Social?
    type: boolean
nodes:
  - id: request-social-security-number
    type: Step
    title: Get a Social Security number
    description: Request the number.
    url: https://www.example.org/request-social-security-number
    status: needs_review
    relations:
      applies_if:
        - {to: no-social-security-number}
  - id: no-social-security-number
    type: Requirement
    title: No Social Security number
    description: Applies to people who do not have a number yet.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    condition: {var: has-social-security-number, equals: false}
    status: needs_review
```
