-- Placeholder/demo data for the admin Analytics dashboard. Generates ~70 fake
-- orders (with matching order_items, payments, served_at, and redemptions)
-- spread across the last 21 days, reusing the existing anonymous test
-- accounts as "students". All Analytics stats are derived live from these
-- rows (order/order_items/payments/redemptions tables) — nothing in the
-- dashboard is hardcoded, so this only exists to give those real
-- calculations something realistic to compute from. Safe to delete or
-- re-run; it only inserts new orders, never touches existing ones.
do $$
declare
  v_student_ids uuid[] := array(select id from auth.users where is_anonymous = true);
  v_staff_ids uuid[] := array['c8e8c7c5-9c0e-4556-813a-3c07db717fba','dc65c997-061d-4937-b49b-c064f826dcc4','c9429667-a2ca-49b0-a0f5-0e7ba1528a03']::uuid[];
  v_names text[] := array['Amina Yusuf','Brian Otieno','Cynthia Wanjiru','David Kiptoo','Esther Nyambura','Faith Chebet','George Mwangi','Halima Abdi','Ian Kamau'];
  v_phones text[] := array['0712345601','0722345602','0733345603','0701345604','0710345605','0721345606','0732345607','0700345608','0711345609'];
  v_prepared_ids uuid[]; v_prepared_names text[]; v_prepared_prices numeric[];
  v_comp_ids uuid[]; v_comp_names text[]; v_comp_prices numeric[];
  v_hours int[] := array[7,8,8,9,10,11,12,12,12,12,13,13,13,14,15,16,17,18,18,18,19,19,20,20,21];
  i int; j int; n int; idx int; idx2 int; qty int;
  v_student uuid; v_day_offset int; v_created timestamptz; v_status text; v_is_today boolean;
  v_total numeric; v_order_id uuid; v_code text; v_paid_at timestamptz; v_served_at timestamptz;
  v_roll numeric; v_served_by uuid; v_target_orders int := 70;
begin
  for i in 1..array_length(v_student_ids,1) loop
    insert into public.profiles (id, full_name, student_id, phone, role)
    values (
      v_student_ids[i],
      v_names[((i-1) % array_length(v_names,1)) + 1],
      null,
      v_phones[((i-1) % array_length(v_phones,1)) + 1],
      'student'
    )
    on conflict (id) do update set
      full_name = excluded.full_name,
      phone = excluded.phone,
      role = 'student',
      updated_at = now();
  end loop;

  select array_agg(id), array_agg(name), array_agg(price)
    into v_prepared_ids, v_prepared_names, v_prepared_prices
    from public.menu_items where active = true and serving_style = 'prepared';

  select array_agg(id), array_agg(name), array_agg(price)
    into v_comp_ids, v_comp_names, v_comp_prices
    from public.menu_items where active = true and serving_style = 'component';

  for i in 1..v_target_orders loop
    v_student := v_student_ids[1 + floor(random() * array_length(v_student_ids,1))::int];
    v_day_offset := floor(random() * 21)::int;
    v_is_today := (v_day_offset = 0);
    v_created := (current_date - v_day_offset)::timestamptz
                 + make_interval(hours => v_hours[1 + floor(random()*array_length(v_hours,1))::int])
                 + make_interval(mins => floor(random()*60)::int);
    if v_created > now() - interval '2 minutes' then
      v_created := now() - interval '5 minutes';
    end if;

    v_roll := random();
    if v_is_today then
      v_status := case
        when v_roll < 0.55 then 'served'
        when v_roll < 0.70 then 'paid'
        when v_roll < 0.82 then 'ready'
        when v_roll < 0.94 then 'pending_payment'
        else 'cancelled'
      end;
    else
      v_status := case
        when v_roll < 0.85 then 'served'
        when v_roll < 0.94 then 'expired'
        else 'cancelled'
      end;
    end if;

    v_order_id := gen_random_uuid();
    v_code := lpad(floor(random()*100000)::int::text, 5, '0');
    v_total := 0;

    insert into public.orders (
      id, student_id, customer_name, customer_phone, total_amount, status,
      pickup_code_hash, pickup_code_expires_at, pickup_code, notify_on_ready, created_at
    ) values (
      v_order_id, v_student,
      (select full_name from public.profiles where id = v_student),
      (select phone from public.profiles where id = v_student),
      0, v_status::order_status,
      md5(v_code), v_created + interval '2 hours',
      case when v_status in ('paid','ready','served') then v_code else null end,
      false, v_created
    );

    if random() < 0.6 then
      idx := 1 + floor(random()*array_length(v_prepared_ids,1))::int;
      qty := 1 + floor(random()*2)::int;
      insert into public.order_items (order_id, menu_item_id, item_name_snapshot, unit_price_snapshot, quantity, line_total)
      values (v_order_id, v_prepared_ids[idx], v_prepared_names[idx], v_prepared_prices[idx], qty, v_prepared_prices[idx]*qty);
      v_total := v_total + v_prepared_prices[idx]*qty;

      if random() < 0.5 then
        idx2 := 1 + floor(random()*array_length(v_prepared_ids,1))::int;
        insert into public.order_items (order_id, menu_item_id, item_name_snapshot, unit_price_snapshot, quantity, line_total)
        values (v_order_id, v_prepared_ids[idx2], v_prepared_names[idx2], v_prepared_prices[idx2], 1, v_prepared_prices[idx2]);
        v_total := v_total + v_prepared_prices[idx2];
      end if;
    else
      n := 2 + floor(random()*3)::int;
      for j in 1..n loop
        idx := 1 + floor(random()*array_length(v_comp_ids,1))::int;
        insert into public.order_items (order_id, menu_item_id, item_name_snapshot, unit_price_snapshot, quantity, line_total)
        values (v_order_id, v_comp_ids[idx], v_comp_names[idx], v_comp_prices[idx], 1, v_comp_prices[idx]);
        v_total := v_total + v_comp_prices[idx];
      end loop;
    end if;

    update public.orders set total_amount = v_total where id = v_order_id;

    if v_status in ('paid','ready','served') then
      v_paid_at := v_created + make_interval(mins => 1 + floor(random()*4)::int);
      insert into public.payments (order_id, status, amount, provider, merchant_request_id, checkout_request_id, mpesa_receipt_number, created_at, updated_at)
      values (
        v_order_id, 'paid', v_total, 'mpesa',
        'AG_' || substr(md5(random()::text),1,10),
        'ws_CO_' || substr(md5(random()::text),1,12),
        upper(substr(md5(random()::text),1,10)),
        v_created, v_paid_at
      );

      if v_status = 'served' then
        v_served_at := v_paid_at + make_interval(mins => 3 + floor(random()*30)::int);
        if v_served_at > now() then v_served_at := now() - interval '1 minute'; end if;
        v_served_by := v_staff_ids[1 + floor(random()*array_length(v_staff_ids,1))::int];
        update public.orders set served_at = v_served_at, served_by = v_served_by where id = v_order_id;
        insert into public.redemptions (order_id, code_verified_at, served_by)
        values (v_order_id, v_served_at, v_served_by);
      end if;
    end if;
  end loop;
end $$;
