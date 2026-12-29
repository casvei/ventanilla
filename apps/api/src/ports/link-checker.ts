import type { SourcePointer } from './source-reader.ts';

type Redirected =
  | { outcome: 'moved'; to: string }
  | { outcome: 'redirected_to_home'; to: string };

type NotRead =
  | Redirected
  | { outcome: 'gone' }
  | { outcome: 'blocked' }
  | { outcome: 'unavailable' }
  | { outcome: 'not_checked' };

export type CheckResult =
  | { outcome: 'ok'; content_hash: string }
  | { outcome: 'zone_missing' }
  | NotRead;

export type CheckLinkResult = { outcome: 'ok' } | NotRead;

// One checker is one run: each page is requested once, and its answer is shared.
export interface LinkCheckerPort {
  check(pointer: SourcePointer): Promise<CheckResult>;
  checkLink(url: string): Promise<CheckLinkResult>;
}
