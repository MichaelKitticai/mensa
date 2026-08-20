-- Freeform supplementary tags beyond the fixed halal/spicy/vegetarian flags
-- (e.g. "gluten-free", "chef's special"), settable per-item from the admin
-- dashboard. The three fixed flags stay as-is since the student app already
-- reads them directly for its dietary badges.

alter table public.menu_items add column if not exists tags text[] not null default '{}';
