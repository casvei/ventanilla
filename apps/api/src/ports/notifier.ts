// The summary of one watch run and where it is delivered.
import type { WatchResult } from '../app/watch-links.ts';
import type { ObservedStatus } from './observations.ts';
import type { SourcePointer } from './source-reader.ts';

export interface Titled {
  node: string;
  title: string;
}

export interface SummaryChange extends Titled {
  pointer: SourcePointer;
  status_before: string;
  status_after: string;
  cause: string;
  effective_date?: string;
  // A fallback_url that works.
  fallback?: string;
  affected: Titled[];
}

export interface Summary {
  run: { job: string; started_at: Date; ended_at: Date };
  changes: SummaryChange[];
  lifted: (Titled & { pointer: SourcePointer; status: ObservedStatus; cause: string })[];
  pending: WatchResult['pending'];
  outages: string[];
  manual: {
    unverifiable: { node: string }[];
    blocked_fallbacks: { node: string; url: string }[];
    listed: { node: string; reason: string }[];
  };
  broken_fallbacks: { node: string; url: string }[];
  no_working_link: string[];
  varying: WatchResult['varying'];
  counts: { changes: number; lifted: number; untouched: number };
}

export interface NotifierPort {
  notify(summary: Summary): Promise<void>;
}

// The GMT day of the start of a run, as YYYY-MM-DD.
export const reportDay = (start: Date): string => start.toISOString().slice(0, 10);
// The GMT start time of a run to the millisecond, digits only.
export const runId = (start: Date): string => start.toISOString().replace(/\D/g, '');
