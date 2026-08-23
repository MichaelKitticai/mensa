import { useEffect, useState } from 'react';
import { fetchAdminCategories, fetchAdminMenuItems, saveMenuItem, uploadMenuImage, createCategory } from '../supabase.js';

const TAG_ICONS = ['⭐', '🔥', '🌶️', '🌱', '🥜', '🧊', '🍯', '🆕'];

const EMPTY_ITEM = {
  id: null,
  name: '',
  description: '',
  category_id: '',
  price: '',
  is_halal: false,
  is_spicy: false,
  is_vegetarian: false,
  serving_style: 'prepared',
  active: true,
  image_url: '',
  tags: []
};

function ItemModal({ item, categories, onClose, onSaved, onCategoryCreated }) {
  const [form, setForm] = useState(item);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [tagIcon, setTagIcon] = useState(null);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));

  const handleCategoryChange = e => {
    if (e.target.value === '__new__') {
      setAddingCategory(true);
      return;
    }
    set('category_id', e.target.value);
  };

  const createNewCategory = async () => {
    if (!newCategoryName.trim()) return;
    setCreatingCategory(true);
    setError(null);
    try {
      const created = await createCategory(newCategoryName);
      onCategoryCreated(created);
      set('category_id', created.id);
      setAddingCategory(false);
      setNewCategoryName('');
    } catch (err) {
      setError(err.message || 'Could not create category.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const addTag = () => {
    const label = newTag.trim();
    if (!label) return;
    const tag = tagIcon ? `${tagIcon} ${label}` : label;
    if ((form.tags || []).includes(tag)) {
      setNewTag('');
      setTagIcon(null);
      return;
    }
    set('tags', [...(form.tags || []), tag]);
    setNewTag('');
    setTagIcon(null);
  };

  const removeTag = tag => {
    set('tags', (form.tags || []).filter(t => t !== tag));
  };

  const handleImageSelect = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadMenuImage(file);
      set('image_url', url);
    } catch (err) {
      setError(err.message || 'Could not upload image.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const submit = async e => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveMenuItem({
        id: form.id,
        name: form.name,
        description: form.description,
        category_id: form.category_id || null,
        price: Number(form.price),
        is_halal: form.is_halal,
        is_spicy: form.is_spicy,
        is_vegetarian: form.is_vegetarian,
        serving_style: form.serving_style,
        active: form.active,
        image_url: form.image_url,
        tags: form.tags || []
      });
      onSaved();
    } catch (err) {
      setError(err.message || 'Could not save item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <h3>{form.id ? 'Edit item' : 'Add item'}</h3>
        <form onSubmit={submit}>
          <div className="form-row">
            <label>Name</label>
            <input required value={form.name} onChange={e => set('name', e.target.value)} />
          </div>
          <div className="form-row">
            <label>Description</label>
            <textarea rows={2} value={form.description || ''} onChange={e => set('description', e.target.value)} />
          </div>
          <div className="form-row">
            <label>Category</label>
            {!addingCategory ? (
              <select value={form.category_id || ''} onChange={handleCategoryChange}>
                <option value="">—</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
                <option value="__new__">+ Add new category…</option>
              </select>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  autoFocus
                  placeholder="New category name"
                  value={newCategoryName}
                  onChange={e => setNewCategoryName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), createNewCategory())}
                />
                <button type="button" className="small-btn secondary" disabled={creatingCategory} onClick={createNewCategory}>
                  {creatingCategory ? 'Adding…' : 'Add'}
                </button>
                <button type="button" className="small-btn secondary" onClick={() => { setAddingCategory(false); setNewCategoryName(''); }}>
                  Cancel
                </button>
              </div>
            )}
          </div>
          <div className="form-row">
            <label>Price (KES)</label>
            <input required type="number" min="0" step="0.01" value={form.price} onChange={e => set('price', e.target.value)} />
          </div>
          <div className="form-row">
            <label>Serving style</label>
            <select value={form.serving_style} onChange={e => set('serving_style', e.target.value)}>
              <option value="prepared">Prepared dish</option>
              <option value="component">Buffet component</option>
            </select>
          </div>
          <div className="form-row">
            <label>Thumbnail (shown in the student app)</label>
            {form.image_url && (
              <img
                src={form.image_url}
                alt=""
                style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}
              />
            )}
            <input type="file" accept="image/*" onChange={handleImageSelect} disabled={uploading} />
            {uploading && <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Uploading…</span>}
            <input
              placeholder="or paste an image URL"
              value={form.image_url || ''}
              onChange={e => set('image_url', e.target.value)}
            />
          </div>
          <div className="form-row">
            <label className="form-check">
              <input type="checkbox" checked={form.is_halal} onChange={e => set('is_halal', e.target.checked)} /> Halal
            </label>
            <label className="form-check">
              <input type="checkbox" checked={form.is_spicy} onChange={e => set('is_spicy', e.target.checked)} /> Spicy
            </label>
            <label className="form-check">
              <input type="checkbox" checked={form.is_vegetarian} onChange={e => set('is_vegetarian', e.target.checked)} /> Vegetarian
            </label>
            <label className="form-check">
              <input type="checkbox" checked={form.active} onChange={e => set('active', e.target.checked)} /> Active (visible to students)
            </label>
          </div>
          <div className="form-row">
            <label>New tag</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: (form.tags || []).length ? 8 : 0 }}>
              {(form.tags || []).map(tag => (
                <span key={tag} className="pill pill-inactive" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700, lineHeight: 1, padding: 0 }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              {TAG_ICONS.map(icon => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setTagIcon(t => (t === icon ? null : icon))}
                  style={{
                    fontSize: '1.1rem',
                    width: 34,
                    height: 34,
                    borderRadius: 'var(--radius-sm)',
                    border: tagIcon === icon ? '2px solid var(--primary)' : '1px solid var(--border)',
                    background: tagIcon === icon ? 'var(--primary-light)' : 'var(--surface)',
                    cursor: 'pointer'
                  }}
                >
                  {icon}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                placeholder="e.g. gluten-free, chef's special"
                value={newTag}
                onChange={e => setNewTag(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTag())}
              />
              <button type="button" className="small-btn secondary" onClick={addTag}>Add</button>
            </div>
          </div>
          {error && <div className="error-banner">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="small-btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="small-btn" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function MenuManagement() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [i, c] = await Promise.all([fetchAdminMenuItems(), fetchAdminCategories()]);
      setItems(i);
      setCategories(c);
    } catch (err) {
      setError(err.message || 'Could not load the menu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const closeModal = () => setEditing(null);
  const saved = () => { closeModal(); load(); };
  const categoryCreated = created => setCategories(cs => [...cs, created]);

  if (loading) return <div className="empty-state">Loading menu…</div>;
  if (error) return <div className="error-banner">{error}</div>;

  return (
    <div>
      <div className="panel-header">
        <h2>Menu items</h2>
        <button className="small-btn" onClick={() => setEditing(EMPTY_ITEM)}>Add item</button>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th><th>Category</th><th>Price</th><th>Style</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id}>
                <td>
                  <div className="item-name-cell">
                    {item.image_url ? (
                      <img className="item-thumb" src={item.image_url} alt="" />
                    ) : (
                      <div className="item-thumb-placeholder" />
                    )}
                    {item.name}
                  </div>
                </td>
                <td>{item.categories?.name || '—'}</td>
                <td>KES {Math.round(Number(item.price)).toLocaleString('en-KE')}</td>
                <td>{item.serving_style === 'component' ? 'Buffet component' : 'Prepared'}</td>
                <td><span className={`pill pill-${item.active ? 'active' : 'inactive'}`}>{item.active ? 'Active' : 'Inactive'}</span></td>
                <td><button className="small-btn secondary" onClick={() => setEditing(item)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <ItemModal
          item={editing}
          categories={categories}
          onClose={closeModal}
          onSaved={saved}
          onCategoryCreated={categoryCreated}
        />
      )}
    </div>
  );
}
