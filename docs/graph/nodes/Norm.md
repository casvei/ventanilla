# Norm

A law, decree or order.

## Fields

| Field | Type | Required | Values |
|---|---|---|---|
| `boe_id` | text | no | - |

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

## Example

```yaml
nodes:
  - id: rdl-8-2015
    type: Norm
    title: Royal Legislative Decree 8/2015
    description: Consolidated text of the General Social Security Law.
    url: https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724
    boe_id: BOE-A-2015-11724
    status: needs_review
```
