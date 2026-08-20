# Admin Dashboard — As-Built Reference

This documents what actually exists in `/admin` as of 2026-08-18, superseding `ADMIN_DASHBOARD_BRIEF.md` (which was the pre-work plan). Read this before touching any staff/admin/kitchen code — it explains what's real, what's still a gap, and why things are shaped the way they are.

---

## Stack & entry point

`/admin` is a **separate Vite multi-page entry**, not a route inside the student app's bundle:

- `admin.html` → `src/admin/main.jsx` → `AdminApp.jsx`
- `vite.config.js` builds both `index.html` and `admin.html` as separate bundles
- `vercel.json` rewrites `/admin` and `/admin/*` → `/admin.html`
- Own stylesheet, `src/admin/admin.css` — light theme, brand red (`--primary`) as the single accent color, matching the student app's palette (not the dark/blue theme it started with)

---

## Auth

**Magic link only, no passwords.** `profiles.role` is the source of truth for access — an authenticated user with `role` outside `admin | counter_staff | kitchen_staff` sees "No staff access" and is signed out.

- `signInStaffWithMagicLink(email)` → `supabase.auth.signInWithOtp`
- `fetchOwnProfile()` — **must** filter by `.eq('id', user.id)`; once admin could read all profiles, an unscoped `.single()` query broke because it returned multiple rows (real bug, fixed)
- Custom SMTP (Brevo) required for real usage — Supabase's built-in email sender rate-limits to ~2/hour. As of this writing SMTP is configured but intermittently failing (`535 Authentication failed` — check the Brevo SMTP username/key in Supabase → Authentication → Settings → SMTP Settings)

### Bootstrapping accounts

- **First admin ever**: created manually — Supabase Dashboard → Authentication → Users → Add User (auto-confirm, no password) → then a `profiles` row inserted directly via SQL with `role = 'admin'`. This is a one-time manual step; nothing in the app does this.
- **Every account after that**: self-serve from **Staff Accounts** (admin dashboard) → "Add staff" → calls the `manage-staff` edge function, which creates the `auth.users` row (`email_confirm: true`, no email sent) and the matching `profiles` row. The new hire then requests their own magic link at `/admin`.

---

## Roles

`profiles.role` enum: `student | staff (legacy, unused) | admin | counter_staff | kitchen_staff`. Capabilities are **not** hierarchical — admin does not automatically inherit counter_staff or kitchen_staff powers, and vice versa. Each is checked independently.

| | Counter Staff | Kitchen Staff | Admin |
|---|---|---|---|
| **Sees** | One order at a time by code, plus a reference list (still mock — see Known Gaps) | Today's paid-order queue (items + order ref, no customer name/phone/money) and today's stock + demand | Everything — orders, revenue, audit trail |
| **Does** | Look up pickup code → confirm & mark `served` | Mark orders "packed" (`paid → ready`); adjust today's stock | Full menu/category CRUD, stock overrides, staff account management, analytics |
| **Cannot** | See stock, revenue, or edit anything | See customer identity, money, or edit the catalog | — |

---

## Counter Staff — `src/admin/CounterStaffDashboard.jsx`

- **Redeem Pickup**: 5-digit code → `verify-pickup` edge function with `serve:false` (lookup only) → shows customer name + item list → staff visually confirms the name matches the person in front of them → separate **Confirm Served** tap calls `verify-pickup` again with `serve:true`.
- `verify-pickup` originally had a real bug: it queried `orders` using the caller's own JWT + anon key, relying on RLS — but `orders` has no staff-read policy (only `student_id = auth.uid()`), so every real staff call returned "Order not found." Fixed by switching to the established pattern: verify identity/role with the caller's JWT, then do the actual read/write with a service-role client. Role check is strict — `counter_staff` only, not `admin`.
- **Today's Orders** tab is still **mock data** — no backend wired up yet. This is the one clearly-known unfinished piece.

---

## Admin — `src/admin/AdminDashboard.jsx`

Collapsible left sidebar (open by default), landing on **Analytics**. Order: Analytics → Menu → Today's Stock → Orders → Staff Accounts.

### Analytics (`AnalyticsView.jsx` + `charts.jsx`)
Four sub-tabs, single accent color, no external charting library (custom inline SVG):
- **Overview** — time-range pills (Today / 7 Days / 30 Days / All Time), each with a real period-over-period % change badge computed from actual daily buckets (never fabricated); revenue & orders trend chart.
- **Menu Performance** — most/least ordered items, revenue by item/category, prepared-vs-buffet split, sold-out frequency, peak ordering hours.
- **Operations** — avg pickup time (paid → served), payment failure rate, abandoned-order rate, unclaimed-after-payment count, live queue snapshot, items closest to selling out today.
- **Students & Staff** — new vs. returning students this week, avg orders/student, redemptions by staff.

`fetchAdminAnalytics()` in `src/supabase.js` does all the aggregation client-side from a handful of raw queries — fine at current scale (dozens of orders), would need to move to SQL if this ever gets to real volume.

### Menu (`MenuManagement.jsx`)
Full CRUD on `menu_items`. Notable pieces:
- **Image upload** to the `menu-images` Storage bucket (public read, admin-only write) with a thumbnail preview in the form and in the table rows.
- **Inline "+ Add new category"** in the category dropdown — creates the category and selects it without leaving the form.
- **Custom tags**: beyond the fixed Halal/Spicy/Vegetarian checkboxes (untouched — the student app reads those three directly), admins can add freeform tags with an optional preset icon (8 emoji options). Stored in `menu_items.tags text[]`, and **does render in the student app** (card + detail modal), styled to match the existing dietary-badge look.
- `saveMenuItem` sends an **explicit field whitelist**, not a spread of the whole form — the form object includes joined display-only fields (`categories`) that aren't real columns, and spreading it into the save payload broke saving.

