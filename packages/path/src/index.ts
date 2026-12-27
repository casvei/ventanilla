// Public surface: the procedure path, its subgraph and diff, the notebook state codec, the error
// type and the graph type.
import type { GraphModel } from '@ventanilla/graph-schema';

export type { Answers } from './conditions.ts';
export { diffNotebook, type NotebookDiff, type StepChange } from './diff.ts';
export { PathError, type PathErrorCode } from './errors.ts';
export type { Choice, Item, Notebook, NotebookStep } from './notebook.ts';
export { procedurePath } from './path.ts';
export { decodeState, encodeState, notebookState, type NotebookState } from './state.ts';
export { subgraphFor } from './subgraph.ts';

export type PathGraph = GraphModel & { graph_version: string };
