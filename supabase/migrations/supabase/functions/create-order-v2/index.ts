import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type OrderItemInput = {
  menu_item_id: number;
  quantity: number;
};

type RequestBody = {
  customer_name: string;
  student_id?: string | null;
  phone_number: string;
  email?: string | null;
  fulfilment_type?: string;
  pickup_location?: string;
  items: OrderItemInput[];
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  try {
    if (req.method !== "POST") {
      return json(
        { error: "Method not allowed" },
        405
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY"
    );

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Supabase server configuration is missing."
      );
    }

    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return json(
        { error: "Authentication required." },
        401
      );
    }

    const token = authHeader.replace("Bearer ", "");

    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(token);

    if (userError || !user) {
      return json(
        { error: "Invalid authentication session." },
        401
      );
    }

    const body = (await req.json()) as RequestBody;

    if (
      !body.customer_name ||
      !body.phone_number ||
      !Array.isArray(body.items) ||
      body.items.length === 0
    ) {
      return json(
        {
          error:
            "Name, phone number and at least one item are required.",
        },
        400
      );
    }

    for (const item of body.items) {
      if (
        !Number.isInteger(item.menu_item_id) ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        return json(
          { error: "Invalid order item." },
          400
        );
      }
    }

    /*
     * IMPORTANT:
     * The browser does NOT send prices.
     *
     * Prices are loaded from Supabase.
     */

    const menuIds = [
      ...new Set(
        body.items.map((item) => item.menu_item_id)
      ),
    ];

    const {
      data: menuItems,
      error: menuError,
    } = await supabaseAdmin
      .from("menu_items")
      .select(
        "id,name,price,is_active"
      )
      .in("id", menuIds);

    if (menuError) {
      console.error(menuError);

      return json(
        { error: "Unable to load menu items." },
        500
      );
    }

    if (!menuItems || menuItems.length !== menuIds.length) {
      return json(
        {
          error:
            "One or more selected food items no longer exist.",
        },
        400
      );
    }

    const menuMap = new Map(
      menuItems.map((item) => [
        Number(item.id),
        item,
      ])
    );

    let total = 0;

    const validatedItems = body.items.map((item) => {
      const menuItem = menuMap.get(
        item.menu_item_id
      );

      if (!menuItem) {
        throw new Error(
          `Menu item ${item.menu_item_id} not found.`
        );
      }

      if (menuItem.is_active === false) {
        throw new Error(
          `${menuItem.name} is currently unavailable.`
        );
      }

      const unitPrice = Number(menuItem.price);

      total += unitPrice * item.quantity;

      return {
        menu_item_id: item.menu_item_id,
        quantity: item.quantity,
        unit_price_at_time_of_order:
          unitPrice,
      };
    });

    /*
     * Stock MUST be changed atomically.
     *
     * Do NOT:
     *
     * SELECT stock
     * UPDATE stock
     *
     * from the Edge Function.
     *
     * The database function performs the transaction.
     */

    const { data, error } =
      await supabaseAdmin.rpc(
        "create_mensa_order",
        {
          p_user_id: user.id,
          p_customer_name:
            body.customer_name.trim(),
          p_student_id:
            body.student_id?.trim() || null,
          p_phone_number:
            body.phone_number.trim(),
          p_email:
            body.email?.trim() || null,
          p_fulfilment_type:
            body.fulfilment_type || "pickup",
          p_pickup_location:
            body.pickup_location ||
            "Dining Hall Counter",
          p_items: validatedItems,
        }
      );

    if (error) {
      console.error(
        "create_mensa_order error:",
        error
      );

      return json(
        {
          error:
            error.message ||
            "Unable to create order.",
        },
        400
      );
    }

    return json({
      success: true,
      order_id: data.order_id,
      status: data.status,
      total_amount: data.total_amount,
    });
  } catch (error) {
    console.error(error);

    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected server error.",
      },
      500
    );
  }
});

function json(
  body: unknown,
  status = 200
) {
  return new Response(
    JSON.stringify(body),
    {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type":
          "application/json",
      },
    }
  );
}
