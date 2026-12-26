# Delivery Comprehension Pack

Base: `99cb057283afb8fa0cd1d676560c5d4660227cf4` (`99cb057283afb8fa0cd1d676560c5d4660227cf4`)
Head: `6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0` (`6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0`)

Command: `python -m delivery.pack --base 99cb057283afb8fa0cd1d676560c5d4660227cf4 --head 6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0 --out . --source-root packages --examples examples-draft.json --tour tour.json --architecture-prose ARCHITECTURE.md --levels .git/delivery/levels-ir.json --business .git/delivery/business-ir.json --levels-diagram .git/delivery/levels-diagram --repo .`

Tool versions:
- griffe==2.4.1
- coverage==7.18.0
- diff-cover==11.0.5
- radon==5.1.0
- import-linter==2.17
- pydeps==3.0.9
- archify==3.3.4 (pinned 3dccf81688933b5a019b2487c806ccf2c54e840b)

## Section Status

| Section | Status | Reason |
| --- | --- | --- |
| Diagram | unavailable | No analysed source module changed in this range, so the levels diagram has no boxes to draw. |
| Business level | ok |  |
| Functional level | ok |  |
| Technical level | ok |  |

## Diagram

**Status:** unavailable -- No analysed source module changed in this range, so the levels diagram has no boxes to draw.

No analysed source module changed in this range, so the levels diagram has no boxes to draw.

## Business level

<a id="level-business"></a>

- You can now check the starting set of guidance with one command, which reports how many life events, procedures and steps it holds.
- The guidance now covers two life events, becoming self-employed and buying a used car, with the procedures each one involves and a review status on every entry.
- The check rejects unknown kinds of entry, links that point to nothing, and entries marked as approved without a reviewer, and says where the problem is and why.
- The check also rejects requirements that depend on each other in a circle, and conditions that rely on a detail about the person's situation that was never defined.
- The project team now has standard commands to check the quality and consistency of its work.
- A written analysis of the field was added.
- A shared list of the terms used to describe the guidance was added.
- Written explanations now describe each kind of entry in the guidance and how entries relate to one another.
- Automated tests were added to confirm that the guidance and its checks behave as expected.
- Usage terms were added for the project and for its guidance content.
- Review records for the two life events were added, showing what was checked against official sources.

### Examples

**Command:** `python -m delivery.examples --base 99cb057283afb8fa0cd1d676560c5d4660227cf4 --head 6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0 --repo . --input examples-input.json --out examples-out --setup pnpm install --frozen-lockfile --path-dir bin`

Base: `99cb057283afb8fa0cd1d676560c5d4660227cf4`
Head: `6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0`

#### Setup

Command:
```
pnpm install --frozen-lockfile
```

- base: exit 1

```
! Corepack is about to download https://registry.npmjs.org/pnpm/-/pnpm-12.30.1.tgz
Downloading the pnpm 12.30.1 binary for linux-arm64...
Error: ERR_PNPM_NO_PKG_MANIFEST

  × No package.json found in <WORKTREE>
```
- head: exit 0

#### validate-seed -- The new graph validate command checks the seed graph and reports how many life events, procedures and steps it holds.

Command:
```
test -f packages/graph-schema/bin/graph.ts || { echo 'graph validate: not available at this commit'; exit 1; }; node packages/graph-schema/bin/graph.ts validate graph/
```

**Before (base)**
```
graph validate: not available at this commit
```
exit code: 1 (timed out: False)

**After (head)**
```
OK graph 1.0.0 — 2 life events, 7 procedures, 13 steps, 0 errors
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### seed-life-events -- The graph now loads two life events with the procedures they involve, and each node carries a review status.

Command:
```
test -f packages/graph-schema/src/load.ts || { echo 'graph loader: not available at this commit'; exit 1; }; node --input-type=module -e 'import { loadGraph } from "./packages/graph-schema/src/load.ts";
const { nodes, edges } = (await loadGraph("graph")).model;
for (const e of nodes.filter((n) => n.type === "LifeEvent")) {
  console.log(`${e.id}: ${e.title}`);
  for (const x of edges.filter((x) => x.from === e.id && x.type === "involves")) console.log(`  involves ${x.to}`);
}
const count = {};
for (const n of nodes) count[n.status] = (count[n.status] ?? 0) + 1;
console.log("review status:", Object.entries(count).sort().map(([k, v]) => `${v} ${k}`).join(", "));'
```

**Before (base)**
```
graph loader: not available at this commit
```
exit code: 1 (timed out: False)

**After (head)**
```
becoming-self-employed: Empezar a trabajar por cuenta propia
  involves self-employed-registration
