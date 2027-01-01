import type { ModelNode } from '@ventanilla/graph-schema';

export interface SearchOptions {
  types?: string[];
  scope?: string;
  limit: number;
}

// The node carries its effective status. The score orders the hits; its scale is not a contract.
export interface SearchHit {
  node: ModelNode;
  score: number;
}

export interface SearchPort {
  search(query: string, options: SearchOptions): Promise<SearchHit[]>;
}

// Refuses a limit outside 1 to 20 before any query runs.
export function checkLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new RangeError(`limit must be an integer from 1 to 20, got ${limit}`);
  }
}
