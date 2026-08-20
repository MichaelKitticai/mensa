# Admin Dashboard — Project Brief

Drop this alongside `CLAUDE.md` when starting the next session. `CLAUDE.md` covers the student-facing app (menu, cart, M-Pesa checkout) — this file is the handoff for building the **admin/staff dashboard**, a separate surface that doesn't exist yet. Everything below was verified directly against the live Supabase project on 2026-08-17, not assumed from old docs.

---

## What this is

Mensa is a campus dining pre-order app (Uzima University). The student app is built and working end-to-end: browse menu → cart → M-Pesa STK push → payment confirmation → pickup code. That side is done and shouldn't need rework as part of this effort.

**What's missing:** any way for dining-hall staff or admins to actually run the operation — verify a pickup code at the counter, manage the menu without hand-written SQL, see what's been ordered today, or adjust stock. Right now every menu change, price fix, and stock rollover has gone through raw Supabase migrations run by Claude directly. That doesn't scale to a real admin.

**Scope for this effort:** build that missing surface — a dashboard staff/admin can actually log into and use.

---

## Stack (same as the student app)

- Vite + React 19, plain CSS (no framework) — see `src/main.jsx` and `src/styles.css` for the existing design system (slate-based palette, CSS custom properties in `:root`, mobile-first `.app` shell pattern). The admin dashboard doesn't need to reuse this exact visual style (it's a different audience — staff on a counter tablet or desktop, not students on a phone), but it should live in the same repo/build.
- Supabase (Postgres + Auth + Storage + Edge Functions), project ref `oqgiayubgjvnayerenrx`.
- Deployed on Vercel (`mensa-seven.vercel.app`).

---

## Critical decision that blocks everything else: staff/admin auth

Students authenticate via `supabase.auth.signInAnonymously()` — no login screen, no password. **That mechanism cannot be reused for staff/admin.** An anonymous session has no stable identity to check a role against, and giving anonymous sessions elevated access would be a serious hole.

`profiles.role` already exists as an enum (`student` / `staff` / `admin`), but **zero staff or admin profiles currently exist** — the table only has 4 student rows. Before writing a single admin screen, decide:

1. How does a staff/admin actually sign in? (Email + password via Supabase Auth is the obvious default — magic link is another option.)
2. Who creates the first staff/admin account? (Manual insert via SQL/dashboard for the first one is fine; whether a self-serve invite flow is needed later is a separate question.)
3. Does the admin dashboard live at a different route/subdomain, or gated behind a role check in the same app? Given the audience and device (staff at a counter, admin at a desk) are completely different from students on their phones, a **separate route** (e.g. `/admin`) with its own entry point is almost certainly right — don't bolt this onto the student `App()` component in `main.jsx`.

**Resolve this first.** Everything else in this doc assumes it's settled.

---

## A real gap already found: RLS blocks the one piece of staff logic that exists

There's an **orphaned edge function, `verify-pickup`**, already deployed (not wired to any frontend, not mentioned as working in `CLAUDE.md`). Its logic is actually solid and worth reusing rather than rewriting:

- Requires an authenticated user whose `profiles.role` is `staff` or `admin`
- Takes `{ code, serve }` — a 5-digit pickup code and whether to actually mark it served or just look it up
- Hashes the code (SHA-256, matching how `orders.pickup_code_hash` is stored), looks up the order
- Validates: order exists, not already `served`, status is `paid` or `ready`, pickup code not expired
- If `serve: true` — flips `orders.status` to `served`, sets `served_at`/`served_by`, inserts a `redemptions` row, inserts an `audit_logs` row

**The bug:** this function queries `orders` using the staff member's own JWT (anon key + their session), relying on RLS. But the only `orders` SELECT policy that exists is `student_id = auth.uid()` — a staff member's `auth.uid()` will never match an order's `student_id`, so this function currently returns "Order not found" for every real staff user. It's never been exercised by a real staff account, so this has gone unnoticed.

**Fix needed before this can work:** either add an RLS policy granting staff/admin read (and the `served` update path) on `orders`/`redemptions`/`audit_logs` keyed off `profiles.role`, or switch `verify-pickup` to a service-role admin client (same pattern already used in `create-order-v2`/`daraja-stk-v3`/`mpesa-callback-v3`) after confirming the caller's role. The service-role pattern is probably safer and more consistent with how the rest of the backend already works — the existing functions all do the "check identity/role with the user's JWT, then act with a service-role admin client" split.

---

## Database schema relevant to admin work

All tables have RLS enabled. Current policies only cover: public read of active `menu_items`/`categories`/today's `daily_menu`, and students reading their own `orders`/`order_items`/`payments`/`profiles`. **Nothing exists yet for staff/admin.**

### `menu_items`
`id` (uuid), `category_id` (uuid → `categories`), `name`, `description`, `ingredients` (text[]), `image_url`, `price` (numeric), `is_halal`/`is_spicy`/`is_vegetarian` (bool), `active` (bool), `legacy_id` (int, bridge used by `create-order-v2` — see below), `serving_style` (`'prepared'` or `'component'` — added this session to distinguish composed dishes like Pilau from buffet components like Rice/Chicken that students combine themselves).

### `categories`
`id`, `name`, `slug` (`mains`/`sides`/`drinks`/`extras`), `active`.

### `daily_menu`
Per-item, per-day stock: `menu_item_id`, `service_date`, `meal_name`, `stock_capacity`, `remaining_stock`, `sold_out`. A `pg_cron` job (`mensa-daily-menu-rollover`, runs 00:05 EAT daily) auto-seeds this for every active item each day via `rollover_daily_menu()` — **this already works, don't rebuild it**, but an admin dashboard should probably surface today's stock levels and let staff manually mark something sold out mid-service (e.g. the kitchen actually runs out of chicken at 1pm).