### Today's Stock (`StockView.jsx`)
Today's `daily_menu` rows, editable remaining stock (labeled **"Servings Left"** — "Remaining" was ambiguous for uncountable items like beans) and a sold-out checkbox.

### Orders (`OrdersMonitor.jsx`)
Read-only monitor of today's orders with revenue — admin-only, unlike the other two roles.

### Staff Accounts (`StaffAccounts.jsx`)
List all staff/admin profiles, create new ones (via `manage-staff`), change role, enable/disable (self-disable is blocked in the UI).

---

## Kitchen Staff — `src/admin/KitchenStaffDashboard.jsx`

- **Pack Orders**: queue of `status = 'paid'` orders via the `kitchen_packing_queue()` RPC. Shows an order reference (`MENSA-XXXXXXXX`, first 8 chars of the order id) and item list — **deliberately no customer name, phone, or total_amount**. "Mark Packed" calls `kitchen_mark_ready(order_id)`, which flips `paid → ready` (the same transition the student app polls for to show "your order is ready") and logs to `audit_logs`.
- **Stock & Demand**: today's `daily_menu` rows merged with per-item demand counts from `kitchen_today_demand()` (today = Africa/Nairobi calendar day, not UTC — see Known Gaps below for why that distinction bit us once already). Same editable remaining-stock/sold-out controls as admin's Stock view, gated by a kitchen-scoped RLS policy rather than the edge-function pattern (a plain RLS `UPDATE` policy, trusting the frontend to only send `remaining_stock`/`sold_out`, matching how the admin stock policy already works).

---

## Backend additions this phase

**Migrations** (chronological, all in `supabase/migrations/`):
`expand_staff_roles` → `admin_rls_and_disabled_flag` → `fix_is_admin_anon_permission` (hotfix) → `fix_daily_menu_rollover_timezone` (hotfix) → `menu_images_storage_bucket` → `auto_assign_legacy_id` → `auto_seed_today_stock_on_activate` → `add_menu_item_tags` → `kitchen_staff_rls_and_rpcs`

**Helper functions** (`SECURITY DEFINER`, used inside RLS policies to avoid self-recursion on `profiles`): `is_admin()`, `is_kitchen_staff()`.

**RPCs**: `kitchen_today_demand()`, `kitchen_packing_queue()`, `kitchen_mark_ready(order_id)`. All check role internally and raise/return an error for the wrong role — same "verify then act" shape as the edge functions, just in SQL.

**Edge functions**: `manage-staff` (admin-only account creation), `verify-pickup` (fixed, see above).

**Storage**: `menu-images` bucket, public read / admin-only write.

---

## Real bugs found and fixed this phase (not hypothetical — each one broke something live)

1. **`verify-pickup` RLS bug** — staff could never redeem a real order. Fixed (service-role pattern).
2. **`callFunction` swallowed specific error messages** from edge functions (e.g. "Order not found," "Pickup code expired") behind a generic Supabase wrapper message. Fixed to parse `error.context`.
3. **`fetchOwnProfile()` unscoped `.single()`** — broke the instant admin could see more than one profile row. Fixed with `.eq('id', user.id)`.
4. **RLS anon-recursion** — new admin-only policies without `to authenticated` made *anonymous student menu browsing* fail project-wide, because Postgres evaluates every applicable policy and one of them errored on a permission check for `anon`. This is now a standing rule: **any new role-scoped policy must be created `to authenticated` explicitly**, not left open to `PUBLIC`.
5. **`rollover_daily_menu()` used UTC `current_date`** while the cron fires at a UTC time chosen to land at 00:05 *EAT* — meaning it permanently stamped rows with the wrong (previous) day. Fixed to compute the date in `Africa/Nairobi` explicitly. Any new "today" logic in this codebase must do the same — bare `current_date` or a bare `new Date().toISOString()` will silently drift from EAT for part of the day.
6. **New admin-created menu items got `legacy_id = null`**, which the student app's `fetchMenu()` explicitly filters out — items were invisible. Fixed with an auto-assign trigger.
7. **New active items had no `daily_menu` row for today** — visible in the list but permanently "sold out" until the next rollover. Fixed with an auto-seed trigger.
8. **`saveMenuItem` leaked the joined `categories` display field into the save payload**, causing "Could not find the 'categories' column" errors. Fixed with an explicit field whitelist.
9. **Missing error handling → infinite loading spinners** on fetch failure, across `MenuManagement`, `StaffAccounts`, admin's `StockView`, `OrdersMonitor`, and kitchen's `StockAndDemand`. All now show an actual error message instead of hanging forever.

---

## Known gaps (not done, not forgotten)

- **Counter-staff "Today's Orders" list** is still mock data — needs a real backing query (curated, no money — same shape as `kitchen_packing_queue` but for served/pending status).
- **SMTP** — Brevo custom SMTP is configured in Supabase but was last seen failing with `535 Authentication failed`; the username/key in Supabase's SMTP settings needs to be re-verified against Brevo.
- **Admin's own profile** has placeholder `full_name`/`phone` from the manual bootstrap step — no self-edit screen exists yet.
- **8 abandoned edge functions** from earlier iterations (`create-order`, `mpesa-stk-push`, `daraja-stk`, `mpesa-callback`, `mpesa-callback-v2`, `create-order-v3`, `order-status-v1`, `debug-secrets-temp`) are still deployed but unused — candidates for deletion, not yet removed.
- **Stock release for abandoned `pending_payment` orders** — carried over from `CLAUDE.md`'s original follow-up list, still not built. Relevant now that kitchen/admin can see live stock numbers that abandoned-but-undecremented orders would distort.
