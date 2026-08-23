import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

let supabase = null;

function getSupabase() {
  if (supabase) return supabase;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Supabase environment variables are not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel.'
    );
  }

  supabase = createClient(
    supabaseUrl,
    supabaseAnonKey
  );

  return supabase;
}

export async function ensureSession() {
  const client = getSupabase();

  const {
    data: { session },
    error: sessionError
  } = await client.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (session) {
    return session;
  }

  const { data, error } =
    await client.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  return data.session;
}

export async function callFunction(
  functionName,
  body
) {
  const client = getSupabase();

  await ensureSession();

  const { data, error } =
    await client.functions.invoke(
      functionName,
      {
        body
      }
    );

  if (error) {
    if (typeof error.context?.json === 'function') {
      const errBody = await error.context.json().catch(() => null);
      if (errBody?.error) throw new Error(errBody.error);
    }
    throw error;
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data;
}

export async function getAuthProfile() {
  const client = getSupabase();
  const {
    data: { user }
  } = await client.auth.getUser();

  if (!user) return null;

  return {
    verified: Boolean(user.email_confirmed_at),
    email: user.email || '',
    name: user.user_metadata?.full_name || ''
  };
}

export function subscribeAuthChanges(callback) {
  const client = getSupabase();
  const {
    data: { subscription }
  } = client.auth.onAuthStateChange((event, session) => callback(event, session));
  return () => subscription.unsubscribe();
}

export async function sendVerificationEmail({ name, email }) {
  const client = getSupabase();
  await ensureSession();

  const { data, error } = await client.auth.updateUser({
    email,
    data: { full_name: name }
  });

  if (error) throw error;
  return data;
}

export async function signInExistingWithMagicLink(email) {
  const client = getSupabase();
  const { error } = await client.auth.signInWithOtp({ email });
  if (error) throw error;
}

export async function syncProfileEmail(email) {
  const client = getSupabase();
  const session = await ensureSession();
  await client.from('profiles').update({ email }).eq('id', session.user.id);
}

export async function fetchMenu() {
  const client = getSupabase();
  const today = new Date().toISOString().slice(0, 10);

  const { data, error } = await client
    .from('menu_items')
    .select(
      `legacy_id, name, description, ingredients, image_url, price,
       is_halal, is_spicy, is_vegetarian, serving_style, tags,
       categories ( slug ),
       daily_menu ( remaining_stock, sold_out, service_date )`
    )
    .eq('active', true)
    .not('legacy_id', 'is', null)
    .eq('daily_menu.service_date', today)
    .order('legacy_id');

  if (error) throw error;

  return data.map(row => {
    const todayRow = row.daily_menu?.[0] || null;
    return {
      id: row.legacy_id,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      cat: row.categories?.slug || 'mains',
      img: row.image_url || null,
      ingredients: row.ingredients || [],
      halal: row.is_halal,
      spicy: row.is_spicy,
      veg: row.is_vegetarian,
      servingStyle: row.serving_style,
      tags: row.tags || [],
      stock: todayRow ? todayRow.remaining_stock : 0,
      soldOut: todayRow ? (todayRow.sold_out || todayRow.remaining_stock <= 0) : true
    };
  });
}

export async function signInStaffWithMagicLink(email) {
  const client = getSupabase();
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${window.location.origin}/admin`
    }
  });
  if (error) throw error;
}

export async function signInStaffWithPassword(email, password) {
  const client = getSupabase();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function requestStaffPasswordReset(email) {
  const client = getSupabase();
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/admin`
  });
  if (error) throw error;
}

