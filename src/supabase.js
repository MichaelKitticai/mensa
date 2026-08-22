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

const COMPLETED_ORDER_STATUSES = ['paid', 'ready', 'served'];
const DAILY_BUCKET_DAYS = 90;

function dayKey(d) {
  return new Date(d).toISOString().slice(0, 10);
}

export async function fetchAdminAnalytics() {
  const client = getSupabase();

  const [ordersRes, itemsRes, paymentsRes, dailyMenuRes, redemptionsRes, studentsRes] = await Promise.all([
    client.from('orders').select('id, status, total_amount, student_id, created_at, served_at, pickup_code_expires_at'),
    client
      .from('order_items')
      .select('order_id, item_name_snapshot, quantity, line_total, menu_items ( serving_style, categories ( name ) )'),
    client.from('payments').select('order_id, status, updated_at'),
    client.from('daily_menu').select('menu_item_id, sold_out, remaining_stock, stock_capacity, service_date, menu_items ( name )'),
    client.from('redemptions').select('served_by, profiles ( full_name )'),
    client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student')
  ]);

  for (const res of [ordersRes, itemsRes, paymentsRes, dailyMenuRes, redemptionsRes, studentsRes]) {
    if (res.error) throw res.error;
  }

  const orders = ordersRes.data;
  const items = itemsRes.data;
  const payments = paymentsRes.data;
  const dailyMenu = dailyMenuRes.data;
  const redemptions = redemptionsRes.data;

  const orderById = new Map(orders.map(o => [o.id, o]));
  const completed = orders.filter(o => COMPLETED_ORDER_STATUSES.includes(o.status));
  const completedIds = new Set(completed.map(o => o.id));
  const completedItems = items.filter(row => completedIds.has(row.order_id));

  const totalOrders = completed.length;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  // --- Daily buckets, last 90 days (Overview tab derives its own headline
  // stats + comparison from a slice of this, based on the selected range) ---
  const bucketMap = new Map();
  for (let i = DAILY_BUCKET_DAYS - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    bucketMap.set(dayKey(d), { date: dayKey(d), revenue: 0, orders: 0, served: 0 });
  }
  for (const o of completed) {
    const key = dayKey(o.created_at);
    if (bucketMap.has(key)) {
      const bucket = bucketMap.get(key);
      bucket.revenue += Number(o.total_amount);
      bucket.orders += 1;
      if (o.status === 'served') bucket.served += 1;
    }
  }
  const dailyBuckets = [...bucketMap.values()];

  // --- Peak ordering hours ---
  const hourCounts = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0 }));
  for (const o of completed) {
    hourCounts[new Date(o.created_at).getHours()].orders += 1;
  }

  // --- Item-level stats ---
  const itemQty = new Map();
  const itemRevenue = new Map();
  const categoryRevenue = new Map();
  const servingStyleQty = new Map();
  for (const row of completedItems) {
    itemQty.set(row.item_name_snapshot, (itemQty.get(row.item_name_snapshot) || 0) + row.quantity);
    itemRevenue.set(row.item_name_snapshot, (itemRevenue.get(row.item_name_snapshot) || 0) + Number(row.line_total));
    const catName = row.menu_items?.categories?.name || 'Uncategorized';
    categoryRevenue.set(catName, (categoryRevenue.get(catName) || 0) + Number(row.line_total));
    const style = row.menu_items?.serving_style === 'component' ? 'Buffet component' : 'Prepared dish';
    servingStyleQty.set(style, (servingStyleQty.get(style) || 0) + row.quantity);
  }
  const topItems = [...itemQty.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, qty]) => ({ name, qty }));
  const worstItems = [...itemQty.entries()].sort((a, b) => a[1] - b[1]).slice(0, 5).map(([name, qty]) => ({ name, qty }));
  const revenueByItem = [...itemRevenue.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, revenue]) => ({ name, revenue }));
  const revenueByCategory = [...categoryRevenue.entries()].sort((a, b) => b[1] - a[1]).map(([name, revenue]) => ({ name, revenue }));
  const servingStyleSplit = [...servingStyleQty.entries()].map(([name, qty]) => ({ name, qty }));

  // --- Sold-out frequency per item ---
  const soldOutCounts = new Map();
  for (const row of dailyMenu) {
    if (!row.sold_out) continue;
    const name = row.menu_items?.name || 'Unknown';
    soldOutCounts.set(name, (soldOutCounts.get(name) || 0) + 1);
  }
  const soldOutFrequency = [...soldOutCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }));

  // --- Items closest to selling out today ---
  const today = dayKey(new Date());
  const lowStockToday = dailyMenu
    .filter(row => row.service_date === today)
    .map(row => ({ name: row.menu_items?.name || 'Unknown', remaining: row.remaining_stock, capacity: row.stock_capacity, soldOut: row.sold_out }))
    .sort((a, b) => a.remaining - b.remaining)
    .slice(0, 5);

  // --- Operations ---
  const paymentAttempts = payments.length;
  const failedPayments = payments.filter(p => p.status === 'failed').length;
  const paymentFailureRate = paymentAttempts ? (failedPayments / paymentAttempts) * 100 : 0;

  const abandonedOrders = orders.filter(o => o.status === 'expired').length;
  const abandonedRate = orders.length ? (abandonedOrders / orders.length) * 100 : 0;

  const now = new Date();
  const unclaimedOrders = orders.filter(
    o => ['paid', 'ready'].includes(o.status) && o.pickup_code_expires_at && new Date(o.pickup_code_expires_at) < now
  ).length;

  const paidAtByOrder = new Map();
  for (const p of payments) {
    if (p.status === 'paid') paidAtByOrder.set(p.order_id, p.updated_at);
  }
  let pickupMinutesTotal = 0;
  let pickupCount = 0;
  for (const o of orders) {
    if (o.status !== 'served' || !o.served_at) continue;
    const paidAt = paidAtByOrder.get(o.id);
    if (!paidAt) continue;
    const minutes = (new Date(o.served_at) - new Date(paidAt)) / 60000;
    if (minutes >= 0) {
      pickupMinutesTotal += minutes;
      pickupCount += 1;
    }
  }
  const avgPickupMinutes = pickupCount ? pickupMinutesTotal / pickupCount : null;

  // --- Live queue snapshot (current, not date-bound) ---
  const liveQueue = {
    pendingPayment: orders.filter(o => o.status === 'pending_payment').length,
    paid: orders.filter(o => o.status === 'paid').length,
    ready: orders.filter(o => o.status === 'ready').length,
    servedToday: orders.filter(o => o.status === 'served' && o.served_at && new Date(o.served_at) >= startOfDay).length
  };

  // --- Students ---
  const firstOrderByStudent = new Map();
  for (const o of completed) {
    if (!o.student_id) continue;
    const existing = firstOrderByStudent.get(o.student_id);
    if (!existing || new Date(o.created_at) < new Date(existing)) {
      firstOrderByStudent.set(o.student_id, o.created_at);
    }
  }
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const studentsThisWeek = new Set(completed.filter(o => new Date(o.created_at) >= weekAgo).map(o => o.student_id).filter(Boolean));
  let newThisWeek = 0;
  for (const studentId of studentsThisWeek) {
    const firstOrder = firstOrderByStudent.get(studentId);
    if (firstOrder && new Date(firstOrder) >= weekAgo) newThisWeek += 1;
  }
  const returningThisWeek = studentsThisWeek.size - newThisWeek;
  const distinctOrderingStudents = firstOrderByStudent.size;
  const avgOrdersPerStudent = distinctOrderingStudents ? totalOrders / distinctOrderingStudents : 0;

  // --- Staff redemptions ---
  const redemptionCounts = new Map();
  for (const r of redemptions) {
    const name = r.profiles?.full_name || 'Unknown staff';
    redemptionCounts.set(name, (redemptionCounts.get(name) || 0) + 1);
  }
  const redemptionsByStaff = [...redemptionCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

  return {
    totalStudents: studentsRes.count || 0,
    dailyBuckets,
    peakHours: hourCounts,
    topItems,
    worstItems,
    revenueByItem,
    revenueByCategory,
    servingStyleSplit,
    soldOutFrequency,
    lowStockToday,
    paymentFailureRate,
    abandonedRate,
    unclaimedOrders,
    avgPickupMinutes,
    liveQueue,
    newThisWeek,
    returningThisWeek,
    avgOrdersPerStudent,
    redemptionsByStaff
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
