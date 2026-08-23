import { useEffect, useState } from 'react';
import { fetchAdminOrdersToday } from '../supabase.js';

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

export default function OrdersMonitor() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchAdminOrdersToday()
      .then(setOrders)
      .catch(err => setError(err.message || 'Could not load today\'s orders.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="empty-state">Loading today's orders…</div>;
  if (error) return <div className="error-banner">{error}</div>;
  if (orders.length === 0) return <div className="empty-state">No orders yet today.</div>;

  const revenue = orders
    .filter(o => ['paid', 'ready', 'served'].includes(o.status))
    .reduce((sum, o) => sum + Number(o.total_amount), 0);

  return (
    <div>
      <div className="panel-header">
        <h2>Today's orders</h2>
        <span>KES {Math.round(revenue).toLocaleString('en-KE')} collected</span>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th>Time</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th></tr>
          </thead>
          <tbody>
            {orders.map(o => (
              <tr key={o.id}>
                <td>{new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                <td>{o.customer_name}</td>
                <td>{(o.order_items || []).map(it => `${it.item_name_snapshot} ×${it.quantity}`).join(', ')}</td>
                <td>KES {Math.round(Number(o.total_amount)).toLocaleString('en-KE')}</td>
                <td><span className={`pill pill-${STATUS_PILL[o.status] || 'inactive'}`}>{STATUS_LABEL[o.status] || o.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
