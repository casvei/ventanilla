import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { loadConfig } from '../src/index.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const IMAGE =
  'postgres:19.0-alpine@sha256:6b82e2d3451fb17269ec8993e3aaad8e02f8d729c8c207a0a3cb83a3e938b6b8';
const DEFAULT_URL = new URL(loadConfig({}).databaseUrl);

const read = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');

// The lines of a YAML text without blank lines and comments.
const yaml = (path: string): string[] =>
  read(path)
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, '').trimEnd())
    .filter((line) => line !== '');

const indent = (line: string): number => line.length - line.trimStart().length;

// The lines nested under the first `key:` line, without the key itself.
function block(lines: string[], key: string): string[] {
  const start = lines.findIndex((line) => line.trim() === `${key}:`);
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => indent(line) <= indent(lines[start]));
  return end < 0 ? rest : rest.slice(0, end);
}

// The variables that `loadConfig` reads, with the two that only the tools read.
function variables(): string[] {
  const names = new Set<string>();
  loadConfig(
    new Proxy<Record<string, string | undefined>>(
      {},
      {
        get: (_, name) => {
          names.add(String(name));
          return undefined;
        },
      },
    ),
  );
  return [...names, 'VENTANILLA_DB_PORT', 'TEST_DATABASE_URL'];
}

