-- Global free-tier budgets: all-or-nothing reservations and capacity reporting (service role only).
-- Run: supabase test db   (local stack; never against production)
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('00000000-0000-0000-0000-0000000000c1', 'c1@test.local', '{}', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('role', 'service_role', true), set_config('request.jwt.claims', '{"role":"service_role"}', true);
$$;
create function pg_temp.used(p_key text, p_bucket text) returns integer language sql as $$
  select coalesce(sum(count), 0)::int from public.rate_limits where key = p_key and bucket = p_bucket;
$$;

select pg_temp.as_service();

select ok(public.reserve_quota('[{"key":"t","bucket":"a","limit":5,"window":86400,"cost":3},
                                 {"key":"t","bucket":"b","limit":10,"window":2592000,"cost":3}]'),
          'reservation within every budget succeeds');
select is(pg_temp.used('t', 'a') + pg_temp.used('t', 'b'), 6, 'both buckets are charged');

select ok(public.reserve_quota('[{"key":"t","bucket":"a","limit":5,"window":86400,"cost":2}]'),
          'reservation that reaches the limit exactly succeeds');
select ok(not public.reserve_quota('[{"key":"t","bucket":"a","limit":5,"window":86400,"cost":1}]'),
          'reservation past the limit is refused');

select ok(not public.reserve_quota('[{"key":"t","bucket":"b","limit":10,"window":2592000,"cost":1},
                                     {"key":"t","bucket":"a","limit":5,"window":86400,"cost":1}]'),
          'reservation is refused when any bucket is full');
select is(pg_temp.used('t', 'b'), 3, 'a refused reservation charges no bucket (all or nothing)');

select throws_ok($$ select public.reserve_quota('[]') $$, '22023', null, 'empty reservation is rejected');
select throws_ok($$ select public.reserve_quota('[{"key":"t","bucket":"a","limit":5,"window":86400,"cost":0}]') $$,
                 '22023', null, 'zero cost is rejected');

select ok((select database_bytes > 0 and stored_bytes >= 0 and passages >= 0 from public.capacity_status()),
          'capacity_status reports database, storage and passage usage');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select public.reserve_quota('[{"key":"t","bucket":"a","limit":99,"window":60,"cost":1}]') $$,
                 '42501', null, 'signed-in users cannot reserve budget directly');
select throws_ok($$ select * from public.capacity_status() $$, '42501', null,
                 'signed-in users cannot read project capacity');

select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select public.reserve_quota('[{"key":"t","bucket":"a","limit":99,"window":60,"cost":1}]') $$,
                 '42501', null, 'anonymous visitors cannot reserve budget');
select throws_ok($$ select * from public.capacity_status() $$, '42501', null,
                 'anonymous visitors cannot read project capacity');

select * from finish();
rollback;
