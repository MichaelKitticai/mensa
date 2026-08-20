-- Recurring rollover so daily_menu always has rows for current_date, without
-- manual intervention. create_mensa_order requires service_date = current_date,
-- so without this the app breaks every day (see CLAUDE.md "Follow-up work").

create extension if not exists pg_cron;

create or replace function public.rollover_daily_menu()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.daily_menu (menu_item_id, service_date, meal_name, stock_capacity, remaining_stock, sold_out)
  select m.id, current_date, 'Lunch', 50, 50, false
  from public.menu_items m
  where m.active
    and not exists (
      select 1 from public.daily_menu d
      where d.menu_item_id = m.id and d.service_date = current_date
    );
end;
$$;

revoke all on function public.rollover_daily_menu() from public, anon, authenticated;

-- Backfill today immediately so orders work right now, not just from tomorrow.
select public.rollover_daily_menu();

-- Runs at 00:05 EAT (21:05 UTC) daily, well before breakfast service.
select cron.schedule(
  'mensa-daily-menu-rollover',
  '5 21 * * *',
  $$select public.rollover_daily_menu();$$
);
