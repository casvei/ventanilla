// Checks that keep the review checklists of docs/review/ in step with the graph.
// Each check returns messages; an empty list means that the rule holds.
import type { ModelNode } from '../src/validate';

export const COLUMNS = ['Node', 'Type', 'Status', 'What it states', 'Official page', 'Checked on'];
export const REVIEWER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;

const field = (node: ModelNode, name: string): string => {
  const value = node[name];
  return typeof value === 'string' ? value : '';
};

const cells = (line: string): string[] =>
  line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());

// Each table is a run of lines that start with "|".
function tables(content: string): string[][] {
  const found: string[][] = [];
  let open = false;
  for (const line of content.split('\n')) {
    const isRow = line.trim().startsWith('|');
    if (isRow && !open) found.push([]);
    if (isRow) found.at(-1)!.push(line);
    open = isRow;
  }
  return found;
}

// The data rows of the first table: the header and the separator are left out.
const rows = (content: string): string[][] => (tables(content)[0] ?? []).slice(2).map(cells);

const rowId = (row: string[]): string => /^`([^`]+)`$/.exec(row[0] ?? '')?.[1] ?? '';

// `files` are the names in docs/review/.
export function fileMessages(files: string[], lifeEvents: string[]): string[] {
  const expected = lifeEvents.map((id) => `${id}.md`);
  return [
    ...expected.filter((file) => !files.includes(file)).map((file) => `${file}: missing checklist`),
    ...files
      .filter((file) => file.endsWith('.md') && file !== 'README.md' && !expected.includes(file))
      .map((file) => `${file}: not the id of a LifeEvent`),
  ];
}

// `nodes` are the nodes that the checklist must list.
export function rowMessages(content: string, nodes: ModelNode[]): string[] {
  const found = tables(content);
  if (found.length !== 1) return [`expected one table, found ${found.length}`];
  const header = cells(found[0]![0]!).join(' | ');
  if (header !== COLUMNS.join(' | ')) return [`wrong header: ${header}`];

  const messages: string[] = [];
  const listed = new Set<string>();
  const expected = new Set(nodes.map((node) => node.id));
  for (const row of rows(content)) {
    const id = rowId(row);
    if (id === '') messages.push(`${row[0]}: Node is not an id in backticks`);
    else if (!expected.has(id)) messages.push(`${id}: extra row`);
    else if (listed.has(id)) messages.push(`${id}: repeated row`);
    listed.add(id);
  }
  for (const id of expected) if (!listed.has(id)) messages.push(`${id}: missing row`);
  return messages;
}

export function cellMessages(content: string, nodes: ModelNode[]): string[] {
  const found = rows(content);
  if (found.length === 0) return ['no table rows'];

  const byId = new Map(nodes.map((node) => [node.id, node]));
  return found.flatMap((row) => {
    const id = rowId(row);
    const node = byId.get(id);
    if (!node) return [];
    // A "|" inside a cell splits it, so the row has more cells than columns.
    if (row.length !== COLUMNS.length) return [`${id}: ${row.length} cells, not ${COLUMNS.length}`];
    const [, type, status, states, page, checked] = row;
    const rules: [string, boolean][] = [
      ['Type', type === node.type],
      ['Status', status === field(node, 'status')],
      ['What it states', states !== ''],
      ['Official page', page === field(node, 'url')],
      ['Checked on', checked === field(node, 'last_verified')],
    ];
    return rules.filter(([, holds]) => !holds).map(([column]) => `${id}: wrong ${column}`);
  });
}

// The text below "## Open items", up to the next "## " heading or the end of the file.
export function openSection(content: string): string | undefined {
  const lines = content.split('\n');
  const start = lines.findIndex((line) => line.trimEnd() === '## Open items');
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  return rest.slice(0, end < 0 ? rest.length : end).join('\n');
}

export const bullets = (section: string): { id: string; says: string }[] =>
  section.split('\n').flatMap((line) => {
    const found = /^- `([^`]+)`(.*)$/.exec(line);
    return found ? [{ id: found[1]!, says: found[2]!.trim() }] : [];
  });

export function openItemMessages(content: string, nodes: ModelNode[]): string[] {
  const section = openSection(content);
  if (section === undefined) return ['missing section "## Open items"'];

  const listed = new Set(rows(content).map(rowId));
  const open = nodes.filter((node) => listed.has(node.id) && node.status === 'needs_review');
  if (listed.size === 0) return ['no table rows'];
  if (open.length === 0) {
    return section.trim() === 'None.' ? [] : ['no open node: the section must say only "None."'];
  }

  const found = bullets(section);
  const openIds = new Set(open.map((node) => node.id));
  return [
    ...[...openIds].flatMap((id) => {
      const count = found.filter((bullet) => bullet.id === id).length;
      if (count === 1) return [];
      return [count === 0 ? `${id}: missing open item` : `${id}: repeated open item`];
    }),
    ...found.filter(({ id }) => !openIds.has(id)).map(({ id }) => `${id}: open item of no open node`),
    // Letters, so that a bare separator does not count as text.
    ...found.filter(({ says }) => !/[A-Za-z]/.test(says)).map(({ id }) => `${id}: empty open item`),
  ];
}

export function statusMessages(node: ModelNode): string[] {
  const reviewer = node.reviewer ?? '';
  if (node.status === 'ok') {
    return [
      ...(typeof reviewer === 'string' && REVIEWER.test(reviewer) ? [] : [`${node.id}: reviewer`]),
      ...(/^\d{4}-\d{2}-\d{2}$/.test(field(node, 'last_verified'))
        ? []
        : [`${node.id}: last_verified`]),
    ];
  }
  if (node.status === 'needs_review') {
    return reviewer === '' ? [] : [`${node.id}: needs_review with reviewer`];
  }
  return [`${node.id}: status is neither ok nor needs_review`];
}
