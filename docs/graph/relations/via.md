# via

The step is done through the channel.

## Endpoints

| From | To |
|---|---|
| `Step` | `Channel` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | yes | `none` |

Each source can have several targets and each target several sources. Cycles are allowed. A status change at one end does not affect the other.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

```yaml
nodes:
  - id: register-in-reta
    type: Step
    title: Register in the self-employed scheme
    description: File the registration online.
    url: https://www.example.org/register-in-reta
    status: needs_review
    relations:
      via:
        - {to: online}
  - id: online
    type: Channel
    title: Online
    description: Filed through the website of the agency.
    url: https://www.example.org/online
    kind: online
    status: needs_review
```
