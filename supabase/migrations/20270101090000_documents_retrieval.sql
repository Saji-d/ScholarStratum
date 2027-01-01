-- Milestone 2: private document ingestion, passages, embeddings and durable rate limits.
--
-- Trust model
-- * Users can READ their own documents, passages and jobs, and DELETE their own documents.
-- * Only the trusted server (service_role) writes documents, passages, embeddings and jobs,
--   after validating the PDF and extracting text itself. Clients never submit passage text.
-- * Retrieval functions are SECURITY INVOKER and also filter on auth.uid(), so RLS applies
--   before ranking: another user's vectors are never scanned, scored or returned.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------- documents
create type public.document_status as enum
  ('uploaded', 'extracting', 'embedding', 'ready', 'failed', 'unsupported');

create table public.documents (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  saved_paper_id  uuid,
  title           text not null check (length(title) between 1 and 500),
  filename        text not null check (length(filename) between 1 and 255),
  byte_size       integer not null check (byte_size > 0),
  page_count      integer check (page_count >= 0),
  sha256          text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path    text not null,
  status          public.document_status not null default 'uploaded',
  error           text check (length(error) <= 500),
  scanned         boolean not null default false,
  passage_count   integer not null default 0,
  embedded_count  integer not null default 0,
  index_version   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, sha256),
  unique (id, user_id),
  foreign key (saved_paper_id, user_id) references public.saved_papers (id, user_id) on delete set null (saved_paper_id)
);
create index documents_user_idx on public.documents (user_id, created_at desc);
create trigger documents_touch before update on public.documents
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- passages
create table public.passages (
  id              uuid primary key default gen_random_uuid(),
  document_id     uuid not null,
  user_id         uuid not null,
  passage_key     text not null check (passage_key ~ '^[0-9a-f]{32}$'),
  ordinal         integer not null check (ordinal >= 0),
  body            text not null check (length(body) between 1 and 8000),
  page_start      integer not null check (page_start >= 0),
  page_end        integer not null check (page_end >= page_start),
  page_label      text check (length(page_label) <= 40),
  section         text check (length(section) <= 200),
  char_start      integer not null check (char_start >= 0),
  char_end        integer not null check (char_end > char_start),
  token_estimate  integer not null check (token_estimate > 0),
  content_hash    text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  embedding       extensions.vector(384),
  index_version   text,
  fts             tsvector generated always as (to_tsvector('english', coalesce(section, '') || ' ' || body)) stored,
  unique (document_id, ordinal),
  unique (document_id, passage_key),
  foreign key (document_id, user_id) references public.documents (id, user_id) on delete cascade
);
create index passages_user_doc_idx on public.passages (user_id, document_id);
create index passages_fts_idx on public.passages using gin (fts);
-- No ANN index yet: searches are restricted to one user's passages, where an exact scan is fast
-- and, unlike a post-filtered HNSW scan, never loses recall. Revisit when per-user corpora grow.

-- ---------------------------------------------------------------- ingestion jobs
create type public.job_phase as enum ('queued', 'extracting', 'embedding', 'done', 'failed', 'cancelled');

