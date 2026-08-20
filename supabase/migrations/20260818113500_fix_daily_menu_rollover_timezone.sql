-- rollover_daily_menu() used bare current_date (UTC), but the cron fires at
-- 21:05 UTC specifically to land at 00:05 EAT (UTC+3) -- at that moment UTC's
-- calendar date is still the previous day, so every rollover has been
-- permanently stamping the wrong (previous) service_date. Fix: compute the
-- date in the Africa/Nairobi zone explicitly, matching what the cron
-- schedule actually intends.

create or replace function public.rollover_daily_menu()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_service_date date := (now() at time zone 'Africa/Nairobi')::date;
begin
  insert into public.daily_menu (menu_item_id, service_date, meal_name, stock_capacity, remaining_stock, sold_out)
  select m.id, v_service_date, 'Lunch', 50, 50, false
  from public.menu_items m
  where m.active
    and not exists (
      select 1 from public.daily_menu d
      where d.menu_item_id = m.id and d.service_date = v_service_date
    );
end;
$function$;

-- Backfill today's rows immediately rather than waiting for tonight's run.
select public.rollover_daily_menu();
