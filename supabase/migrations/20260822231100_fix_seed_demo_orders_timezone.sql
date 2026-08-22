-- The demo-order seed (20260822213045) placed "today" orders using the DB's
-- UTC calendar day. Clients in UTC+ timezones (e.g. EAT) can already be on
-- the next calendar day locally, so "today" queries (which use the browser's
-- local midnight) missed most of them. Shifts the seeded today-batch to sit
-- within the last few hours of now(), which lands inside "today" for any
-- reasonable timezone, and cascades the shift through payments/served_at/
-- redemptions so everything stays internally consistent.
do $$
declare
  v_names text[] := array['Amina Yusuf','Brian Otieno','Cynthia Wanjiru','David Kiptoo','Esther Nyambura','Faith Chebet','George Mwangi','Halima Abdi','Ian Kamau'];
  r record;
  v_new_created timestamptz;
  v_delta interval;
begin
  for r in
    select id, created_at from public.orders
    where customer_name = any(v_names)
      and created_at::date = current_date
  loop
    v_new_created := now() - make_interval(mins => floor(random()*300)::int);
    v_delta := v_new_created - r.created_at;

    update public.orders
      set created_at = v_new_created,
          pickup_code_expires_at = pickup_code_expires_at + v_delta,
          served_at = case when served_at is not null then served_at + v_delta else null end
      where id = r.id;

    update public.payments
      set created_at = created_at + v_delta,
          updated_at = updated_at + v_delta
      where order_id = r.id;

    update public.redemptions
      set code_verified_at = code_verified_at + v_delta
      where order_id = r.id;
  end loop;
end $$;