create table public.ingestion_jobs (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null,
  user_id       uuid not null,
  phase         public.job_phase not null default 'queued',
  attempts      integer not null default 0 check (attempts >= 0),
  locked_until  timestamptz,
  error         text check (length(error) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (document_id, user_id) references public.documents (id, user_id) on delete cascade
);
-- At most one active job per document, so retries never run two pipelines at once.
create unique index ingestion_jobs_active_idx on public.ingestion_jobs (document_id)
  where phase in ('queued', 'extracting', 'embedding');
create trigger ingestion_jobs_touch before update on public.ingestion_jobs
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- durable rate limits
-- Fixed-window counters in Postgres, shared by every serverless instance.
create table public.rate_limits (
  key           text not null check (length(key) <= 200),
  bucket        text not null check (length(bucket) <= 60),
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (key, bucket, window_start)
);

create function public.consume_quota(p_key text, p_bucket text, p_limit integer, p_window_seconds integer,
                                     p_cost integer default 1)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count  integer;
begin
  if p_limit < 1 or p_window_seconds < 1 or p_cost < 1 then
    raise exception 'invalid quota arguments' using errcode = '22023';
  end if;
  insert into public.rate_limits (key, bucket, window_start, count)
  values (p_key, p_bucket, v_window, p_cost)
  on conflict (key, bucket, window_start) do update set count = public.rate_limits.count + p_cost
  returning count into v_count;
  if v_count > p_limit then
    update public.rate_limits set count = count - p_cost
    where key = p_key and bucket = p_bucket and window_start = v_window;
    return false;
  end if;
  -- opportunistic cleanup of expired windows for this key/bucket
  delete from public.rate_limits
  where key = p_key and bucket = p_bucket and window_start < v_window - make_interval(secs => p_window_seconds);
  return true;
end $$;

-- ---------------------------------------------------------------- retrieval (security invoker)
create function public.match_passages(query_embedding extensions.vector(384), p_document_ids uuid[] default null,
                                      p_limit integer default 8)
returns table (id uuid, document_id uuid, ordinal integer, body text, page_start integer, page_end integer,
               page_label text, section text, char_start integer, char_end integer, similarity double precision)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.document_id, p.ordinal, p.body, p.page_start, p.page_end, p.page_label, p.section,
         p.char_start, p.char_end,
         -(p.embedding operator(extensions.<#>) query_embedding) as similarity
  from public.passages p
  where p.user_id = (select auth.uid())
    and p.embedding is not null
    and (p_document_ids is null or p.document_id = any (p_document_ids))
  order by p.embedding operator(extensions.<#>) query_embedding
  limit least(greatest(p_limit, 1), 50);
$$;

create function public.search_passages_lexical(q text, p_document_ids uuid[] default null, p_limit integer default 8)
returns table (id uuid, document_id uuid, ordinal integer, body text, page_start integer, page_end integer,
               page_label text, section text, char_start integer, char_end integer, rank real)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.document_id, p.ordinal, p.body, p.page_start, p.page_end, p.page_label, p.section,
         p.char_start, p.char_end, ts_rank_cd(p.fts, query) as rank
  from public.passages p, websearch_to_tsquery('english', q) query
  where p.user_id = (select auth.uid())
    and p.fts @@ query
    and (p_document_ids is null or p.document_id = any (p_document_ids))
  order by rank desc, p.ordinal
  limit least(greatest(p_limit, 1), 50);
$$;

-- ---------------------------------------------------------------- privileges and RLS
alter table public.documents      enable row level security;
alter table public.passages       enable row level security;
alter table public.ingestion_jobs enable row level security;
alter table public.rate_limits    enable row level security;

revoke all on public.documents, public.passages, public.ingestion_jobs, public.rate_limits from anon, authenticated;
grant select, delete on public.documents to authenticated;
grant select on public.passages, public.ingestion_jobs to authenticated;
grant all on public.documents, public.passages, public.ingestion_jobs, public.rate_limits to service_role;

create policy documents_select_own on public.documents for select to authenticated
  using (user_id = (select auth.uid()));
create policy documents_delete_own on public.documents for delete to authenticated
  using (user_id = (select auth.uid()));
create policy passages_select_own on public.passages for select to authenticated
  using (user_id = (select auth.uid()));
create policy jobs_select_own on public.ingestion_jobs for select to authenticated
  using (user_id = (select auth.uid()));
-- rate_limits: no policies; only service_role (which bypasses RLS) can touch it.

revoke all on function public.consume_quota(text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_quota(text, text, integer, integer, integer) to service_role;
revoke all on function public.match_passages(extensions.vector, uuid[], integer) from public, anon;
grant execute on function public.match_passages(extensions.vector, uuid[], integer) to authenticated, service_role;
revoke all on function public.search_passages_lexical(text, uuid[], integer) from public, anon;
grant execute on function public.search_passages_lexical(text, uuid[], integer) to authenticated, service_role;

-- ---------------------------------------------------------------- private storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 4194304, array['application/pdf'])
on conflict (id) do nothing;

-- Objects live at <user_id>/<document_id>.pdf. Users may read only their own folder; uploads and
-- deletes go through the server after validation.
create policy documents_objects_read_own on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
