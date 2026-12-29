import type { SourcePointer } from './source-reader.ts';

export type ObservedStatus = 'needs_review' | 'link_degraded' | 'unverifiable';

export interface Observation {
  node: string;
  pointer: SourcePointer;
  status: ObservedStatus;
  // A code, an HTTP status or a BOE identifier, as `reason` is: never a sentence.
  cause: string;
  reason: string;
  effective_date?: string;
  observed_at: Date;
  // Where a redirect leads. Stored whole only for a host that the graph declares.
  target?: string;
}

export interface StoredObservation extends Observation {
  // The curated date of the node when it was first observed.
  last_verified?: string;
}

export interface ObservationsPort {
  // The same node, pointer and cause is the same observation.
  record(observation: Observation): Promise<void>;
  list(): Promise<StoredObservation[]>;
  lift(observation: Pick<Observation, 'node' | 'pointer' | 'cause'>): Promise<void>;
}
