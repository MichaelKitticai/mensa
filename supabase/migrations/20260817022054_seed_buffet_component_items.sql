-- Buffet component items (student assembles their own plate from these,
-- as opposed to Pilau/Githeri which are already-composed dishes).
-- Prices are placeholders (random 200-700) pending real pricing.
-- image_url intentionally left null — frontend falls back to a placeholder
-- icon rather than guessing at unverified image URLs.

insert into public.menu_items
  (name, description, ingredients, price, is_halal, is_spicy, is_vegetarian, active, category_id, serving_style, legacy_id)
values
  ('Plain Rice', 'Steamed white rice, one standard serving', array['Rice'], 280, true, false, true, true,
    (select id from public.categories where slug = 'mains'), 'component', 10),
  ('Chicken', 'One piece of seasoned grilled chicken', array['Chicken'], 620, true, false, false, true,
    (select id from public.categories where slug = 'mains'), 'component', 11),
  ('Beef', 'One serving of stewed beef', array['Beef'], 540, true, false, false, true,
    (select id from public.categories where slug = 'mains'), 'component', 12),
  ('Beans', 'One serving of well-cooked beans', array['Beans'], 240, true, false, true, true,
    (select id from public.categories where slug = 'sides'), 'component', 13),
  ('Sukuma Wiki', 'One serving of sautéed collard greens', array['Sukuma wiki'], 310, true, false, true, true,
    (select id from public.categories where slug = 'sides'), 'component', 14),
  ('Kale', 'One serving of steamed kale', array['Kale'], 265, true, false, true, true,
    (select id from public.categories where slug = 'sides'), 'component', 15),
  ('Yellow Beans', 'One serving of yellow beans (ndengu) in coconut sauce', array['Yellow beans'], 355, true, false, true, true,
    (select id from public.categories where slug = 'sides'), 'component', 16)
on conflict do nothing;

-- Pick up the new items for today's daily_menu immediately (idempotent).
select public.rollover_daily_menu();
