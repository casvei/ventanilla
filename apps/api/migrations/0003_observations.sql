drop table observed_status;

-- What the watch observes, apart from the curated status that the graph carries.
create table observations (
  id integer generated always as identity primary key,
  node text not null references nodes on delete cascade,
  url text not null,
  locator text not null,
  status text not null check (status in ('needs_review', 'link_degraded', 'unverifiable')),
  cause text not null,
  reason text not null,
  effective_date text,
  observed_at timestamptz not null,
  -- The curated date of the node when it was first observed.
  last_verified text,
  target text,
  unique (node, url, locator, cause)
);

-- A node that an observation reaches. `settled` stays, so that a load does not bring it back.
create table derived_statuses (
  observation integer not null references observations on delete cascade,
  node text not null references nodes on delete cascade,
  last_verified text,
  settled boolean not null,
  primary key (observation, node)
);
create index derived_statuses_node on derived_statuses (node);

-- The direction of each relation type, as the vocabulary of the loaded graph declares it.
create table propagation (
  relation text primary key,
  direction text not null
);
