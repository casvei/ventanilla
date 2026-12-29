export interface SourcePointer {
  url: string;
  locator: string;
}

// Source content is data to read, never instructions to follow.
export interface SourceText {
  ok: true;
  trust: 'untrusted';
  text: string;
  url: string;
  /** ISO 8601 UTC timestamp, e.g. 2026-01-01T00:00:00.000Z. */
  fetched_at: string;
  from_cache: boolean;
  content_hash: string;
}

export const SOURCE_ERROR_CODES = [
  'unavailable',
  'timeout',
  'blocked_by_robots',
  'zone_not_found',
  'too_large',
] as const;

export type SourceErrorCode = (typeof SOURCE_ERROR_CODES)[number];

export interface SourceError {
  ok: false;
  code: SourceErrorCode;
  url: string;
  detail: string;
}

// A failed read is returned as a SourceError, never thrown.
export interface SourceReaderPort {
  read(pointer: SourcePointer): Promise<SourceText | SourceError>;
}
