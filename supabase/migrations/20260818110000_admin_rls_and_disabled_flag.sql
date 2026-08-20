-- Lets admin accounts manage the catalog/stock and read operational data,
-- without ever granting write access to orders.status (that stays limited
-- to service-role edge functions per the non-negotiable payment/redemption
-- rules). Uses a SECURITY DEFINER helper to avoid RLS self-recursion on
-- profiles (the standard Supabase pattern for role-check policies).

alter table public.profiles add column if not exists disabled boolean not null default false;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and coalesce(disabled, false) = false
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create policy "admin read all profiles" on public.profiles
  for select using (public.is_admin());

create policy "admin update profiles" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

create policy "admin manage menu_items" on public.menu_items
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin manage categories" on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin manage daily_menu" on public.daily_menu
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin read orders" on public.orders
  for select using (public.is_admin());

create policy "admin read order_items" on public.order_items
  for select using (public.is_admin());

create policy "admin read payments" on public.payments
  for select using (public.is_admin());

create policy "admin read redemptions" on public.redemptions
  for select using (public.is_admin());

create policy "admin read audit_logs" on public.audit_logs
  for select using (public.is_admin());
