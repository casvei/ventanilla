// Skeleton: the error type and the graph type only. Path logic is not implemented yet.
import type { GraphModel } from '@ventanilla/graph-schema';

export { PathError, type PathErrorCode } from './errors.ts';

export type PathGraph = GraphModel & { graph_version: string };
