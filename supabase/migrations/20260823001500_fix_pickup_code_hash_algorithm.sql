-- create_mensa_order was hashing pickup codes with md5(), while verify-pickup
-- (the only function that ever checks a code) hashes the staff-entered code
-- with SHA-256 before comparing. In practice mpesa-callback-v3 overwrites
-- this hash with a correct SHA-256 one at payment-confirmation time, so real
-- orders were never actually affected — but it left create_mensa_order's own
-- hash wrong, and any order inserted outside that real callback path (e.g.
-- seed/demo data) ended up genuinely unlookupable. Switches the generator to
-- SHA-256 and backfills every existing order's hash from its known plaintext
-- code, so everything is consistent regardless of how the order was created.

update public.orders
  set pickup_code_hash = encode(digest(pickup_code, 'sha256'), 'hex')
  where pickup_code is not null;

create or replace function public.create_mensa_order(
  p_user_id uuid,
  p_customer_name text,
  p_student_id text,
  p_phone_number text,
  p_email text,
  p_fulfilment_type text,
  p_pickup_location text,
  p_items jsonb,
  p_notify_on_ready boolean default false
)
 RETURNS TABLE(order_id uuid, status order_status, total_amount numeric, pickup_code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_order_id uuid;
  v_total numeric := 0;
  v_item jsonb;
  v_menu_id uuid;
  v_qty integer;
  v_menu record;
  v_pickup_code text;
begin
  if p_user_id is null or p_user_id <> auth.uid() then
    raise exception 'Unauthorized';
  end if;

  if nullif(trim(p_customer_name), '') is null then
    raise exception 'Customer name is required';
  end if;

  if nullif(trim(p_phone_number), '') is null then
    raise exception 'Phone number is required';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order items are required';
  end if;

  v_pickup_code := lpad((floor(random() * 100000))::int::text, 5, '0');

  insert into public.profiles (id, full_name, student_id, phone, email, role)
  values (
    p_user_id,
    trim(p_customer_name),
    nullif(trim(p_student_id), ''),
    trim(p_phone_number),
    coalesce(nullif(trim(p_email), ''), auth.email()),
    'student'::public.user_role
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    student_id = excluded.student_id,
    phone = excluded.phone,
    email = excluded.email,
    updated_at = now();

  insert into public.orders (
    student_id,
    customer_name,
    customer_phone,
    total_amount,
    status,
    pickup_code_hash,
    pickup_code_expires_at,
    pickup_code,
    notify_on_ready
  )
  values (
    p_user_id,
    trim(p_customer_name),
    trim(p_phone_number),
    0,
    'pending_payment'::public.order_status,
    encode(digest(v_pickup_code, 'sha256'), 'hex'),
    now() + interval '2 hours',
    null,
    coalesce(p_notify_on_ready, false)
  )
  returning id into v_order_id;

  perform public.reserve_order_stock(p_items);

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_menu_id := (v_item->>'menu_item_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;

    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'Invalid quantity';
    end if;

    select mi.id, mi.name, mi.price, mi.active
      into v_menu
      from public.menu_items mi
      join public.daily_menu dm on dm.menu_item_id = mi.id
     where mi.id = v_menu_id
       and mi.active = true
       and dm.service_date = current_date
       and dm.sold_out = false;

    if not found then
      raise exception 'Selected item is unavailable';
    end if;

    v_total := v_total + (v_menu.price * v_qty);

    insert into public.order_items (
      order_id,
      menu_item_id,
      item_name_snapshot,
      unit_price_snapshot,
      quantity,
      line_total
    )
    values (
      v_order_id,
      v_menu.id,
      v_menu.name,
      v_menu.price,
      v_qty,
      v_menu.price * v_qty
    );
  end loop;

  update public.orders
     set total_amount = v_total
   where id = v_order_id;

  return query
  select
    v_order_id,
    'pending_payment'::public.order_status,
    v_total,
    null::text;
end;
$function$;
