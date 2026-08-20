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

    const { data: callerProfile } = await callerClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!callerProfile || callerProfile.role !== "admin") {
      return json({ error: "Admin access required" }, 403);
    }

    const { email, role, full_name, phone, password } = await req.json();
    if (!["admin", "counter_staff", "kitchen_staff"].includes(role)) {
      return json({ error: "Invalid role" }, 400);
    }
    if (!email || !full_name || !phone) {
      return json({ error: "email, full_name and phone are required" }, 400);
    }
    if (!password || password.length < 8) {
      return json({ error: "A password of at least 8 characters is required" }, 400);
    }

    // Account creation needs auth.users, which RLS can't reach — this is the
    // one privileged step, so it runs as service role after the role check
    // above. Everything else about staff accounts (role changes, disabling)
    // goes through plain RLS-gated updates from the client.
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // The admin sets the initial password directly here — deliberate, so a
    // new staff account never needs a password-reset email just to become
    // usable. No email is sent by this call either way.
    const { data: userData, error: userError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (userError) throw userError;

    const { error: profileError } = await supabaseAdmin.from("profiles").insert({
      id: userData.user.id,
      role,
      full_name,
      phone,
      email,
    });
    if (profileError) throw profileError;

    await supabaseAdmin.from("audit_logs").insert({
      actor_id: user.id,
      action: "staff_account_created",
      entity_type: "profile",
      entity_id: userData.user.id,
      metadata: { role, email },
    });

    return json({ success: true, user_id: userData.user.id });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Could not create account." }, 500);
  }
});
