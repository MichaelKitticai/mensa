import { useEffect, useMemo, useState } from 'react';
import {
  DollarSign, ShoppingBag, TrendingUp, Users, Clock, AlertTriangle,
  PackageX, UserPlus, Repeat, Award, PackageSearch, ArrowUp, ArrowDown
} from 'lucide-react';
import { fetchAdminAnalytics } from '../supabase.js';
import { TrendChart, VerticalBars, HorizontalBars } from './charts.jsx';

const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
});

const KES = n => `KES ${Number(n).toFixed(0)}`;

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

function sumSlice(buckets) {
  const revenue = buckets.reduce((s, b) => s + b.revenue, 0);
  const orders = buckets.reduce((s, b) => s + b.orders, 0);
  return { revenue, orders, avgOrderValue: orders ? revenue / orders : 0 };
}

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

function StatCard({ icon: Icon, label, value, sub, changePct }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 18, flex: '1 1 180px', minWidth: 180 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--border-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={16} color="var(--text-secondary)" />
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

function Section({ title, children, style }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20, ...style }}>
      <div style={{ fontWeight: 700, marginBottom: 16 }}>{title}</div>
      {children}
    </div>
  );
}

function Grid2({ children }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>{children}</div>;
}

function OverviewTab({ stats }) {
  const [range, setRange] = useState('7d');
  const buckets = stats.dailyBuckets;
  const rangeDef = RANGES.find(r => r.key === range);

  const { current, previous, chartData } = useMemo(() => {
    if (rangeDef.days === null) {
      return { current: sumSlice(buckets), previous: null, chartData: buckets };
    }
    const currentSlice = buckets.slice(-rangeDef.days);
    const previousSlice = buckets.slice(-rangeDef.days * 2, -rangeDef.days);
    return { current: sumSlice(currentSlice), previous: sumSlice(previousSlice), chartData: currentSlice };
  }, [range, buckets]);

  const revenueChangePct = previous ? pctChange(current.revenue, previous.revenue) : null;
  const ordersChangePct = previous ? pctChange(current.orders, previous.orders) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <div className="range-group">
          {RANGES.map(r => (
            <button key={r.key} className={range === r.key ? 'range-btn active' : 'range-btn'} onClick={() => setRange(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <StatCard icon={DollarSign} label="Revenue" value={KES(current.revenue)} changePct={revenueChangePct} />
        <StatCard icon={ShoppingBag} label="Orders" value={current.orders} changePct={ordersChangePct} />
        <StatCard icon={TrendingUp} label="Avg order value" value={KES(current.avgOrderValue)} />
        <StatCard icon={Users} label="Registered students" value={stats.totalStudents} />
      </div>

      <Section title="Revenue & orders">
        <TrendChart data={chartData} primaryKey="revenue" secondaryKey="orders" secondaryColor="var(--text-tertiary)" />
        <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          <span><span style={{ display: 'inline-block', width: 10, height: 3, background: 'var(--primary)', marginRight: 6 }} />Revenue</span>
          <span><span style={{ display: 'inline-block', width: 10, height: 3, background: 'var(--text-tertiary)', marginRight: 6 }} />Orders</span>
        </div>
      </Section>
    </div>
  );
}

function MenuTab({ stats }) {
  const peakHoursData = stats.peakHours.map(h => ({ label: HOUR_LABELS[h.hour], orders: h.orders }));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Grid2>
        <Section title="Most ordered items">
          <HorizontalBars data={stats.topItems} labelKey="name" valueKey="qty" formatValue={v => `${v} sold`} />
        </Section>
        <Section title="Lowest performing items">
          <HorizontalBars data={stats.worstItems} labelKey="name" valueKey="qty" formatValue={v => `${v} sold`} />
        </Section>
      </Grid2>
      <Grid2>
        <Section title="Revenue by item">
          <HorizontalBars data={stats.revenueByItem} labelKey="name" valueKey="revenue" formatValue={KES} />
        </Section>
        <Section title="Revenue by category">
          <HorizontalBars data={stats.revenueByCategory} labelKey="name" valueKey="revenue" formatValue={KES} />
        </Section>
      </Grid2>
      <Grid2>
        <Section title="Prepared vs. buffet component sales">
          <HorizontalBars data={stats.servingStyleSplit} labelKey="name" valueKey="qty" formatValue={v => `${v} sold`} />
        </Section>
        <Section title="Item sold-out frequency">
          <HorizontalBars data={stats.soldOutFrequency} labelKey="name" valueKey="count" formatValue={v => `${v}×`} />
        </Section>
      </Grid2>
      <Section title="Peak ordering hours">
        <VerticalBars data={peakHoursData} labelKey="label" valueKey="orders" showEveryNthLabel={3} />
      </Section>
    </div>
  );
}

function OpsTab({ stats }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <StatCard icon={Clock} label="Avg pickup time" value={stats.avgPickupMinutes != null ? `${stats.avgPickupMinutes.toFixed(0)} min` : '—'} sub="Paid → served" />
        <StatCard icon={AlertTriangle} label="Payment failure rate" value={`${stats.paymentFailureRate.toFixed(0)}%`} />
        <StatCard icon={PackageX} label="Abandoned orders" value={`${stats.abandonedRate.toFixed(0)}%`} sub="Never paid" />
        <StatCard icon={PackageSearch} label="Unclaimed after payment" value={stats.unclaimedOrders} sub="Code expired, never picked up" />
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
        <Section title="Closest to selling out today">
          {stats.lowStockToday.length === 0 ? (
            <div className="empty-state">No stock data for today.</div>
          ) : (
            <HorizontalBars data={stats.lowStockToday.map(i => ({ name: i.name, remaining: i.remaining }))} labelKey="name" valueKey="remaining" formatValue={v => `${v} left`} />
          )}
        </Section>
      </Grid2>
    </div>
  );
}

function PeopleTab({ stats }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <StatCard icon={UserPlus} label="New students this week" value={stats.newThisWeek} />
        <StatCard icon={Repeat} label="Returning students this week" value={stats.returningThisWeek} />
        <StatCard icon={Award} label="Avg orders per student" value={stats.avgOrdersPerStudent.toFixed(1)} />
      </div>
      <Section title="Redemptions by staff">
        {stats.redemptionsByStaff.length === 0 ? (
          <div className="empty-state">No redemptions logged yet.</div>
        ) : (
          <HorizontalBars data={stats.redemptionsByStaff} labelKey="name" valueKey="count" />
        )}
      </Section>
    </div>
  );
}

export default function AnalyticsView() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');

  useEffect(() => {
    fetchAdminAnalytics()
      .then(setStats)
      .catch(() => setStats(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="empty-state">Loading analytics…</div>;
  if (!stats) return <div className="empty-state">Could not load analytics.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="panel-header" style={{ marginBottom: 0 }}><h2>Analytics</h2></div>
      <div className="tabs">
        {SUB_TABS.map(t => (
          <button key={t.key} className={tab === t.key ? 'tab active' : 'tab'} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'overview' && <OverviewTab stats={stats} />}
      {tab === 'menu' && <MenuTab stats={stats} />}
      {tab === 'ops' && <OpsTab stats={stats} />}
      {tab === 'people' && <PeopleTab stats={stats} />}
    </div>
  );
}
