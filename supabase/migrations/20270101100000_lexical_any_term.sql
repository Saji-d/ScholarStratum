-- Keyword baseline: rank passages containing ANY query term (OR), instead of requiring every term.
-- websearch_to_tsquery ANDs all words, so natural-language questions matched almost nothing
-- (27 of 35 answerable eval queries returned zero rows). Cover-density ranking still rewards
-- passages containing more of the terms close together. Security model is unchanged.

create or replace function public.search_passages_lexical(q text, p_document_ids uuid[] default null,
                                                          p_limit integer default 8)
returns table (id uuid, document_id uuid, ordinal integer, body text, page_start integer, page_end integer,
               page_label text, section text, char_start integer, char_end integer, rank real)
language sql stable security invoker set search_path = '' as $$
  with terms as (
    select string_agg(quote_literal(lexeme), ' | ') as expr
    from unnest(tsvector_to_array(to_tsvector('english', left(q, 500)))) as lexeme
  ), query as (
    select to_tsquery('simple', expr) as tsq from terms where expr is not null
  )
  select p.id, p.document_id, p.ordinal, p.body, p.page_start, p.page_end, p.page_label, p.section,
         p.char_start, p.char_end, ts_rank_cd(p.fts, query.tsq) as rank
  from public.passages p, query
  where p.user_id = (select auth.uid())
    and p.fts @@ query.tsq
    and (p_document_ids is null or p.document_id = any (p_document_ids))
  order by rank desc, p.ordinal
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.search_passages_lexical(text, uuid[], integer) from public, anon;
grant execute on function public.search_passages_lexical(text, uuid[], integer) to authenticated, service_role;
