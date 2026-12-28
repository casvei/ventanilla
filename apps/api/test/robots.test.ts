import { describe, expect, test } from 'vitest';
import { OK, PAGE, ROBOTS, robotsTxt, setup } from './fetcher-fakes.ts';

// The rules of robots.txt, seen through the fetcher.
const at = (path: string) => `https://pages.example${path}`;

// 'ok' or the error code of one read of `path` under `lines`.
async function verdict(lines: string[], path: string): Promise<string> {
  const url = at(path);
  const { read, pages } = setup({ [ROBOTS]: robotsTxt(...lines), [url]: OK });
  const result = await read(url);
  expect(pages().length, `requests for ${path}`).toBe(result.ok ? 1 : 0);
  return result.ok ? 'ok' : result.code;
}

describe('AC-3: rules', () => {
  const all = 'User-agent: *';
  test.each([
    [['Disallow: /a*/secret'], '/abc/secret', 'blocked_by_robots'],
    [['Disallow: /a*/secret'], '/abc/public', 'ok'],
    [['Disallow: /*.pdf$'], '/docs/file.pdf', 'blocked_by_robots'],
    [['Disallow: /*.pdf$'], '/docs/file.pdf.html', 'ok'],
    [['Disallow: /exact$'], '/exact', 'blocked_by_robots'],
    [['Disallow: /exact$'], '/exactly', 'ok'],
    [['Disallow: /area', 'Allow: /area/open'], '/area/open/page', 'ok'],
    [['Disallow: /area', 'Allow: /area/open'], '/area/closed', 'blocked_by_robots'],
  ])('AC-3: %j and %s', async (lines, path, expected) => {
    expect(await verdict([all, ...lines], path)).toBe(expected);
  });

  test('AC-3: a group that names ventanilla replaces the group of *', async () => {
    const lines = [all, 'Disallow: /a', '', 'User-agent: Ventanilla', 'Disallow: /b'];
    expect(await verdict(lines, '/a')).toBe('ok');
    expect(await verdict(lines, '/b')).toBe('blocked_by_robots');
  });
});

// The fake milliseconds between two pages of one host.
async function spacing(lines: string[]): Promise<number> {
  const { readAll, pages } = setup(
    { [ROBOTS]: robotsTxt(...lines), [PAGE]: OK, [at('/b')]: OK },
    { env: { SOURCE_TIMEOUT_MS: '7200000' } },
  );
  await readAll(PAGE, at('/b'));
  const [first, second] = pages().map((request) => request.at);
  return second! - first!;
}

describe('AC-4: Crawl-delay and Request-rate', () => {
  test.each([
    ['Request-rate: 1/7', 7000],
    ['Request-rate: 2/10', 5000],
    ['Request-rate: 1/8s', 8000],
    ['Request-rate: 1/2m', 120_000],
    ['Request-rate: 1/1h', 3_600_000],
    ['Crawl-delay: 9', 9000],
  ])('AC-4: %s', async (line, expected) => {
    expect(await spacing(['User-agent: *', line])).toBe(expected);
  });

  test('AC-4: Request-rate of the ventanilla group, not of *', async () => {
    expect(
      await spacing([
        'User-agent: *',
        'Request-rate: 1/30',
        '',
        'User-agent: ventanilla',
        'Request-rate: 1/4',
      ]),
    ).toBe(4000);
  });

  test('AC-4: User-agent lines in a row make one group', async () => {
    expect(
      await spacing(['User-agent: ventanilla', 'User-agent: someone', 'Request-rate: 1/6']),
    ).toBe(6000);
  });

  test('AC-4: the group of another agent does not count', async () => {
    expect(await spacing(['User-agent: someone', 'Request-rate: 1/30'])).toBe(1000);
  });
});

const day = (time: string) => `2026-03-02T${time}Z`;

// One read at `time` (GMT) under a ventanilla-wide group with these lines.
async function visit(time: string, lines: string[]) {
  const world = setup(
    { [ROBOTS]: robotsTxt('User-agent: *', ...lines), [PAGE]: OK },
    { start: day(time) },
  );
  const result = await world.read(PAGE);
  return {
    outcome: result.ok ? 'ok' : result.code,
    detail: result.ok ? '' : result.detail,
    requested: world.pages().length,
    reserved: world.reserved.length,
  };
}

