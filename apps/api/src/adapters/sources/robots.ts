import robotsParser from 'robots-parser';

const AGENT = 'ventanilla';
const REQUEST_RATE = /^(\d+)\/(\d+)([smh]?)$/;
const UNIT_MS: Record<string, number> = { '': 1000, s: 1000, m: 60_000, h: 3_600_000 };

// Rules of robots.txt for the ventanilla agent, read from one robots.txt body.
export interface Robots {
  /** Whether the agent may fetch `url`. Anything the parser cannot say is no. */
  allows(url: string): boolean;
  /** Ms between two pages: the longest of `minIntervalMs`, Crawl-delay and Request-rate. */
  intervalMs(minIntervalMs: number): number;
  /** Windows as written (`'0900-1700'`) when GMT `at` is outside them; undefined when open. */
  blockedAt(at: Date): string | undefined;
}

interface Line {
  field: string;
  value: string;
}

interface VisitWindow {
  text: string;
  start: number;
  end: number;
}

// `robotsUrl` is the robots.txt address: the parser takes the host from it.
export function parseRobots(robotsUrl: string, body: string): Robots {
  const robot = robotsParser(robotsUrl, body);
  const lines = linesOfAgent(body);
  const windows = visitWindows(lines);
  return {
    allows: (url) => robot.isAllowed(url, AGENT) === true,
    intervalMs: (minIntervalMs) =>
      Math.max(minIntervalMs, crawlDelayMs(robot.getCrawlDelay(AGENT)), requestRateMs(lines)),
    blockedAt(at) {
      if (windows.length === 0) return undefined;
      const minute = at.getUTCHours() * 60 + at.getUTCMinutes();
      if (windows.some((window) => isOpen(minute, window))) return undefined;
      return windows.map((window) => window.text).join(', ');
    },
  };
}

// Consecutive `User-agent` lines form one group; a new one starts after rule lines.
function linesOfAgent(body: string): Line[] {
  const groups: { agents: string[]; lines: Line[] }[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const text = raw.replace(/#.*/, '');
    const colon = text.indexOf(':');
    if (colon < 0) continue;
    const field = text.slice(0, colon).trim().toLowerCase();
    const value = text.slice(colon + 1).trim();
    if (field === 'user-agent') {
      const last = groups.at(-1);
      if (last && last.lines.length === 0) last.agents.push(value.toLowerCase());
      else groups.push({ agents: [value.toLowerCase()], lines: [] });
    } else {
      groups.at(-1)?.lines.push({ field, value });
    }
  }
  // A group naming us replaces `*`; every group naming us counts.
  const named = groups.filter((group) => group.agents.includes(AGENT));
  const chosen = named.length > 0 ? named : groups.filter((group) => group.agents.includes('*'));
  return chosen.flatMap((group) => group.lines);
}

function crawlDelayMs(seconds: number | undefined): number {
  return Math.ceil((seconds ?? 0) * 1000);
}

// `pages/n[s|m|h]`: one page per n/pages units, seconds by default; the slowest rate wins.
function requestRateMs(lines: Line[]): number {
  let longest = 0;
  for (const { field, value } of lines) {
    const match = field === 'request-rate' ? REQUEST_RATE.exec(value) : null;
    if (!match) continue;
    const pages = Number(match[1]);
    const period = Number(match[2]);
    if (pages === 0 || period === 0) continue;
    longest = Math.max(longest, Math.ceil((period * UNIT_MS[match[3]]) / pages));
  }
  return longest;
}

// `HHMM-HHMM` in GMT; malformed and empty windows are dropped.
function visitWindows(lines: Line[]): VisitWindow[] {
  const windows: VisitWindow[] = [];
  for (const { field, value } of lines) {
    if (field !== 'visit-time') continue;
    const parts = value.split('-');
    if (parts.length !== 2) continue;
    const start = minuteOfDay(parts[0]);
    const end = minuteOfDay(parts[1]);
    if (start === undefined || end === undefined || start === end) continue;
    windows.push({ text: value, start, end });
  }
  return windows;
}

function minuteOfDay(hhmm: string): number | undefined {
  const match = /^(\d{2})(\d{2})$/.exec(hhmm);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return hours * 60 + minutes;
}

// Start inclusive, end exclusive; start after end means the window crosses midnight.
function isOpen(minute: number, { start, end }: VisitWindow): boolean {
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}
