# CLAUDE.md — Mensa Project Brief

Drop this file at the root of the `mensa` repo. Claude Code reads `CLAUDE.md` automatically at the start of a session, so this becomes persistent project context — you shouldn't need to re-explain the project each time you open a new session.

---

## What this project is

Mensa is a campus dining pre-order app for Uzima University. The problem it solves: students currently queue twice at the dining hall — once at a cashier to pay, once at the serving counter to collect food — and the whole round trip takes 15–20 minutes at peak (lunch). The app lets students browse the day's menu, pay ahead via M-Pesa from their phone, and go straight to the serving counter with a pickup code, skipping the cashier queue entirely.

MVP scope is pickup only. Delivery, QR scanning, and student ID card integration are explicitly out of scope for now.

---

## Current state of the repo

**Stack:** Vite + React 19, Supabase (Postgres + Auth + Storage + Edge Functions). Deployed on Vercel at `mensa-seven.vercel.app`.

**What already works:**
- Student menu browsing, cart, checkout form (`src/main.jsx`)
- `create-order-v2` Edge Function — creates an order and does atomic stock deduction via a `create_mensa_order` Postgres RPC. This part is solid, don't rework it.
- Full Postgres schema in `supabase/migrations/0001_mensa_v1.sql` — profiles, categories, menu_items, daily_menu, orders, order_items, payments, redemptions, audit_logs, with RLS policies already in place.
- Staff and admin screens exist as simulators in the frontend (not yet backed by real server logic).

**What's broken or missing right now:**
1. `create-order-v2` is misplaced at `supabase/migrations/supabase/functions/create-order-v2/index.ts`. It needs to move to `supabase/functions/create-order-v2/index.ts` — that's where the Supabase CLI expects functions to live.
2. The Payment screen already calls `callFunction('daraja-stk-v3', { order_id, phone_number })` — but that Edge Function doesn't exist yet. This is the main task below.
3. Once STK push is sent, the frontend has no way to detect that payment actually completed — no polling, no realtime subscription. It needs one or it dead-ends on "Check your phone" forever, even after a real successful payment.
4. Stock is decremented at order creation (before payment), not at payment confirmation. If a student abandons the M-Pesa prompt, that stock is never released back. Not fixed yet — see "Follow-up work" below.

---

## ⚠️ Reality check (2026-08-15) — read this before touching payment/order code

Tasks 1–4 below describe a *plan* that was written without knowing the live Supabase project (`oqgiayubgjvnayerenrx`) already had an independently-built, independently-deployed backend — someone iterated directly against Supabase (dashboard/CLI), never pushed it to this repo, and it diverged hard from this file's spec. As of this session, **git has been reconciled to match what's actually deployed** (not what Tasks 2–4 originally specified). Key differences from the original plan, now reflected in the repo:

- **Real active pipeline:** `create-order-v2` (currently v5 on Supabase) → `daraja-stk-v3` → `mpesa-callback-v3`. There is no `daraja-callback` function and no `confirm_mensa_payment` RPC — `mpesa-callback-v3` does the payment confirmation inline.
- **`create-order-v2` resolves items via `menu_items.legacy_id`** (an integer column added by migration `20260814144818_add_legacy_menu_ids`), not `menu_items.id` directly — the frontend still sends small integers as `menu_item_id`.
- **`daraja-stk-v3` request body is `{order_id, phone}`**, not `{order_id, phone_number}`.
- **Pickup code column is `orders.pickup_code`** (plain, 5-digit numeric, SHA-256 hashed), not `pickup_code_plain`.
- 8 other edge functions exist on Supabase (`create-order`, `verify-pickup`, `mpesa-callback`, `mpesa-stk-push`, `daraja-stk`, `mpesa-callback-v2`, `create-order-v3`, `order-status-v1`) that are abandoned earlier iterations, not wired to the frontend. Candidates for deletion, not yet removed.

