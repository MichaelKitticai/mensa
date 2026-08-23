import { useEffect, useMemo, useState } from 'react';
import {
  DollarSign, ShoppingBag, Clock, AlertTriangle,
  PackageX, UserPlus, Repeat, Award, PackageSearch, ArrowUp, ArrowDown,
  CheckCircle2, Download, Tag
} from 'lucide-react';
import { fetchAdminAnalyticsRaw, fetchAdminOrdersToday, fetchStaffProfiles } from '../supabase.js';
import { computeAnalytics } from './analyticsCompute.js';
import { VerticalBars, RankedList } from './charts.jsx';
import SegmentedTabs from './SegmentedTabs.jsx';

const KSH = n => `KSh ${Math.round(Number(n)).toLocaleString('en-KE')}`;

const STATUS_PILL = {
  pending_payment: 'pending',
  paid: 'pending',
  ready: 'pending',
  served: 'served',
  cancelled: 'inactive',
  expired: 'inactive'
};

const STATUS_LABEL = {
  pending_payment: 'Awaiting payment',
  paid: 'Paid',
  ready: 'Ready for pickup',
  served: 'Served',
  cancelled: 'Cancelled',
  expired: 'Expired'
};

const ROLE_SHORT = { admin: 'admin', counter_staff: 'counter', kitchen_staff: 'kitchen' };

function weekdayLabel(dateStr, isToday) {
  if (isToday) return 'Today';
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
}

function shortDateLabel(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' });
}

function orderRef(id) {
  return `MENSA-${id.slice(0, 4).toUpperCase()}`;
}

