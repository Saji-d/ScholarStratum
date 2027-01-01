-- ScholarStratum research workspace (Milestone 1)
-- Shared scholarly metadata (papers) is separated from private, user-owned research data.
-- Every private table has RLS scoped to auth.uid(); shared metadata is read-only to clients
-- and written only through the security-definer function upsert_paper().

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------- shared metadata
create table public.papers (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique check (key ~ '^(doi|arxiv|openalex):.+$' and length(key) <= 300),
  doi          text unique check (doi is null or doi ~ '^10\.\d{4,9}/\S+$'),
  arxiv_id     text unique check (arxiv_id is null or length(arxiv_id) <= 40),
  openalex_id  text unique check (openalex_id is null or openalex_id ~ '^W\d+$'),
  title        text not null check (length(title) between 1 and 1000),
  authors      jsonb not null default '[]'::jsonb check (jsonb_typeof(authors) = 'array'),
  year         smallint check (year between 1600 and 2100),
  venue        text check (length(venue) <= 500),
  abstract     text check (length(abstract) <= 20000),
  open_access  jsonb not null default '{}'::jsonb check (jsonb_typeof(open_access) = 'object'),
  topics       text[] not null default '{}',
  sources      text[] not null default '{}',
  -- future milestones: document ingestion status lives in its own table; this flag is metadata only
  pdf_url      text check (pdf_url is null or pdf_url ~ '^https://'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.papers is 'Canonical scholarly metadata shared by all users. Clients may read; writes go through upsert_paper().';

-- ---------------------------------------------------------------- private workspace
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (length(display_name) <= 120),
  created_at   timestamptz not null default now()
);

create type public.reading_status as enum ('to_read', 'reading', 'read');

create table public.saved_papers (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  paper_id    uuid not null references public.papers (id) on delete restrict,
  status      public.reading_status not null default 'to_read',
  bookmarked  boolean not null default false,
  saved_at    timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, paper_id),
  unique (id, user_id)
);
create index saved_papers_user_idx on public.saved_papers (user_id, saved_at desc);

create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        extensions.citext not null check (length(name) between 1 and 120),
  description text check (length(description) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id)
);

-- Composite foreign keys (…, user_id) make cross-user links impossible at the schema level,
-- independently of RLS.
create table public.collection_papers (
  collection_id  uuid not null,
  saved_paper_id uuid not null,
  user_id        uuid not null default auth.uid(),
  added_at       timestamptz not null default now(),
  primary key (collection_id, saved_paper_id),
  foreign key (collection_id, user_id) references public.collections (id, user_id) on delete cascade,
  foreign key (saved_paper_id, user_id) references public.saved_papers (id, user_id) on delete cascade
);
create index collection_papers_saved_idx on public.collection_papers (saved_paper_id);

create table public.notes (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid(),
  saved_paper_id uuid not null,
  body           text not null check (length(body) between 1 and 20000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (saved_paper_id, user_id) references public.saved_papers (id, user_id) on delete cascade
);
create index notes_saved_idx on public.notes (saved_paper_id, created_at desc);

create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       extensions.citext not null check (length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id)
);

create table public.paper_tags (
  tag_id         uuid not null,
  saved_paper_id uuid not null,
  user_id        uuid not null default auth.uid(),
  primary key (tag_id, saved_paper_id),
  foreign key (tag_id, user_id) references public.tags (id, user_id) on delete cascade,
  foreign key (saved_paper_id, user_id) references public.saved_papers (id, user_id) on delete cascade
);
create index paper_tags_saved_idx on public.paper_tags (saved_paper_id);

-- Library search: title/abstract full-text over the user's saved papers (joined at query time).
create index papers_fts_idx on public.papers
  using gin (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(abstract, '')));

-- ---------------------------------------------------------------- timestamps
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger papers_touch before update on public.papers for each row execute function public.touch_updated_at();
create trigger saved_papers_touch before update on public.saved_papers for each row execute function public.touch_updated_at();
create trigger collections_touch before update on public.collections for each row execute function public.touch_updated_at();
create trigger notes_touch before update on public.notes for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- profile on sign-up
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 120))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- controlled metadata writes
-- Authenticated users may add a paper's metadata when they save it. Existing rows are only
-- enriched (null fields filled), never overwritten, so one user cannot vandalise shared metadata.
create function public.upsert_paper(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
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

revoke all on function public.upsert_paper(jsonb) from public, anon;
grant execute on function public.upsert_paper(jsonb) to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.papers            enable row level security;
alter table public.profiles          enable row level security;
alter table public.saved_papers      enable row level security;
alter table public.collections       enable row level security;
alter table public.collection_papers enable row level security;
alter table public.notes             enable row level security;
alter table public.tags              enable row level security;
alter table public.paper_tags        enable row level security;

-- Shared metadata: readable by signed-in users; no direct writes (no insert/update/delete policies).
create policy papers_read on public.papers for select to authenticated using (true);

create policy profiles_own on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy saved_own on public.saved_papers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy collections_own on public.collections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy collection_papers_own on public.collection_papers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notes_own on public.notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tags_own on public.tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy paper_tags_own on public.paper_tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Anonymous role gets nothing on private tables.
revoke all on public.profiles, public.saved_papers, public.collections, public.collection_papers,
  public.notes, public.tags, public.paper_tags from anon;
revoke insert, update, delete on public.papers from anon, authenticated;