const inside = { outcome: 'ok', requested: 1, reserved: 1 };
const outside = { outcome: 'blocked_by_robots', requested: 0, reserved: 0 };

describe('AC-9: Visit-time', () => {
  const office = ['Visit-time: 0900-1700'];

  test.each([
    ['12:00:00.000', inside],
    ['09:00:00.000', inside],
    ['16:59:59.999', inside],
    ['08:59:59.999', outside],
    ['17:00:00.000', outside],
    ['03:00:00.000', outside],
  ])('AC-9: 0900-1700 at %s', async (time, expected) => {
    expect(await visit(time, office)).toMatchObject(expected);
  });

  test('AC-9: the window is in detail', async () => {
    expect((await visit('03:00:00', office)).detail).toContain('0900-1700');
  });

  test.each([
    ['23:00:00', inside],
    ['00:00:00', inside],
    ['22:00:00', inside],
    ['01:59:59', inside],
    ['02:00:00', outside],
    ['12:00:00', outside],
  ])('AC-9: 2200-0200 crosses midnight: %s', async (time, expected) => {
    expect(await visit(time, ['Visit-time: 2200-0200'])).toMatchObject(expected);
  });

  test.each([
    ['06:30:00', inside],
    ['14:30:00', inside],
    ['10:00:00', outside],
  ])('AC-9: several windows add up: %s', async (time, expected) => {
    const lines = ['Visit-time: 0600-0700', 'Visit-time: 1400-1500'];
    expect(await visit(time, lines)).toMatchObject(expected);
  });

  test.each(['9-17', '0900', 'abcd-efgh', '0900-9999', '0900-1700-1800'])(
    'AC-9: the malformed line %s is ignored',
    async (window) => {
      expect(await visit('03:00:00', [`Visit-time: ${window}`])).toMatchObject(inside);
    },
  );

  test('AC-9: a malformed line does not cancel a good one', async () => {
    const lines = ['Visit-time: nonsense', ...office];
    expect(await visit('12:00:00', lines)).toMatchObject(inside);
    expect(await visit('03:00:00', lines)).toMatchObject(outside);
  });

  test('AC-9: only the group that applies to us counts', async () => {
    const lines = [...office, '', 'User-agent: ventanilla', 'Visit-time: 0100-0400'];
    expect(await visit('03:00:00', lines)).toMatchObject(inside);
    expect(await visit('12:00:00', lines)).toMatchObject(outside);
  });

  test('AC-9: the windows of every group that names ventanilla add up', async () => {
    const lines = [
      'User-agent: ventanilla',
      'Visit-time: 0100-0200',
      '',
      'User-agent: ventanilla',
      'Visit-time: 0300-0400',
    ];
    expect(await visit('01:30:00', lines)).toMatchObject(inside);
    expect(await visit('03:30:00', lines)).toMatchObject(inside);
    expect(await visit('12:00:00', lines)).toMatchObject(outside);
  });

  test('AC-9: a slot that falls after the window is not taken', async () => {
    const { read, pages, reserved } = setup(
      { [ROBOTS]: robotsTxt('User-agent: *', 'Crawl-delay: 5', ...office), [PAGE]: OK },
      { start: day('16:59:58') },
    );
    expect((await read(PAGE)).ok).toBe(true);
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'blocked_by_robots' });
    expect(pages().length).toBe(1);
    expect(reserved.length).toBe(1);
  });

  test('AC-9: the time of the slot counts, not the time of the call', async () => {
    const { read, hosts, clock, elapsed } = setup(
      { [ROBOTS]: robotsTxt('User-agent: *', ...office), [PAGE]: OK },
      { start: day('08:59:58') },
    );
    // Someone else holds the slot until 09:00:01.
    await hosts.reserve('pages.example', clock.now(), 3000, new Date(day('10:00:00')));
    expect((await read(PAGE)).ok).toBe(true);
    expect(elapsed()).toBe(3000);
  });
});