function downloadCsv(filename, rows) {
  const csv = rows
    .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportOrdersCsv(orders) {
  const header = ['Order ref', 'Customer', 'Phone', 'Items', 'Total', 'Status', 'Time'];
  const rows = orders.map(o => [
    orderRef(o.id),
    o.customer_name,
    o.customer_phone,
    (o.order_items || []).map(it => `${it.item_name_snapshot} x${it.quantity}`).join('; '),
    Number(o.total_amount).toFixed(0),
    STATUS_LABEL[o.status] || o.status,
    new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  ]);
  downloadCsv(`mensa-orders-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
}

function exportAnalyticsCsv(stats, rangeLabel) {
  const rows = [
    ['Mensa Analytics export', rangeLabel, new Date().toLocaleString()],
    [],
    ['Daily trend'],
    ['Date', 'Revenue (KES)', 'Orders', 'Served'],
    ...stats.dailyBuckets.map(b => [b.date, b.revenue.toFixed(0), b.orders, b.served]),
    [],
    ['Most ordered items'],
    ['Item', 'Qty sold'],
    ...stats.topItems.map(i => [i.name, i.qty]),
    [],
    ['Lowest performing items'],
    ['Item', 'Qty sold'],
    ...stats.worstItems.map(i => [i.name, i.qty]),
    [],
    ['Revenue by item'],
    ['Item', 'Revenue (KES)'],
    ...stats.revenueByItem.map(i => [i.name, i.revenue.toFixed(0)]),
    [],
    ['Revenue by category'],
    ['Category', 'Revenue (KES)'],
    ...stats.revenueByCategory.map(i => [i.name, i.revenue.toFixed(0)]),
    [],
    ['Prepared vs. buffet component sales'],
    ['Style', 'Qty sold'],
    ...stats.servingStyleSplit.map(i => [i.name, i.qty]),
    [],
    ['Item sold-out frequency'],
    ['Item', 'Times sold out'],
    ...stats.soldOutFrequency.map(i => [i.name, i.count]),
    [],
    ['Closest to selling out today'],
    ['Item', 'Servings left', 'Capacity'],
    ...stats.lowStockToday.map(i => [i.name, i.soldOut ? 'Sold out' : i.remaining, i.capacity]),
    [],
    ['Peak ordering hours'],
    ['Hour', 'Orders'],
    ...stats.peakHours.map(h => [h.hour, h.orders]),
    [],
    ['Operations summary'],
    ['Metric', 'Value'],
    ['Avg pickup time (min)', stats.avgPickupMinutes != null ? stats.avgPickupMinutes.toFixed(1) : '—'],
    ['Payment failure rate (%)', stats.paymentFailureRate.toFixed(1)],
    ['Abandoned orders (%)', stats.abandonedRate.toFixed(1)],
    ['Unclaimed after payment', stats.unclaimedOrders],
    [],
    ['Students & staff summary'],
    ['Metric', 'Value'],
    ['Total students', stats.totalStudents],
    ['New this week', stats.newThisWeek],
    ['Returning this week', stats.returningThisWeek],
    ['Avg orders per student', stats.avgOrdersPerStudent.toFixed(1)],
    [],
    ['Redemptions by staff'],
    ['Staff', 'Redemptions'],
    ...stats.redemptionsByStaff.map(s => [s.name, s.count])
  ];
  downloadCsv(`mensa-analytics-${new Date().toISOString().slice(0, 10)}.csv`, rows);
}

const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
});

const KES = n => `KES ${Math.round(Number(n)).toLocaleString('en-KE')}`;

const RANGES = [
  { key: 'today', label: 'Today', days: 1 },
  { key: '7d', label: '7 Days', days: 7 },
  { key: '30d', label: '30 Days', days: 30 },
  { key: 'all', label: 'All Time', days: null }
];

const SUB_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'menu', label: 'Menu Performance' },
  { key: 'ops', label: 'Operations' },
  { key: 'people', label: 'Students & Staff' }
];

function pctChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

function ChangeBadge({ pct }) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;
  const up = pct >= 0;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: '0.75rem', fontWeight: 700,
      color: up ? 'var(--success)' : 'var(--danger)', background: up ? 'var(--success-light)' : 'var(--danger-light)',
      borderRadius: 999, padding: '2px 6px'
    }}>
      {up ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

const STAT_CARD_PALETTE = {
  neutral: { bg: 'var(--border-light)', fg: 'var(--text-secondary)' },
  primary: { bg: 'var(--primary-light)', fg: 'var(--primary)' },
  success: { bg: 'var(--success-light)', fg: 'var(--success)' },
  warning: { bg: 'var(--warning-light)', fg: '#B26A00' },
  danger: { bg: 'var(--danger-light)', fg: 'var(--danger)' },
  info: { bg: 'var(--info-light)', fg: 'var(--info)' },
  purple: { bg: 'var(--purple-light)', fg: 'var(--purple)' }
};

function StatCard({ icon: Icon, label, value, sub, changePct, color = 'neutral' }) {
  const { bg, fg } = STAT_CARD_PALETTE[color] || STAT_CARD_PALETTE.neutral;
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 18, flex: '1 1 180px', minWidth: 180 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={16} color={fg} />
        </div>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{label}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: '1.5rem', fontWeight: 700 }}>{value}</span>
        <ChangeBadge pct={changePct} />
      </div>
      {sub && <div style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function TrendTag({ up }) {
  if (up === undefined) return null;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: '0.7rem', fontWeight: 700,
      color: up ? 'var(--success)' : 'var(--danger)', background: up ? 'var(--success-light)' : 'var(--danger-light)',
      borderRadius: 999, padding: '2px 6px'
    }}>
      <Icon size={10} />{up ? 'Top' : 'Low'}
    </span>
  );
}

function FoodStatCard({ image, label, name, value, up }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'stretch',
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)',
      overflow: 'hidden', flex: '1 1 220px', minWidth: 220
    }}>
      <div style={{ width: 84, flexShrink: 0, position: 'relative', background: 'var(--border-light)' }}>
        {image ? (
          <img src={image} alt={name} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Tag size={22} color="var(--text-tertiary)" />
          </div>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0, padding: 14, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4 }}>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{label}</div>
        <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>{value}</span>
          <TrendTag up={up} />
        </div>
      </div>
    </div>
  );
}

function Section({ title, headerRight, children, style }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{ fontWeight: 700 }}>{title}</div>
        {headerRight}
      </div>
      {children}
    </div>
  );
}

function Grid2({ children }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>{children}</div>;
}

function OverviewTab({ stats, orders, staff, range, onNavigate }) {
  const buckets = stats.dailyBuckets;

  const today = buckets[buckets.length - 1];
  const yesterday = buckets[buckets.length - 2];

  const completedToday = orders.filter(o => ['paid', 'ready', 'served'].includes(o.status));
  const todayRevenue = completedToday.reduce((s, o) => s + Number(o.total_amount), 0);
  const todayOrderCount = completedToday.length;
  const servedTodayCount = orders.filter(o => o.status === 'served').length;
  const redemptionRate = todayOrderCount ? (servedTodayCount / todayOrderCount) * 100 : 0;

  const revenueChangePct = yesterday?.revenue ? pctChange(todayRevenue, yesterday.revenue) : null;
  const ordersChangePct = yesterday?.orders ? pctChange(todayOrderCount, yesterday.orders) : null;
  const yesterdayRedemption = yesterday?.orders ? (yesterday.served / yesterday.orders) * 100 : null;
  const redemptionChangePct = yesterdayRedemption !== null ? pctChange(redemptionRate, yesterdayRedemption) : null;

  const useWeekday = range === '7d' || range === 'today';
  const chartBars = buckets.map(b => ({
    label: useWeekday ? weekdayLabel(b.date, b.date === today.date) : shortDateLabel(b.date),
    revenue: b.revenue
  }));
  const labelStep = range === '30d' ? 5 : range === 'all' ? 10 : 1;

  const recentOrders = orders.slice(0, 8);
  const staffPreview = staff.slice(0, 4);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <StatCard icon={DollarSign} label="Today's revenue" value={KSH(todayRevenue)} changePct={revenueChangePct}
          sub={yesterday ? `vs. ${KSH(yesterday.revenue)} yesterday` : null} color="success" />
        <StatCard icon={ShoppingBag} label="Orders" value={todayOrderCount} changePct={ordersChangePct} sub="paid & ready & served" color="info" />
        <StatCard icon={CheckCircle2} label="Redemption rate" value={`${redemptionRate.toFixed(0)}%`} changePct={redemptionChangePct}
          sub={`${servedTodayCount} of ${todayOrderCount} served`} color="success" />
        <StatCard icon={Clock} label="Avg. pickup time"
          value={<>{stats.avgPickupMinutes != null ? stats.avgPickupMinutes.toFixed(1) : '—'}<span style={{ fontSize: '1rem', fontWeight: 400, color: 'var(--text-secondary)', marginLeft: 5 }}>min</span></>}
          sub="from paid to served" color="warning" />
      </div>

      <Section title="Revenue trend">
        <VerticalBars data={chartBars} labelKey="label" valueKey="revenue" showEveryNthLabel={labelStep} height={140} formatValue={KSH} />
      </Section>

      <div>
        <div className="panel-header">
          <h2 style={{ fontSize: '1rem' }}>Recent orders</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>today · {orders.length} orders</span>
            <button className="small-btn secondary" onClick={() => exportOrdersCsv(orders)}>
              <Download size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Export
            </button>
          </div>
        </div>
        {recentOrders.length === 0 ? (
          <div className="empty-state">No orders yet today.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Order ref</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Time</th></tr>
              </thead>
              <tbody>
                {recentOrders.map(o => (
                  <tr key={o.id}>
                    <td style={{ fontWeight: 600 }}>{orderRef(o.id)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{o.customer_name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{o.customer_phone}</div>
                    </td>
                    <td>{(o.order_items || []).map(it => `${it.item_name_snapshot} ×${it.quantity}`).join(', ')}</td>
                    <td>{KSH(o.total_amount)}</td>
                    <td><span className={`pill pill-${STATUS_PILL[o.status] || 'inactive'}`}>{STATUS_LABEL[o.status] || o.status}</span></td>
                    <td style={{ color: 'var(--text-secondary)' }}>{new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {orders.length > recentOrders.length && (
          <div style={{ textAlign: 'center', padding: 14 }}>
            <button className="small-btn secondary" onClick={() => onNavigate?.('orders')}>View all orders</button>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        <Section title="Staff accounts" style={{ flex: '1 1 260px' }}>
          {staffPreview.length === 0 ? (
            <div className="empty-state">No staff accounts yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {staffPreview.map(p => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{
                    width: 28, height: 28, borderRadius: '50%', background: 'var(--border-light)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)'
                  }}>
                    {(p.full_name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                  </span>
                  <span style={{ flex: 1, fontSize: '0.88rem' }}>{p.full_name}</span>
                  <span className={`pill pill-${p.role}`}>{ROLE_SHORT[p.role] || p.role}</span>
                </div>
              ))}
            </div>
          )}
          <button className="small-btn secondary" style={{ width: '100%', marginTop: 14 }} onClick={() => onNavigate?.('staff')}>
            Manage staff
          </button>
        </Section>

        <Section title="Today's stock alerts" style={{ flex: '1 1 260px' }}>
          {stats.lowStockToday.length === 0 ? (
            <div className="empty-state">No stock data for today.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {stats.lowStockToday.map((item, i) => {
                const color = item.soldOut || item.remaining <= 10 ? 'var(--danger)' : item.remaining <= 25 ? '#B26A00' : 'var(--text-primary)';
                return (
                  <div key={i} style={{
                    display: 'flex', justifyContent: 'space-between', padding: '8px 0',
                    borderBottom: i < stats.lowStockToday.length - 1 ? '1px solid var(--border-light)' : 'none', fontSize: '0.88rem'
                  }}>
                    <span>{item.name}</span>
                    <span style={{ color, fontWeight: 600 }}>{item.soldOut ? 'Sold out' : `${item.remaining} left`}</span>
                  </div>
                );
              })}
            </div>
          )}
          <button className="small-btn secondary" style={{ width: '100%', marginTop: 14 }} onClick={() => onNavigate?.('stock')}>
            View stock
          </button>
        </Section>
      </div>
    </div>
  );
}

function RankedHeader({ label }) {
  return <span className="ranked-header">{label}</span>;
}

function MenuTab({ stats }) {
  const peakHoursData = stats.peakHours.map(h => ({ label: HOUR_LABELS[h.hour], orders: h.orders }));
  const topItem = stats.topItems[0];
  const worstItem = stats.worstItems[0];
  const topRevenueItem = stats.revenueByItem[0];
  const topCategory = stats.revenueByCategory[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <FoodStatCard image={topItem?.image_url} label="Most ordered item" name={topItem?.name || '—'}
          value={topItem ? `${topItem.qty.toLocaleString('en-KE')} sold` : '—'} up={topItem ? true : undefined} />
        <FoodStatCard image={worstItem?.image_url} label="Lowest performing item" name={worstItem?.name || '—'}
          value={worstItem ? `${worstItem.qty.toLocaleString('en-KE')} sold` : '—'} up={worstItem ? false : undefined} />
        <FoodStatCard image={topRevenueItem?.image_url} label="Top revenue item" name={topRevenueItem?.name || '—'}
          value={topRevenueItem ? KES(topRevenueItem.revenue) : '—'} up={topRevenueItem ? true : undefined} />
        <FoodStatCard image={null} label="Top revenue category" name={topCategory?.name || '—'}
          value={topCategory ? KES(topCategory.revenue) : '—'} />
      </div>
      <Grid2>
        <Section title="Most ordered items" headerRight={<RankedHeader label="Sold" />}>
          <RankedList data={stats.topItems} labelKey="name" valueKey="qty" valueHeader="Sold" title="Most ordered items" />
        </Section>
        <Section title="Lowest performing items" headerRight={<RankedHeader label="Sold" />}>
          <RankedList data={stats.worstItems} labelKey="name" valueKey="qty" valueHeader="Sold" title="Lowest performing items" />
        </Section>
      </Grid2>
      <Grid2>
        <Section title="Revenue by item" headerRight={<RankedHeader label="Revenue" />}>
          <RankedList data={stats.revenueByItem} labelKey="name" valueKey="revenue" valueHeader="Revenue" formatValue={KES} title="Revenue by item" />
        </Section>
        <Section title="Revenue by category" headerRight={<RankedHeader label="Revenue" />}>
          <RankedList data={stats.revenueByCategory} labelKey="name" valueKey="revenue" valueHeader="Revenue" formatValue={KES} title="Revenue by category" />
        </Section>
      </Grid2>
      <Grid2>
        <Section title="Prepared vs. buffet component sales" headerRight={<RankedHeader label="Sold" />}>
          <RankedList data={stats.servingStyleSplit} labelKey="name" valueKey="qty" valueHeader="Sold" title="Prepared vs. buffet component sales" />
        </Section>
        <Section title="Item sold-out frequency" headerRight={<RankedHeader label="Times" />}>
          <RankedList data={stats.soldOutFrequency} labelKey="name" valueKey="count" valueHeader="Times" formatValue={v => `${v}×`} title="Item sold-out frequency" />
        </Section>
      </Grid2>
      <Section title="Peak ordering hours">
        <VerticalBars data={peakHoursData} labelKey="label" valueKey="orders" showEveryNthLabel={3} formatValue={v => `${v} order${v === 1 ? '' : 's'}`} />
      </Section>
    </div>
  );
}

function OpsTab({ stats }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <StatCard icon={Clock} label="Avg pickup time" value={stats.avgPickupMinutes != null ? `${stats.avgPickupMinutes.toFixed(0)} min` : '—'} sub="Paid → served" color="warning" />
        <StatCard icon={AlertTriangle} label="Payment failure rate" value={`${stats.paymentFailureRate.toFixed(0)}%`} color="danger" />
        <StatCard icon={PackageX} label="Abandoned orders" value={`${stats.abandonedRate.toFixed(0)}%`} sub="Never paid" color="primary" />
        <StatCard icon={PackageSearch} label="Unclaimed after payment" value={stats.unclaimedOrders} sub="Code expired, never picked up" color="info" />
      </div>
      <Grid2>
        <Section title="Right now">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <span className="pill pill-pending">Awaiting payment: {stats.liveQueue.pendingPayment}</span>
            <span className="pill pill-pending">Paid: {stats.liveQueue.paid}</span>
            <span className="pill pill-pending">Ready for pickup: {stats.liveQueue.ready}</span>
            <span className="pill pill-served">Served today: {stats.liveQueue.servedToday}</span>
          </div>
        </Section>
        <Section title="Closest to selling out today" headerRight={<RankedHeader label="Left" />}>
          <RankedList
            data={stats.lowStockToday.map(i => ({ name: i.name, remaining: i.soldOut ? 'Sold out' : i.remaining }))}
            labelKey="name" valueKey="remaining" valueHeader="Left" title="Closest to selling out today"
          />
        </Section>
      </Grid2>
    </div>
  );
}

function PeopleTab({ stats }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <StatCard icon={UserPlus} label="New students this week" value={stats.newThisWeek} color="success" />
        <StatCard icon={Repeat} label="Returning students this week" value={stats.returningThisWeek} color="info" />
        <StatCard icon={Award} label="Avg orders per student" value={stats.avgOrdersPerStudent.toFixed(1)} color="purple" />
      </div>
      <Section title="Redemptions by staff" headerRight={<RankedHeader label="Served" />}>
        <RankedList data={stats.redemptionsByStaff} labelKey="name" valueKey="count" valueHeader="Served" title="Redemptions by staff" />
      </Section>
    </div>
  );
}

export default function AnalyticsView({ onNavigate }) {
  const [raw, setRaw] = useState(null);
  const [orders, setOrders] = useState(null);
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');
  const [range, setRange] = useState('7d');

  useEffect(() => {
    Promise.all([fetchAdminAnalyticsRaw(), fetchAdminOrdersToday(), fetchStaffProfiles()])
      .then(([r, o, s]) => { setRaw(r); setOrders(o); setStaff(s); })
      .catch(() => setRaw(null))
      .finally(() => setLoading(false));
  }, []);

  const rangeDef = RANGES.find(r => r.key === range);
  const stats = useMemo(() => (raw ? computeAnalytics(raw, rangeDef.days) : null), [raw, range]);

  if (loading) return <div className="empty-state">Loading analytics…</div>;
  if (!stats) return <div className="empty-state">Could not load analytics.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <h2>Analytics</h2>
        <button className="small-btn secondary" onClick={() => exportAnalyticsCsv(stats, rangeDef.label)}>
          <Download size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Export
        </button>
      </div>
      <SegmentedTabs tabs={SUB_TABS} active={tab} onChange={setTab} />
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <SegmentedTabs tabs={RANGES} active={range} onChange={setRange} variant="range" />
      </div>
      {tab === 'overview' && <OverviewTab stats={stats} orders={orders} staff={staff} range={range} onNavigate={onNavigate} />}
      {tab === 'menu' && <MenuTab stats={stats} />}
      {tab === 'ops' && <OpsTab stats={stats} />}
      {tab === 'people' && <PeopleTab stats={stats} />}
    </div>
  );
}
