-- Adds a handful of orders sitting in 'paid'/'ready' status (recent
-- timestamps, no calendar-day dependency) so the Kitchen "Pack Orders" queue
-- and Counter redemption queue have something realistic to demo, rather than
-- the single leftover order from the original demo-data seed.
do $$
declare
  v_student_ids uuid[] := array(select id from auth.users where is_anonymous = true);
  v_prepared_ids uuid[]; v_prepared_names text[]; v_prepared_prices numeric[];
  v_comp_ids uuid[]; v_comp_names text[]; v_comp_prices numeric[];
  i int; j int; n int; idx int; qty int;
  v_student uuid; v_created timestamptz; v_status text;
  v_total numeric; v_order_id uuid; v_code text; v_paid_at timestamptz;
  v_statuses text[] := array['paid','paid','paid','paid','ready','ready','ready'];
begin
  select array_agg(id), array_agg(name), array_agg(price)
    into v_prepared_ids, v_prepared_names, v_prepared_prices
    from public.menu_items where active = true and serving_style = 'prepared';

  select array_agg(id), array_agg(name), array_agg(price)
    into v_comp_ids, v_comp_names, v_comp_prices
    from public.menu_items where active = true and serving_style = 'component';

  for i in 1..array_length(v_statuses,1) loop
    v_student := v_student_ids[1 + floor(random() * array_length(v_student_ids,1))::int];
    v_status := v_statuses[i];
    v_created := now() - make_interval(mins => 10 + floor(random()*90)::int);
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
      md5(v_code), v_created + interval '2 hours', v_code, false, v_created
    );

    if random() < 0.6 then
      idx := 1 + floor(random()*array_length(v_prepared_ids,1))::int;
      qty := 1 + floor(random()*2)::int;
      insert into public.order_items (order_id, menu_item_id, item_name_snapshot, unit_price_snapshot, quantity, line_total)
      values (v_order_id, v_prepared_ids[idx], v_prepared_names[idx], v_prepared_prices[idx], qty, v_prepared_prices[idx]*qty);
      v_total := v_total + v_prepared_prices[idx]*qty;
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

    v_paid_at := v_created + make_interval(mins => 1 + floor(random()*4)::int);
    insert into public.payments (order_id, status, amount, provider, merchant_request_id, checkout_request_id, mpesa_receipt_number, created_at, updated_at)
    values (
      v_order_id, 'paid', v_total, 'mpesa',
      'AG_' || substr(md5(random()::text),1,10),
      'ws_CO_' || substr(md5(random()::text),1,12),
      upper(substr(md5(random()::text),1,10)),
      v_created, v_paid_at
    );
  end loop;
end $$;
