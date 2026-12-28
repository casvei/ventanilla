-- The url of a result is not always that of its pointer. A cached row can always be read again,
-- so the table is emptied rather than filled in.
delete from source_cache;
alter table source_cache add column source_url text not null;