**Three known live bugs, not yet fixed as of this session:**
1. **CAPTCHA protection is enabled on this Supabase project's Auth settings**, which blocks `signInAnonymously()` with `AuthApiError: captcha_failed`. Nothing in the app can authenticate until this is turned off in the Supabase dashboard (Authentication → Settings → Bot and Abuse Protection) — no MCP tool can change this setting.
2. **No code path inserts a `payments` row before `daraja-stk-v3` runs.** `create_mensa_order` never creates one, and `daraja-stk-v3` only `.update()`s an existing pending row — a no-op if none exists, and it doesn't error. Net effect: STK push reports success, but `checkout_request_id` is never persisted, so `mpesa-callback-v3` can never find the payment to confirm it. Needs a payments-row insert added somewhere in the order-creation path (`create-order-v2` or the `create_mensa_order` RPC).
3. **`daily_menu` is seeded for a fixed `service_date`** (whatever day `seed_mensa_menu_v1` ran), and `create_mensa_order`'s stock check requires `service_date = current_date`. Once that date has passed, all orders fail with "Selected item is unavailable" until `daily_menu` gets a fresh row for today. No daily rollover job exists yet — related to the stock-release follow-up item below.

The **14-item menu redesign** in `src/main.jsx` (Ugali & Sukuma Wiki, Rice & Beans Stew, etc.) does **not** match the `legacy_id`-linked real catalog, which only has the original 9 items (Chicken Biryani, Beef Pilau, Githeri Special, Spicy Fries, Vegetable Samosas, Fresh Passion Juice, Mango Juice, Bottled Water, Banana). Ordering any of the other 5 redesigned items, or relying on the redesigned prices/descriptions matching what's actually charged, will not work until either the menu is trimmed back to the real 9 or the extra items are seeded into Supabase with `legacy_id`s assigned.

---

## Task 1: Fix the misplaced Edge Function folder

Move:
```
supabase/migrations/supabase/functions/create-order-v2/index.ts
```
to:
```
supabase/functions/create-order-v2/index.ts
```
Nothing in the file needs to change, just its location.

---

## Task 2: Add the payment confirmation SQL migration

Create `supabase/migrations/0002_daraja_payment.sql`:

```sql
alter table public.orders
  add column if not exists pickup_code_plain text;

create or replace function public.confirm_mensa_payment(
  p_checkout_request_id text,
  p_result_code int,
  p_result_desc text,
  p_mpesa_receipt text default null,
  p_amount numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment record;
  v_code text;
begin
  select * into v_payment
    from payments
    where checkout_request_id = p_checkout_request_id
    for update;

  if not found then
    return jsonb_build_object('error', 'payment_not_found');
  end if;

  if v_payment.status in ('paid', 'failed') then
    return jsonb_build_object('already_processed', true, 'status', v_payment.status);
  end if;

  if p_result_code = 0 then
    update payments
      set status = 'paid',
          mpesa_receipt_number = p_mpesa_receipt,
          result_code = p_result_code::text,
          result_description = p_result_desc,
          updated_at = now()
      where id = v_payment.id;

    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));

    update orders
      set status = 'paid',
          pickup_code_plain = v_code,
          pickup_code_hash = crypt(v_code, gen_salt('bf')),
          pickup_code_expires_at = now() + interval '4 hours'
      where id = v_payment.order_id;

    insert into audit_logs(action, entity_type, entity_id, metadata)
      values (
        'payment_confirmed', 'order', v_payment.order_id,
        jsonb_build_object('mpesa_receipt', p_mpesa_receipt, 'checkout_request_id', p_checkout_request_id)
      );

    return jsonb_build_object('success', true, 'order_id', v_payment.order_id, 'pickup_code', v_code);
  else
    update payments
      set status = 'failed',
          result_code = p_result_code::text,
          result_description = p_result_desc,
          updated_at = now()
      where id = v_payment.id;

    insert into audit_logs(action, entity_type, entity_id, metadata)
      values (
        'payment_failed', 'order', v_payment.order_id,
        jsonb_build_object('result_code', p_result_code, 'result_desc', p_result_desc)
      );

    return jsonb_build_object('success', false, 'order_id', v_payment.order_id);
  end if;
end;
$$;

revoke all on function public.confirm_mensa_payment from public, anon, authenticated;
grant execute on function public.confirm_mensa_payment to service_role;
```

Run `supabase db push` after adding this file.

**Why it's built this way, don't change the shape of this without re-reading this section:** this function is the *only* code path allowed to move an order from `pending_payment` to `paid`. It's locked to `service_role` only — students and staff can never call it directly. It's idempotent (checks `status in ('paid','failed')` before doing anything), because Safaricom's callback can legitimately arrive twice for the same transaction, and processing it twice must not double-confirm or double-generate a pickup code. The pickup code is stored both hashed (`pickup_code_hash`, for staff-side verification) and in plaintext (`pickup_code_plain`, so the student can see their own code — already covered by the existing "users read own orders" RLS policy, no new policy needed).