### `orders`
`id`, `student_id`, `customer_name`, `customer_phone`, `total_amount`, `status` (enum: `pending_payment` / `paid` / `ready` / `served` / `cancelled` / `expired` — note `ready` and `served` exist in the schema but nothing currently sets `ready`; only `verify-pickup` sets `served`), `pickup_code` (plain, shown to student), `pickup_code_hash` (what staff-facing lookups should match against), `pickup_code_expires_at`, `served_at`, `served_by`.

### `order_items`
Line items per order: `menu_item_id`, `item_name_snapshot`, `unit_price_snapshot`, `quantity`, `line_total`. Snapshotted at order time (correctly — don't join back to live `menu_items` pricing for historical orders).

### `payments`
`order_id`, `status` (`pending`/`paid`/`failed`/`cancelled`), `amount`, `provider`, `merchant_request_id`, `checkout_request_id`, `mpesa_receipt_number`, `result_code`, `result_description`.

### `redemptions`
`order_id`, `code_verified_at`, `served_by`. Currently empty (0 rows) — nothing has ever successfully called `verify-pickup` end-to-end because of the RLS bug above.

### `audit_logs`
`actor_id`, `action`, `entity_type`, `entity_id`, `metadata` (jsonb). Currently empty. Existing edge functions already write to this on payment confirm/fail — the pattern to follow for any new admin mutation (menu edits, manual stock overrides, forced order status changes) is: **log it here with the acting admin's id.**

### `profiles`
`id`, `full_name`, `student_id`, `phone`, `email`, `role` (`student`/`staff`/`admin`).

---

## Edge functions — what's live vs. abandoned

**Active, in use by the student app — don't touch these unless there's a specific bug to fix:**
- `create-order-v2` (v9) — creates order + payments row, resolves items via `legacy_id`
- `daraja-stk-v3` — sends M-Pesa STK push
- `mpesa-callback-v3` — Safaricom's callback, confirms payment inline, deployed with `--no-verify-jwt` (required, Safaricom can't send a session token)

**Deployed but orphaned (not called by anything):** `create-order`, `mpesa-stk-push`, `daraja-stk`, `mpesa-callback`, `mpesa-callback-v2`, `create-order-v3`, `order-status-v1`, `debug-secrets-temp`. These are dead weight from earlier iterations — candidates for deletion once the admin work is done, not touched as part of this.

**Orphaned but reusable:** `verify-pickup` — see above. Fix the RLS/access issue and this is most of the staff redemption feature already written.

---

## Non-negotiable rules (carried over from the payment work, apply here too)

1. **Only server-side code may change `orders.status`.** The pattern already established: verify the caller's identity/role using their JWT, then perform the actual mutation with a service-role admin client, never let RLS alone gate a status change that a browser directly triggers.
2. **Every redemption/status-override must be logged to `audit_logs`** with the acting staff/admin's id — no silent admin actions.
3. **Redemption must stay exact-match, single-use.** `verify-pickup`'s existing checks (status must be `paid`/`ready`, not already `served`, not expired) are the right shape — don't loosen them for admin convenience.
4. **Stock changes stay inside a transaction/RPC**, matching `create_mensa_order`'s existing pattern — never a bare select-then-update from the frontend, including from the admin dashboard.
5. Don't rework `create-order-v2`, `daraja-stk-v3`, or `mpesa-callback-v3` as part of this effort. If the admin dashboard needs data from them, read the tables/RPCs they already write to — don't modify the payment path to serve admin needs.

---

## Proposed scope, roughly in priority order

**Foundational (blocks everything):**
- Staff/admin login flow (see auth decision above) + at least one seeded staff/admin profile to develop against
- RLS policies (or service-role edge functions) giving staff/admin read access to `orders`/`payments`/`order_items`/`redemptions`, and staff write access to the redemption path

**Core dashboard features:**
- **Pickup verification** — staff enters/scans a 5-digit code, sees the order, confirms serving it. Wraps the fixed `verify-pickup` function.
- **Menu management** — CRUD on `menu_items` (name, description, price, dietary flags, `serving_style`, `active`), replacing the raw-SQL-migration workflow this session relied on.
- **Daily stock view** — today's `daily_menu` per item, remaining stock, manual "mark sold out" override for when the kitchen runs out mid-service.
- **Order list/monitor** — today's orders with status and payment state, useful for kitchen prep and troubleshooting stuck payments.

**Lower priority / nice-to-have:**
- Basic analytics (orders and revenue by day, popular items)
- Audit log viewer
- Category management (currently just 4 fixed categories, may not need CRUD)

---

## Open questions to settle at the start of the next session, not mid-build

1. Auth mechanism for staff/admin (see above) — this gates everything else.
2. Does `admin` get a superset of `staff` permissions, or genuinely separate capabilities (e.g. only `admin` can edit menu/prices, `staff` can only redeem pickups)? The enum already distinguishes them; the dashboard's permission model should probably too.
3. Where does this live — separate route in the existing Vite app, or a fully separate app/deploy? Given the very different device/usage context (counter tablet vs. desktop office use vs. student phones), a separate route with its own layout is likely right, but worth confirming rather than assuming.
4. Should the 7 abandoned edge functions (`create-order`, `mpesa-stk-push`, etc.) be deleted as part of this work, or left alone? They're not harmful as-is, just clutter.