buying-a-used-car: Comprar un coche usado a un particular
  involves compulsory-motor-insurance
  involves used-car-transfer
review status: 2 needs_review, 83 ok
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### reject-structure -- Validation rejects unknown node types, dangling references and an ok status without a reviewer, giving file, line and reason.

Command:
```
test -f packages/graph-schema/bin/graph.ts || { echo 'graph validate: not available at this commit'; exit 1; }; for f in unknown-node-type dangling-reference ok-without-reviewer; do echo "## $f"; node packages/graph-schema/bin/graph.ts validate packages/graph-schema/test/fixtures/invalid/$f.yaml; echo "exit status: $?"; done
```

**Before (base)**
```
graph validate: not available at this commit
```
exit code: 1 (timed out: False)

**After (head)**
```
## unknown-node-type
packages/graph-schema/test/fixtures/invalid/unknown-node-type.yaml:3 nodes[0].type: unknown node type "Widget"; valid types: LifeEvent, Procedure, Step, Document, FormOrFee, Requirement, Agency, Channel, Norm, Article, OfficialPage
exit status: 1
## dangling-reference
packages/graph-schema/test/fixtures/invalid/dangling-reference.yaml:12 nodes[0].relations.precedes[0].to: no node has the id "step-missing"
exit status: 1
## ok-without-reviewer
packages/graph-schema/test/fixtures/invalid/ok-without-reviewer.yaml:9 nodes[0].status: status "ok" requires "reviewer"
exit status: 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### reject-rules -- Validation rejects requirement cycles and conditions that use an undeclared situation variable.

Command:
```
test -f packages/graph-schema/bin/graph.ts || { echo 'graph validate: not available at this commit'; exit 1; }; for f in cycle-requires undeclared-variable; do echo "## $f"; node packages/graph-schema/bin/graph.ts validate packages/graph-schema/test/fixtures/invalid/$f.yaml; echo "exit status: $?"; done
```

**Before (base)**
```
graph validate: not available at this commit
```
exit code: 1 (timed out: False)

**After (head)**
```
## cycle-requires
packages/graph-schema/test/fixtures/invalid/cycle-requires.yaml:13 nodes[0].relations.requires[0]: cycle procedure-a → procedure-b → procedure-a
exit status: 1
## undeclared-variable
packages/graph-schema/test/fixtures/invalid/undeclared-variable.yaml:15 nodes[0].condition.var: undeclared variable "has-nmber"; declared variables: has-number
exit status: 1
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### make-checks -- A Makefile now provides lint and type checking for the monorepo.

Command:
```
make -s lint typecheck >/dev/null 2>&1; s=$?; echo "make lint typecheck: exit status $s"; exit $s
```

**Before (base)**
```
make lint typecheck: exit status 2
```
exit code: 2 (timed out: False)

**After (head)**
```
make lint typecheck: exit status 0
```
exit code: 0 (timed out: False)

**Verdict:** changed


##### PR coverage

**Command:** `python -m app.vcs.release_range --repo . --params release-range-params.json`

Executed: 8/14 PRs have an executed example or verified new-surface evidence; 6/14 no behaviour change or no executable example; 0/14 not covered.

