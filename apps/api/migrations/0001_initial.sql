create table graph_meta (
  only_row boolean primary key default true check (only_row),
  graph_version text not null,
  loaded_at timestamptz not null default now()
);

-- A column per common field of the vocabulary; every other field of a node goes in `fields`.
create table nodes (
  id text primary key,
  position integer not null,
  type text not null,
  title text,
  description text,
  url text,
  fallback_url text,
  locator text,
  scope text,
  status text,
  last_verified text,
  reviewer text,
  fields jsonb not null
);

create table edges (
  position integer primary key,
  source text not null references nodes on delete cascade,
  type text not null,
  target text not null references nodes on delete cascade,
  fields jsonb not null
);
create index edges_source on edges (source);
create index edges_target on edges (target);

create table variables (
  id text primary key,
  position integer not null,
  fields jsonb not null
);

create table observed_status (
  node text not null references nodes on delete cascade,
  status text not null,
  reason text,
  observed_at timestamptz not null
);

create table source_fingerprints (
  node text not null references nodes on delete cascade,
  url text not null,
  locator text not null,
  content_hash text not null,
  first_seen_at timestamptz not null,
  last_seen_at timestamptz not null,
  primary key (node, url, locator, content_hash)
);

create unlogged table source_cache (
  url text,
  locator text,
  text text not null,
  content_hash text not null,
  fetched_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (url, locator)
);

create table host_access (
  host text primary key,
  next_slot_at timestamptz not null,
  robots_body text not null,
  robots_expires_at timestamptz not null
);
