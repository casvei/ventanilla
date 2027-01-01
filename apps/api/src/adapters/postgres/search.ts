import { checkLimit, type SearchPort } from '../../ports/search.ts';
import type { Db } from './db.ts';
import { readNode, WITH_CAUSES, type ReadRow } from './graph.ts';

// The same expression as the index of migration 0007: keep the two in step.
const DOCUMENT = `setweight(to_tsvector('spanish'::regconfig, coalesce(translate(n.title, '@', 'a'), '')), 'A')
  || setweight(to_tsvector('spanish'::regconfig, coalesce(translate(n.description, '@', 'a'), '')), 'B')`;

// Each lexeme of the query is quoted and joined with OR, so any word may match. The text of
// the person is a bound value; it never reaches to_tsquery. No lexeme leaves NULL: no rows.
const SEARCH = `
  with search_terms as (
    select (select string_agg(quote_literal(lexeme), ' | ')
              from unnest(to_tsvector('spanish'::regconfig, translate($1::text, '@', 'a'))))::tsquery as terms
  )
  select ${WITH_CAUSES} as node, ts_rank(${DOCUMENT}, search_terms.terms) as score
    from nodes n, search_terms
   where (${DOCUMENT}) @@ search_terms.terms
     and n.status is distinct from 'withdrawn'
     and ($2::text[] is null or n.type = any($2::text[]))
     and ($3::text is null or n.scope = $3::text)
   order by score desc, n.id collate "C"
   limit $4::integer`;

export function createPostgresSearch(db: Db): SearchPort {
  return {
    async search(query, { types, scope, limit }) {
      checkLimit(limit);
      const { rows } = await db.query<{ node: ReadRow; score: number }>(SEARCH, [
        query,
        types ?? null,
        scope ?? null,
        limit,
      ]);
      return rows.map((row) => ({ node: readNode(row.node), score: row.score }));
    },
  };
}
