# OfficialPage

A web page of an official source.

## Fields

No own fields.

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: required

Why it is required: [second official source](../../field-analysis.md#second-official-source).

## Example

```yaml
nodes:
  - id: self-employed-guide-page
    type: OfficialPage
    title: Self-employment guide
    description: Social Security guide for self-employed workers.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    fallback_url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo
    status: needs_review
```
