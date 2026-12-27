// Public surface: the notebook state codec, the error type and the graph type. Path logic is not implemented yet.
import type { GraphModel } from '@ventanilla/graph-schema';

export { PathError, type PathErrorCode } from './errors.ts';
export { decodeState, encodeState, type NotebookState } from './state.ts';

export type PathGraph = GraphModel & { graph_version: string };
