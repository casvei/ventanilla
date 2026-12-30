// Opens one GitHub issue for the summary of a run, unless an issue of the day already ends with the
// closing comment of that notice.
import { createHash } from 'node:crypto';
import type { ClockPort } from '../../ports/clock.ts';
import { reportDay, type NotifierPort, type Summary, type SummaryChange } from '../../ports/notifier.ts';

export type GithubHttp = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal },
) => Promise<Response>;

// The only host that gets the token.
const API = 'https://api.github.com';
const TIMEOUT_MS = 10_000;
const PAGE_SIZE = 100;
// GitHub refuses a body over 65536 characters.
const BODY_LIMIT = 60_000;

interface ListedIssue {
  body?: string | null;
  created_at?: string;
  user?: { login?: string } | null;
  pull_request?: unknown;
}

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isUser = (value: unknown): value is { login: string } =>
  isObject(value) && typeof (value as { login?: unknown }).login === 'string';
const isIssueList = (value: unknown): value is ListedIssue[] => Array.isArray(value) && value.every(isObject);

// A value of the graph or a source as a code span, where GitHub links and mentions nothing.
function code(value: string): string {
  const text = value.replace(/\s+/g, ' ');
  const longest = (text.match(/`+/g) ?? []).reduce((most, run) => Math.max(most, run.length), 0);
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

const changeText = (change: SummaryChange): string =>
  [
    `### Changed: ${code(change.node)} (${code(change.title)})`,
    '',
    `- Status: ${code(change.status_before)} -> ${code(change.status_after)}`,
    `- Cause: ${code(change.cause)}`,
    ...(change.effective_date ? [`- Effective date: ${code(change.effective_date)}`] : []),
    ...(change.fallback ? [`- Working link: ${code(change.fallback)}`] : []),
    ...(change.affected.length === 0
      ? []
      : ['- Affected procedures:', ...change.affected.map(({ title }) => `  - ${code(title)}`)]),
  ].join('\n');

const liftedText = (lifted: Summary['lifted'][number]): string =>
  [
    `### Lifted: ${code(lifted.node)} (${code(lifted.title)})`,
    '',
    `- Status: ${code(lifted.status)}`,
    `- Cause: ${code(lifted.cause)}`,
  ].join('\n');

// The hidden last line of the body: the same job, day and notice give the same line.
function closingComment({ run, changes, lifted }: Summary): string {
  const keys = [
    ...changes.map(({ node, pointer, cause }) =>
      JSON.stringify(['changed', node, pointer.url, pointer.locator, cause]),
    ),
    ...lifted.map(({ node, pointer, status, cause }) =>
      JSON.stringify(['lifted', node, pointer.url, pointer.locator, status, cause]),
    ),
  ].sort();
  const digest = createHash('sha256').update(JSON.stringify(keys)).digest('hex');
  return `<!-- ventanilla watch ${run.job} ${reportDay(run.started_at)} ${digest} -->`;
}

// The entries that fit, whole, then what is left out, then the closing comment.
function issueBody(summary: Summary, comment: string, fullReport: string): string {
  const entries = [...summary.changes.map(changeText), ...summary.lifted.map(liftedText)];
  const join = (parts: string[]): string => parts.join('\n\n');
  const whole = join([...entries, comment]);
  if (whole.length <= BODY_LIMIT) return whole;

  const note = (left: number) => `Not listed here: ${left}. ${fullReport} has them all.`;
  let room = BODY_LIMIT - join([note(entries.length), comment]).length;
  let kept = 0;
  // Each entry takes the empty line after it too.
  while (entries[kept]!.length + 2 <= room) room -= entries[kept++]!.length + 2;
  return join([...entries.slice(0, kept), note(entries.length - kept), comment]);
}

export function createGithubIssueNotifier(options: {
  repo: string;
  token: string;
  clock: ClockPort;
  http: GithubHttp;
  // Where the file report is; without it there is none.
  reportDir?: string;
}): NotifierPort {
  const { repo, token, clock, http } = options;
  const fullReport = options.reportDir ? 'The file report' : 'The standard output of the run';

  // One request and its body under one deadline. The error holds nothing of the answer or of the
  // original error, which may repeat the token.
  async function request<T>(
    method: 'GET' | 'POST',
    path: string,
    expected: number,
    shape: (value: unknown) => value is T,
    body?: string,
  ): Promise<T> {
    const failure = (kind: string) => new Error(`GitHub ${kind} for the issues of ${repo}`);
    const deadline = new AbortController();
    const timer = new AbortController();
    clock.sleep(TIMEOUT_MS, timer.signal).then(
      () => deadline.abort(),
      () => {},
    );
    let status: number;
    let text = '';
    try {
      const response = await http(`${API}${path}`, {
        method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'user-agent': 'ventanilla',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body,
        signal: deadline.signal,
      });
      status = response.status;
      if (status === expected) text = await response.text();
      else await response.body?.cancel();
    } catch {
      throw failure(deadline.signal.aborted ? 'timeout' : 'no network');
    } finally {
      timer.abort();
    }
    if (status !== expected) throw failure(`status ${status}`);
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw failure('unexpected answer');
    }
    if (!shape(value)) throw failure('unexpected answer');
    return value;
  }

  // Whether an issue of that day, by the user of the token, ends with the comment.
  async function alreadyOpened(comment: string, day: string): Promise<boolean> {
    const { login } = await request('GET', '/user', 200, isUser);
    const since = `${day}T00:00:00Z`;
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({
        creator: login,
        state: 'all',
        since,
        per_page: String(PAGE_SIZE),
        page: String(page),
      });
      const issues = await request('GET', `/repos/${repo}/issues?${query}`, 200, isIssueList);
      // `since` filters by the last update, so older issues and pull requests come too.
      const found = issues.some(
        (issue) =>
          issue.pull_request === undefined &&
          issue.user?.login === login &&
          Date.parse(issue.created_at ?? '') >= Date.parse(since) &&
          issue.body?.trimEnd().split('\n').at(-1) === comment,
      );
      if (found) return true;
      if (issues.length < PAGE_SIZE) return false;
    }
  }

  return {
    async notify(summary) {
      const day = reportDay(summary.run.started_at);
      const comment = closingComment(summary);
      if (await alreadyOpened(comment, day)) return;
      const { changes, lifted } = summary;
      await request(
        'POST',
        `/repos/${repo}/issues`,
        201,
        isObject,
        JSON.stringify({
          title: `Watch "${summary.run.job}" ${day}: changes ${changes.length}, lifted ${lifted.length}`,
          body: issueBody(summary, comment, fullReport),
        }),
      );
    },
  };
}
