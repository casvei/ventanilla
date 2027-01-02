// The class of every column of every table, checked against the catalogue by `auditDatabase`.
// pointer: where official content lives; metadata: graph structure and bookkeeping;
// own_description: text the project wrote; fingerprint: hashes and times of what was read;
// observed_status: a status observed on a node; expiring_cache: official text kept until it expires.

type ColumnClass =
  | 'pointer'
  | 'metadata'
  | 'own_description'
  | 'fingerprint'
  | 'observed_status'
  | 'expiring_cache';

interface TablePolicy {
  readonly columns: Readonly<Record<string, ColumnClass>>;
  // The column that ends the life of the expiring_cache columns of the table.
  readonly expiry?: string;
}

export const SCHEMA_POLICY: Readonly<Record<string, TablePolicy>> = {
  graph_meta: {
    columns: { only_row: 'metadata', graph_version: 'metadata', loaded_at: 'metadata' },
  },
  nodes: {
    columns: {
      id: 'metadata',
      position: 'metadata',
      type: 'metadata',
      title: 'own_description',
      description: 'own_description',
      url: 'pointer',
      fallback_url: 'pointer',
      locator: 'pointer',
      scope: 'metadata',
      status: 'metadata',
      last_verified: 'metadata',
      reviewer: 'metadata',
      fields: 'metadata',
    },
  },
  edges: {
    columns: {
      position: 'metadata',
      source: 'metadata',
      type: 'metadata',
      target: 'metadata',
      fields: 'metadata',
    },
  },
  variables: {
    columns: { id: 'metadata', position: 'metadata', fields: 'metadata' },
  },
  observations: {
    columns: {
      id: 'metadata',
      node: 'metadata',
      url: 'pointer',
      locator: 'pointer',
      status: 'observed_status',
      cause: 'observed_status',
      reason: 'observed_status',
      effective_date: 'observed_status',
      observed_at: 'observed_status',
      last_verified: 'metadata',
      target: 'pointer',
    },
  },
  derived_statuses: {
    columns: {
      observation: 'metadata',
      node: 'metadata',
      last_verified: 'metadata',
      settled: 'observed_status',
    },
  },
  propagation: {
    columns: { relation: 'metadata', direction: 'metadata' },
  },
  source_fingerprints: {
    columns: {
      node: 'metadata',
      url: 'pointer',
      locator: 'pointer',
      content_hash: 'fingerprint',
      first_seen_at: 'fingerprint',
      last_seen_at: 'fingerprint',
    },
  },
  source_cache: {
    columns: {
      url: 'pointer',
      locator: 'pointer',
      source_url: 'pointer',
      text: 'expiring_cache',
      content_hash: 'fingerprint',
      fetched_at: 'metadata',
      expires_at: 'metadata',
    },
    expiry: 'expires_at',
  },
  host_access: {
    columns: {
      host: 'metadata',
      next_slot_at: 'metadata',
      robots_body: 'expiring_cache',
      robots_expires_at: 'metadata',
    },
    expiry: 'robots_expires_at',
  },
  link_counts: {
    columns: {
      url: 'pointer',
      locator: 'pointer',
      outcome: 'metadata',
      times: 'metadata',
      counted_at: 'fingerprint',
      content_hash: 'fingerprint',
      same_hash: 'metadata',
      hash_since: 'fingerprint',
    },
  },
  link_baselines: {
    columns: {
      node: 'metadata',
      url: 'pointer',
      locator: 'pointer',
      content_hash: 'fingerprint',
      last_verified: 'metadata',
      varying: 'metadata',
    },
  },
  host_outages: {
    columns: { host: 'metadata', times: 'metadata', counted_at: 'metadata' },
  },
  notice_keys: {
    columns: {
      node: 'metadata',
      url: 'pointer',
      locator: 'pointer',
      status: 'observed_status',
      cause: 'observed_status',
      observed_at: 'observed_status',
      last_verified: 'metadata',
      lifted: 'observed_status',
    },
  },
  watch_runs: {
    columns: {
      id: 'metadata',
      job: 'metadata',
      started_at: 'metadata',
      ended_at: 'metadata',
      failed: 'metadata',
      notice_failed: 'metadata',
    },
  },
  llm_usage: {
    columns: {
      day: 'metadata',
      model: 'metadata',
      calls: 'metadata',
      input_tokens: 'metadata',
      output_tokens: 'metadata',
      reasoning_tokens: 'metadata',
      cost_eur: 'metadata',
    },
  },
  schema_migrations: {
    columns: { name: 'metadata', checksum: 'fingerprint' },
  },
};
