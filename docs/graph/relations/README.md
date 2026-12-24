# Relation fields

Fields that any edge of any [relation type](../README.md#relation-types) may carry.

| Field | Type | Required | Values |
|---|---|---|---|
| `one_of` | text | no | - |

## `one_of`

Edges as alternatives:

- Edges with the same source node, relation type and `one_of` value are alternatives: one of their targets is enough.
- Edges without `one_of` all count: every target is needed.
- The name is local to the source node and relation type. The same name elsewhere is a different group.

## Example

Cl@ve or a digital certificate is enough.

```yaml
nodes:
  - id: self-employed-registration
    type: Procedure
    title: Registration as self-employed
    description: Tax census and Social Security registration.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo
    fallback_url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    status: needs_review
    relations:
      requires:
        - {to: clave-registration, one_of: identification}
        - {to: digital-certificate, one_of: identification}
  - id: clave-registration
    type: Procedure
    title: Registration in Cl@ve
    description: Obtain Cl@ve.
    url: https://www.example.org/clave-registration
    fallback_url: https://www.example.org/clave-registration-fallback
    status: needs_review
  - id: digital-certificate
    type: Procedure
    title: Digital certificate
    description: Obtain a digital certificate.
    url: https://www.example.org/digital-certificate
    fallback_url: https://www.example.org/digital-certificate-fallback
    status: needs_review
```
