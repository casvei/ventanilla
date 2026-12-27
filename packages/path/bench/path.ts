// Benchmark of procedurePath on the seed graph and on the synthetic graph. Run: pnpm path:bench.
// The seed run calls procedurePath for every procedure of graph/, with no answers; the synthetic
// run calls it for the procedure of syntheticGraph(), with no answers. Each prints one line.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { procedurePath, type PathGraph } from '../src/index.ts';
import { syntheticGraph, SYNTHETIC_PROCEDURE } from '../test/synthetic.ts';

const SEED = fileURLToPath(new URL('../../../graph/', import.meta.url));
const WARM_UP_RUNS = 3;
const MEASURED_RUNS = 20;
const LIMIT_MS = 300;

async function loadSeed(): Promise<PathGraph> {
  const loaded = await loadGraph(SEED);
  const vocabulary = parseVocabulary(readFileSync(join(SEED, 'vocabulary.yaml'), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error(`${SEED} does not load`);
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Prints one line and returns true when the median reaches the limit.
function bench(name: string, graph: PathGraph, run: () => void): boolean {
  for (let i = 0; i < WARM_UP_RUNS; i++) run();
  const times = Array.from({ length: MEASURED_RUNS }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  const ms = median(times);
  console.log(
    `${name}: nodes=${graph.nodes.length} runs=${MEASURED_RUNS} median_ms=${ms.toFixed(2)}`,
  );
  return ms >= LIMIT_MS;
}

const seed = await loadSeed();
const seedProcedures = seed.nodes.filter((node) => node.type === 'Procedure').map((node) => node.id);
const synthetic = syntheticGraph();

const seedSlow = bench('seed', seed, () => {
  for (const id of seedProcedures) procedurePath(seed, id, {});
});
const syntheticSlow = bench('synthetic', synthetic, () => {
  procedurePath(synthetic, SYNTHETIC_PROCEDURE, {});
});

if (seedSlow || syntheticSlow) process.exitCode = 1;
