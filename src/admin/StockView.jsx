import { useEffect, useState } from 'react';
import { fetchTodayDailyMenu, updateDailyMenuRow } from '../supabase.js';

function StockRow({ row, onSaved }) {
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
      <td>{row.stock_capacity}</td>
      <td>
        <input
          type="number"
          min="0"
          value={remaining}
          onChange={e => setRemaining(e.target.value)}
          style={{ width: 80 }}
        />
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

export default function StockView() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchTodayDailyMenu());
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
      <div className="panel-header"><h2>Today's stock</h2></div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th>Item</th><th>Planned capacity</th><th>Servings Left</th><th>Sold out</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map(row => <StockRow key={row.id} row={row} onSaved={handleSaved} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
