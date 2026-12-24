# regulated_by

The article regulates the procedure.

## Endpoints

| From | To |
|---|---|
| `Procedure` | `Article` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | yes | `target_to_source` |

Each source can have several targets and each target several sources. Cycles are allowed. `target_to_source`: the target's status affects the source.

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
      regulated_by:
        - {to: rdl-8-2015-art-305}
  - id: rdl-8-2015-art-305
    type: Article
    title: Royal Legislative Decree 8/2015, article 305
    description: Who must join the self-employed scheme.
    url: https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724
    status: needs_review
```
