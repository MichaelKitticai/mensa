create policy "Public can view active menu items" on public.menu_items for select to anon, authenticated using (active = true);
create policy "Public can view active categories" on public.categories for select to anon, authenticated using (active = true);
create policy "Public can view today menu" on public.daily_menu for select to anon, authenticated using (service_date = current_date);
