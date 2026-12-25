# Review procedure

Signed by the repository owner, by merging the delivery pull request from `main` to `production`.

## Before you review

Read the checklist of the life event: one row per node, what each node states, the official page it cites, and the check date. Then read the Open items section.

## Status

- `ok`: every claim in the node's title, description, `deadline_text`, `code` and `condition` was found in an official page that the graph cites, not only one of the node or of its edges. A page that is not the node's `url` is named in the row with its URL. For a law, read the whole cited article or annex; for a `Norm` node its official title is enough. The node has `reviewer` and `last_verified`.
- `needs_review`: some claim is not confirmed, is wrong, or its page could not be read. No `reviewer`. The date stays at the last check.
- On `main`, an `ok` node is a proposal until the delivery merge into `production`.

## Wrong claim or open item

- Do not correct a wrong claim in the checklist. Keep the node `needs_review` and write what is wrong in its Open items bullet, with the page where a person can check it.
- Fix the graph text in its own change, then review the node again.
- A shared node (for example `clave-registration`) appears in each checklist that reaches it; keep its status and bullet the same in every file.

## Repeat for a new life event

1. Create `docs/review/<life-event-id>.md` with one table and the header `| Node | Type | Status | What it states | Official page | Checked on |`, one row per reachable node.
2. Add an `## Open items` section: one bullet per `needs_review` node, or `None.` when there is none.
3. Download each distinct official page once, read it (for a law, the cited article or annex), and check every claim of each node against it.
4. Set `status`, `reviewer` and `last_verified` only in the node's yaml lines. Do not change node text or the vocabulary.
5. Run `make test`, `make harness` and `pnpm graph validate graph/`.
