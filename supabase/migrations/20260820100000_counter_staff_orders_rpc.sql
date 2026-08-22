-- Counter staff needs a real "today's orders" list (previously mock data in
-- the frontend) so they can find a student by name before asking for their
-- pickup code, instead of only looking orders up blind by code. orders has
-- no staff-read RLS policy by design (see verify-pickup), so this is an RPC
-- following the same is_kitchen_staff()/kitchen_packing_queue() pattern:
-- SECURITY DEFINER, role-gated inside the function body, scoped `to
-- authenticated` only.

create or replace function public.is_counter_staff()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('counter_staff', 'admin') and coalesce(disabled, false) = false
  );
$$;

revoke all on function public.is_counter_staff() from public, anon;
grant execute on function public.is_counter_staff() to authenticated;

create or replace function public.counter_today_orders()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
  v_day_end timestamptz := v_day_start + interval '1 day';
  result jsonb;
begin
  if not is_counter_staff() then
    raise exception 'Counter staff access required';
  end if;

  select coalesce(jsonb_agg(o), '[]'::jsonb) into result
  from (
    select
      ord.id,
      ord.customer_name,
      ord.customer_phone,
      ord.status,
      ord.created_at,
      (select jsonb_agg(jsonb_build_object('name', oi.item_name_snapshot, 'qty', oi.quantity))
       from order_items oi where oi.order_id = ord.id) as items
    from orders ord
    where ord.created_at >= v_day_start and ord.created_at < v_day_end
    order by ord.created_at desc
  ) o;

  return result;
end;
$$;

revoke all on function public.counter_today_orders() from public, anon;
grant execute on function public.counter_today_orders() to authenticated;
