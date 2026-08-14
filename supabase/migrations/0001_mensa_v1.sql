create extension if not exists pgcrypto;

create type public.user_role as enum ('student','staff','admin');
create type public.order_status as enum ('pending_payment','paid','ready','served','cancelled','expired');
create type public.payment_status as enum ('pending','paid','failed','cancelled');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null,
 student_id text,
 phone text not null,
 email text,
 role public.user_role not null default 'student',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table public.categories (
 id uuid primary key default gen_random_uuid(),
 name text not null unique,
 slug text not null unique,
 sort_order int not null default 0,
 active boolean not null default true
);

create table public.menu_items (
 id uuid primary key default gen_random_uuid(),
 category_id uuid references public.categories(id),
 name text not null,
 description text,
 ingredients text[] not null default '{}',
 image_url text,
 price numeric(10,2) not null check(price >= 0),
 is_halal boolean not null default false,
 is_spicy boolean not null default false,
 is_vegetarian boolean not null default false,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table public.daily_menu (
 id uuid primary key default gen_random_uuid(),
 menu_item_id uuid not null references public.menu_items(id) on delete cascade,
 service_date date not null,
 meal_name text not null,
 stock_capacity int not null default 0 check(stock_capacity >= 0),
 remaining_stock int not null default 0 check(remaining_stock >= 0),
 sold_out boolean not null default false,
 created_at timestamptz not null default now(),
 unique(menu_item_id,service_date,meal_name)
);

create table public.orders (
 id uuid primary key default gen_random_uuid(),
 student_id uuid references public.profiles(id),
 customer_name text not null,
 customer_phone text not null,
 total_amount numeric(10,2) not null check(total_amount >= 0),
 status public.order_status not null default 'pending_payment',
 pickup_code_hash text,
 pickup_code_expires_at timestamptz,
 served_at timestamptz,
 served_by uuid references public.profiles(id),
 created_at timestamptz not null default now()
);

create table public.order_items (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 menu_item_id uuid not null references public.menu_items(id),
 item_name_snapshot text not null,
 unit_price_snapshot numeric(10,2) not null,
 quantity int not null check(quantity > 0),
 line_total numeric(10,2) not null
);

create table public.payments (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 status public.payment_status not null default 'pending',
 amount numeric(10,2) not null,
 provider text not null default 'mpesa',
 merchant_request_id text,
 checkout_request_id text,
 mpesa_receipt_number text,
 result_code text,
 result_description text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table public.redemptions (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null unique references public.orders(id) on delete cascade,
 code_verified_at timestamptz not null default now(),
 served_by uuid references public.profiles(id),
 created_at timestamptz not null default now()
);

create table public.audit_logs (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references public.profiles(id),
 action text not null,
 entity_type text not null,
 entity_id uuid,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now()
);

create index orders_status_idx on public.orders(status);
create index orders_phone_idx on public.orders(customer_phone);
create index payments_checkout_request_idx on public.payments(checkout_request_id);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.daily_menu enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.redemptions enable row level security;
alter table public.audit_logs enable row level security;

create policy "public read active categories" on public.categories for select using(active=true);
create policy "public read active menu items" on public.menu_items for select using(active=true);
create policy "public read daily menu" on public.daily_menu for select using(true);
create policy "users read own profile" on public.profiles for select using(auth.uid()=id);
create policy "users update own profile" on public.profiles for update using(auth.uid()=id);
create policy "users read own orders" on public.orders for select using(student_id=auth.uid());
create policy "users read own order items" on public.order_items for select using(exists(select 1 from public.orders o where o.id=order_id and o.student_id=auth.uid()));
create policy "users read own payments" on public.payments for select using(exists(select 1 from public.orders o where o.id=order_id and o.student_id=auth.uid()));

-- Server-side Edge Functions must handle order creation, atomic stock deduction,
-- M-Pesa initiation/callback, pickup verification, and staff/admin mutations.
