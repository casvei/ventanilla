// Text output of `pnpm path`: English labels around the notebook and the diff of the library.
import type { Choice, Item, Notebook, NotebookDiff, NotebookStep } from '@ventanilla/path';

type PendingQuestion = Notebook['pending_questions'][number];
type OfficialPage = NotebookStep['official_pages'][number];

// Graph text is one line: a line feed inside it prints as a space.
const flat = (text: string): string => text.replace(/\n/g, ' ');
const link = (title: string, url: string): string => `${flat(title)} — ${flat(url)}`;

function statusLine(status: string, indent: string): string[] {
  return status === 'ok' ? [] : [`${indent}Status: ${status}`];
}

// The dependency and the status of an element, as lines under its own line.
function notes(applies: string, pending: string[], status: string, indent: string): string[] {
  const dependsOn = applies === 'unknown' ? [`${indent}Depends on: ${pending.join(', ')}`] : [];
  return [...dependsOn, ...statusLine(status, indent)];
}

function item(element: Item, indent: string): string[] {
  const own = `${indent}- ${link(element.title, element.url)}`;
  return [own, ...notes(element.applies, element.pending, element.status, `${indent}  `)];
}

function choice(group: Choice, indent: string): string[] {
  if (group.one_of === null) return group.options.flatMap((option) => item(option, indent));
  return [`${indent}One of:`, ...group.options.flatMap((option) => item(option, `${indent}  `))];
}

function officialPage(official: OfficialPage, indent: string): string[] {
  const fallback =
    official.fallback_url === null ? [] : [`${indent}Fallback: ${flat(official.fallback_url)}`];
  return [
    `${indent}Official page: ${link(official.title, official.url)}`,
    ...statusLine(official.status, indent),
    ...fallback,
  ];
}

function step(current: NotebookStep, number: number): string[] {
  const pad = '   ';
  const lines = [
    `${number}. ${flat(current.title)}`,
    ...notes(current.applies, current.pending, current.status, pad),
    `${pad}${flat(current.description)}`,
  ];
  if (current.requirements.length > 0) {
    lines.push(`${pad}Requirements:`, ...current.requirements.flatMap((group) => choice(group, pad)));
  }
  if (current.deadline_text !== null) lines.push(`${pad}Deadline: ${flat(current.deadline_text)}`);
  if (current.channels.length > 0) {
    lines.push(`${pad}Channels:`, ...current.channels.flatMap((channel) => item(channel, pad)));
  }
  for (const official of current.official_pages) lines.push(...officialPage(official, pad));
  return lines;
}

function question(pending: PendingQuestion): string {
  const values = pending.type === 'boolean' ? ['true', 'false'] : pending.values;
  return `- ${flat(pending.question)} (${pending.id}: ${values.join(' | ')})`;
}

// A heading followed by its lines, or nothing when there are no lines.
function section(heading: string, lines: string[]): string[] {
  return lines.length > 0 ? [heading, ...lines] : [];
}

// Non-empty blocks of lines, separated by a blank line.
function blocks(parts: string[][]): string {
  const filled = parts.filter((part) => part.length > 0);
  return `${filled.map((part) => part.join('\n')).join('\n\n')}\n`;
}

export function renderNotebook(notebook: Notebook): string {
  const { procedure } = notebook;
  const head = [
    `${flat(procedure.title)} (${procedure.id}) — graph ${notebook.graph_version}`,
    ...notes(notebook.applies, notebook.pending, procedure.status, ''),
  ];
  if (notebook.applies === 'no') {
    if (procedure.status !== 'withdrawn') head.push('Does not apply with these answers.');
    return blocks([head]);
  }

  // The procedure's own unknown variables are already named on its `Depends on` line.
  const questions = notebook.pending_questions
    .filter((variable) => !notebook.pending.includes(variable.id))
    .map(question);
  const prerequisites = notebook.prerequisites.flatMap((group) => choice(group, ''));
  const steps = notebook.steps.flatMap((current, index) => step(current, index + 1));
  const obligations = notebook.obligations.flatMap((element) => item(element, ''));
  return blocks([
    head,
    section('Pending questions:', questions),
    section('Prerequisites:', prerequisites),
    section('Steps:', steps),
    section('Obligations:', obligations),
  ]);
}

export function renderDiff(diff: NotebookDiff, titles: Map<string, string>): string {
  if (diff.steps.length === 0) return 'No changes\n';
  const lines = diff.steps.map(
    ({ id, changes }) => `${flat(titles.get(id) ?? id)} (${id}): ${changes.join(', ')}`,
  );
  return `${lines.join('\n')}\n`;
}