export async function updateStaffPassword(newPassword) {
  const client = getSupabase();
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function getStaffSession() {
  const client = getSupabase();
  const {
    data: { session },
    error
  } = await client.auth.getSession();
  if (error) throw error;
  return session;
}

export function onStaffAuthChange(callback) {
  const client = getSupabase();
  const {
    data: { subscription }
  } = client.auth.onAuthStateChange((event, session) => callback(session, event));
  return () => subscription.unsubscribe();
}

export async function fetchOwnProfile() {
  const client = getSupabase();
  const {
    data: { user }
  } = await client.auth.getUser();
  if (!user) throw new Error('Not signed in.');

  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', user.id)
    .single();
  if (error) throw error;
  return data;
}

export async function signOutStaff() {
  const client = getSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function fetchOrder(orderId) {
  const client = getSupabase();
  const { data, error } = await client
    .from('orders')
    .select('id, status, total_amount, pickup_code')
    .eq('id', orderId)
    .single();
  if (error) throw error;
  return data;
}

export async function fetchMyOrders() {
  const client = getSupabase();
  const session = await ensureSession();

  const { data, error } = await client
    .from('orders')
    .select(
      `id, status, total_amount, pickup_code, created_at,
       order_items ( item_name_snapshot, quantity, unit_price_snapshot )`
    )
    .eq('student_id', session.user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

// --- Admin dashboard ---

export async function fetchAdminCategories() {
  const client = getSupabase();
  const { data, error } = await client
    .from('categories')
    .select('id, name, slug, sort_order, active')
    .order('sort_order');
  if (error) throw error;
  return data;
}

export async function fetchAdminMenuItems() {
  const client = getSupabase();
  const { data, error } = await client
    .from('menu_items')
    .select(
      `id, category_id, name, description, ingredients, image_url, price,
       is_halal, is_spicy, is_vegetarian, active, serving_style, legacy_id, tags,
       categories ( name, slug )`
    )
    .order('name');
  if (error) throw error;
  return data;
}

export async function createCategory(name) {
  const client = getSupabase();
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const { data, error } = await client
    .from('categories')
    .insert({ name: name.trim(), slug })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function saveMenuItem(item) {
  const client = getSupabase();
  const { id, ...fields } = item;
  if (id) {
    const { data, error } = await client.from('menu_items').update(fields).eq('id', id).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await client.from('menu_items').insert(fields).select().single();
  if (error) throw error;
  return data;
}

export async function fetchTodayDailyMenu() {
  const client = getSupabase();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await client
    .from('daily_menu')
    .select('id, menu_item_id, service_date, meal_name, stock_capacity, remaining_stock, sold_out, menu_items ( name )')
    .eq('service_date', today);
  if (error) throw error;
  return data.sort((a, b) => (a.menu_items?.name || '').localeCompare(b.menu_items?.name || ''));
}

export async function updateDailyMenuRow(id, patch) {
  const client = getSupabase();
  const { data, error } = await client.from('daily_menu').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function fetchAdminOrdersToday() {
  const client = getSupabase();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const { data, error } = await client
    .from('orders')
    .select('id, customer_name, customer_phone, total_amount, status, created_at, order_items ( item_name_snapshot, quantity )')
    .gte('created_at', startOfDay.toISOString())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function fetchCounterOrders() {
  const client = getSupabase();
  const { data, error } = await client.rpc('counter_today_orders');
  if (error) throw error;
  return data;
}

export async function fetchStaffProfiles() {
  const client = getSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, phone, email, role, disabled, created_at')
    .in('role', ['admin', 'counter_staff', 'kitchen_staff'])
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function updateStaffProfile(id, patch) {
  const client = getSupabase();
  const { data, error } = await client.from('profiles').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function createStaffAccount(payload) {
  return callFunction('manage-staff', payload);
}

export async function resetStaffPassword(userId, password) {
  return callFunction('manage-staff', { action: 'reset_password', user_id: userId, password });
}

export async function fetchAdminAnalyticsRaw() {
  const client = getSupabase();

  const [ordersRes, itemsRes, paymentsRes, dailyMenuRes, redemptionsRes, studentsRes] = await Promise.all([
    client.from('orders').select('id, status, total_amount, student_id, created_at, served_at, pickup_code_expires_at'),
    client
      .from('order_items')
      .select('order_id, item_name_snapshot, quantity, line_total, menu_items ( serving_style, image_url, categories ( name ) )'),
    client.from('payments').select('order_id, status, updated_at'),
    client.from('daily_menu').select('menu_item_id, sold_out, remaining_stock, stock_capacity, service_date, menu_items ( name )'),
    client.from('redemptions').select('order_id, created_at, served_by, profiles ( full_name )'),
    client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student')
  ]);

  for (const res of [ordersRes, itemsRes, paymentsRes, dailyMenuRes, redemptionsRes, studentsRes]) {
    if (res.error) throw res.error;
  }

  return {
    orders: ordersRes.data,
    items: itemsRes.data,
    payments: paymentsRes.data,
    dailyMenu: dailyMenuRes.data,
    redemptions: redemptionsRes.data,
    totalStudents: studentsRes.count || 0
  };
}


export async function uploadMenuImage(file) {
  const client = getSupabase();
  const ext = file.name.split('.').pop();
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await client.storage.from('menu-images').upload(path, file, { upsert: false });
  if (error) throw error;
  const { data } = client.storage.from('menu-images').getPublicUrl(path);
  return data.publicUrl;
}

// --- Kitchen staff ---

export async function fetchKitchenDemand() {
  const client = getSupabase();
  const { data, error } = await client.rpc('kitchen_today_demand');
  if (error) throw error;
  return data;
}

export async function fetchKitchenQueue() {
  const client = getSupabase();
  const { data, error } = await client.rpc('kitchen_packing_queue');
  if (error) throw error;
  return data;
}

export async function markOrderReady(orderId) {
  const client = getSupabase();
  const { data, error } = await client.rpc('kitchen_mark_ready', { p_order_id: orderId });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Could not mark order packed.');
  return data;
}
