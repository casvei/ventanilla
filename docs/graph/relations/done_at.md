# done_at

The step is done or documented at the page.

## Endpoints

| From | To |
|---|---|
| `Step` | `OfficialPage` |

## Behaviour

| Cardinality | Cycles allowed | Propagation |
|---|---|---|
| `many_to_many` | yes | `target_to_source` |

Each source can have several targets and each target several sources. Cycles are allowed. `target_to_source`: the target's status affects the source.

Edge fields such as `one_of`: [relation fields](README.md).

## Example

```yaml
nodes:
  - id: register-in-reta
    type: Step
    title: Register in the self-employed scheme
    description: File the registration online.
    url: https://www.example.org/register-in-reta
    status: needs_review
    relations:
      done_at:
        - {to: self-employed-registration-page}
  - id: self-employed-registration-page
    type: OfficialPage
    title: Self-employment registration page
    description: Social Security page for the registration.
    url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo
    fallback_url: https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia
    status: needs_review
```
