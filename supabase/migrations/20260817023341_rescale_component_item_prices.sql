-- The first placeholder prices (200-700) were inconsistent with existing
-- composed dishes (e.g. a whole Chicken Biryani is only 180). Rescaling
-- component prices so a full plate assembled from parts lands in a similar
-- range to the equivalent composed dish — still placeholders pending real
-- kitchen pricing, just internally consistent ones.

update public.menu_items set price = case legacy_id
  when 10 then 40   -- Plain Rice
  when 11 then 100  -- Chicken
  when 12 then 90   -- Beef
  when 13 then 35   -- Beans
  when 14 then 25   -- Sukuma Wiki
  when 15 then 25   -- Kale
  when 16 then 35   -- Yellow Beans
end
where legacy_id in (10, 11, 12, 13, 14, 15, 16);
