-- Student app / create-order-v2 resolve items via menu_items.legacy_id
-- (fetchMenu() filters out rows where it's null), but the admin dashboard's
-- "add item" form has no reason to know about this internal bridge column.
-- Auto-assign it server-side on insert so new admin-created items show up
-- without the admin dashboard needing to touch create-order-v2 at all.

create or replace function public.assign_legacy_id()
returns trigger
language plpgsql
as $$
begin
  if new.legacy_id is null then
    select coalesce(max(legacy_id), 0) + 1 into new.legacy_id from public.menu_items;
  end if;
  return new;
end;
$$;

create trigger menu_items_assign_legacy_id
  before insert on public.menu_items
  for each row execute function public.assign_legacy_id();

-- Backfill the item already created with a null legacy_id.
update public.menu_items
set legacy_id = (select coalesce(max(legacy_id), 0) + 1 from public.menu_items m2 where m2.id <> menu_items.id)
where legacy_id is null;
