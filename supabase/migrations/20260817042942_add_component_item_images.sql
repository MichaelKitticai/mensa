-- Component items (Build Your Plate) had no image_url, falling back to the
-- placeholder icon. Adding verified-loading, free Unsplash photos so they
-- display real images like the prepared dishes do.

update public.menu_items set image_url = case legacy_id
  when 10 then 'https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?w=700&h=700&fit=crop'  -- Plain Rice
  when 11 then 'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=700&h=700&fit=crop'  -- Chicken
  when 12 then 'https://images.unsplash.com/photo-1596797038530-2c107229654b?w=700&h=700&fit=crop'  -- Beef
  when 13 then 'https://images.unsplash.com/photo-1602873520153-ec56ca3c205b?w=700&h=700&fit=crop'  -- Beans
  when 14 then 'https://images.unsplash.com/photo-1771573042838-8b3adf17562e?w=700&h=700&fit=crop'  -- Sukuma Wiki
  when 15 then 'https://images.unsplash.com/photo-1603093323671-f860b21f39d3?w=700&h=700&fit=crop'  -- Kale
  when 16 then 'https://images.unsplash.com/photo-1601941187195-182cd1e7fc5c?w=700&h=700&fit=crop'  -- Yellow Beans
end
where legacy_id in (10, 11, 12, 13, 14, 15, 16);
