import { useEffect, useState } from 'react';
import { fetchTodayDailyMenu, updateDailyMenuRow, fetchKitchenDemand, fetchKitchenQueue, markOrderReady } from '../supabase.js';

function orderRef(id) {
  return `MENSA-${id.slice(0, 8).toUpperCase()}`;
}

function PackOrders() {
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      setQueue(await fetchKitchenQueue());
    } catch (err) {
      setError(err.message || 'Could not load the queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleMarkReady = async id => {
    setMarkingId(id);
    setError(null);
    try {
      await markOrderReady(id);
      setQueue(q => q.filter(o => o.id !== id));
    } catch (err) {
      setError(err.message || 'Could not mark this order packed.');
    } finally {
      setMarkingId(null);
    }
  };

  if (loading) return <div className="empty-state">Loading queue…</div>;

  return (
    <div>
      <div className="panel-header"><h2>Orders to pack</h2></div>
      {error && <div className="error-banner" style={{ marginBottom: 16 }}>{error}</div>}
      {queue.length === 0 ? (
        <div className="empty-state">Nothing waiting to be packed.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {queue.map(order => (
            <div key={order.id} className="order-card" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <div>
                <div style={{ fontWeight: 700, fontFamily: 'Space Mono, monospace', fontSize: '0.95rem' }}>{orderRef(order.id)}</div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginTop: 4 }}>
                  {(order.items || []).map(it => `${it.name} ×${it.qty}`).join(', ')}
                </div>
              </div>
              <button className="primary-btn" style={{ flex: 'none', padding: '10px 18px' }} disabled={markingId === order.id} onClick={() => handleMarkReady(order.id)}>
                {markingId === order.id ? 'Marking…' : 'Mark Packed'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StockRow({ row, demand, onSaved }) {
  const [remaining, setRemaining] = useState(row.remaining_stock);
  const [soldOut, setSoldOut] = useState(row.sold_out);
  const [saving, setSaving] = useState(false);
  const dirty = remaining !== row.remaining_stock || soldOut !== row.sold_out;

  const save = async () => {
    setSaving(true);
    try {
      const updated = await updateDailyMenuRow(row.id, { remaining_stock: Number(remaining), sold_out: soldOut });
      onSaved(updated);
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr>
      <td>{row.menu_items?.name || '—'}</td>
      <td>{demand}</td>
      <td>{row.stock_capacity}</td>
      <td>
        <input type="number" min="0" value={remaining} onChange={e => setRemaining(e.target.value)} style={{ width: 80 }} />
      </td>
      <td>
        <label className="form-check">
          <input type="checkbox" checked={soldOut} onChange={e => setSoldOut(e.target.checked)} /> Sold out
        </label>
      </td>
      <td>
        <button className="small-btn secondary" disabled={!dirty || saving} onClick={save}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </td>
    </tr>
  );
}

function StockAndDemand() {
  const [rows, setRows] = useState([]);
  const [demandByName, setDemandByName] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [stock, demand] = await Promise.all([fetchTodayDailyMenu(), fetchKitchenDemand()]);
      setRows(stock);
      setDemandByName(Object.fromEntries(demand.map(d => [d.name, d.qty])));
    } catch (err) {
      setError(err.message || 'Could not load today\'s stock.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSaved = updated => {
    setRows(rs => rs.map(r => (r.id === updated.id ? { ...r, ...updated } : r)));
  };

  if (loading) return <div className="empty-state">Loading today's stock…</div>;
  if (error) return <div className="error-banner">{error}</div>;
  if (rows.length === 0) return <div className="empty-state">No daily menu rows for today yet.</div>;

  return (
    <div>
      <div className="panel-header"><h2>Today's stock &amp; demand</h2></div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th>Item</th><th>Ordered today</th><th>Planned capacity</th><th>Servings Left</th><th>Sold out</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <StockRow key={row.id} row={row} demand={demandByName[row.menu_items?.name] || 0} onSaved={handleSaved} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function KitchenStaffDashboard() {
  const [tab, setTab] = useState('pack');
  return (
    <div>
      <div className="tabs">
        <button className={tab === 'pack' ? 'tab active' : 'tab'} onClick={() => setTab('pack')}>Pack Orders</button>
        <button className={tab === 'stock' ? 'tab active' : 'tab'} onClick={() => setTab('stock')}>Stock &amp; Demand</button>
      </div>
      <div style={{ marginTop: 24 }}>
        {tab === 'pack' ? <PackOrders /> : <StockAndDemand />}
      </div>
    </div>
  );
}
