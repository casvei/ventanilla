// What the watch of links remembers between runs: pointers, hashes, codes, counts and times.

export interface WatchedNode {
  id: string;
  url?: string;
  locator?: string;
  fallback_url?: string;
  last_verified?: string;
}

// The counted readings of one pointer, or of one fallback_url, which has '' as its locator.
export interface LinkCount {
  url: string;
  locator: string;
  outcome: string;
  // Counted readings in a row with this outcome.
  times: number;
  counted_at: Date;
  content_hash?: string;
  // Counted readings in a row with this hash, and when the first of them was read.
  same_hash: number;
  hash_since: Date;
}

// The content that the readings of one node are compared with.
export interface Baseline {
  node: string;
  url: string;
  locator: string;
  content_hash: string;
  // The curated date of the node when this content was taken.
  last_verified?: string;
  // Counted readings in a row, each with a hash other than the one before.
  varying: number;
}

export interface OutageCount {
  host: string;
  times: number;
  counted_at: Date;
}

export interface WatchMemory {
  links: LinkCount[];
  baselines: Baseline[];
  outages: OutageCount[];
}

export interface WatchStorePort {
  // `nodes` are all those of the loaded graph.
  read(): Promise<WatchMemory & { nodes: WatchedNode[] }>;
  // Replaces the whole memory at once. A baseline of a node that is gone is left out.
  save(memory: WatchMemory): Promise<void>;
}
