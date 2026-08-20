-- Splits the generic 'staff' role into two distinct operational roles.
-- 'staff' is left in place (unused, zero profiles reference it) rather than
-- dropped, since removing a Postgres enum value requires recreating the type.
alter type public.user_role add value if not exists 'counter_staff';
alter type public.user_role add value if not exists 'kitchen_staff';
