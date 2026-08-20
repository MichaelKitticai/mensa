-- Hotfix: RLS evaluates every applicable policy regardless of which one
-- ultimately grants access. Policies created without `to` apply to PUBLIC
-- (including anon), so anon requests were evaluating is_admin() as part of
-- the new admin policies and hitting a permission error, breaking the
-- public "read active menu_items" policy for the student app too.
-- Fix: grant execute to anon (safe, boolean-only, no data exposure) and
-- scope every admin-only policy to `authenticated` so anon never touches it.

grant execute on function public.is_admin() to anon;

alter policy "admin read all profiles" on public.profiles to authenticated;
alter policy "admin update profiles" on public.profiles to authenticated;
alter policy "admin manage menu_items" on public.menu_items to authenticated;
alter policy "admin manage categories" on public.categories to authenticated;
alter policy "admin manage daily_menu" on public.daily_menu to authenticated;
alter policy "admin read orders" on public.orders to authenticated;
alter policy "admin read order_items" on public.order_items to authenticated;
alter policy "admin read payments" on public.payments to authenticated;
alter policy "admin read redemptions" on public.redemptions to authenticated;
alter policy "admin read audit_logs" on public.audit_logs to authenticated;
