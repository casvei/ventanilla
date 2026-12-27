# Delivery Comprehension Pack

Base: `ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476` (`ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476`)
Head: `8d147dbecf2a30f29a9d0200a30ae67a49e25ae8` (`8d147dbecf2a30f29a9d0200a30ae67a49e25ae8`)

Command: `python -m delivery.pack --base ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476 --head 8d147dbecf2a30f29a9d0200a30ae67a49e25ae8 --out . --source-root packages --examples examples-draft.json --tour tour.json --architecture-prose ARCHITECTURE.md --levels .git/delivery/levels-ir.json --business .git/delivery/business-ir.json --levels-diagram .git/delivery/levels-diagram --repo .`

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

- A new command shows the notebook for a procedure: open questions, what you need beforehand, the steps with their official pages, and your obligations.
- Answering a question changes which steps are listed and removes that question from the pending ones.
- Your answers and ticked steps can be saved as one line of text and read back later.
- You can compare two versions of the official information and see which steps of a procedure were added, removed, withdrawn, reworded or changed status.
- Asking for a procedure that does not exist shows an error message listing the available ones.
- Steps and prerequisites that have been withdrawn are no longer listed as things to do.
- New documentation explains what the notebook contains, the rules behind it and its limits, including that saved text holds personal answers and should be shared with care.
- The project's front page still says in one place that this feature is only partly built, although the same page now describes its commands.

### Examples

**Command:** `python -m delivery.examples --base ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476 --head 8d147dbecf2a30f29a9d0200a30ae67a49e25ae8 --repo . --input examples-input.json --out examples-out --setup pnpm install --frozen-lockfile --path-dir bin`

Base: `ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476`
Head: `8d147dbecf2a30f29a9d0200a30ae67a49e25ae8`

#### Setup

Command:
```
pnpm install --frozen-lockfile
```

- base: exit 0
- head: exit 0

#### notebook -- A new `pnpm path <procedure>` command prints the notebook of a procedure, with its steps and official pages.

Command:
```
pnpm -s path digital-certificate
```

**Before (base)**
```

--- stderr ---
Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL

  × Command "path" not found
```
exit code: 1 (timed out: False)

**After (head)**
```
Certificado electrónico de persona física (digital-certificate) — graph 1.0.0

Steps:
1. Solicitar, acreditar la identidad y descargar el certificado
   En la modalidad presencial: preparar el equipo, pedir el certificado por internet, acreditar la identidad en una oficina con el código de solicitud y descargarlo. El resultado es el certificado instalado.
   Official page: Solicitar, acreditar la identidad y descargar el certificado — https://www.sede.fnmt.gob.es/certificados/persona-fisica/obtener-certificado-software
   Fallback: https://www.sede.fnmt.gob.es/certificados/persona-fisica
--- stderr ---
$ node packages/path/bin/path.ts digital-certificate
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### answers -- Answering a question with `--answers` changes which steps the notebook lists and removes the pending question.

Command:
```
for a in false true; do out=$(pnpm -s path self-employed-registration --answers has-social-security-number=$a 2>&1) || { echo "$out"; exit 1; }; echo "has-social-security-number=$a"; echo "$out" | grep -E '^([0-9]+\.|Pending questions:|- ¿)'; done
```

**Before (base)**
```
Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL

  × Command "path" not found
```
exit code: 1 (timed out: False)

**After (head)**
```
has-social-security-number=false
1. Presentar la declaración censal de alta
2. Pedir el número de la Seguridad Social
3. Solicitar el alta en el RETA
has-social-security-number=true
1. Presentar la declaración censal de alta
2. Solicitar el alta en el RETA
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### state -- A notebook's answers and ticked steps can be encoded as one line of text and decoded back to JSON.

Command:
```
out=$(pnpm -s path encode self-employed-registration --answers has-social-security-number=true --checked file-census-registration 2>/dev/null) || { pnpm -s path encode self-employed-registration; exit 1; }; echo "${out:0:40}..."; pnpm -s path decode "$out" 2>/dev/null | head -12
```

**Before (base)**
```

--- stderr ---
Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL

  × Command "path" not found
```
exit code: 1 (timed out: False)

