-- Shared paper metadata may only be written by the trusted server.
-- Before: any signed-in user could call upsert_paper() with arbitrary identifiers and text,
-- creating fake canonical records or filling empty fields of real ones (metadata poisoning).
-- Now: only service_role may call it. The app re-fetches metadata from OpenAlex, arXiv or
-- Crossref by identifier on the server and never trusts client-supplied bibliographic fields.

create or replace function public.upsert_paper(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if coalesce(p ->> 'key', '') = '' or coalesce(p ->> 'title', '') = '' then
    raise exception 'key and title are required' using errcode = '22023';
  end if;

  insert into public.papers (key, doi, arxiv_id, openalex_id, title, authors, year, venue, abstract,
                             open_access, topics, sources, pdf_url)
  values (
    p ->> 'key', nullif(p ->> 'doi', ''), nullif(p ->> 'arxiv_id', ''), nullif(p ->> 'openalex_id', ''),
    p ->> 'title', coalesce(p -> 'authors', '[]'::jsonb), (p ->> 'year')::smallint,
    nullif(p ->> 'venue', ''), nullif(p ->> 'abstract', ''), coalesce(p -> 'open_access', '{}'::jsonb),
    coalesce(array(select jsonb_array_elements_text(p -> 'topics')), '{}'),
    coalesce(array(select jsonb_array_elements_text(p -> 'sources')), '{}'),
    nullif(p ->> 'pdf_url', '')
  )
  on conflict (key) do update set
    doi         = coalesce(public.papers.doi, excluded.doi),
    arxiv_id    = coalesce(public.papers.arxiv_id, excluded.arxiv_id),
    openalex_id = coalesce(public.papers.openalex_id, excluded.openalex_id),
    abstract    = coalesce(public.papers.abstract, excluded.abstract),
    venue       = coalesce(public.papers.venue, excluded.venue),
    year        = coalesce(public.papers.year, excluded.year),
    pdf_url     = coalesce(public.papers.pdf_url, excluded.pdf_url)
  returning id into v_id;

  return v_id;
end $$;

alter function public.upsert_paper(jsonb) owner to postgres;
revoke all on function public.upsert_paper(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_paper(jsonb) to service_role;
