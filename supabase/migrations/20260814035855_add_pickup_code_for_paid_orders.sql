alter table public.orders add column if not exists pickup_code text; create unique index if not exists orders_pickup_code_unique on public.orders (pickup_code) where pickup_code is not null;
