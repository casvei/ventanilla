# Channel

A way of carrying out a step.

## Fields

| Field | Type | Required | Values |
|---|---|---|---|
| `kind` | enum | yes | `clave`, `certificate`, `appointment`, `in_person`, `online`, `phone`, `post` |

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

## Example

```yaml
nodes:
  - id: online
    type: Channel
    title: Online
    description: Filed through the website of the agency.
    url: https://www.example.org/online
    kind: online
    status: needs_review
```
