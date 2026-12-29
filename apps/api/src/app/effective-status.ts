export type Status = 'withdrawn' | 'needs_review' | 'link_degraded' | 'unverifiable' | 'ok';

// Most severe first.
const SEVERITY: readonly Status[] = [
  'withdrawn',
  'needs_review',
  'link_degraded',
  'unverifiable',
  'ok',
];

// The most severe of the curated status and the observed ones.
export function effectiveStatus(curated: Status, observed: readonly Status[]): Status {
  return SEVERITY.find((status) => status === curated || observed.includes(status)) ?? curated;
}

export interface Observation {
  at: Date;
  last_verified: string | undefined;
}

// Calendar day of an instant in Madrid, as YYYY-MM-DD.
const madridDay = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(at);

// A confirmation that is newer than the observed one and not before the Madrid day of the observation.
export function isSettled(observation: Observation, lastVerified: string | undefined): boolean {
  if (lastVerified === undefined) return false;
  if (observation.last_verified !== undefined && lastVerified <= observation.last_verified) {
    return false;
  }
  return lastVerified >= madridDay(observation.at);
}
