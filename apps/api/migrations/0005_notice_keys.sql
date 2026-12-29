-- The observed statuses that a run summary already told. With `lifted`, the status is gone and its
-- lift is still to be told. No reference to `nodes`: the summary forgets the keys of a gone node.
create table notice_keys (
  node text not null,
  url text not null,
  locator text not null,
  status text not null,
  cause text not null,
  observed_at timestamptz not null,
  last_verified text,
  lifted boolean not null,
  primary key (node, cause, lifted)
);
