# involves

The life event involves the procedure.

## Endpoints

| From | To |
|---|---|
| `LifeEvent` | `Procedure` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | yes | `none` |

Each source can have several targets and each target several sources. Cycles are allowed. A status change at one end does not affect the other.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

```yaml
nodes:
  - id: becoming-self-employed
    type: LifeEvent
    title: Becoming self-employed
    description: Starting to work on your own account.
    url: https://www.example.org/becoming-self-employed
    status: needs_review
    relations:
      involves:
        - {to: self-employed-registration}
  - id: self-employed-registration
    type: Procedure
    title: Registration as self-employed
    description: Tax census and Social Security registration.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo
    fallback_url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    status: needs_review
```
