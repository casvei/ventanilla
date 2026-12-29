import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { loadConfig, SOURCE_ERROR_CODES } from '../src/index.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');
const contract = () => read('docs/sources/README.md');
const report = () => read('docs/sources/measurements.md');
// One line of text, so a sentence may wrap.
const flat = (text: string) => text.replace(/\s+/g, ' ');
// Paragraphs, lists and tables: what blank lines and headings separate.
const blocks = (text: string) => text.split(/\n\s*\n|\n(?=#)/);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (value: string | number) => new RegExp(`(?<![\\w-])${escape(String(value))}(?![\\w-])`);

const config = loadConfig({});

// The rows of every markdown table with all these columns, as column name to cell.
function rows(markdown: string, columns: Record<string, RegExp>) {
  const found: { line: string; cell: Record<string, string> }[] = [];
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  let header: string[] | undefined;
  for (const line of markdown.split('\n')) {
    if (!line.trim().startsWith('|')) header = undefined;
    else if (!header) header = cells(line);
    else if (!/^[\s|:-]+$/.test(line)) {
      const values = cells(line);
      const at = Object.entries(columns).map(([name, title]) => [name, header!.findIndex((h) => title.test(h))] as const);
      if (at.every(([, i]) => i >= 0)) {
        found.push({ line, cell: Object.fromEntries(at.map(([name, i]) => [name, values[i] ?? ''])) });
      }
    }
  }
  return found;
}

describe('AC-4: the measurements report', () => {
  test('has date, samples, median and maximum cold latency and size per source', async () => {
    const loaded = await loadGraph(`${ROOT}graph`);
    if (!loaded.ok) throw new Error('the seed does not load');
    const nodes = loaded.model.nodes as unknown as { url: string; locator: string }[];
    const table = rows(report(), {
      date: /date/i,
      samples: /sample/i,
      median: /median/i,
      max: /max/i,
      size: /size|char|byte/i,
    });
    const isArticle = (line: string, url: string, locator: string) =>
      line.includes(new URL(url).searchParams.get('id')!) &&
      new RegExp(`(#|boe:)${escape(locator.slice(4))}(?![\\w-])`).test(line);
    const articles = nodes.filter((n) => n.locator.startsWith('boe:'));
    const others = table.filter(({ line }) => !articles.some((a) => isArticle(line, a.url, a.locator)));
    const filled = (cell: Record<string, string>, name: string) => {
      expect(cell.date, name).toMatch(/\d{4}-\d{2}-\d{2}/);
      for (const value of Object.values(cell)) expect(value, name).not.toBe('');
    };
    const amount = (text: string) => Number(/\d+(\.\d+)?/.exec(text.replace(/(?<=\d)[, ](?=\d{3})/g, ''))?.[0]);

    for (const { url, locator } of articles) {
      const name = `${url} ${locator}`;
      const row = table.find(({ line }) => isArticle(line, url, locator));
      expect(row === undefined, `no row for ${name}`).toBe(false);
      filled(row!.cell, name);
      expect(amount(row!.cell.samples), name).toBeGreaterThan(0);
      expect(amount(row!.cell.median), name).toBeGreaterThan(0);
      expect(amount(row!.cell.max), name).toBeGreaterThanOrEqual(amount(row!.cell.median));
      expect(amount(row!.cell.size), name).toBeGreaterThan(0);
    }
    const hosts = new Set(nodes.filter((n) => !n.locator.startsWith('boe:')).map((n) => new URL(n.url).hostname));
    for (const host of hosts) {
      const row = others.find(({ line }) => new RegExp(`(?<![\\w.-])${escape(host)}(?![\\w.-])`).test(line));
      expect(row === undefined, `no row for the page of ${host}`).toBe(false);
      filled(row!.cell, host);
    }
  });

  test('has the cache hit latency and the proposed TTL and timeout, equal to the defaults', () => {
    const text = report();
    expect(flat(text)).toMatch(/cache[- ]hit.{0,200}?\d(\.\d+)? ?ms|\d ?ms.{0,100}?cache[- ]hit/i);
    const proposal = (name: RegExp, value: number) =>
      blocks(text).some((block) => name.test(block) && word(value).test(block));
    expect(proposal(/TTL/, config.sourceCacheTtlSeconds), 'the TTL').toBe(true);
    expect(proposal(/time-?out/i, config.sourceTimeoutMs), 'the timeout').toBe(true);
    expect(flat(text)).toMatch(/because|reason|why/i);
  });

  test('says which sources are structured and which cannot be read live, and why', () => {
    const text = flat(report());
    expect(text).toMatch(/structured/i);
    expect(text).toMatch(/extract.{0,100}HTML|HTML.{0,100}extract/i);
    expect(text).toContain('administracion.gob.es');
    expect(text).toMatch(/01:00.{0,40}06:45 GMT/);
    expect(text).toMatch(/one (visit |request |page )?(per|a|every) minute/i);
    expect(text).toContain('www.consorseguros.es');
    expect(text).toContain('robots.txt');
    expect(text).toMatch(/disallow/i);
    expect(text).toContain('fallback_url');
  });
});

describe('AC-5: the contract', () => {
  test('documents the pointer, the locators, the result and every error code', () => {
    const text = contract();
    for (const term of ['url', 'locator', 'boe:', 'css:', 'heading:', 'page', 'ok', 'trust', 'text', 'fetched_at', 'from_cache', 'content_hash', 'detail']) {
      expect(text, term).toContain(`\`${term}`);
    }
    for (const code of SOURCE_ERROR_CODES) expect(text, code).toContain(`\`${code}\``);
    expect(text).toMatch(/zone/i);
    expect(text).toMatch(/untrusted/i);
  });

  test('documents the cache, the fingerprints, robots, pace, hours and limits', () => {
    const text = flat(contract());
    for (const topic of [/cache/i, /fingerprint/i, /robots\.txt/, /Crawl-delay/i, /Request-rate/i, /Visit-time/i, /User-Agent/i, /redirect/i, /2 MiB/]) {
      expect(text).toMatch(topic);
    }
    expect(text).toMatch(/without (a )?(change|changing)/i);
  });

  test('documents every variable of loadConfig with its default', () => {
    const names: string[] = [];
    loadConfig(new Proxy<Record<string, string | undefined>>({}, { get: (_, name) => void names.push(String(name)) }));
    const lines = contract().split('\n');
    for (const name of names) {
      // The variable changes one field of the config: that field's default is its default.
      const changed = loadConfig({ [name]: '7' });
      const [, fallback] = Object.entries(config).find(([key, value]) => changed[key as keyof typeof changed] !== value)!;
      expect(
        lines.some((line) => word(name).test(line) && line.includes(String(fallback))),
        `${name} with ${fallback}`,
      ).toBe(true);
    }
  });

  test('states the limits of what it reads and the reuse conditions of the BOE', () => {
    const text = flat(contract());
    for (const statement of [
      /missing law.{0,200}block|block.{0,200}missing law/i,
      /not (yet )?in force/i,
      /undocumented shape/i,
      /editorial notes?/i,
      /fallback_url.{0,40}never (read|fetched|requested)|never (reads?|fetch(es)?|requests?).{0,40}fallback_url/i,
      /fingerprint.{0,200}JavaScript|JavaScript.{0,300}fingerprint/i,
      /unnoticed/i,
      /cite the source|citing the source|source (must be|is) cited/i,
      /for information( purposes)? only|only for information|purely informative/i,
      /official (character|value|status)/i,
    ]) {
      expect(text).toMatch(statement);
    }
  });
});

describe('AC-6: the changelog and the README', () => {
  test('the changelog starts the contract', () => {
    const text = read('docs/sources/CHANGELOG.md');
    expect(text).toMatch(/^## .*\d+\.\d+/m);
    expect(text).toMatch(/contract/i);
  });

  test('the root README links the three documents and documents make smoke', () => {
    const text = read('README.md');
    // A link to the folder stands for its README.md.
    expect(text).toMatch(/\]\((\.\/)?docs\/sources\/(README\.md)?(#[^)]*)?\)/);
    expect(text).toMatch(/\]\((\.\/)?docs\/sources\/measurements\.md(#[^)]*)?\)/);
    expect(text).toMatch(/\]\((\.\/)?docs\/sources\/CHANGELOG\.md(#[^)]*)?\)/);
    expect(text).toMatch(/make smoke/);
  });
});

describe('AC-7: the reader runs no JavaScript', () => {
  const FEES = ['dgt-fee-4-1', 'dgt-fee-1-5'];
  const SHARING = [
    'notify-sale',
    'online-sale-notice',
    'in-person-sale-notice',
    'request-title-change',
    'online-title-change',
    'in-person-title-change',
  ];

  test('the contract states it as a general limit, with the fees of the DGT as example', () => {
    const text = flat(contract());
    expect(text).toMatch(/(runs?|executes?) no JavaScript|(does not|never) (run|execute)s? (any )?JavaScript/i);
    expect(text).toMatch(/placeholder/i);
    expect(text).toContain('XX,XX€');
    expect(text).toContain('DGT');
    expect(text).toMatch(/as (it )?is/i);
  });

  test('the report lists the fee nodes and, apart, the nodes that share their zones', () => {
    const text = report();
    expect(text).toContain('JavaScript');
    expect(text).toMatch(/amount/i);
    for (const id of [...FEES, ...SHARING]) expect(word(id).test(text), id).toBe(true);
    for (const block of blocks(text)) {
      const mixed = FEES.some((id) => word(id).test(block)) && SHARING.some((id) => word(id).test(block));
      expect(mixed, `one list mixes both kinds:\n${block}`).toBe(false);
    }
  });
});
