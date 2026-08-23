const DAILY_BUCKET_DAYS = 90;
const COMPLETED_ORDER_STATUSES = ['paid', 'ready', 'served'];

function dayKey(d) {
  return new Date(d).toISOString().slice(0, 10);
}

// Pure aggregation over raw rows already fetched from Supabase (see
// fetchAdminAnalyticsRaw). `days` is the selected range's day count, or null
// for all-time — every order-derived stat is filtered to orders created
// within that window before being aggregated, so switching the range on the
// page recomputes real numbers rather than swapping in different data.
export function computeAnalytics(raw, days) {
  const { orders, items, payments, dailyMenu, redemptions, totalStudents } = raw;

  const cutoff = days ? Date.now() - days * 86400000 : null;
  const inRange = createdAt => cutoff === null || new Date(createdAt).getTime() >= cutoff;

  const orderById = new Map(orders.map(o => [o.id, o]));

  const rangedOrders = orders.filter(o => inRange(o.created_at));
  const completed = rangedOrders.filter(o => COMPLETED_ORDER_STATUSES.includes(o.status));
  const completedIds = new Set(completed.map(o => o.id));
  const completedItems = items.filter(row => completedIds.has(row.order_id));

  const totalOrders = completed.length;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  // --- Daily buckets: always built from the full 90-day history, then
  // sliced to the selected range so the trend chart stays consistent with
  // everything else on the page. ---
  const allCompleted = orders.filter(o => COMPLETED_ORDER_STATUSES.includes(o.status));
  const bucketMap = new Map();
  for (let i = DAILY_BUCKET_DAYS - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    bucketMap.set(dayKey(d), { date: dayKey(d), revenue: 0, orders: 0, served: 0 });
  }
  for (const o of allCompleted) {
    const key = dayKey(o.created_at);
    if (bucketMap.has(key)) {
      const bucket = bucketMap.get(key);
      bucket.revenue += Number(o.total_amount);
      bucket.orders += 1;
      if (o.status === 'served') bucket.served += 1;
    }
  }
  let dailyBuckets = [...bucketMap.values()];
  if (days) dailyBuckets = dailyBuckets.slice(-days);

  // --- Peak ordering hours (within range) ---
  const hourCounts = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0 }));
  for (const o of completed) {
    hourCounts[new Date(o.created_at).getHours()].orders += 1;
  }

  // --- Item-level stats (within range) ---
  const itemQty = new Map();
  const itemRevenue = new Map();
  const categoryRevenue = new Map();
  const servingStyleQty = new Map();
  const itemImages = new Map();
  for (const row of completedItems) {
    itemQty.set(row.item_name_snapshot, (itemQty.get(row.item_name_snapshot) || 0) + row.quantity);
    itemRevenue.set(row.item_name_snapshot, (itemRevenue.get(row.item_name_snapshot) || 0) + Number(row.line_total));
    if (row.menu_items?.image_url) itemImages.set(row.item_name_snapshot, row.menu_items.image_url);
    const catName = row.menu_items?.categories?.name || 'Uncategorized';
    categoryRevenue.set(catName, (categoryRevenue.get(catName) || 0) + Number(row.line_total));
    const style = row.menu_items?.serving_style === 'component' ? 'Buffet component' : 'Prepared dish';
    servingStyleQty.set(style, (servingStyleQty.get(style) || 0) + row.quantity);
  }
  const topItems = [...itemQty.entries()].sort((a, b) => b[1] - a[1]).map(([name, qty]) => ({ name, qty, image_url: itemImages.get(name) || null }));
  const worstItems = [...itemQty.entries()].sort((a, b) => a[1] - b[1]).map(([name, qty]) => ({ name, qty, image_url: itemImages.get(name) || null }));
  const revenueByItem = [...itemRevenue.entries()].sort((a, b) => b[1] - a[1]).map(([name, revenue]) => ({ name, revenue, image_url: itemImages.get(name) || null }));
  const revenueByCategory = [...categoryRevenue.entries()].sort((a, b) => b[1] - a[1]).map(([name, revenue]) => ({ name, revenue }));
  const servingStyleSplit = [...servingStyleQty.entries()].map(([name, qty]) => ({ name, qty }));

  // --- Sold-out frequency / low stock: reflects current daily_menu state,
  // not order history, so it's intentionally not range-filtered. ---
  const soldOutCounts = new Map();
  for (const row of dailyMenu) {
    if (!row.sold_out) continue;
    const name = row.menu_items?.name || 'Unknown';
    soldOutCounts.set(name, (soldOutCounts.get(name) || 0) + 1);
  }
  const soldOutFrequency = [...soldOutCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

  const today = dayKey(new Date());
  const lowStockToday = dailyMenu
    .filter(row => row.service_date === today)
    .map(row => ({ name: row.menu_items?.name || 'Unknown', remaining: row.remaining_stock, capacity: row.stock_capacity, soldOut: row.sold_out }))
    .sort((a, b) => a.remaining - b.remaining);

  // --- Operations (within range) ---
  const rangedPayments = payments.filter(p => {
    const order = orderById.get(p.order_id);
    return order && inRange(order.created_at);
  });
  const paymentAttempts = rangedPayments.length;
  const failedPayments = rangedPayments.filter(p => p.status === 'failed').length;
  const paymentFailureRate = paymentAttempts ? (failedPayments / paymentAttempts) * 100 : 0;

  const abandonedOrders = rangedOrders.filter(o => o.status === 'expired').length;
  const abandonedRate = rangedOrders.length ? (abandonedOrders / rangedOrders.length) * 100 : 0;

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
  for (const o of rangedOrders) {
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

  // --- Live queue snapshot: current state, not date-bound ---
  const liveQueue = {
    pendingPayment: orders.filter(o => o.status === 'pending_payment').length,
    paid: orders.filter(o => o.status === 'paid').length,
    ready: orders.filter(o => o.status === 'ready').length,
    servedToday: orders.filter(o => o.status === 'served' && o.served_at && new Date(o.served_at) >= startOfDay).length
  };

  // --- Students: new/returning stay "this week" regardless of the outer
  // range (that's a fixed concept), avgOrdersPerStudent respects it. ---
  const firstOrderByStudent = new Map();
  for (const o of allCompleted) {
    if (!o.student_id) continue;
    const existing = firstOrderByStudent.get(o.student_id);
    if (!existing || new Date(o.created_at) < new Date(existing)) {
      firstOrderByStudent.set(o.student_id, o.created_at);
    }
  }
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const studentsThisWeek = new Set(allCompleted.filter(o => new Date(o.created_at) >= weekAgo).map(o => o.student_id).filter(Boolean));
  let newThisWeek = 0;
  for (const studentId of studentsThisWeek) {
    const firstOrder = firstOrderByStudent.get(studentId);
    if (firstOrder && new Date(firstOrder) >= weekAgo) newThisWeek += 1;
  }
  const returningThisWeek = studentsThisWeek.size - newThisWeek;

  const rangedFirstOrderStudents = new Set(completed.map(o => o.student_id).filter(Boolean));
  const avgOrdersPerStudent = rangedFirstOrderStudents.size ? totalOrders / rangedFirstOrderStudents.size : 0;

  // --- Staff redemptions (within range, keyed off the redemption's own
  // timestamp since that's when the activity actually happened) ---
  const rangedRedemptions = redemptions.filter(r => inRange(r.created_at));
  const redemptionCounts = new Map();
  for (const r of rangedRedemptions) {
    const name = r.profiles?.full_name || 'Unknown staff';
    redemptionCounts.set(name, (redemptionCounts.get(name) || 0) + 1);
  }
  const redemptionsByStaff = [...redemptionCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

  return {
    totalStudents: totalStudents || 0,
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