**After (head)**
```
1.eyJwIjoic2VsZi1lbXBsb3llZC1yZWdpc3RyYX...
{
  "procedure": "self-employed-registration",
  "answers": {
    "has-social-security-number": true
  },
  "steps": [
    {
      "id": "file-census-registration",
      "checked": true,
      "content_hash": "1ac74a7755323064",
      "status_hash": "488bdcb81aee8d83"
    },
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### diff -- `pnpm path diff` reports which steps of a procedure changed between two versions of the graph.

Command:
```
rm -rf tmp-new-graph; cp -r graph tmp-new-graph; sed -i 's/Nivel básico: por internet/Nivel básico: solo por internet/' tmp-new-graph/electronic-identification.yaml; pnpm -s path diff graph tmp-new-graph clave-registration; s=$?; rm -rf tmp-new-graph; exit $s
```

**Before (base)**
```

--- stderr ---
Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL

  × Command "path" not found
```
exit code: 1 (timed out: False)

**After (head)**
```
Registrarse en Cl@ve (register-in-clave): modified
--- stderr ---
$ node packages/path/bin/path.ts diff graph tmp-new-graph clave-registration
```
exit code: 0 (timed out: False)

**Verdict:** changed

#### unknown-procedure -- Asking for a procedure that does not exist fails with a message that lists the available ones.

Command:
```
pnpm -s path no-such-procedure
```

**Before (base)**
```

--- stderr ---
Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL

  × Command "path" not found
```
exit code: 1 (timed out: False)

**After (head)**
```

