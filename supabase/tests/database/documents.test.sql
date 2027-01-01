-- Cross-user isolation for documents, passages, vector/lexical retrieval, storage and quotas.
-- Run: supabase test db   (local stack; never against production)
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('00000000-0000-0000-0000-0000000000a1', 'a1@test.local', '{}', 'authenticated', 'authenticated'),
       ('00000000-0000-0000-0000-0000000000b1', 'b1@test.local', '{}', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('role', 'service_role', true), set_config('request.jwt.claims', '{"role":"service_role"}', true);
$$;
-- a unit vector along dimension i
create function pg_temp.unit(i int) returns extensions.vector language sql as $$
  select (select array_agg(case when g = i then 1.0 else 0.0 end order by g) from generate_series(1, 384) g)::extensions.vector(384);
$$;

-- ---------------------------------------------------------------- trusted server writes Alice's document
select pg_temp.as_service();
select lives_ok($$
  insert into public.documents (id, user_id, title, filename, byte_size, page_count, sha256, storage_path, status, index_version)
  values ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000a1', 'Alice paper', 'a.pdf', 1000, 2,
          repeat('a', 64), '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-00000000d0c1.pdf', 'ready', 'gte-small/384/mean/l2/v1') $$,
  'service role registers a validated document');
select lives_ok($$
  insert into public.passages (document_id, user_id, passage_key, ordinal, body, page_start, page_end, section,
                               char_start, char_end, token_estimate, content_hash, embedding, index_version)
  values ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000a1', repeat('1', 32), 0,
          'Confidential retrieval evaluation results for the thesis.', 0, 0, 'Results', 0, 57, 14, repeat('1', 64), pg_temp.unit(1), 'gte-small/384/mean/l2/v1'),
         ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000a1', repeat('2', 32), 1,
          'Background on citation networks.', 1, 1, null, 59, 91, 8, repeat('2', 64), pg_temp.unit(2), 'gte-small/384/mean/l2/v1') $$,
  'service role writes passages with embeddings');
select throws_ok($$
  insert into public.passages (document_id, user_id, passage_key, ordinal, body, page_start, page_end, char_start, char_end, token_estimate, content_hash)
  values ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000b1', repeat('3', 32), 2, 'x', 0, 0, 0, 1, 1, repeat('3', 64)) $$,
  '23503', null, 'a passage cannot be attached to a document owned by another user');
select throws_ok($$
  insert into public.documents (user_id, title, filename, byte_size, sha256, storage_path)
  values ('00000000-0000-0000-0000-0000000000a1', 'dup', 'a.pdf', 1, repeat('a', 64), 'x') $$,
  '23505', null, 'the same file cannot be registered twice for one user');
select ok(public.consume_quota('user:a1', 'upload', 2, 3600), 'quota: first unit allowed');
select ok(public.consume_quota('user:a1', 'upload', 2, 3600), 'quota: second unit allowed');
select ok(not public.consume_quota('user:a1', 'upload', 2, 3600), 'quota: third unit refused at the limit');

-- ---------------------------------------------------------------- Alice
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.passages), 2, 'Alice reads her passages');
select is((select body from public.match_passages(pg_temp.unit(1), null, 1)),
  'Confidential retrieval evaluation results for the thesis.', 'Alice''s vector search ranks the nearest passage first');
select is((select round(similarity::numeric, 3) from public.match_passages(pg_temp.unit(1), null, 1)), 1.000::numeric,
  'similarity of identical unit vectors is 1');
select is((select count(*)::int from public.search_passages_lexical('retrieval evaluation')), 1,
  'Alice''s lexical search finds her passage');
select throws_ok($$ insert into public.passages (document_id, user_id, passage_key, ordinal, body, page_start, page_end, char_start, char_end, token_estimate, content_hash)
  values ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000a1', repeat('4', 32), 5, 'forged', 0, 0, 0, 6, 1, repeat('4', 64)) $$,
  '42501', null, 'users cannot write passages directly (no forged evidence)');
select throws_ok($$ update public.documents set status = 'ready' $$, '42501', null,
  'users cannot change document status');
select throws_ok($$ insert into public.documents (user_id, title, filename, byte_size, sha256, storage_path)
  values ('00000000-0000-0000-0000-0000000000a1', 't', 'f.pdf', 1, repeat('c', 64), 'x') $$, '42501', null,
  'users cannot register documents without server validation');
select throws_ok($$ select public.consume_quota('user:a1', 'upload', 100, 3600) $$, '42501', null,
  'users cannot call consume_quota to reset or inflate limits');
select throws_ok($$ select count(*) from public.rate_limits $$, '42501', null, 'users cannot read rate limits');

-- ---------------------------------------------------------------- Bob
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.documents), 0, 'Bob cannot see Alice''s documents');
select is((select count(*)::int from public.passages), 0, 'Bob cannot see Alice''s passages');
select is((select count(*)::int from public.ingestion_jobs), 0, 'Bob cannot see Alice''s jobs');
select is((select count(*)::int from public.match_passages(pg_temp.unit(1), null, 50)), 0,
  'Bob''s vector search never returns Alice''s passages');
select is((select count(*)::int from public.match_passages(pg_temp.unit(1), array['00000000-0000-0000-0000-00000000d0c1'::uuid], 50)), 0,
  'Bob cannot target Alice''s document id in vector search');
select is((select count(*)::int from public.search_passages_lexical('confidential')), 0,
  'Bob''s lexical search never returns Alice''s passages');
delete from public.documents where id = '00000000-0000-0000-0000-00000000d0c1';
select pg_temp.as_service();
select is((select count(*)::int from public.documents where id = '00000000-0000-0000-0000-00000000d0c1'), 1,
  'Bob''s delete of Alice''s document has no effect');

-- ---------------------------------------------------------------- anonymous
select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select count(*) from public.passages $$, '42501', null, 'anon cannot read passages');
select throws_ok($$ select * from public.match_passages(pg_temp.unit(1), null, 5) $$, '42501', null,
  'anon cannot call vector search');

-- ---------------------------------------------------------------- Alice deletes: passages cascade
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ delete from public.documents where id = '00000000-0000-0000-0000-00000000d0c1' $$,
  'Alice deletes her document');
select pg_temp.as_service();
select is((select count(*)::int from public.passages where document_id = '00000000-0000-0000-0000-00000000d0c1'), 0,
  'deleting a document removes its passages and embeddings');

select * from finish();
rollback;