---

## Task 3: Add the STK push Edge Function

Create `supabase/functions/daraja-stk-v3/index.ts`:

```typescript
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type RequestBody = {
  order_id: string;
  phone_number: string;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    const darajaBaseUrl = Deno.env.get("DARAJA_BASE_URL") ?? "https://sandbox.safaricom.co.ke";
    const consumerKey = Deno.env.get("DARAJA_CONSUMER_KEY");
    const consumerSecret = Deno.env.get("DARAJA_CONSUMER_SECRET");
    const shortcode = Deno.env.get("DARAJA_SHORTCODE");
    const passkey = Deno.env.get("DARAJA_PASSKEY");
    const callbackUrl = Deno.env.get("DARAJA_CALLBACK_URL");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Supabase server configuration is missing.");
    }
    if (!consumerKey || !consumerSecret || !shortcode || !passkey || !callbackUrl) {
      throw new Error("Daraja environment variables are not fully configured.");
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Authentication required." }, 401);
    }
    const token = authHeader.replace("Bearer ", "");

    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
    if (userError || !user) {
      return json({ error: "Invalid authentication session." }, 401);
    }

    const body = (await req.json()) as RequestBody;
    if (!body.order_id || !body.phone_number) {
      return json({ error: "order_id and phone_number are required." }, 400);
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id, student_id, status, total_amount")
      .eq("id", body.order_id)
      .single();

    if (orderError || !order) {
      return json({ error: "Order not found." }, 404);
    }
    if (order.student_id !== user.id) {
      return json({ error: "This order does not belong to you." }, 403);
    }
    if (order.status !== "pending_payment") {
      return json({ error: `Order is not payable (status: ${order.status}).` }, 400);
    }

    const phone = normalizePhone(body.phone_number);
    if (!phone) {
      return json({ error: "Enter a valid Safaricom number, e.g. 0712345678." }, 400);
    }

    const authRes = await fetch(
      `${darajaBaseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: "Basic " + btoa(`${consumerKey}:${consumerSecret}`) } }
    );
    const authData = await authRes.json();
    if (!authRes.ok || !authData.access_token) {
      console.error("Daraja auth failed:", authData);
      return json({ error: "Could not authenticate with M-Pesa." }, 502);
    }

    const timestamp = formatTimestamp(new Date());
    const password = btoa(`${shortcode}${passkey}${timestamp}`);

    const stkRes = await fetch(`${darajaBaseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authData.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: Math.round(Number(order.total_amount)),
        PartyA: phone,
        PartyB: shortcode,
        PhoneNumber: phone,
        CallBackURL: callbackUrl,
        AccountReference: `MENSA-${order.id.slice(0, 8)}`,
        TransactionDesc: "Mensa dining order",
      }),
    });
    const stkData = await stkRes.json();

    if (!stkRes.ok || stkData.ResponseCode !== "0") {
      console.error("STK push rejected:", stkData);
      return json({ error: stkData.errorMessage || "M-Pesa rejected the payment request." }, 502);
    }

    const { error: paymentError } = await supabaseAdmin.from("payments").insert({
      order_id: order.id,
      status: "pending",
      amount: order.total_amount,
      provider: "mpesa",
      merchant_request_id: stkData.MerchantRequestID,
      checkout_request_id: stkData.CheckoutRequestID,
    });

    if (paymentError) {
      console.error("Failed to record payment attempt:", paymentError);
    }

    return json({
      success: true,
      checkout_request_id: stkData.CheckoutRequestID,
      customer_message: stkData.CustomerMessage,
    });
  } catch (error) {
    console.error(error);
    return json(
      { error: error instanceof Error ? error.message : "Unexpected server error." },
      500
    );
  }
});

function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("254") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return "254" + digits.slice(1);
  if (digits.startsWith("7") && digits.length === 9) return "254" + digits;
  return null;
}

function formatTimestamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear().toString() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
```

This function keeps normal JWT verification **on** — deploy it as `supabase functions deploy daraja-stk-v3` (no extra flag). It never marks anything as paid; it only sends the push and records `checkout_request_id` so the callback can find this order later.

---

## Task 4: Add the Daraja callback Edge Function

Create `supabase/functions/daraja-callback/index.ts`:

```typescript
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response("ok", { status: 200 });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Supabase server configuration is missing.");
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const payload = await req.json();
    const callback = payload?.Body?.stkCallback;

    if (!callback || !callback.CheckoutRequestID) {
      console.error("Malformed Daraja callback payload:", JSON.stringify(payload));
      return new Response("ok", { status: 200 });
    }

    const checkoutRequestId = callback.CheckoutRequestID as string;
    const resultCode = Number(callback.ResultCode);
    const resultDesc = String(callback.ResultDesc ?? "");

    let mpesaReceipt: string | null = null;
    let amount: number | null = null;

    if (resultCode === 0 && Array.isArray(callback.CallbackMetadata?.Item)) {
      for (const item of callback.CallbackMetadata.Item) {
        if (item.Name === "MpesaReceiptNumber") mpesaReceipt = String(item.Value);
        if (item.Name === "Amount") amount = Number(item.Value);
      }
    }

    const { data, error } = await supabaseAdmin.rpc("confirm_mensa_payment", {
      p_checkout_request_id: checkoutRequestId,
      p_result_code: resultCode,
      p_result_desc: resultDesc,
      p_mpesa_receipt: mpesaReceipt,
      p_amount: amount,
    });

    if (error) {
      console.error("confirm_mensa_payment failed:", error);
    } else {
      console.log("Processed Daraja callback:", checkoutRequestId, data);
    }

    return new Response(
      JSON.stringify({ ResultCode: 0, ResultDesc: "Accepted" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("daraja-callback error:", error);
    return new Response(
      JSON.stringify({ ResultCode: 0, ResultDesc: "Accepted" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }
});
```

**Deploy this one differently:** `supabase functions deploy daraja-callback --no-verify-jwt`

That flag is not optional. Safaricom cannot send a Supabase session token with its callback — without `--no-verify-jwt`, Supabase rejects the request with 401 before this code ever runs, and payments will silently never confirm.

---

## Task 5: Set Supabase secrets

Server-side only — never put these in the Vite `.env` files, since anything in `VITE_*` env vars gets bundled into the browser bundle.

```
supabase secrets set DARAJA_CONSUMER_KEY=your_key
supabase secrets set DARAJA_CONSUMER_SECRET=your_secret
supabase secrets set DARAJA_SHORTCODE=174379
supabase secrets set DARAJA_PASSKEY=bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919
supabase secrets set DARAJA_BASE_URL=https://sandbox.safaricom.co.ke
supabase secrets set DARAJA_CALLBACK_URL=https://YOUR-PROJECT-REF.supabase.co/functions/v1/daraja-callback
```

The shortcode/passkey above are Safaricom's shared sandbox values, safe to use for testing. Swap all of these for real values (your production till number, real passkey, `https://api.safaricom.co.ke` base URL) before going live.

---

## Task 6: Fix the frontend dead-end

`src/main.jsx`'s `Payment` component goes `ready → sending → sent` and then just stops — nothing ever checks whether the payment actually completed.

**6a. Add this to `src/supabase.js`:**

```js
export async function fetchOrder(orderId) {
  const client = getSupabase();
  const { data, error } = await client
    .from('orders')
    .select('id, status, total_amount, pickup_code_plain')
    .eq('id', orderId)
    .single();
  if (error) throw error;
  return data;
}
```

**6b. Update the `Payment` component** to poll every 3 seconds while `state === 'sent'`, for up to ~2 minutes, and hand the confirmed order back up to the parent once `status === 'paid'`:

```jsx
function Payment({ phone, total, order, back, onConfirmed }) {
  const [state, setState] = useState('ready');

  const startPayment = async () => {
    setState('sending');
    try {
      await callFunction('daraja-stk-v3', {
        order_id: order?.id,
        phone_number: phone
      });
      setState('sent');
    } catch (error) {
      console.error('STK Push failed:', error);
      setState('error');
    }
  };

  useEffect(() => {
    if (state !== 'sent') return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 40;

    const poll = async () => {
      if (cancelled) return;
      attempts += 1;

      try {
        const fresh = await fetchOrder(order.id);
        if (fresh.status === 'paid') {
          onConfirmed(fresh);
          return;
        }
      } catch (e) {
        console.error('Polling order status failed:', e);
      }

      if (attempts >= maxAttempts) {
        if (!cancelled) setState('timeout');
        return;
      }
      setTimeout(poll, 3000);
    };

    const timer = setTimeout(poll, 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [state, order?.id]);

  // Keep existing JSX for 'ready' / 'sending' / 'sent' / 'error' states.
  // Add a 'timeout' state block too:
  //
  // {state === 'timeout' && (
  //   <div className="payment-box">
  //     <b>Still waiting on confirmation</b>
  //     <p>This is taking longer than usual. If you completed the M-Pesa
  //        prompt, your order will confirm shortly.</p>
  //     <button className="primary wide" onClick={() => setState('ready')}>
  //       Try Again
  //     </button>
  //   </div>
  // )}
}
```

**6c.** Wherever `screen === 'payment'` renders `<Payment />` in the parent component, pass:

```jsx
onConfirmed={(confirmedOrder) => {
  setOrder(confirmedOrder);
  setScreen('ticket');
}}
```

**6d.** The `Ticket` component currently reads `order?.pickup_code || order?.code`. Update it to read `order?.pickup_code_plain` instead, since that's the actual column the new migration adds.

---

## Non-negotiable rules — read before touching payment or redemption code

These aren't style preferences, they're the security model this whole app depends on:

1. **Only `confirm_mensa_payment`, called only from `daraja-callback`, may ever set an order's status to `paid`.** Never add a path where the browser can mark its own order as paid.
2. **`daraja-callback` must stay deployed with `--no-verify-jwt`.** If you ever redeploy it and forget that flag, payments will silently stop confirming.
3. **Every Daraja callback must be treated as possibly duplicate.** `confirm_mensa_payment`'s idempotency check (`status in ('paid','failed')`) must never be removed or weakened.
4. **Stock changes must happen inside a transaction/RPC, never as a separate select-then-update from application code.** This is already correct in `create_mensa_order` — keep new stock-related logic to the same pattern.
5. **Redemption (staff marking an order served) must be exact-match and single-use.** No partial/fuzzy matching on phone number or pickup code. The `redemptions` table already has a unique constraint on `order_id` — don't work around it.
6. **Every redemption and manual override must be logged** to `audit_logs` with a staff id and timestamp.

---

## Follow-up work (not blocking, but don't lose track of it)

- **Stock release for abandoned payments.** `create_mensa_order` decrements stock at order creation, before payment is confirmed. If a student starts checkout and then cancels/times out on the M-Pesa prompt, that stock is never given back. Needs a scheduled job (Supabase supports `pg_cron`) that finds orders stuck in `pending_payment` past ~10 minutes, marks them `expired`, and restores `daily_menu.remaining_stock`.
- **Staff redemption screen** needs to be backed by a real Edge Function (phone-number lookup → paid, unredeemed order → mark served), following the same "server is the only source of truth" pattern as payment confirmation.
- **Admin menu/stock management** needs real CRUD against `menu_items` / `daily_menu`, currently just a frontend simulator.
- **`daraja-callback` has no request authentication beyond `--no-verify-jwt` + URL obscurity.** Safaricom can't send a Supabase session token, so the function is intentionally open — but right now nothing verifies the caller is actually Safaricom (no shared secret, no IP allowlist, no signature check). Anyone who obtains a live `checkout_request_id` could POST a fabricated callback and force-confirm or force-fail that specific payment. `confirm_mensa_payment`'s idempotency check limits the blast radius (can't replay/double-confirm), but doesn't stop a first forged call. Worth adding a shared-secret query param or header check before going live.
- **No protection against duplicate STK pushes for the same order.** A student can send a push, let it time out client-side, retry, and end up with two `pending` payment rows for the same `pending_payment` order — if the original push resolves after the retry, both can legitimately succeed, double-charging the student and silently overwriting the first pickup code. `daraja-stk-v3` only blocks re-push once the order is already `paid`, not while a prior push is still in flight. Needs either a check for an existing unresolved payment on the order before creating a new STK request, or cancelling/expiring the stale payment row before allowing a retry.

---

## Product/UI reference

Full product spec and UI direction (screens, color palette rationale, app inspirations used) live in `mensa-app-specification.md` and `mensa-mvp-architecture.md` if those were shared with you separately — worth a read for the "why," not just the "what," especially before changing anything user-facing.
