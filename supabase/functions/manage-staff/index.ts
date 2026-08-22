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

    const body = await req.json();
    const action = body.action || "create";

    // auth.users is unreachable via RLS, so both branches below are the
    // privileged steps here — everything else about staff accounts (name,
    // phone, role, disabling) goes through plain RLS-gated updates from
    // the client, not this function.
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (action === "reset_password") {
      const { user_id, password } = body;
      if (!user_id || !password || password.length < 8) {
        return json({ error: "user_id and a password of at least 8 characters are required" }, 400);
      }

      const { error: resetError } = await supabaseAdmin.auth.admin.updateUserById(user_id, { password });
      if (resetError) throw resetError;

      await supabaseAdmin.from("audit_logs").insert({
        actor_id: user.id,
        action: "staff_password_reset",
        entity_type: "profile",
        entity_id: user_id,
        metadata: {},
      });

      return json({ success: true });
    }

    const { email, role, full_name, phone, password } = body;
    if (!["admin", "counter_staff", "kitchen_staff"].includes(role)) {
      return json({ error: "Invalid role" }, 400);
    }
    if (!email || !full_name || !phone) {
      return json({ error: "email, full_name and phone are required" }, 400);
    }
    if (!password || password.length < 8) {
      return json({ error: "A password of at least 8 characters is required" }, 400);
    }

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
    return json({ error: e instanceof Error ? e.message : "Could not complete the request." }, 500);
  }
});
