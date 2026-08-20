create or replace function public.release_order_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select oi.menu_item_id, oi.quantity
      from public.order_items oi
     where oi.order_id = p_order_id
  loop
    update public.daily_menu
       set remaining_stock = least(stock_capacity, remaining_stock + r.quantity),
           sold_out = false
     where menu_item_id = r.menu_item_id
       and service_date = current_date;
  end loop;
end;
$$;

revoke all on function public.release_order_stock(uuid) from public, anon, authenticated;
