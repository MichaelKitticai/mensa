-- Distinguishes complete standalone dishes (Pilau, Githeri) from buffet
-- components meant to be combined onto one plate (Rice, Chicken, Sukuma, etc).
-- Orthogonal to `category` (course type) — this is about composition style.
-- All 9 existing items are standalone dishes, so the default backfills them
-- correctly with no separate update needed.

alter table public.menu_items
  add column if not exists serving_style text not null default 'prepared'
    check (serving_style in ('prepared', 'component'));
