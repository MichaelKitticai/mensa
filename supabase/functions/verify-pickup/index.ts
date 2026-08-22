import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Identity/role check only, scoped to the caller's own JWT.
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await callerClient.auth.getUser();
    if (!user) return json({ error: "Unauthorized" }, 401);

    const { data: profile } = await callerClient
      .from("profiles")
      .select("role, disabled")
      .eq("id", user.id)
      .single();

    if (!profile || profile.disabled || !["counter_staff", "admin"].includes(profile.role)) {
      return json({ error: "Counter staff access required" }, 403);
    }

    const { code, serve } = await req.json();
    if (!/^\d{5}$/.test(String(code))) return json({ error: "Invalid code" }, 400);

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(code)));
    const codeHash = Array.from(new Uint8Array(digest))
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");

    // orders has no RLS policy for staff (only students reading their own
    // rows), by design — this function is the one privileged path staff use
    // to reach it, so everything past the role check runs as service role.
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id, customer_name, status, pickup_code_expires_at")
      .eq("pickup_code_hash", codeHash)
      .maybeSingle();

    if (orderError) throw orderError;
    if (!order) return json({ error: "Order not found" }, 404);
    if (order.status === "served") return json({ error: "Order already served" }, 409);
    if (order.status !== "paid" && order.status !== "ready") {
      return json({ error: "Order is not paid" }, 409);
    }
    if (order.pickup_code_expires_at && new Date(order.pickup_code_expires_at) < new Date()) {
      return json({ error: "Pickup code expired" }, 410);
    }

    const { data: items } = await supabaseAdmin
      .from("order_items")
      .select("item_name_snapshot, quantity")
      .eq("order_id", order.id);

    if (serve) {
      const { data: updated, error: updateError } = await supabaseAdmin
        .from("orders")
        .update({ status: "served", served_at: new Date().toISOString(), served_by: user.id })
        .eq("id", order.id)
        .in("status", ["paid", "ready"])
        .select("id, status")
        .single();

      if (updateError) throw updateError;

      await supabaseAdmin.from("redemptions").insert({ order_id: order.id, served_by: user.id });
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: user.id,
        action: "order_served",
        entity_type: "order",
        entity_id: order.id,
        metadata: {},
      });

      return json({ order: { ...updated, customer_name: order.customer_name, items }, served: true });
    }

    return json({ order: { ...order, items }, served: false });
  } catch (e) {
    console.error(e);
    return json({ error: "Pickup verification failed" }, 500);
  }
});
