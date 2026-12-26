import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { expect, test } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

test('AC-5: the bundled package runs without Node globals', async () => {
  const { build } = await import('vite');
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  const distBefore = existsSync(dist);

  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: 'src/index.ts', formats: ['iife'], name: 'VentanillaPath' },
    },
  });

  const outputs = [result].flat().flatMap((r) => ('output' in r ? r.output : []));
  expect(outputs.map((o) => o.type)).toEqual(['chunk']);
  const chunk = outputs[0] as Extract<(typeof outputs)[number], { type: 'chunk' }>;
  expect([...chunk.imports, ...chunk.dynamicImports]).toEqual([]);
  expect(existsSync(dist)).toBe(distBefore);

  const context = vm.createContext({ TextEncoder, TextDecoder, btoa, atob });
  vm.runInContext(chunk.code, context);
  const seen = vm.runInContext(
    `const error = new VentanillaPath.PathError('cycle', 'x');
     [error instanceof Error, error.code, typeof process, typeof require].join()`,
    context,
  ) as string;
  expect(seen).toBe('true,cycle,undefined,undefined');
});
