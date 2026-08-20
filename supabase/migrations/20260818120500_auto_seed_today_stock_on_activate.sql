-- New items added via the admin dashboard (or existing items flipped back
-- to active) had no daily_menu row for today, so they'd show up in the
-- student app already sold out until the next 00:05 EAT rollover. Auto-seed
-- today's stock row whenever an item becomes active, same defaults as
-- rollover_daily_menu().

create or replace function public.ensure_today_stock()
returns trigger
language plpgsql
as $$
declare
  v_service_date date := (now() at time zone 'Africa/Nairobi')::date;
begin
  if new.active then
    insert into public.daily_menu (menu_item_id, service_date, meal_name, stock_capacity, remaining_stock, sold_out)
    values (new.id, v_service_date, 'Lunch', 50, 50, false)
    on conflict (menu_item_id, service_date, meal_name) do nothing;
  end if;
  return new;
end;
$$;

create trigger menu_items_ensure_today_stock
  after insert or update of active on public.menu_items
  for each row execute function public.ensure_today_stock();

-- Backfill the item already created today before this trigger existed.
insert into public.daily_menu (menu_item_id, service_date, meal_name, stock_capacity, remaining_stock, sold_out)
select id, (now() at time zone 'Africa/Nairobi')::date, 'Lunch', 50, 50, false
from public.menu_items where name = 'Avo Juice' and active = true
on conflict (menu_item_id, service_date, meal_name) do nothing;
