# requires

A document, form or fee needed, or a prerequisite procedure.

## Endpoints

| From | To |
|---|---|
| `Step` | `Document` |
| `Step` | `FormOrFee` |
| `Procedure` | `Procedure` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | no | `target_to_source` |

Each source can have several targets and each target several sources. Cycles over this relation are forbidden. `target_to_source`: the target's status affects the source.

In the example, Cl@ve or a digital certificate is enough: both edges have `one_of: identification`.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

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
