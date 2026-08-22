import { Fragment, useEffect, useState } from 'react';
import { callFunction, fetchCounterOrders } from '../supabase.js';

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

const REDEEMABLE_STATUSES = ['paid', 'ready'];

function StatusPill({ status }) {
  return <span className={`pill pill-${STATUS_PILL[status] || 'inactive'}`}>{STATUS_LABEL[status] || status}</span>;
}

function itemsSummary(items) {
  return (items || []).map(it => `${it.name} ×${it.qty}`).join(', ') || '—';
}

function RedeemInline({ order, onServed }) {
  const [code, setCode] = useState('');
  const [state, setState] = useState('idle'); // idle | looking_up | found | mismatch | confirming | done
  const [found, setFound] = useState(null);
  const [error, setError] = useState(null);

  const lookUp = async () => {
    if (!/^\d{5}$/.test(code)) {
      setError('Enter the 5-digit pickup code.');
      return;
    }
    setState('looking_up');
    setError(null);
    try {
      const res = await callFunction('verify-pickup', { code, serve: false });
      if (res.order.id !== order.id) {
        setState('mismatch');
        return;
      }
      setFound(res.order);
      setState('found');
    } catch (err) {
      setError(err.message || 'Lookup failed.');
      setState('idle');
    }
  };

  const confirmServed = async () => {
    setState('confirming');
    setError(null);
    try {
      const res = await callFunction('verify-pickup', { code, serve: true });
      setFound(res.order);
      setState('done');
      onServed();
    } catch (err) {
      setError(err.message || 'Could not confirm.');
      setState('found');
    }
  };

  const resetCode = () => {
    setCode('');
    setFound(null);
    setError(null);
    setState('idle');
  };

  if (state === 'done') {
    return <div className="success-banner">✓ Marked served.</div>;
  }

  return (
    <div className="redeem-inline">
      {state === 'mismatch' && (
        <div className="error-banner">
          That code belongs to a different order, not {order.customer_name}. Double-check the code with the student.
        </div>
      )}

      {(state === 'idle' || state === 'looking_up' || state === 'mismatch') && (
        <div className="redeem-inline-row">
          <input
            className="code-input code-input-sm"
            inputMode="numeric"
            maxLength={5}
            value={code}
            onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 5)); setState('idle'); setError(null); }}
            onKeyDown={e => e.key === 'Enter' && lookUp()}
            placeholder="00000"
            autoFocus
          />
          <button className="primary-btn" onClick={lookUp} disabled={state === 'looking_up'}>
            {state === 'looking_up' ? 'Looking up…' : 'Look up code'}
          </button>
        </div>
      )}

      {(state === 'found' || state === 'confirming') && found && (
        <div className="order-card-hint">
          Code confirmed for <b>{found.customer_name}</b>. Confirm this matches the student in front of you.
          <div className="order-card-actions" style={{ marginTop: 10 }}>
            <button className="ghost-btn" onClick={resetCode} disabled={state === 'confirming'}>Cancel</button>
            <button className="primary-btn" onClick={confirmServed} disabled={state === 'confirming'}>
              {state === 'confirming' ? 'Confirming…' : 'Confirm Served'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="error-banner">{error}</div>}
    </div>
  );
}

export default function CounterStaffDashboard() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  const load = async () => {
    try {
      setOrders(await fetchCounterOrders());
      setError(null);
    } catch (err) {
      setError(err.message || "Could not load today's orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggle = id => setExpandedId(current => (current === id ? null : id));

  const filtered = orders.filter(o =>
    !search.trim() || (o.customer_name || '').toLowerCase().includes(search.trim().toLowerCase())
  );

  if (loading) return <div className="empty-state">Loading today's orders…</div>;
  if (error) return <div className="error-banner">{error}</div>;

  return (
    <div className="counter-dashboard">
      <div className="panel-header">
        <h2>Today's orders</h2>
        <button className="small-btn secondary" onClick={load}>Refresh</button>
      </div>
      <input
        className="search-input"
        placeholder="Search by student name…"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      {orders.length === 0 && <div className="empty-state">No orders yet today.</div>}
      {orders.length > 0 && filtered.length === 0 && <div className="empty-state">No students match "{search}".</div>}
      {filtered.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Student</th><th>Items</th><th>Status</th></tr>
            </thead>
            <tbody>
              {filtered.map(o => (
                <Fragment key={o.id}>
                  <tr className="order-row" onClick={() => toggle(o.id)}>
                    <td>{o.customer_name}</td>
                    <td>{itemsSummary(o.items)}</td>
                    <td><StatusPill status={o.status} /></td>
                  </tr>
                  {expandedId === o.id && (
                    <tr className="order-expand-row">
                      <td colSpan={3}>
                        <div className="order-expand-panel">
                          <ul className="order-card-items">
                            {(o.items || []).map((it, i) => <li key={i}>{it.name} × {it.qty}</li>)}
                          </ul>
                          {REDEEMABLE_STATUSES.includes(o.status) ? (
                            <RedeemInline order={o} onServed={load} />
                          ) : (
                            <div className="order-card-hint">
                              {o.status === 'served' ? 'Already served.' : `Not redeemable — ${STATUS_LABEL[o.status] || o.status}.`}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
