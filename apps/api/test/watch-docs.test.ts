import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { loadWatchConfig } from '../src/config.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');
// One line of text, so a sentence may wrap.
const flat = (text: string) => text.replace(/\s+/g, ' ');
// What headings separate, and what blank lines and headings separate.
const sections = (text: string) => text.split(/\n(?=#{1,6} )/);
const blocks = (text: string) => text.split(/\n\s*\n|\n(?=#)/);
// Sentences, list items and table rows.
const units = (text: string) =>
  blocks(text).flatMap((block) =>
    block.split(/\n(?=\s*(?:[-*|]|\d+\.) )/).flatMap((item) => flat(item).split(/(?<=\.) /)),
  );
const says = (text: string, ...patterns: RegExp[]) =>
  units(text).some((unit) => patterns.every((pattern) => pattern.test(unit)));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (value: string) => new RegExp(`(?<![\\w.-])${escape(value)}(?![\\w-]|\\.\\w)`);

const TWO = /\b(two|2)\b/i;
const THREE = /\b(three|3)\b/i;

async function seedNodes() {
  const loaded = await loadGraph(`${ROOT}graph`);
  if (!loaded.ok) throw new Error('the seed does not load');
  return loaded.model.nodes as unknown as { url?: string; fallback_url?: string }[];
}
const hostsOf = async (): Promise<string[]> => [
  ...new Set(
    (await seedNodes())
      .flatMap(({ url, fallback_url }) => [url, fallback_url])
      .flatMap((url) => (url ? [new URL(url).hostname] : [])),
  ),
];

describe('the contract of the watch', () => {
  test('#89 AC-2: states outcomes, counts, clearing, propagation, schedule, reports, status and limits', () => {
    const whole = read('docs/watch/README.md');
    expect(whole).toContain('## Manual verification');
    expect(whole).toContain('ok -> needs_review (new_content_20270114)');
    expect(whole).toContain('## Notices as issues');
    // The contract goes before the manual verification.
    const text = whole.slice(0, whole.indexOf('## Manual verification'));

    for (const outcome of ['ok', 'gone', 'moved', 'redirected_to_home', 'blocked', 'unavailable', 'zone_missing', 'not_checked']) {
      expect(text, outcome).toContain(`\`${outcome}\``);
    }
    // The numbers of app/watch-links.ts.
    for (const outcome of ['gone', 'moved', 'redirected_to_home', 'blocked']) {
      expect(says(text, word(outcome), TWO), `${outcome}: two readings`).toBe(true);
    }
    for (const outcome of ['unavailable', 'zone_missing']) {
      expect(says(text, word(outcome), THREE), `${outcome}: three readings`).toBe(true);
    }
    expect(says(text, /content/i, TWO), 'changed content').toBe(true);
    expect(says(text, /\b20 hours\b/), '20 hours apart').toBe(true);
    expect(says(text, /\b(one|a single) run\b/i, /watch boe/), 'one run of watch boe').toBe(true);
    expect(says(text, /outage/i, THREE), 'host outages').toBe(true);
    expect(says(text, TWO, /good|`ok`/i, /lift|clear|recover/i), 'recovery').toBe(true);
    for (const status of ['link_degraded', 'unverifiable', 'needs_review']) {
      expect(says(text, word(status), /lift|clear|settle|confirm|last_verified/i), `what clears ${status}`).toBe(true);
    }

    expect(says(text, /\bonly\b/i, /needs_review/, /propagat/i), 'only needs_review propagates').toBe(true);
    const vocabulary = parseVocabulary(read('graph/vocabulary.yaml'));
    if (!vocabulary.ok) throw new Error('the vocabulary is not valid');
    for (const { name, propagation } of vocabulary.registry.relation_types) {
      if (propagation !== 'none') expect(text, name).toContain(`\`${name}\``);
    }

    expect(text).toContain('watch daily');
    expect(text).toContain('WATCH_DAILY_AT');
    expect(text).toContain(loadWatchConfig({}).dailyAt);
    expect(text).toContain('WATCH_REPORT_DIR');
    expect(text).toContain('watch status');
    expect(text).toContain('no counted reading');
    expect(text).toMatch(/effective status/i);
    expect(says(text, /\b7 days\b/i), 'errors of 7 days').toBe(true);
    expect(says(text, /before/i, /unknown/i), 'runs from before are unknown').toBe(true);
    expect(text).toMatch(/^#{2,3} .*limit/im);
  });
});

// The figures of the Owner's real pass: links that answer, block and fail by host.
const PASS: Record<string, [number, number, number]> = {
  'administracion.gob.es': [0, 0, 0],
  'clave.gob.es': [1, 0, 0],
  'portal.seg-social.gob.es': [9, 0, 0],
  'sede.agenciatributaria.gob.es': [10, 0, 0],
  'www.boe.es': [20, 0, 1],
  'www.consorseguros.es': [0, 1, 0],
  'www.dgt.es': [2, 0, 10],
  'www.sede.fnmt.gob.es': [3, 0, 0],
  'www.seg-social.es': [1, 0, 0],
};

// The rows of the markdown tables, as column title to cell.
function rows(markdown: string): Record<string, string>[] {
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const found: Record<string, string>[] = [];
  let header: string[] | undefined;
  for (const line of markdown.split('\n')) {
    if (!line.trim().startsWith('|')) header = undefined;
    else if (!header) header = cells(line);
    else if (!/^[\s|:-]+$/.test(line)) {
      const values = cells(line);
      found.push(Object.fromEntries(header.map((title, i) => [title, values[i] ?? ''])));
    }
  }
  return found;
}

const firstPass = () => read('docs/watch/first-pass.md');

describe('the report of the first pass', () => {
  test('#89 AC-3: gives the date, the hosts, the pointers outside their hours and what is not seen', async () => {
    const text = firstPass();
    expect(text).toContain('2026-12-30');

    const table = rows(text);
    const hosts = await hostsOf();
    expect([...hosts].sort()).toEqual(Object.keys(PASS).sort());
    for (const host of hosts) {
      const row = table.find((cells) => Object.values(cells).some((cell) => word(host).test(cell)));
      expect(row === undefined, `no row for ${host}`).toBe(false);
      const figure = (title: RegExp) => {
        const key = Object.keys(row!).find((name) => title.test(name));
        return Number(/\d+/.exec(key ? row![key]! : '')?.[0]);
      };
      expect([figure(/answer|\bok\b/i), figure(/block/i), figure(/fail/i)], host).toEqual(PASS[host]);
    }

    expect(
      blocks(text).some(
        (block) => block.includes('administracion.gob.es') && /outside/i.test(block) && TWO.test(block),
      ),
      'the two pointers outside their hours',
    ).toBe(true);

    const listed = [...read('docs/sources/manual-checks.yaml').matchAll(/^- node: (\S+)/gm)];
    expect(listed.length).toBeGreaterThan(0);
    for (const [, node] of listed) expect(word(node!).test(text), node).toBe(true);
    expect(says(text, /consorseguros/, /robots\.txt/), 'the page that robots.txt disallows').toBe(true);

    // Nothing of the machine that ran the pass: no address, path or host that is not a source.
    expect(text).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b|localhost|\/(home|Users|root|tmp|var|srv)\//);
    const named = text.match(/\b([a-z0-9-]+\.)+(es|com|org|net|io|dev|local|lan|internal)\b/gi) ?? [];
    expect(
      named.filter((name) => name !== 'github.com' && !hosts.some((host) => host.endsWith(name))),
    ).toEqual([]);
  });

  test('size limit AC-5: keeps the figures and says that the limit was raised afterwards', () => {
    const text = firstPass();
    expect(text).toContain('| Total | 60 | 30 | 46 | 1 | 11 | 2 |');
    expect(says(text, /9,991,168 bytes/, /5,242,880/), 'the figures of the refused page').toBe(true);
    expect(
      says(text, /limit|SOURCE_MAX_BYTES/i, /raised/i, /after|later|since/i, /no longer/i, /size|too.large/i),
      'raised afterwards, so the page is no longer refused for its size',
    ).toBe(true);
  });

  test('#89 AC-4: the DGT page was not read: its row stays and the report says since when', () => {
    expect(says(firstPass(), /dgt/i, /2026-12-29/, /\b(not|no)\b/i), 'since what date').toBe(true);
    const measurements = read('docs/sources/measurements.md');
    expect(measurements).toContain(
      '| www.dgt.es | heading:Comprar un vehículo de segunda mano | 2026-12-29 | 5 | 22 | 30 | - |',
    );
    expect(flat(measurements)).toContain('`www.dgt.es`: observed only, see above. Not readable in these runs');
  });
});

describe('the documents that describe the watch', () => {
  test.each(['ARCHITECTURE.md', 'README.md', 'docs/sources/README.md'])(
    '#89 AC-5: %s says what is true of the fingerprints',
    (path) => {
      const text = read(path);
      expect(flat(text)).not.toMatch(
        /nothing (in the code )?compares (the )?fingerprints|fingerprints are recorded but nothing compares/i,
      );
      expect(text).toContain('read-source');
      const stated = sections(text)
        .map(flat)
        .some(
          (section) =>
            /fingerprint/i.test(section) &&
            /link watch|watch links/i.test(section) &&
            /compares/i.test(section) &&
            /only (recorded|stored)|(recorded|stored) only|not compared/i.test(section),
        );
      expect(stated, 'the watch compares its own; those of read-source are only recorded').toBe(true);
    },
  );

  test('#89 AC-5: ARCHITECTURE.md describes the commands that exist', () => {
    const text = read('ARCHITECTURE.md').replace(/<!-- generated:(\w+):start -->[\s\S]*?<!-- generated:\1:end -->/g, '');
    for (const name of ['graph load', 'read-source', 'db:audit', 'check-pointers', 'watch links', 'watch boe', 'watch daily', 'watch status']) {
      expect(text, name).toContain(name);
    }
  });

  test('#89 AC-5: README.md documents the watch commands and links the two documents', () => {
    const text = read('README.md');
    for (const name of ['links', 'boe', 'daily', 'status']) {
      expect(text, name).toMatch(new RegExp(`\`pnpm ventanilla watch ${name}\\b`));
    }
    expect(text).toMatch(/\]\((\.\/)?docs\/watch\/(README\.md)?(#[^)]*)?\)/);
    expect(text).toMatch(/\]\((\.\/)?docs\/watch\/first-pass\.md(#[^)]*)?\)/);
  });
});