--- stderr ---
$ node packages/path/bin/path.ts no-such-procedure
unknown procedure "no-such-procedure"; available procedures: clave-registration, compulsory-motor-insurance, digital-certificate, income-tax-instalment, self-employed-registration, used-car-transfer, vat-quarterly-return
[ELIFECYCLE] Command failed with exit code 1.
```
exit code: 1 (timed out: False)

**Verdict:** changed


##### PR coverage

**Command:** `python -m app.vcs.release_range --repo . --params release-range-params.json`

Executed: 5/7 PRs have an executed example or verified new-surface evidence; 2/7 no behaviour change or no executable example; 0/7 not covered.

| PR | Title | Example id(s) / reason |
| --- | --- | --- |
| 51 | feat(path): add the packages/path skeleton with its purity and browser guards | It adds only the package skeleton and its purity and browser test guards, which change nothing a user can see on their own. |
| 52 | Condition evaluation and step ordering | answers |
| 53 | Notebook state codec for the URL fragment | state |
| 54 | `procedurePath` and the `Notebook` | notebook, answers |
| 55 | feat(path): add subgraphFor, fingerprints and diffNotebook | diff |
| 56 | feat(path): pnpm path command line | notebook, answers, state, diff, unknown-procedure |
| 57 | test(path): epic acceptance, benchmark and contract docs | It adds acceptance tests, contract documentation and a benchmark whose output is timings that differ on every run. |

Next: [Functional level](#level-functional).

## Functional level

<a id="level-functional"></a>


New dependencies:
- `@types/node` (`packages/path/package.json`)
- `@ventanilla/graph-schema` (`packages/path/package.json`)
- `vite` (`packages/path/package.json`)

Next: [Technical level](#level-technical).

## Technical level

<a id="level-technical"></a>

**other files**

- `README.md` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-b335630551682c19a781afebcf4d07bf978fb1f8ac04c6bf87428ed5106870f5)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `docs/path/CHANGELOG.md` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-43177743350102f3a17f84db21a9c29e5ba0ddf2627406e573aa28f429660867)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `docs/path/README.md` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-24937d2a63174081b54f69b4ca132c463210d072f856d2444d2a2d61b18b7570)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `package.json` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-7ae45ad102eab3b6d7e7896acd08c427a9b25b346470d7bc6507b6481575d519)) ([PR #56](https://github.com/casvei/ventanilla/pull/56))
- `packages/path/bench/path.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-182a9eb8805caeb6d95f93f40da9be8091f4e87e237a7dc66cb1095ec272bd61)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/bin/path.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-d29c79dd681a3da228fff89a87fe19f9859a95ca2ea26d70ac42ed08a286b544)) ([PR #56](https://github.com/casvei/ventanilla/pull/56))
- `packages/path/bin/text.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-6522a42a95aaa48478cb75fd1970012669df2a46cd001f75cb39419424e8fd03)) ([PR #56](https://github.com/casvei/ventanilla/pull/56))
- `packages/path/package.json` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-e4545d3184eb3063a71c755e1d003330019e5f8447241e5e6710c3bf66818b80)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `packages/path/src/conditions.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-2afb06f9d60ec639a01a5ce24a7af302b16368cc73d475b4f4433e1d4764a1d8)) ([PR #52](https://github.com/casvei/ventanilla/pull/52))
- `packages/path/src/diff.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-dc79c6092fdfc47350de48a35740b2a978a0b3d5a67cfc75e728e0ac3bfb70a9)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/src/errors.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-250b4fccb38e0634271d339dceae10ed9a528d09105c58f1cbbafa3a8e1901e9)) ([PR #53](https://github.com/casvei/ventanilla/pull/53))
- `packages/path/src/hash.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-aa45de27813adcdb2829edf0733b15219688e788040c2bf7e40732468e2ac5de)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/src/index.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-b04a9926a59a6f74a6879f887d9f465fe56d4926cc2906d495ce6571088cbdb7)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `packages/path/src/notebook.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-251de80b2705473b806be583476fe87f4077a1c5cd15e0d4ff1a84de39568d3c)) ([PR #54](https://github.com/casvei/ventanilla/pull/54))
- `packages/path/src/order.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-46ca1945153bcba9be3e02f6b01de86f77be3e62a687a55cd6f075b4b8a6d050)) ([PR #52](https://github.com/casvei/ventanilla/pull/52))
- `packages/path/src/path.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-25dbc329e167d40542775a849f974c4cba1200276feedee4a2809ebd128c7e38)) ([PR #54](https://github.com/casvei/ventanilla/pull/54))
- `packages/path/src/prerequisites.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-949e62864822eb1008db47eb9f6906f6735aa845466854ef755353667a9dcf00)) ([PR #54](https://github.com/casvei/ventanilla/pull/54))
- `packages/path/src/state.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-d7896c246a9816bea0e6d41c4d813ec93767d537243e49c424a5a42bd5b59616)) ([PR #53](https://github.com/casvei/ventanilla/pull/53))
- `packages/path/src/subgraph.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-e8aff4bbe84f56667f382486c6db6e61994027400e983fee9dcb1e51982715b1)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/test/browser.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-db417d8a063073a0667c7e50fd401c7468e4233cb3d7bc8b88d71a72688ac672)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `packages/path/test/cli.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-d8df40a1c814acb247f3510d04416cb2837e0f2ef937e3ff80423c4ff117fb10)) ([PR #56](https://github.com/casvei/ventanilla/pull/56))
- `packages/path/test/conditions.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-2ab41aa7313f5ef178682c9750587c9e63173e522021268e9a5b8bf18f166d77)) ([PR #52](https://github.com/casvei/ventanilla/pull/52))
- `packages/path/test/determinism.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-678261594e21ba25085bbf3300a55fcdb951f969eb82f55097ff6fd258cd6335)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/test/diff.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-ec0d3a4c024e490e0912527f440f97d2bf6e991c0fe1cd705b5bed3d9ac26dda)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/test/docs.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-94f0ff0d483cf6d78fdc490286b692dc7a70fd3abc34002b611b273e15d4590d)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/test/fixtures/enum-graph.yaml` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-0f0e7f2eddef8b37cb2a624924e92871cee1c02fdbc4699964481a5e259ce8e2)) ([PR #56](https://github.com/casvei/ventanilla/pull/56))
- `packages/path/test/hash.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-b929a7c46064d2713436dbf697e68d5f2260d364b2bf53f0566eaf58a2100c80)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/test/helpers.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-2f52843345e8faa76fa8d75787895fc682c6f722938935b2316473c3f48ccc54)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/test/index.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-26417da9f6ebbda02a373bbbb3c3faeec2ae96fe2a749bb9e9967fab5e3aa897)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `packages/path/test/link.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-88e8d99c33afb15dddb408e0bb7830e222f2cecf3055cf29fc2f6725375ee56f)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/test/open-closed.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-d215439a92150d1e1dcac3c607ec3b98ac3ff8658c509b1f4b3e7671255d087b)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/test/order.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-1dadd64866d88dde88ab6133183f45d00a5c246be5e2e5314a156add27e34652)) ([PR #52](https://github.com/casvei/ventanilla/pull/52))
- `packages/path/test/path.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-e4c62606d8b0674cda519de94fb58a32f8740ed38cf898d537d189430249a7ad)) ([PR #54](https://github.com/casvei/ventanilla/pull/54))
- `packages/path/test/prerequisites.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-f436ff5ad586cdffcfeb5de59676e0ab9965ce9b354b83cd21c005c34615e63f)) ([PR #54](https://github.com/casvei/ventanilla/pull/54))
- `packages/path/test/purity.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-6eb28316419246ac8427af651d94f6752b6dc56f285e5be5f9aeddacf20b8d9a)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `packages/path/test/seed.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-8ab530dcb52926175f3cc471b4d24482c1d27a1dcdddff5a6b5aa9855d54b943)) ([PR #54](https://github.com/casvei/ventanilla/pull/54))
- `packages/path/test/state.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-a355fa74edeb377b5ca170cebf07b9f39b1951ddce15e67e07aa956217271c51)) ([PR #53](https://github.com/casvei/ventanilla/pull/53))
- `packages/path/test/subgraph.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-ecd9beae49d9f49a2cbb928bd98b451f6e36316119858b7b2e5855d5d2142918)) ([PR #55](https://github.com/casvei/ventanilla/pull/55))
- `packages/path/test/synthetic.test.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-b8d26f0595e9657d6b6c9fb79fc2bee64110f415202b03c9aacb8874e86a43fa)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/test/synthetic.ts` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-06f5b102385665fe4ab63c609d9be4cd8a8802f2dd86b50fb60dac8202d9ea08)) ([PR #57](https://github.com/casvei/ventanilla/pull/57))
- `packages/path/tsconfig.json` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-7343e824d9790b9c915c28c8ab7568cfcc14f1cfa5193f085daece78ab933bde)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))
- `pnpm-lock.yaml` ([diff](https://github.com/casvei/ventanilla/compare/ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476...8d147dbecf2a30f29a9d0200a30ae67a49e25ae8#diff-32824c984905bb02bc7ffcef96a77addd1f1602cff71a11fbbfdd7f53ee026bb)) ([PR #51](https://github.com/casvei/ventanilla/pull/51))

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

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs tour --base ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476 --head 8d147dbecf2a30f29a9d0200a30ae67a49e25ae8 --repo . --tour tour.json --source-root packages`

- `packages/path/src/path.ts:159`
- `packages/path/src/notebook.ts:97`
- `packages/path/src/prerequisites.ts:84`
- `packages/path/src/state.ts:22`
- `packages/path/bin/path.ts:168`

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs architecture --base ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476 --head 8d147dbecf2a30f29a9d0200a30ae67a49e25ae8 --repo . --out ARCHITECTURE.md --existing ARCHITECTURE.md --source-root packages`

`ARCHITECTURE.md` generated at `ARCHITECTURE.md`.

**Command:** `DELIVERY_TOOLS_DIR=$DELIVERY_TOOLS_DIR python -m delivery.docs claims --base ab7bc272c3aaa6d5a8fb0c02fc7fa358757f9476 --head 8d147dbecf2a30f29a9d0200a30ae67a49e25ae8 --repo . --file ARCHITECTURE.md --source-root packages`

`ARCHITECTURE.md` claim check: all claims verified.

### Module dependency diagram

**Status:** unavailable -- No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

No analyzer for typescript: no source root holds a language the delivery analysers handle, so API, coverage, complexity, layers, diagrams and the technical level were not produced.