| PR | Title | Example id(s) / reason |
| --- | --- | --- |
| 26 | Monorepo skeleton, Makefile and base CI | make-checks |
| 27 | Field analysis I: four domains, ≥ 16 procedures | Documentation only: the field analysis of procedures has no program behaviour to run. |
| 28 | Field analysis II: ≥ 3 more domains, ≥ 30 total, gaps and life-event list | Documentation only: it extends the field analysis with more domains, gaps and life events. |
| 29 | Vocabulary registry 1.0.0 as data, with parser | validate-seed, reject-structure |
| 30 | Vocabulary docs: one page per type, changelog | Documentation pages and changelog for the vocabulary; no program behaviour changes. |
| 31 | Formal schema, position-aware loader, structural validation | reject-structure |
| 32 | graph validate CLI, wired into the harness | validate-seed |
| 33 | Graph rules: cycles, situation variables, conditions | reject-rules |
| 34 | Seed: shared identity procedures and self-employed registration | seed-life-events, validate-seed |
| 35 | Seed: buying a used car | seed-life-events, validate-seed |
| 36 | ✅ test: open/closed regression and epic acceptance tests | Adds regression and acceptance tests only; users see no behaviour change. |
| 39 | Licences: AGPL-3.0-or-later for the code, CC BY-SA 4.0 for the graph | Licence texts and manifest licence fields only; no program behaviour changes. |
| 40 | Human review sign-off of the seed: checklists, reviewer and status | seed-life-events |
| 42 | docs(graph): correct the seed texts that did not match their official page | Corrects seed texts that did not exist at base, so a base/head run cannot show the correction apart from the new seed. |

