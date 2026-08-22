import { useEffect, useState } from 'react';
import { fetchStaffProfiles, updateStaffProfile, createStaffAccount, resetStaffPassword } from '../supabase.js';

function AddStaffModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ email: '', full_name: '', phone: '', role: 'counter_staff', password: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));

  const submit = async e => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createStaffAccount(form);
      onCreated();
    } catch (err) {
      setError(err.message || 'Could not create account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <h3>Add staff account</h3>
        <form onSubmit={submit}>
          <div className="form-row">
            <label>Email</label>
            <input required type="email" value={form.email} onChange={e => set('email', e.target.value)} />
          </div>
          <div className="form-row">
            <label>Full name</label>
            <input required value={form.full_name} onChange={e => set('full_name', e.target.value)} />
          </div>
          <div className="form-row">
            <label>Phone</label>
            <input required value={form.phone} onChange={e => set('phone', e.target.value)} />
          </div>
          <div className="form-row">
            <label>Role</label>
            <select value={form.role} onChange={e => set('role', e.target.value)}>
              <option value="counter_staff">Counter Staff</option>
              <option value="kitchen_staff">Kitchen Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="form-row">
            <label>Initial password</label>
            <input required type="text" minLength={8} value={form.password} onChange={e => set('password', e.target.value)} />
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            No email is sent. Share the email and this password with them directly — they can change it later from the "Forgot password?" link at /admin.
          </p>
          {error && <div className="error-banner">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="small-btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="small-btn" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditStaffModal({ profile, onClose, onSaved }) {
  const [fullName, setFullName] = useState(profile.full_name || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  const submit = async e => {
    e.preventDefault();
    if (newPassword && newPassword.length < 8) {
      setError('New password must be at least 8 characters, or leave it blank to keep the current one.');
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateStaffProfile(profile.id, { full_name: fullName, phone });
      if (newPassword) {
        await resetStaffPassword(profile.id, newPassword);
        setNewPassword('');
      }
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err.message || 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <h3>Edit staff account</h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 16 }}>{profile.email}</p>

        <form onSubmit={submit}>
          <div className="form-row">
            <label>Full name</label>
            <input required value={fullName} onChange={e => setFullName(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Phone</label>
            <input required value={phone} onChange={e => setPhone(e.target.value)} />
          </div>
          <div className="form-row">
            <label>New password (optional)</label>
            <input
              type="text"
              minLength={8}
              placeholder="Leave blank to keep the current password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
            />
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              No email is sent. Fill this in to reset it, and share the new password with them directly.
            </p>
          </div>
          {error && <div className="error-banner">{error}</div>}
          {saved && <div className="success-banner">Saved.</div>}
          <div className="modal-actions">
            <button type="button" className="small-btn secondary" onClick={onClose}>Close</button>
            <button type="submit" className="small-btn" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function StaffAccounts({ currentUserId }) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setProfiles(await fetchStaffProfiles());
    } catch (err) {
      setError(err.message || 'Could not load staff accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggleDisabled = async profile => {
    await updateStaffProfile(profile.id, { disabled: !profile.disabled });
    load();
  };

  const changeRole = async (profile, role) => {
    await updateStaffProfile(profile.id, { role });
    load();
  };

  if (loading) return <div className="empty-state">Loading staff accounts…</div>;
  if (error) return <div className="error-banner">{error}</div>;

  return (
    <div>
      <div className="panel-header">
        <h2>Staff accounts</h2>
        <button className="small-btn" onClick={() => setShowAdd(true)}>Add staff</button>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {profiles.map(p => (
              <tr key={p.id}>
                <td>{p.full_name}{p.id === currentUserId ? ' (you)' : ''}</td>
                <td>{p.email}</td>
                <td>
                  <select value={p.role} disabled={p.id === currentUserId} onChange={e => changeRole(p, e.target.value)}>
                    <option value="counter_staff">Counter Staff</option>
                    <option value="kitchen_staff">Kitchen Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </td>
                <td><span className={`pill pill-${p.disabled ? 'inactive' : 'active'}`}>{p.disabled ? 'Disabled' : 'Active'}</span></td>
                <td style={{ display: 'flex', gap: 8 }}>
                  <button className="small-btn secondary" onClick={() => setEditing(p)}>Edit</button>
                  <button
                    className={`small-btn ${p.disabled ? 'secondary' : 'danger'}`}
                    disabled={p.id === currentUserId}
                    onClick={() => toggleDisabled(p)}
                  >
                    {p.disabled ? 'Enable' : 'Disable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showAdd && (
        <AddStaffModal onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }} />
      )}
      {editing && (
        <EditStaffModal profile={editing} onClose={() => setEditing(null)} onSaved={load} />
      )}
    </div>
  );
}
