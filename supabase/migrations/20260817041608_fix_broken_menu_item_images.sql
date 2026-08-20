-- Original Unsplash photo IDs for Chicken Biryani and Githeri Special were
-- dead (verified via direct image load test: both threw an error event in
-- ~640ms while sibling items loaded fine). Replaced with verified-loading,
-- free (non-Unsplash+) photo IDs found via direct search.

update public.menu_items
  set image_url = 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=700&h=700&fit=crop'
  where legacy_id = 1; -- Chicken Biryani

update public.menu_items
  set image_url = 'https://images.unsplash.com/photo-1575919094625-6c0fcda78000?w=700&h=700&fit=crop'
  where legacy_id = 3; -- Githeri Special
