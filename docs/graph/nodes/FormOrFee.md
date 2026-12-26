# FormOrFee

An official form, or a fee or tax payment.

## Fields

| Field | Type | Required | Values |
|---|---|---|---|
| `code` | text | no | - |

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

## Example

```yaml
nodes:
  - id: modelo-036
    type: FormOrFee
    title: Modelo 036
    description: Tax census declaration.
    url: https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/darme-alta-censo-empresarios-profesionales-retenedores.html
    code: "036"
    status: needs_review
```
