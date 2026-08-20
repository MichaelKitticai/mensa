import { useState } from 'react';
import { callFunction } from '../supabase.js';

const MOCK_ORDERS = [
  { id: 'mock-1', customer_name: 'Amina W.', items: 'Chicken Biryani ×1', status: 'pending' },
  { id: 'mock-2', customer_name: 'John K.', items: 'Beef Pilau ×1, Mango Juice ×1', status: 'served' },
  { id: 'mock-3', customer_name: 'Grace M.', items: 'Githeri Special ×2', status: 'pending' }
];

function StatusPill({ status }) {
  return <span className={`pill pill-${status}`}>{status === 'served' ? 'Served' : 'Pending'}</span>;
}

function RedeemPanel() {
  const [code, setCode] = useState('');
  const [state, setState] = useState('idle'); // idle | looking_up | found | confirming | done
  const [order, setOrder] = useState(null);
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
      setOrder(res.order);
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
      setOrder(res.order);
      setState('done');
    } catch (err) {
      setError(err.message || 'Could not confirm.');
      setState('found');
    }
  };

  const reset = () => {
    setCode('');
    setOrder(null);
    setError(null);
    setState('idle');
  };

  return (
    <div className="redeem-panel">
      {(state === 'idle' || state === 'looking_up') && (
        <>
          <label className="code-label">Pickup code</label>
          <input
            className="code-input"
            inputMode="numeric"
            maxLength={5}
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
            onKeyDown={e => e.key === 'Enter' && lookUp()}
            placeholder="00000"
            autoFocus
          />
          <button className="primary-btn" onClick={lookUp} disabled={state === 'looking_up'}>
            {state === 'looking_up' ? 'Looking up…' : 'Look up'}
          </button>
          {error && <div className="error-banner">{error}</div>}
        </>
      )}

      {(state === 'found' || state === 'confirming') && order && (
        <div className="order-card">
          <div className="order-card-name">{order.customer_name}</div>
          <ul className="order-card-items">
            {(order.items || []).map((it, i) => (
              <li key={i}>{it.item_name_snapshot} × {it.quantity}</li>
            ))}
          </ul>
          <div className="order-card-hint">Confirm this name matches the student in front of you before serving.</div>
          <div className="order-card-actions">
            <button className="ghost-btn" onClick={reset} disabled={state === 'confirming'}>Cancel</button>
            <button className="primary-btn" onClick={confirmServed} disabled={state === 'confirming'}>
              {state === 'confirming' ? 'Confirming…' : 'Confirm Served'}
            </button>
          </div>
          {error && <div className="error-banner">{error}</div>}
        </div>
      )}

      {state === 'done' && order && (
        <div className="order-card order-card-done">
          <div className="done-check">✓</div>
          <div className="order-card-name">{order.customer_name}</div>
          <div className="order-card-hint">Marked served.</div>
          <button className="primary-btn" onClick={reset}>Next</button>
        </div>
      )}
    </div>
  );
}

function OrdersList() {
  return (
    <div className="orders-list">
      <div className="preview-banner">Preview data — live order list isn't wired up yet.</div>
      <table>
        <thead>
          <tr><th>Customer</th><th>Items</th><th>Status</th></tr>
        </thead>
        <tbody>
          {MOCK_ORDERS.map(o => (
            <tr key={o.id}>
              <td>{o.customer_name}</td>
              <td>{o.items}</td>
              <td><StatusPill status={o.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CounterStaffDashboard() {
  const [tab, setTab] = useState('redeem');
  return (
    <div className="counter-dashboard">
      <div className="tabs">
        <button className={tab === 'redeem' ? 'tab active' : 'tab'} onClick={() => setTab('redeem')}>
          Redeem Pickup
        </button>
        <button className={tab === 'orders' ? 'tab active' : 'tab'} onClick={() => setTab('orders')}>
          Today's Orders
        </button>
      </div>
      {tab === 'redeem' ? <RedeemPanel /> : <OrdersList />}
    </div>
  );
}
