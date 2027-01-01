begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, aud, role) values
 ('00000000-0000-0000-0000-0000000003a1', 'hybrid-a@test.local', 'authenticated', 'authenticated'),
 ('00000000-0000-0000-0000-0000000003b1', 'hybrid-b@test.local', 'authenticated', 'authenticated');

insert into public.documents (id, user_id, title, filename, byte_size, sha256, storage_path)
select id::uuid, owner::uuid, name, name || '.pdf', 100, lpad(n::text, 64, '0'), owner || '/' || id || '.pdf'
from (values
  ('00000000-0000-0000-0000-0000000003d1', '00000000-0000-0000-0000-0000000003a1', 'first', 1),
  ('00000000-0000-0000-0000-0000000003d2', '00000000-0000-0000-0000-0000000003a1', 'second', 2),
  ('00000000-0000-0000-0000-0000000003d3', '00000000-0000-0000-0000-0000000003b1', 'private', 3)
) as d(id, owner, name, n);

create function pg_temp.vector2(x real, y real) returns extensions.vector language sql as $$
  select (array[x,y] || array_fill(0::real, array[382]))::extensions.vector(384);
$$;

insert into public.passages (document_id, user_id, passage_key, ordinal, body, page_start, page_end,
  char_start, char_end, token_estimate, content_hash, embedding)
select d.id, d.user_id, lpad(n::text, 32, '0'), v.ordinal, v.body, 0, 0,
  v.start_at, v.start_at + 100, 20, lpad(n::text, 64, '0'), pg_temp.vector2(v.x, v.y)
from (values
 ('first', 0, 'Dense alone', 200, 1.0, 0.0, 1),
 ('first', 1, 'Quantum fusion evidence', 0, 0.9, 0.1, 2),
 ('first', 2, 'Quantum fusion duplicate', 10, 0.8, 0.2, 3),
 ('second', 0, 'Quantum fusion quantum fusion keyword alone', 0, 0.0, 1.0, 4),
 ('private', 0, 'Quantum fusion private', 0, 1.0, 0.0, 5)
) as v(doc, ordinal, body, start_at, x, y, n)
join public.documents d on d.title = v.doc and d.id in (
  '00000000-0000-0000-0000-0000000003d1', '00000000-0000-0000-0000-0000000003d2',
  '00000000-0000-0000-0000-0000000003d3');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a1","role":"authenticated"}', true);

select is((select body from public.search_passages_hybrid('"quantum fusion"', pg_temp.vector2(1,0), p_limit => 1)),
  'Quantum fusion evidence', 'RRF promotes a passage that ranks well in both lanes');
select is((select count(*)::integer from public.search_passages_hybrid('quantum fusion', pg_temp.vector2(1,0))),
  3, 'greedy overlap suppression keeps three visible distinct passages');
select is((select count(*)::integer from public.search_passages_hybrid('quantum fusion', pg_temp.vector2(1,0),
  p_document_cap => 1)), 2, 'document cap leaves one hit per visible document');
select is((select count(*)::integer from public.search_passages_hybrid('quantum fusion', pg_temp.vector2(1,0),
  array['00000000-0000-0000-0000-0000000003d1'::uuid, '00000000-0000-0000-0000-0000000003d3'::uuid])),
  2, 'multi-document filter only includes the visible selected document');
select is((select count(*)::integer from public.search_passages_hybrid('quantum fusion', pg_temp.vector2(1,0),
  array['00000000-0000-0000-0000-0000000003d3'::uuid])),
  0, 'explicit scope cannot expose another user’s passage');
select is((select count(*)::integer from public.search_passages_hybrid('quantum fusion', pg_temp.vector2(1,0), '{}')),
  0, 'an empty document scope matches nothing');
select is((select count(*)::integer from public.search_passages_hybrid('quantum fusion')),
  2, 'null embedding restricts retrieval to matching full text');
set local role anon;
select throws_ok($$select * from public.search_passages_hybrid('quantum fusion')$$, '42501', null,
  'anonymous users cannot execute hybrid search');

select * from finish();
rollback;
