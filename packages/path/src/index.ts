// Skeleton: the error type and the graph type only. Path logic is not implemented yet.
import type { GraphModel } from '@ventanilla/graph-schema';

type PathErrorCode = 'unknown_procedure' | 'cycle' | 'malformed_state' | 'unsupported_state_version';

export class PathError extends Error {
  readonly code: PathErrorCode;

  constructor(code: PathErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'PathError';
  }
}

export type PathGraph = GraphModel & { graph_version: string };