Next: [Functional level](#level-functional).

## Functional level

<a id="level-functional"></a>


New dependencies:
- `@eslint/js` (`package.json`)
- `eslint` (`package.json`)
- `typescript` (`package.json`)
- `typescript-eslint` (`package.json`)
- `vitest` (`package.json`)
- `@types/node` (`packages/graph-schema/package.json`)
- `ajv` (`packages/graph-schema/package.json`)
- `yaml` (`packages/graph-schema/package.json`)

Next: [Technical level](#level-technical).

## Technical level

<a id="level-technical"></a>

**other files**

- `.github/workflows/ci.yml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b803fcb7f17ed9235f1e5cb1fcd2f5d3b2838429d4368ae4c57ce4436577f03f)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `.gitignore` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-bc37d034bad564583790a46f19d807abfe519c5671395fd494d8cce506c42947)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `LICENSE` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-c693279643b8cd5d248172d9c22cb7cf4ed163a3c98c8a3f69c2717edd3eacb7)) ([PR #39](https://github.com/casvei/ventanilla/pull/39))
- `Makefile` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-76ed074a9305c04054cdebb9e9aad2d818052b07091de1f20cad0bbac34ffb52)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `README.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b335630551682c19a781afebcf4d07bf978fb1f8ac04c6bf87428ed5106870f5)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `docs/evidence/becoming-self-employed.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-9e969975c7d81a662ae885ec3ec465e958bad607c43111b7e79690c411e28296)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `docs/evidence/buying-a-used-car.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-74df840c05f43948080cb72bca3076ff9ea19136517caface533852fc359f820)) ([PR #35](https://github.com/casvei/ventanilla/pull/35))
- `docs/field-analysis.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-400a18ad667382e1efecf898893adbe988f6d4373d5f2f4d8e38ca869484d3db)) ([PR #27](https://github.com/casvei/ventanilla/pull/27))
- `docs/graph/CHANGELOG.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-4ddbca53bb1dc651699c422a4bb54f396226265b60fdcbfb08d957db3bc0a8ca)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/README.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-6b329b76d31a84a2802db519a6db8f38fa38c4e7e1b857a952d9f9714814b441)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/format.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-be59c14541a3349927388c086ec5069e84b2e07bc63713ace966040a0fe398e9)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `docs/graph/nodes/Agency.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-61286c7f3b47fdabd75ec8a8b8dd391131981309c00cd7b887caf600ebcc55dd)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Article.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-5606c0ff766803923f8b534e086fd03c978c7549dab92b9e8e4440e9bc5479b1)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Channel.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-1912dbeb91a4b3163c6f936a2b2e5bc5f8255fc6a7cd8c036a77e21d18a45060)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Document.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b89a97ee75ef6592ae5fd387b2d264c0bffdccc6f6c1f257a202000f6ce5a7a0)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/FormOrFee.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-fbdc82390b400f3fc2a07ef18c3b9ef55811166616242afc0a7b7b23dfcb57d3)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/LifeEvent.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b45a40a4f75973ac55e151f0ea5c83c91efd1821781fca687a5f83842c85fe22)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Norm.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-067522fda67f5313db1e1e7759b8d34b596dcb55f08e2462ee3b0858304a72bf)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/OfficialPage.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-946a9ed4c305fff6811a3c62e659a8c86e7962051ffbf0c2b31fe8d72004329f)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Procedure.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2b85c79ef6a064de80031d6edceb1687e8b866bdda6817b9c499d116639af80b)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Requirement.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-c5cf3e44a8ab1ae55214dcd0843d6675f6ff61d069ba8b251ec8b1051c1fc850)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/nodes/Step.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-37f677f507ceb353545d6c78891145e5dc1cde8bb24e9261e1722bdb38674943)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/README.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b364fb424534236076f6dc2260b9a7e9ce14a8875f342e39c8a1357e849fd240)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/applies_if.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-cf88bc03b38a444b916c6476121046e4063521e5cadaa85c93a93286c7b32a3e)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/competence_of.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-501ff5ec82d99162d921b43710b8e789f47a294d4fec31396afb00ac895af73a)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/done_at.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-152f9f589cf6b8d81f0fe444e01a37eacc41d29f516f7c08ea0e1b8bd9158de6)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/has_step.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2caac87d78efd8e1cd45e9cad7c5227518e0ac16650e602833ddf222de34c7b3)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/involves.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-73b76fdfc415db499e078ef039ff29c1b9c9fedfeec52103076cb4ba75aeb75b)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/part_of.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-5ed63b4abb5715ff1fe05593e9786e24b4ed00110379384f3b348e59aa7130ff)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/precedes.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-7704d1bcdb0cc2a0dc362068b2ab96e3c55a45f6e11fa6b705d1bbe5d75cf059)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/regulated_by.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2764e92220b48087d4773615f7d21799f20e34ba263fedc59f7063eac262b3f6)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/requires.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b6fc881300ceddb03a247a88b39c40f1a7fc8c81d499d7efab395d35188085cd)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/triggers_obligation.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-39025b4208578753f978007a20aaf1e4aaeefb532f51125362ec6a74474bf044)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/relations/via.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-fcba5acacc6d381b188d5e22cf25fe78c716329a02741656112be645b9136886)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `docs/graph/schema-1.0.0.json` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-0877a487a2fb2fe0140b596702a68288001d19e659180e8b52e69907af001543)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `docs/review/README.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-e708b577669fbd578dee31d37a218efe0602cd68bd031a5a35caab0180d2a2b2)) ([PR #40](https://github.com/casvei/ventanilla/pull/40))
- `docs/review/becoming-self-employed.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-15afa7bbe994ba31b7c0a33ec72ef11cb2c08910c12a0383beffee24b19b2bc3)) ([PR #40](https://github.com/casvei/ventanilla/pull/40))
- `docs/review/buying-a-used-car.md` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-f51e878be46951a5ee6659ed8fbc9c913acf44c962a62c0b52fe8dfd3ac42b16)) ([PR #40](https://github.com/casvei/ventanilla/pull/40))
- `eslint.config.mjs` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-9601a8f6c734c2001be34a2361f76946d19a39a709b5e8c624a2a5a0aade05f2)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `graph/LICENSE` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-451ac9690b1f00c7f7162ee94362250704229e7425e2bfaa14ca2977ea446aa4)) ([PR #39](https://github.com/casvei/ventanilla/pull/39))
- `graph/becoming-self-employed.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-4336909dfaf2bc395326ab7f1d522ede1663c7f6d0e6ad26b0928469599626a5)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `graph/buying-a-used-car.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-a62d943c05ad46573a2d1100b635f62415bb2088e85dbe0a0690a9c8e4772c3b)) ([PR #35](https://github.com/casvei/ventanilla/pull/35))
- `graph/electronic-identification.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-17492a58d2f3ee9b3bda8c87334fe43620bf6f35f6a2e9d09545de3ecd26c3bb)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `graph/self-employed-norms.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-044a636b08ee54e0392d62ba71e5a4ce05bf28b16fffc8777280472587bc5ada)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `graph/self-employed-obligations.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-0b5625c23ac51ce77e3c6bc974279989967372882def47409c46ba1891a553ab)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `graph/vehicle-norms.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-0c96c313c80937a2ccfafdfc52420041c0c417282e098350ae928352e6979234)) ([PR #35](https://github.com/casvei/ventanilla/pull/35))
- `graph/vocabulary.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-958fb54ba986dcd7a9162d4f7ed85ab981d9679823bcaed43928adf5d8dc3622)) ([PR #29](https://github.com/casvei/ventanilla/pull/29))
- `package.json` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-7ae45ad102eab3b6d7e7896acd08c427a9b25b346470d7bc6507b6481575d519)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `packages/graph-schema/bin/graph.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-84319f2f83347dc9e7c041c33d7472d0d399ffe9fcad0293d0ca182a52284f7a)) ([PR #32](https://github.com/casvei/ventanilla/pull/32))
- `packages/graph-schema/package.json` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-dfc4af6ebd19ccf2040a17c9a8b1d71642d3ae9b7e3385dcca2e89713e8044df)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `packages/graph-schema/src/conditions.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-ed33be64a6ffa086ffcbc258960ed92814ea55302f6b593afe41d1ed60165d5a)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/src/cycles.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-96363bcfc1a2b7a76096c08269e16a8d8e0473747f3bc288e1c927187a2efd3e)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/src/index.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-22848ec406ebcd468bb5669c5b2fc49eaf9341ae75e84ccfab831cbad199ec1d)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `packages/graph-schema/src/load.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-993cc94b1ddaa0937a6b861576a2eb72f0dc8c5397d03e1b1eddf28fcf2143d8)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/src/schema.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-afca4920ae73abf843eeaeebc8ef216a8c87a3f4672001626bbd2b06b24b936c)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/src/source.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-7573469d207c6fa421ac12d7c4770d91e49d606a7a31e13017bcad860eb472c2)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/src/validate.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-36b0029f33b1ba8378a7afa9f05b856a140608f69f7997fc29123af8d0dfa143)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/src/vocabulary.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-3a095003a80fb8f5340198fd59865aead3adc7af8d535b7d058eb4175b30c9d6)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/acceptance.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b7400fb00e13decc74a67cb0b228bec5830661f60ed2f14fd70fa6bc69a5d98d)) ([PR #36](https://github.com/casvei/ventanilla/pull/36))
- `packages/graph-schema/test/cli.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-52e283ad285833a0e1517090940d9448d8eff66e3f589e73f3f3c71803cd8394)) ([PR #32](https://github.com/casvei/ventanilla/pull/32))
- `packages/graph-schema/test/docs.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-e53c39106c63fc6bd0047246a86aa287129f7dc480b9f1580cff430dc9304810)) ([PR #30](https://github.com/casvei/ventanilla/pull/30))
- `packages/graph-schema/test/fixtures/invalid/bad-id.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2a82256baa9b76fc348771a8a02034332fee6c255fb70e2a7f0df3ee76387acb)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/bad-scope-code.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-3c1de2910ca815a70f792db2801cf3bf96610b35cfa836d9a99c892f72f2b098)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/cardinality-exceeded.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-0f903586527682123e8755870a68654fa8a0ccfaf565cc68116734cd46886262)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/cycle-precedes.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-1b1f7095e26341f8f56d4b46fb550464e11d2baefad58b4848b21c2b8447ba07)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/cycle-requires.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2c26089794c3ddfe571ff613920d8b79ee945d035d37e43e6b25e9423f5c6f88)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/cycle-self-loop.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-02db3a9415de0a3d54c3d053ab6f98afdfdb5345734dfbcedb71d752ccff4c04)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/dangling-reference.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2245c08526cf1d61b0c7916fa23ca97cfeb93b3d3333499b6daf2507dadf50c9)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/disallowed-endpoints.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-539472ce903cce5eeec55557e598439ec88c8121bd443e171abfb554468c20c5)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/duplicate-id.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-d9af63eacbd3f5d6478bc33c22508e4ecd9cb900380e6b11dbf3b900f2460197)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/duplicate-variable.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-9f2e6cb2c82d438956a8b84ff86424bf9c6a6d7f4d6e7c07b5e21dc62a5a19a8)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/empty-and.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-fb7ab15da78593b261088d1aba30825ec1c73abde083c5ba3e957b0be752e5fb)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/empty-or.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-77946cdb9a90a7286f32133d91f37bd71b7cdc71d92a1c9d421f677205b79dad)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/fallback-equals-url.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-5ad50d1dd4083916bbc38a5de0db1063113a524d4ff1c6d92f54feec8a0dc7f8)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/missing-fallback-url.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-55f6957f1a197695cab33e0e03a4ce203d7451c1844413fffb2b2005e5bcf50b)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/missing-locator.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-ed51904323325b061e008e8a4c7eff3dbc801825fa015f1b7b27cf1063cd79ff)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/missing-required-field.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-63bbbfa7bdf73b540b7b84b83524f575bcbefb648364d3f28ac1886d06da3ddc)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/missing-url.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-ea9f9e02e2d78a27573d212d8248d9e3af6bcda7e13a3ea08179765db9047970)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/ok-without-last-verified.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-bc5f122389d70c72a3eaa2b6ceb4c3425f12fa62aff33dcccf7c36b92d3c6993)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/ok-without-reviewer.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-759ae33d654f3a9af6e0b0016c69dcd42e1e22280353e94b2bb53d8d731a8a62)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/single-target-one-of.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-aa0019eba0d17ad8af085dae446af2d18d13cf2f9a20d9a8a8a56d5f335361ed)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/undeclared-variable.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-4bca32eec9e61a7f336114ed8890cdea365911a1ada7a50ca3ca483d33a9cf39)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/unknown-edge-field.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-e9dcb28af4ac77febd20baa5b83ac301de0bd517671f6d36d799782e47afe5d0)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/unknown-field.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-3776c031470dcf20e546d4d8fe4496de2389a23009ce3209dc1555f8b28fc58c)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/unknown-node-type.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-ac7471735125002cac7129b9df860cb6673bbb6c177c2a6ce38b6d62efef8b8e)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/unknown-operator.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-f3c651e0bc0aa48a60e4e35df11d50a6d79526443876c7079aebd030c614a188)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/unknown-relation-type.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-aa9011eee33dac3222e05aba6e6473b572901e6cf06d4fa49f96c64aef7d5307)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/unknown-status.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2246666825ac5f1ca13d9803042e6920209142c8a18829c355d7b0f1f3ab44cb)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/url-not-https.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-f34fd0be52962433b21e1fd22486fedca3f7a225b6c4fbcd5641c6a22c1ce7cf)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/invalid/value-outside-boolean.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-01d8162b07b66637af15fd3ec62bbcc93ff9a2871de5c4f2b1e380399fd63ccc)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/value-outside-enum.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-dce1048cbf53b82cd7f85c0865efaf83abcbf6f04cc94992d455fac74bd75911)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/fixtures/invalid/wrong-value-type.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-df4e10a38bcd7d8fae21dc8d59ecd8ba696b60a1d7ef0a951af33d9b1205831e)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/seed-self-employed.json` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-8cf25b8a042b5f4b4b859d826a05550c559d138ed2aec70f953be7efb63fa1e4)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `packages/graph-schema/test/fixtures/seed-used-car.json` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-f6bf741f0574dfb1610aada9bc508533c4e9d0ad3c0a86dae5ad03ad8dcaccc3)) ([PR #35](https://github.com/casvei/ventanilla/pull/35))
- `packages/graph-schema/test/fixtures/valid/complete.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-5a0f9ef450abc7cb73375c0c07b5eca6caaecf5fa7b26490108c3d8253faeba5)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/fixtures/valid/conditions.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-a839f8e031fa017fd0ae398b028bfc7f5433deca368a80729c910599bf1a6341)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/helpers.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-b0c24b9dae3fc40baf18f5ad55fd742e8bbfb17cdfe54ba60b44ae247a35e88f)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/licenses.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2673f4022caa24496e587d5d2d8f9d850d6128a242c25efe7b664f0acd236136)) ([PR #39](https://github.com/casvei/ventanilla/pull/39))
- `packages/graph-schema/test/load.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-44ab9ae5fcc79f5c01832960ccdb0ac93441b3377097cd03a0c5fa57d5a3962e)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/review-checks.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-86b8594fdd09beaacd0675378cccaaba05a60d270b431ece1fd4faf823a776c5)) ([PR #40](https://github.com/casvei/ventanilla/pull/40))
- `packages/graph-schema/test/review.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-d045ebe42a8560b31ec47a3e0726878cebe447a8343f2a194160e206afef87fe)) ([PR #40](https://github.com/casvei/ventanilla/pull/40))
- `packages/graph-schema/test/rules.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-e88605b9524fa7d01e7f6e5319cbee98686334d733584e6a4586baf495fd5554)) ([PR #33](https://github.com/casvei/ventanilla/pull/33))
- `packages/graph-schema/test/schema.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-a1af6c481e29b4b6ab4705ebe149173e7aaf652f5e305caf0c7e627f875a712a)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/seed-self-employed.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-2e0daaea205cc7b764078cbc1dd4e97b73b21cdcec557234706dc0a22c1a4ef0)) ([PR #34](https://github.com/casvei/ventanilla/pull/34))
- `packages/graph-schema/test/seed-used-car.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-5ed5de37f59f4c3c168df6ad145b3cfdfd1aafe2e0a2a8a9205bab888eebc2a1)) ([PR #35](https://github.com/casvei/ventanilla/pull/35))
- `packages/graph-schema/test/validate.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-15dd636c298c2dcebcb069b65274f30e799865fced8035927851612ffe85da12)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/vocabulary-duplicates.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-544483f46b8affd079c6353d4bb9b9e5bd17fcf8f47780f06965e6a53567d67a)) ([PR #31](https://github.com/casvei/ventanilla/pull/31))
- `packages/graph-schema/test/vocabulary.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-274f4c0ded98163640f2a5543fede635e96ae14cf94668d0838b7e161a4df699)) ([PR #29](https://github.com/casvei/ventanilla/pull/29))
- `packages/graph-schema/tsconfig.json` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-4b6d17feb386cf435ca8f152555cc67a04f26a2148fc6e8bc58eb3542c1e6ac1)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `pnpm-lock.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-32824c984905bb02bc7ffcef96a77addd1f1602cff71a11fbbfdd7f53ee026bb)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))
- `pnpm-workspace.yaml` ([diff](https://github.com/casvei/ventanilla/compare/99cb057283afb8fa0cd1d676560c5d4660227cf4...6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0#diff-18ae0a0fab29a7db7aded913fd05f30a2c8f6c104fadae86c9d217091709794c)) ([PR #26](https://github.com/casvei/ventanilla/pull/26))

### API Changes

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Diff Coverage

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Complexity Delta

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Layers

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

### Reading Tour and ARCHITECTURE.md

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs tour --base 99cb057283afb8fa0cd1d676560c5d4660227cf4 --head 6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0 --repo . --tour tour.json --source-root packages`

- `graph/vocabulary.yaml:63`
- `graph/buying-a-used-car.yaml:9`
- `packages/graph-schema/src/validate.ts:215`
- `packages/graph-schema/bin/graph.ts:56`
- `docs/review/README.md:9`

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs architecture --base 99cb057283afb8fa0cd1d676560c5d4660227cf4 --head 6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0 --repo . --out ARCHITECTURE.md --existing ARCHITECTURE.md --source-root packages`

`ARCHITECTURE.md` generated at `ARCHITECTURE.md`.

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs claims --base 99cb057283afb8fa0cd1d676560c5d4660227cf4 --head 6a907fea6e2aa1f7b7ea07adcd9ee0fcf0cb3ab0 --repo . --file ARCHITECTURE.md --source-root packages`

`ARCHITECTURE.md` claim check: all claims verified.

### Module dependency diagram

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

