-- Global free-tier budgets (Milestone 3).
--
-- reserve_quota: all-or-nothing reservation across several fixed-window buckets. Either every bucket has
-- room for its cost and all are charged, or none is charged. Reservations are made BEFORE the expensive
-- call and are never refunded, so failed calls and retries are always accounted for.
--
-- capacity_status: project-wide storage/database usage, so uploads stop well below free-plan limits.

create function public.reserve_quota(p_checks jsonb)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  c        jsonb;
  v_window timestamptz;
  v_count  integer;
begin
  if jsonb_typeof(p_checks) <> 'array' or jsonb_array_length(p_checks) = 0 or jsonb_array_length(p_checks) > 8 then
    raise exception 'invalid quota checks' using errcode = '22023';
  end if;

  -- Pass 1: validate, create missing rows, lock them in a stable order, and check room.
  for c in select value from jsonb_array_elements(p_checks) order by value->>'key', value->>'bucket' loop
    if (c->>'limit')::int < 1 or (c->>'window')::int < 1 or (c->>'cost')::int < 1
       or length(c->>'key') > 200 or length(c->>'bucket') > 60 then
      raise exception 'invalid quota arguments' using errcode = '22023';
    end if;
    v_window := to_timestamp(floor(extract(epoch from now()) / (c->>'window')::int) * (c->>'window')::int);
    insert into public.rate_limits (key, bucket, window_start, count)
    values (c->>'key', c->>'bucket', v_window, 0)
    on conflict (key, bucket, window_start) do nothing;
    select count into v_count from public.rate_limits
    where key = c->>'key' and bucket = c->>'bucket' and window_start = v_window
    for update;
    if v_count + (c->>'cost')::int > (c->>'limit')::int then
      return false;
    end if;
  end loop;

  -- Pass 2: charge every bucket and drop expired windows.
  for c in select value from jsonb_array_elements(p_checks) loop
    v_window := to_timestamp(floor(extract(epoch from now()) / (c->>'window')::int) * (c->>'window')::int);
    update public.rate_limits set count = count + (c->>'cost')::int
    where key = c->>'key' and bucket = c->>'bucket' and window_start = v_window;
    delete from public.rate_limits
    where key = c->>'key' and bucket = c->>'bucket'
      and window_start < v_window - make_interval(secs => (c->>'window')::int);
  end loop;
  return true;
end $$;

create function public.capacity_status()
returns table (database_bytes bigint, stored_bytes bigint, passages bigint)
language sql stable security definer set search_path = '' as $$
  select pg_database_size(current_database()),
         coalesce((select sum(byte_size) from public.documents), 0)::bigint,
         (select count(*) from public.passages);
$$;

revoke all on function public.reserve_quota(jsonb) from public, anon, authenticated;
grant execute on function public.reserve_quota(jsonb) to service_role;
revoke all on function public.capacity_status() from public, anon, authenticated;
grant execute on function public.capacity_status() to service_role;
