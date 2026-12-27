// Public surface: the procedure path, the notebook state codec, the error type and the graph type.
import type { GraphModel } from '@ventanilla/graph-schema';

export type { Answers } from './conditions.ts';
export { PathError, type PathErrorCode } from './errors.ts';
export type { Choice, Item, Notebook, NotebookStep } from './notebook.ts';
export { procedurePath } from './path.ts';
export { decodeState, encodeState, type NotebookState } from './state.ts';

export type PathGraph = GraphModel & { graph_version: string };
