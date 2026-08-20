-- Kitchen staff: real-time stock/demand visibility + status transitions.
-- Learned from the earlier is_admin() incident: this policy is scoped
-- explicitly `to authenticated` so anon never evaluates is_kitchen_staff(),
-- and the function's execute grant matches that scope (no anon grant needed).

create or replace function public.is_kitchen_staff()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'kitchen_staff' and coalesce(disabled, false) = false
  );
$$;

revoke all on function public.is_kitchen_staff() from public, anon;
grant execute on function public.is_kitchen_staff() to authenticated;

-- Kitchen staff can adjust today's stock (remaining_stock, sold_out), same
-- "trusted frontend to only send those fields" posture as the admin policy.
create policy "kitchen manage daily_menu stock" on public.daily_menu
  for update to authenticated
  using (public.is_kitchen_staff())
  with check (public.is_kitchen_staff());

-- Today's per-item demand (quantities only, no money, no customer identity).
create or replace function public.kitchen_today_demand()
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
  if not is_kitchen_staff() then
    raise exception 'Kitchen staff access required';
  end if;

  select coalesce(jsonb_agg(row), '[]'::jsonb) into result
  from (
    select oi.item_name_snapshot as name, sum(oi.quantity)::int as qty
    from order_items oi
    join orders o on o.id = oi.order_id
    where o.status in ('paid', 'ready', 'served')
      and o.created_at >= v_day_start and o.created_at < v_day_end
    group by oi.item_name_snapshot
    order by sum(oi.quantity) desc
  ) row;

  return result;
end;
$$;

revoke all on function public.kitchen_today_demand() from public, anon;
grant execute on function public.kitchen_today_demand() to authenticated;

-- Orders paid but not yet packed. Deliberately omits customer_name,
-- customer_phone, and total_amount -- kitchen staff sees what to pack and
-- an order reference to label it with, never money or student identity.
create or replace function public.kitchen_packing_queue()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not is_kitchen_staff() then
    raise exception 'Kitchen staff access required';
  end if;

  select coalesce(jsonb_agg(o), '[]'::jsonb) into result
  from (
    select
      ord.id,
      ord.created_at,
      (select jsonb_agg(jsonb_build_object('name', oi.item_name_snapshot, 'qty', oi.quantity))
       from order_items oi where oi.order_id = ord.id) as items
    from orders ord
    where ord.status = 'paid'
    order by ord.created_at asc
  ) o;

  return result;
end;
$$;

revoke all on function public.kitchen_packing_queue() from public, anon;
grant execute on function public.kitchen_packing_queue() to authenticated;

-- Marks an order packed (paid -> ready). Idempotency guard via the status
-- filter in the UPDATE itself, matching confirm_mensa_payment's pattern.
-- Every status override gets logged per the non-negotiable audit rule.
create or replace function public.kitchen_mark_ready(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated record;
begin
  if not is_kitchen_staff() then
    raise exception 'Kitchen staff access required';
  end if;

  update orders
    set status = 'ready'
    where id = p_order_id and status = 'paid'
    returning id, status into v_updated;

  if v_updated.id is null then
    return jsonb_build_object('success', false, 'error', 'Order not found or already packed.');
  end if;

  insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'order_packed', 'order', p_order_id, '{}'::jsonb);

  return jsonb_build_object('success', true, 'order_id', v_updated.id, 'status', v_updated.status);
end;
$$;

revoke all on function public.kitchen_mark_ready(uuid) from public, anon;
grant execute on function public.kitchen_mark_ready(uuid) to authenticated;
