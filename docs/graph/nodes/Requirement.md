# Requirement

A condition under which the node that points to it applies.

## Fields

| Field | Type | Required | Values |
|---|---|---|---|
| `condition` | condition | yes | - |

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

The syntax of `condition` is not defined yet.

## Example

```yaml
nodes:
  - id: no-social-security-number
    type: Requirement
    title: No Social Security number
    description: Applies to people who do not have a number yet.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    condition: The person has no Social Security number yet  # condition syntax is not defined yet
    status: needs_review
```
