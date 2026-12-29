-- What the watch of links remembers between runs. No official text: pointers, hashes, codes,
-- counts and times.

-- The counted readings of one pointer, or of one fallback_url, which has '' as its locator.
create table link_counts (
  url text not null,
  locator text not null,
  outcome text not null,
  times integer not null,
  counted_at timestamptz not null,
  content_hash text,
  same_hash integer not null,
  hash_since timestamptz not null,
  primary key (url, locator)
);

-- The content that the readings of one node are compared with.
create table link_baselines (
  node text not null references nodes on delete cascade,
  url text not null,
  locator text not null,
  content_hash text not null,
  last_verified text,
  varying integer not null,
  primary key (node, url, locator)
);

create table host_outages (
  host text primary key,
  times integer not null,
  counted_at timestamptz not null
);
