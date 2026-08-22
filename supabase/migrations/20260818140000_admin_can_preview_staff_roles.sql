-- Admin needs to be able to exercise counter-staff and kitchen-staff flows
-- directly (testing, covering shifts, troubleshooting) without a second
-- account. Broadening is_kitchen_staff() covers the kitchen RPCs and the
-- kitchen stock RLS policy in one place; verify-pickup's role check (a
-- plain JS comparison, not this function) is updated separately.

create or replace function public.is_kitchen_staff()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('kitchen_staff', 'admin') and coalesce(disabled, false) = false
  );
$$;
