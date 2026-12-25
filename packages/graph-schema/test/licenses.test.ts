// Licence drift test: the licence texts and the `license` field of every manifest must match.
// Each check returns messages naming the file that is wrong, so a failure says what drifted.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { repoUrl } from './helpers';

const LICENSE = 'AGPL-3.0-or-later';
const DIGESTS = {
  LICENSE: '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0',
  'graph/LICENSE': '28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5',
};

type Bytes = Buffer | undefined; // undefined: the file is missing
interface Repo {
  files: Record<string, Bytes>; // repo-relative path → bytes
  packages: string[]; // repo-relative package directories
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const manifestPaths = (packages: string[]): string[] => [
  'package.json',
  ...packages.map((dir) => `${dir}/package.json`),
];

// Digests maps each licence path to its expected SHA-256.
function problemsOf({ files, packages }: Repo, digests: Record<string, string>): string[] {
  const problems: string[] = [];
  for (const [path, digest] of Object.entries(digests)) {
    const bytes = files[path];
    if (bytes === undefined) problems.push(`${path}: missing`);
    else if (sha256(bytes) !== digest) problems.push(`${path}: not the expected licence text`);
  }
  for (const path of manifestPaths(packages)) {
    const bytes = files[path];
    if (bytes === undefined) {
      problems.push(`${path}: missing`);
      continue;
    }
    const { license } = JSON.parse(bytes.toString('utf8')) as { license?: string };
    if (license !== LICENSE) {
      problems.push(`${path}: license is ${license ?? 'absent'}, expected ${LICENSE}`);
    }
  }
  return problems;
}

function readRepo(): Repo {
  const packages = readdirSync(repoUrl('packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/${entry.name}`);
  const bytesOf = (path: string): Bytes =>
    existsSync(repoUrl(path)) ? readFileSync(repoUrl(path)) : undefined;
  const paths = [...Object.keys(DIGESTS), ...manifestPaths(packages)];
  return {
    files: Object.fromEntries(paths.map((path) => [path, bytesOf(path)])),
    packages,
  };
}

test('the licence texts and manifests match', () => {
  expect(problemsOf(readRepo(), DIGESTS)).toEqual([]);
});

// In-memory repository: the licence texts are stand-ins whose digests are passed alongside.
const texts = { LICENSE: Buffer.from('licence A'), 'graph/LICENSE': Buffer.from('licence B') };
const standIns = Object.fromEntries(Object.entries(texts).map(([p, b]) => [p, sha256(b)]));
const manifest = (license?: string): Buffer =>
  Buffer.from(JSON.stringify(license === undefined ? { name: 'x' } : { name: 'x', license }));
const good: Record<string, Bytes> = {
  ...texts,
  'package.json': manifest(LICENSE),
  'packages/a/package.json': manifest(LICENSE),
};
const check = (files: Record<string, Bytes> = {}, packages = ['packages/a']): string[] =>
  problemsOf({ files: { ...good, ...files }, packages }, standIns);

test('a healthy repository has no problems', () => {
  expect(check()).toEqual([]);
});

test('a missing licence text is reported by name', () => {
  expect(check({ LICENSE: undefined })).toContain('LICENSE: missing');
  expect(check({ 'graph/LICENSE': undefined })).toContain('graph/LICENSE: missing');
});

test('a wrong licence text is reported by name', () => {
  expect(check({ LICENSE: Buffer.from('other') })).toEqual([
    'LICENSE: not the expected licence text',
  ]);
  expect(check({ 'graph/LICENSE': Buffer.from('other') })).toEqual([
    'graph/LICENSE: not the expected licence text',
  ]);
});

test('a manifest without the license field is reported by name', () => {
  expect(check({ 'package.json': manifest() })).toEqual([
    `package.json: license is absent, expected ${LICENSE}`,
  ]);
});

test('a manifest with another license value is reported by name', () => {
  expect(check({ 'packages/a/package.json': manifest('MIT') })).toEqual([
    `packages/a/package.json: license is MIT, expected ${LICENSE}`,
  ]);
});

test('a missing manifest is reported by name', () => {
  expect(check({ 'package.json': undefined })).toContain('package.json: missing');
});

test('a newly added package is covered without editing the test', () => {
  const packages = ['packages/a', 'packages/b'];
  expect(check({}, packages)).toEqual(['packages/b/package.json: missing']);
  expect(check({ 'packages/b/package.json': manifest(LICENSE) }, packages)).toEqual([]);
  expect(check({ 'packages/b/package.json': manifest('MIT') }, packages)).toEqual([
    `packages/b/package.json: license is MIT, expected ${LICENSE}`,
  ]);
});
