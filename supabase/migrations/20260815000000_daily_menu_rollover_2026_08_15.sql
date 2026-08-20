-- One-off rollover: seed_mensa_menu_v1 only ever inserted daily_menu rows for
-- its own run date (2026-08-14). create_mensa_order requires service_date =
-- current_date, so orders fail once that date has passed. No recurring
-- rollover job exists yet (see CLAUDE.md "Reality check" section) — this is
-- a stopgap for today only.
insert into public.daily_menu (menu_item_id,service_date,meal_name,stock_capacity,remaining_stock,sold_out)
select m.id, current_date, 'Lunch', 50, 50, false
from public.menu_items m
where m.active
  and not exists (select 1 from public.daily_menu d where d.menu_item_id = m.id and d.service_date = current_date);
