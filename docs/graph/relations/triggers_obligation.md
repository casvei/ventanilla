# triggers_obligation

Completing the first procedure creates the duty to do the second.

## Endpoints

| From | To |
|---|---|
| `Procedure` | `Procedure` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | yes | `none` |

Each source can have several targets and each target several sources. Cycles are allowed. A status change at one end does not affect the other.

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
      triggers_obligation:
        - {to: vat-quarterly-return}
  - id: vat-quarterly-return
    type: Procedure
    title: Quarterly VAT return
    description: Declare VAT every quarter.
    url: https://www.example.org/vat-quarterly-return
    fallback_url: https://www.example.org/vat-quarterly-return-fallback
    status: needs_review
```
