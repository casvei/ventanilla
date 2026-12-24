# Requirement

A condition under which the node that points to it applies.

## Fields

| Field | Type | Required | Values |
|---|---|---|---|
| `condition` | condition | yes | - |

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

`condition` is written with situation variables: see [Conditions](../format.md#conditions).

## Example

```yaml
variables:
  - id: has-social-security-number
    question: ¿Tienes ya número de la Seguridad Social?
    type: boolean
nodes:
  - id: no-social-security-number
    type: Requirement
    title: No Social Security number
    description: Applies to people who do not have a number yet.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    condition: {var: has-social-security-number, equals: false}
    status: needs_review
```
