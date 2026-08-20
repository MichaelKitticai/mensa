create or replace function public.reserve_order_stock(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_menu_id uuid;
  v_qty integer;
  v_stock integer;
  v_sold_out boolean;
  v_date date := current_date;
  v_reserved jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order items are required';
  end if;

  for item in select * from jsonb_array_elements(p_items)
  loop
    v_menu_id := (item->>'menu_item_id')::uuid;
    v_qty := (item->>'quantity')::integer;

    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'Invalid quantity';
    end if;

    select remaining_stock, sold_out
      into v_stock, v_sold_out
      from public.daily_menu
     where menu_item_id = v_menu_id
       and service_date = v_date
     for update;

    if not found then
      raise exception 'Item is not on today''s menu';
    end if;

    if v_sold_out or v_stock < v_qty then
      raise exception 'Insufficient stock';
    end if;

    update public.daily_menu
       set remaining_stock = remaining_stock - v_qty,
           sold_out = (remaining_stock - v_qty) <= 0
     where menu_item_id = v_menu_id
       and service_date = v_date;

    v_reserved := v_reserved || jsonb_build_array(jsonb_build_object('menu_item_id', v_menu_id, 'quantity', v_qty));
  end loop;

  return v_reserved;
exception when others then
  raise;
end;
$$;

revoke all on function public.reserve_order_stock(jsonb) from public, anon, authenticated;