describe('AC-3: the compose files', () => {
  test('compose.yaml only includes the development file', () => {
    expect(yaml('compose.yaml').join('\n')).toMatch(
      /^include:\n\s*- (path: )?["']?(\.\/)?deploy\/compose\.dev\.yaml["']?$/,
    );
  });

  test('db has the image, the names, the volume and the local port', () => {
    const db = block(yaml('deploy/compose.dev.yaml'), 'db').join('\n');
    expect(db).toContain(`image: ${IMAGE}`);
    expect(db).toMatch(/container_name: ["']?ventanilla-db["']?$/m);
    expect(db).toMatch(/- ["']?ventanilla-db:\/var\/lib\/postgresql["']?$/m);
    const ports = block(db.split('\n'), 'ports').map((line) => line.trim());
    expect(ports).toHaveLength(1);
    expect(ports[0]).toMatch(
      new RegExp(`^- ["']?127\\.0\\.0\\.1:\\$\\{VENTANILLA_DB_PORT:-${DEFAULT_URL.port}\\}:5432["']?$`),
    );
  });

  test('the volume is named ventanilla-db, without a project prefix', () => {
    const lines = yaml('deploy/compose.dev.yaml');
    const top = lines.slice(lines.indexOf('volumes:'));
    expect(lines).toContain('volumes:');
    expect(block(top, 'ventanilla-db').map((line) => line.trim())).toContain('name: ventanilla-db');
  });

  test('db has the credentials of the default DATABASE_URL and a health check over TCP', () => {
    const db = block(yaml('deploy/compose.dev.yaml'), 'db');
    const environment = block(db, 'environment').join('\n');
    for (const [name, value] of [
      ['POSTGRES_USER', DEFAULT_URL.username],
      ['POSTGRES_PASSWORD', DEFAULT_URL.password],
      ['POSTGRES_DB', DEFAULT_URL.pathname.slice(1)],
    ]) {
      expect(environment).toMatch(new RegExp(`${name}(: |=)["']?${value}["']?$`, 'm'));
    }
    const health = block(db, 'healthcheck').join(' ');
    expect(health).toMatch(/pg_isready\b.*-h["', ]+127\.0\.0\.1/);
  });
});

describe('AC-5: .env.example', () => {
  test('lists every variable with its default or a comment, and no real secret', () => {
    const lines = read('.env.example').split('\n');
    const config = loadConfig({});
    for (const name of variables()) {
      const at = lines.findIndex((line) => new RegExp(`^(# ?)?${name}=`).test(line));
      expect(at, name).toBeGreaterThanOrEqual(0);
      const value = lines[at].slice(lines[at].indexOf('=') + 1).trim();
      expect(value !== '' || (lines[at - 1] ?? '').startsWith('#'), name).toBe(true);
      // A value given for a variable of the configuration is its default.
      if (value !== '' && !['VENTANILLA_DB_PORT', 'TEST_DATABASE_URL'].includes(name)) {
        expect(loadConfig({ [name]: value.split(/\s+#/)[0] }), name).toEqual(config);
      }
    }
    for (const [, password] of read('.env.example').matchAll(/postgres(?:ql)?:\/\/[^:\s]+:([^@\s]+)@/g)) {
      expect(password).toBe(DEFAULT_URL.password);
    }
  });

  test('git ignores .env and not .env.example', () => {
    const ignored = (path: string) =>
      spawnSync('git', ['check-ignore', '--no-index', '-q', path], { cwd: ROOT }).status === 0;
    expect({ env: ignored('.env'), example: ignored('.env.example') }).toEqual({
      env: true,
      example: false,
    });
  });
});

const HARNESS = `  harness:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - name: Enable Corepack (pins pnpm from packageManager)
        run: corepack enable
      - name: Run harness
        env:
          COREPACK_ENABLE_DOWNLOAD_PROMPT: "0"
        run: make harness`;

describe('AC-6: the CI workflow', () => {
  test('has the job postgres beside an unchanged harness', () => {
    const jobs = block(yaml('.github/workflows/ci.yml'), 'jobs');
    expect(jobs.filter((line) => indent(line) === 2).map((line) => line.trim())).toEqual([
      'harness:',
      'postgres:',
    ]);
    expect(read('.github/workflows/ci.yml')).toContain(HARNESS);

    const job = block(jobs, 'postgres');
    const text = job.join('\n');
    const images = job.filter((line) => line.trim().startsWith('image:'));
    expect(images.map((line) => line.trim().replace(/["']/g, ''))).toEqual([`image: ${IMAGE}`]);
    expect(block(job, 'services').join('\n')).toContain(IMAGE);
    expect(text).toMatch(/TEST_DATABASE_URL: ["']?postgres(ql)?:\/\//);
    expect(text.match(/vitest run.*$/gm)).toEqual([
      'vitest run apps/api/test/graph-port.pglite.test.ts',
    ]);
    expect(text).not.toMatch(/make |pnpm (run )?test\b/);
  });
});

describe('AC-7: README.md', () => {
  test('documents the two commands, the removal of the database and every variable', () => {
    const readme = read('README.md');
    expect(readme).toContain('pnpm ventanilla graph load');
    expect(readme).toContain('docker compose up -d db');
    expect(readme).toMatch(
      /docker compose down [^\n`]*(-v\b|--volumes\b)|docker volume rm ventanilla-db/,
    );
    expect(variables().filter((name) => !readme.includes(name))).toEqual([]);
  });
});

describe('AC-8: the type checker', () => {
  test('covers the entry point', () => {
    const { include } = JSON.parse(read('apps/api/tsconfig.json'));
    expect(include).toEqual(expect.arrayContaining(['src', 'test', 'bin', 'bench', 'smoke']));
  });
});

describe('AC-7: bench:cache', () => {
  test('is a script of the api package that no make target runs', () => {
    const { scripts } = JSON.parse(read('apps/api/package.json'));
    expect(scripts['bench:cache']).toMatch(/bench\/cache\.ts/);
    expect(read('Makefile')).not.toMatch(/bench:cache|bench\/cache/);
  });
});

describe('AC-8: README.md documents read-source', () => {
  test('the command, its output, its errors and the bench', () => {
    const readme = read('README.md');
    for (const part of [
      'pnpm ventanilla read-source',
      'last_verified',
      'cache: hit',
      'cache: miss',
      'source_',
      'unavailable',
      'timeout',
      'blocked_by_robots',
      'zone_not_found',
      'too_large',
      'Unknown node',
      'bench:cache',
    ]) {
      expect(readme.includes(part), part).toBe(true);
    }
  });

  test('no text says that no command uses the SOURCE_* variables', () => {
    for (const path of ['README.md', '.env.example']) {
      expect(read(path).includes('no command uses them'), path).toBe(false);
    }
    const rows = read('README.md')
      .split('\n')
      .filter((line) => line.startsWith('| `SOURCE_'));
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.split('|')[3]).toContain('read-source');
  });
});
