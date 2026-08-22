import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("Supabase server configuration is missing.");

    const admin = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Authentication required." }, 401);

    const token = auth.replace("Bearer ", "");
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return json({ error: "Invalid authentication session." }, 401);

    const body = await req.json();

    if (!body.customer_name || !body.phone_number || !Array.isArray(body.items) || !body.items.length) {
      return json({ error: "Name, phone number and at least one item are required." }, 400);
    }

    for (const item of body.items) {
      if (!Number.isInteger(item.menu_item_id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) {
        return json({ error: "Invalid order item." }, 400);
      }
    }

    const legacyIds = [...new Set(body.items.map((x) => x.menu_item_id))];

    const { data: menus, error: menuError } = await admin
      .from("menu_items")
      .select("id,name,price,active,legacy_id")
      .in("legacy_id", legacyIds);

    if (menuError) return json({ error: "Unable to load menu items." }, 500);
    if (!menus || menus.length !== legacyIds.length) {
      return json({ error: "One or more selected food items no longer exist." }, 400);
    }

    const map = new Map(menus.map((x) => [Number(x.legacy_id), x]));

    const items = body.items.map((x) => {
      const menu = map.get(Number(x.menu_item_id));
      if (!menu || menu.active === false) {
        throw new Error("One or more selected items are unavailable.");
      }

      return {
        menu_item_id: String(menu.id),
        quantity: x.quantity,
      };
    });

    const { data, error } = await admin.rpc("create_mensa_order", {
      p_user_id: user.id,
      p_customer_name: body.customer_name.trim(),
      p_student_id: body.student_id?.trim() || null,
      p_phone_number: body.phone_number.trim(),
      p_email: body.email?.trim() || null,
      p_fulfilment_type: body.fulfilment_type || "pickup",
      p_pickup_location: body.pickup_location || "Dining Hall Counter",
      p_items: items,
      p_notify_on_ready: Boolean(body.notify_on_ready),
    });

    if (error) {
      console.error(error);
      return json({ error: error.message || "Unable to create order." }, 400);
    }

    const result = Array.isArray(data) ? data[0] : data;

    const { error: paymentError } = await admin.from("payments").insert({
      order_id: result.order_id,
      amount: result.total_amount,
      status: "pending",
      provider: "mpesa",
    });

    if (paymentError) {
      console.error("Failed to create pending payment row:", paymentError);
    }

    return json({
      success: true,
      id: result.order_id,
      order_id: result.order_id,
      status: result.status,
      total_amount: result.total_amount,
      pickup_code: null,
    });
  } catch (error) {
    console.error(error);
    return json({
      error: error instanceof Error ? error.message : "Unexpected server error.",
    }, 400);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}
