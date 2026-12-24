# precedes

The first step comes before the second.

## Endpoints

| From | To |
|---|---|
| `Step` | `Step` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | no | `none` |

Each source can have several targets and each target several sources. Cycles over this relation are forbidden. A status change at one end does not affect the other.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

```yaml
nodes:
  - id: request-social-security-number
    type: Step
    title: Get a Social Security number
    description: Request the number.
    url: https://www.example.org/request-social-security-number
    status: needs_review
    relations:
      precedes:
        - {to: register-in-reta}
  - id: register-in-reta
    type: Step
    title: Register in the self-employed scheme
    description: File the registration online.
    url: https://www.example.org/register-in-reta
    status: needs_review
```
