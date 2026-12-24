import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { expect, onTestFinished, test } from "vitest";
import { loadGraph } from "../src/index";
import { graph, node, readRepoFile, vocabulary } from "./helpers";

// A temporary graph directory holding these files, removed when the test ends.
function directory(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "graph-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

async function load(files: Record<string, string>) {
  const result = await loadGraph(
    directory({ "vocabulary.yaml": vocabulary, ...files }),
  );
  if (!result.ok) throw new Error(`rejected: ${JSON.stringify(result.errors)}`);
  return result.model;
}

const relations = (name: string, ...edges: string[]): string =>
  `      ${name}:\n${edges.map((edge) => `        - ${edge}\n`).join("")}`;

const procedure = (...lists: string[]): string =>
  node("procedure-a", {
    type: "Procedure",
    fallback_url: "https://example.org/alternative",
  }) + `    relations:\n${lists.join("")}`;

const step = (id: string, ...lists: string[]): string =>
  node(id) + (lists.length ? `    relations:\n${lists.join("")}` : "");

const hasStep = relations("has_step", "{to: step-a}", "{to: step-b}");
const precedes = relations("precedes", "{to: step-b}");
const requires = relations(
  "requires",
  "{to: document-a, one_of: proof}",
  "{to: document-b, one_of: proof}",
);
const documents = [
  node("document-a", { type: "Document" }),
  node("document-b", { type: "Document" }),
];

const oneFile = () => ({
  "all.yaml": graph(
    procedure(hasStep),
    step("step-a", precedes, requires),
    step("step-b"),
    ...documents,
  ),
});

const importsOf = (name: string): string[] =>
  ts
    .preProcessFile(
      readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8"),
      true,
      true,
    )
    .importedFiles.map((i) => i.fileName);

// The yaml block of docs/graph/format.md that holds the complete example.
function docsExample(): string {
  const blocks = [
    ...readRepoFile("docs/graph/format.md").matchAll(/```yaml\n([\s\S]*?)```/g),
  ];
  expect(blocks, "fenced yaml blocks in format.md").toHaveLength(1);
  return blocks[0]![1]!;
}

test("T20 AC-1: the package is importable by name and exports the public functions", async () => {
  const name = "@ventanilla/graph-schema";
  const api = (await import(/* @vite-ignore */ name)) as Record<
    string,
    unknown
  >;
  for (const exported of [
    "buildSchema",
    "validate",
    "loadGraph",
    "parseVocabulary",
  ]) {
    expect(typeof api[exported], exported).toBe("function");
  }
});

test("T20 AC-1: vocabulary, schema, source and validate import no node: module", () => {
  for (const name of [
    "vocabulary.ts",
    "schema.ts",
    "source.ts",
    "validate.ts",
  ]) {
    expect(
      importsOf(name).filter((specifier) => specifier.startsWith("node:")),
      name,
    ).toEqual([]);
  }
});

test("T20 AC-3: loadGraph validates the docs/graph/format.md example and finds every node and one_of edge", async () => {
  const model = await load({ "format.yaml": docsExample() });
  expect(model.nodes.map((n) => n.id).sort()).toEqual([
    "application-form",
    "expired-id-card",
    "fee-form",
    "interior-ministry",
    "passport",
    "pay-fee",
    "police-station",
    "renew-id-card",
    "submit-application",
  ]);
  expect(model.edges).toHaveLength(9);
  const grouped = model.edges.filter((e) => "one_of" in e);
  expect(grouped).toHaveLength(2);
  expect(grouped).toEqual(
    expect.arrayContaining([
      {
        from: "submit-application",
        type: "requires",
        to: "expired-id-card",
        one_of: "proof-of-identity",
      },
      {
        from: "submit-application",
        type: "requires",
        to: "passport",
        one_of: "proof-of-identity",
      },
    ]),
  );
});

test("T20 AC-3: loadGraph reads every yaml and yml file below the directory", async () => {
  const model = await load({
    "procedure.yaml": graph(procedure(hasStep)),
    "steps/deep/a.yml": graph(
      step("step-a", precedes, requires),
      step("step-b"),
    ),
    "documents.yaml": graph(...documents),
    "notes.md": "not part of the graph",
  });
  expect(model.nodes).toHaveLength(5);
  expect(model.edges).toHaveLength(5);
  expect(model.edges).toContainEqual({
    from: "step-a",
    type: "requires",
    to: "document-a",
    one_of: "proof",
  });
});

test("T20 AC-4: loadGraph reports paths relative to the directory", async () => {
  const dir = directory({
    "vocabulary.yaml": vocabulary,
    "a.yaml": graph(node("step-a")),
    "sub/b.yml": graph(node("step-a")),
  });
  expect(await loadGraph(dir)).toEqual({
    ok: false,
    errors: [
      {
        file: "sub/b.yml",
        line: 2,
        path: "nodes[0].id",
        code: "duplicate_id",
        message: 'duplicate id "step-a"',
      },
    ],
  });
});

test("T20 AC-4: a directory without vocabulary.yaml is an error, not an exception", async () => {
  const result = await loadGraph(
    directory({ "a.yaml": graph(node("step-a")) }),
  );
  expect(result).toMatchObject({
    ok: false,
    errors: [
      {
        file: "vocabulary.yaml",
        line: 1,
        path: "",
        code: "missing_vocabulary",
      },
    ],
  });
});

test("T20 AC-7: splitting and reordering the content gives an equal model", async () => {
  const whole = await load(oneFile());
  const split = await load({
    "z/procedure.yaml": graph(procedure(hasStep)),
    "b.yml": graph(step("step-a", precedes, requires)),
    "a.yaml": graph(step("step-b"), ...documents),
  });
  const reordered = await load({
    "all.yaml": graph(
      ...[...documents].reverse(),
      step("step-b"),
      step(
        "step-a",
        relations(
          "requires",
          "{one_of: proof, to: document-b}",
          "{to: document-a, one_of: proof}",
        ),
        precedes,
      ),
      procedure(relations("has_step", "{to: step-b}", "{to: step-a}")),
    ),
  });
  expect(whole.nodes).toHaveLength(5);
  expect(whole.edges).toHaveLength(5);
  expect(split).toEqual(whole);
  expect(reordered).toEqual(whole);
});
