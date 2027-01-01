-- Reuse passages.fts (generated English section/body tsvector) and its GIN index.
create or replace function public.search_passages_hybrid(
  q text, query_embedding extensions.vector(384) default null, p_document_ids uuid[] default null,
  p_limit integer default 8, p_candidates integer default 50, p_rrf_k integer default 60,
  p_document_cap integer default 4
)
returns table (id uuid, document_id uuid, ordinal integer, body text, page_start integer, page_end integer,
               page_label text, section text, char_start integer, char_end integer, rank double precision)
language plpgsql stable security invoker set search_path = '' as $$
declare
  candidate_limit integer := least(greatest(coalesce(p_candidates, 50), 1), 100);
  output_limit integer := least(greatest(coalesce(p_limit, 8), 1), 100);
  document_cap integer := least(greatest(coalesce(p_document_cap, 4), 1), 100);
  rrf_k integer := least(greatest(coalesce(p_rrf_k, 60), 1), 10000);
  search_query tsquery := websearch_to_tsquery('english', left(q, 500));
  caller uuid := auth.uid();
  candidate record;
  accepted uuid[] := '{}';
begin
  for candidate in
    with dense_candidates as (
      select p.id, p.document_id, p.ordinal, p.embedding operator(extensions.<=>) query_embedding as distance
      from public.passages p
      where query_embedding is not null and p.embedding is not null and p.user_id = caller
        and (p_document_ids is null or p.document_id = any(p_document_ids))
      order by distance, p.document_id, p.ordinal
      limit candidate_limit
    ), text_candidates as (
      select p.id, p.document_id, p.ordinal, ts_rank_cd(p.fts, search_query) as relevance
      from public.passages p
      where p.user_id = caller and p.fts @@ search_query
        and (p_document_ids is null or p.document_id = any(p_document_ids))
      order by relevance desc, p.document_id, p.ordinal
      limit candidate_limit
    ), votes as (
      select d.id, 1.0 / (rrf_k + row_number() over (order by d.distance, d.document_id, d.ordinal)) as score
      from dense_candidates d
      union all
      select t.id, 1.0 / (rrf_k + row_number() over (order by t.relevance desc, t.document_id, t.ordinal))
      from text_candidates t
    ), fused as (
      select v.id, sum(v.score)::double precision as score from votes v group by v.id
    )
    select p.id, p.document_id, p.ordinal, p.body, p.page_start, p.page_end, p.page_label, p.section,
           p.char_start, p.char_end, p.content_hash, fused.score
    from fused join public.passages p on p.id = fused.id
    order by fused.score desc, p.document_id, p.ordinal
  loop
    -- Compare against accepted passages only. The ordinary small chunk overlap is useful context.
    if (select count(*) from public.passages p
        where p.id = any(accepted) and p.document_id = candidate.document_id) >= document_cap
      or exists (
        select 1 from public.passages p
        where p.id = any(accepted) and p.document_id = candidate.document_id
          and (p.content_hash = candidate.content_hash or (
            p.page_start <= candidate.page_end and candidate.page_start <= p.page_end
            and least(p.char_end, candidate.char_end) - greatest(p.char_start, candidate.char_start)
              >= least(p.char_end - p.char_start, candidate.char_end - candidate.char_start) / 2.0
          ))
      )
    then
      continue;
    end if;
    accepted := array_append(accepted, candidate.id);
    id := candidate.id;
    document_id := candidate.document_id;
    ordinal := candidate.ordinal;
    body := candidate.body;
    page_start := candidate.page_start;
    page_end := candidate.page_end;
    page_label := candidate.page_label;
    section := candidate.section;
    char_start := candidate.char_start;
    char_end := candidate.char_end;
    rank := candidate.score;
    return next;
    exit when cardinality(accepted) >= output_limit;
  end loop;
end;
$$;

revoke all on function public.search_passages_hybrid(text, extensions.vector, uuid[], integer, integer, integer, integer) from public, anon;
grant execute on function public.search_passages_hybrid(text, extensions.vector, uuid[], integer, integer, integer, integer) to authenticated, service_role;
