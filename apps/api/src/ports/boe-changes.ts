// What the BOE watch reads: daily summaries and, of one law, its later references, its state and
// the versions of a block. Dates are as the BOE writes them, eight digits, and are not validated.

export interface BoeSummary {
  day: string;
  // The identifiers of its items.
  ids: string[];
}

export interface LawState {
  repealed: boolean;
  annulled: boolean;
  repealed_on?: string;
}

export interface BlockVersion {
  // The norm that brought this version.
  norm: string;
  in_force?: string;
}

// `missing` is an answer that says there is no such thing; anything else could not be read.
export type BoeAnswer<T> = { ok: true; value: T } | { ok: false; missing: boolean; detail: string };

export interface BoeChangesPort {
  summary(day: string): Promise<BoeAnswer<BoeSummary>>;
  laterReferences(law: string): Promise<BoeAnswer<string[]>>;
  lawState(law: string): Promise<BoeAnswer<LawState>>;
  versions(law: string, anchor: string): Promise<BoeAnswer<BlockVersion[]>>;
}
