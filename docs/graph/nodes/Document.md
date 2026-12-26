# Document

A document a step needs.

## Fields

No own fields.

[Common fields](../README.md#common-fields) apply too.

`fallback_url`: optional

## Example

```yaml
nodes:
  - id: identity-document
    type: Document
    title: Identity document
    description: DNI or NIE.
    url: https://www.example.org/identity-document
    status: needs_review
```
