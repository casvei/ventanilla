-- Full-text index for the search: the title weighs A, the description B, both in Spanish.
-- The search query repeats this expression, so the planner can use the index.
create index nodes_search on nodes using gin (
  (setweight(to_tsvector('spanish'::regconfig, coalesce(translate(title, '@', 'a'), '')), 'A')
   || setweight(to_tsvector('spanish'::regconfig, coalesce(translate(description, '@', 'a'), '')), 'B'))
);
