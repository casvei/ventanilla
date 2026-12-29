// What the run summaries remember: which observed statuses were already told.
import type { Propagation } from '@ventanilla/graph-schema';
import type { Status } from '../app/effective-status.ts';
import type { Edge } from '../app/propagation.ts';
import type { ObservedStatus } from './observations.ts';

// A told status of a node. With `lifted`, it is gone and its lift is still to be told.
export interface NoticeKey {
  node: string;
  url: string;
  locator: string;
  status: ObservedStatus;
  cause: string;
  observed_at: Date;
  // The curated date of the node when it was observed.
  last_verified?: string;
  lifted: boolean;
}

export interface NoticeMemory {
  keys: NoticeKey[];
  // The loaded graph; `status` is the curated one.
  nodes: { id: string; title: string; status: Status }[];
  edges: Edge[];
  directions: Readonly<Record<string, Propagation>>;
}

export interface NoticeStorePort {
  read(): Promise<NoticeMemory>;
  // At once: deletes the keys of `remove`, then stores those of `put`. A key is told apart by
  // node, cause and `lifted`.
  update(remove: NoticeKey[], put: NoticeKey[]): Promise<void>;
}
