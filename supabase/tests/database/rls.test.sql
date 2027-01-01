-- Cross-user isolation tests for the research workspace.
-- Run: supabase test db   (local stack; never against production)
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

-- two users
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('00000000-0000-0000-0000-00000000000a', 'a@test.local', '{"full_name":"Alice"}', 'authenticated', 'authenticated'),
       ('00000000-0000-0000-0000-00000000000b', 'b@test.local', '{}', 'authenticated', 'authenticated');

select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), 'Alice',
  'profile row is created on sign-up');

-- helper: act as a user
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------- Alice builds a workspace
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select set_config('role', 'service_role', true), set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ select public.upsert_paper('{"key":"doi:10.1234/abc","doi":"10.1234/abc","title":"Original title","authors":[{"name":"Ada"}],"sources":["openalex"]}') $$,
  'trusted server (service_role) can add verified paper metadata');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.saved_papers (paper_id) select id from public.papers where key = 'doi:10.1234/abc' $$,
  'Alice saves a paper');
select lives_ok($$ insert into public.collections (name) values ('Thesis') $$, 'Alice creates a collection');
select lives_ok($$ insert into public.collection_papers (collection_id, saved_paper_id)
                  select c.id, s.id from public.collections c, public.saved_papers s $$, 'Alice files the paper');
select lives_ok($$ insert into public.notes (saved_paper_id, body) select id, 'private thought' from public.saved_papers $$,
  'Alice writes a note');
select lives_ok($$ insert into public.tags (name) values ('methods') $$, 'Alice creates a tag');
select lives_ok($$ insert into public.paper_tags (tag_id, saved_paper_id) select t.id, s.id from public.tags t, public.saved_papers s $$,
  'Alice tags the paper');

-- shared metadata cannot be written directly or overwritten
select throws_ok($$ insert into public.papers (key, title) values ('doi:10.9999/x', 'x') $$, '42501', null,
  'direct insert into shared papers is denied');
select throws_ok($$ update public.papers set title = 'vandalised' $$, '42501', null,
  'direct update of shared papers is denied');
select throws_ok($$ select public.upsert_paper('{"key":"doi:10.1234/abc","title":"Attacker title","abstract":"poison"}') $$, '42501', null,
  'authenticated users cannot call upsert_paper (no metadata poisoning)');
select throws_ok($$ select public.upsert_paper('{"key":"doi:10.6666/fake","title":"Fabricated paper"}') $$, '42501', null,
  'authenticated users cannot create fabricated canonical papers');
select set_config('role', 'service_role', true), set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.upsert_paper('{"key":"doi:10.1234/abc","title":"Different title","abstract":"filled"}');
select is((select title from public.papers where key = 'doi:10.1234/abc'), 'Original title',
  'upsert_paper never overwrites an existing title');

-- ---------------------------------------------------------- Bob tries to reach Alice's data
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');

select is((select count(*)::int from public.saved_papers), 0, 'Bob cannot read Alice''s saved papers');
select is((select count(*)::int from public.collections), 0, 'Bob cannot read Alice''s collections');
select is((select count(*)::int from public.notes), 0, 'Bob cannot read Alice''s notes');
select is((select count(*)::int from public.tags), 0, 'Bob cannot read Alice''s tags');
select is((select count(*)::int from public.profiles where id <> '00000000-0000-0000-0000-00000000000b'), 0,
  'Bob cannot read other profiles');

update public.saved_papers set status = 'read';
delete from public.notes;
delete from public.collections;

select throws_ok($$ insert into public.saved_papers (user_id, paper_id)
                   select '00000000-0000-0000-0000-00000000000a', id from public.papers limit 1 $$, '42501', null,
  'Bob cannot insert a saved paper on Alice''s behalf');
select throws_ok($$ insert into public.notes (saved_paper_id, body)
                   values ((select id from public.papers limit 1), 'x') $$, null, null,
  'Bob cannot attach a note to a row he does not own');

select is((select count(*)::int from public.papers where key = 'doi:10.1234/abc'), 1, 'signed-in users can read shared metadata');

-- ---------------------------------------------------------- Alice's data is intact
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select status::text from public.saved_papers), 'to_read', 'Bob''s UPDATE changed nothing');
select is((select count(*)::int from public.notes), 1, 'Bob''s DELETE removed no notes');
select is((select count(*)::int from public.collections), 1, 'Bob''s DELETE removed no collections');

-- ---------------------------------------------------------- anonymous
select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select count(*) from public.saved_papers $$, '42501', null, 'anon cannot read saved papers');
select throws_ok($$ select public.upsert_paper('{"key":"doi:10.1234/zz","title":"t"}') $$, '42501', null,
  'anon cannot call upsert_paper');

select * from finish();
rollback;
