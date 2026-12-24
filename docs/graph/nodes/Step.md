# Step

One action within a procedure.

## Fields

| Field | Type | Required | Values |
|---|---|---|---|
| `deadline_text` | text | no | - |

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

- `deadline_text` is plain text. It is never calculated.
- The result of a step goes in its `description`.

## Example

```yaml
nodes:
  - id: register-in-reta
    type: Step
    title: Register in the self-employed scheme
    description: File the registration online. The result is that you are registered in the scheme.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo
    deadline_text: Before the activity starts, and no more than 60 days ahead.
    status: needs_review
```
