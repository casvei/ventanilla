// The summary of a run as text for the curator.
import type { Summary, Titled } from '../ports/notifier.ts';
import type { SourcePointer } from '../ports/source-reader.ts';

const named = ({ node, title }: Titled): string => `${node} (${title})`;
const at = ({ url, locator }: SourcePointer): string => `  Pointer: ${url} ${locator}`;
const list = (heading: string, items: string[]): string[] =>
  items.length === 0 ? [] : ['', `${heading}:`, ...items.map((item) => `- ${item}`)];

export const pendingLines = (pending: Summary['pending']): string[] =>
  list(
    'Pending readings',
    pending.map(({ url, locator, outcome }) =>
      [url, locator, `-> ${outcome}`].filter(Boolean).join(' '),
    ),
  );

export function summaryText(summary: Summary): string {
  const { run, counts, manual } = summary;
  const lines = [
    `Watch run "${run.job}", ${run.started_at.toISOString()} to ${run.ended_at.toISOString()}`,
    `Changes: ${counts.changes}. Lifted: ${counts.lifted}. Untouched nodes: ${counts.untouched}.`,
    ...summary.changes.flatMap((change) => [
      '',
      `Changed: ${named(change)}`,
      at(change.pointer),
      `  Status: ${change.status_before} -> ${change.status_after} (${change.cause})`,
      ...(change.effective_date ? [`  Effective date: ${change.effective_date}`] : []),
      ...(change.fallback ? [`  Working link: ${change.fallback}`] : []),
      ...(change.affected.length === 0
        ? []
        : ['  Affected procedures:', ...change.affected.map((node) => `  - ${named(node)}`)]),
    ]),
    ...summary.lifted.flatMap((lifted) => [
      '',
      `Lifted: ${named(lifted)}`,
      at(lifted.pointer),
      `  No longer: ${lifted.status} (${lifted.cause})`,
    ]),
    ...pendingLines(summary.pending),
    ...list('Host outages', summary.outages),
    ...list('Manual check, unverifiable', manual.unverifiable.map(({ node }) => node)),
    ...list(
      'Manual check, blocked fallbacks',
      manual.blocked_fallbacks.map(({ node, url }) => `${node}: ${url}`),
    ),
    ...list(
      'Manual check, listed',
      manual.listed.map(({ node, reason }) => `${node}: ${reason}`),
    ),
    ...list(
      'Broken fallbacks',
      summary.broken_fallbacks.map(({ node, url }) => `${node}: ${url}`),
    ),
    ...list('No working link', summary.no_working_link),
    ...list(
      'Content varies on every reading',
      summary.varying.map(({ node, pointer }) => `${node}: ${pointer.url} ${pointer.locator}`),
    ),
  ];
  return lines.join('\n');
}
