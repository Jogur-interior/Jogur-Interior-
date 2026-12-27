import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from './lib/supabaseClient';
import { uid, fmtDate } from './lib/utils';
import { askDelete } from './lib/deleteConfirm';

const SUBS = ['Dashboard', 'All Items', 'Material Issuance', 'Stock Movements', 'Replenishment',
  'Locations', 'Procurement BOMs', 'Receiving History', 'Returns & Damage', 'Tools & Consumables', 'Reports', 'BOM Details'];
const inr = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function Procurement({ data, loadData, setNotice, setError, isAdmin, profile, setTab }) {
  const [sub, setSub] = useState('Dashboard');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [moveFilter, setMoveFilter] = useState('All');
  const [selectedBom, setSelectedBom] = useState(null);
  const [overrides, setOverrides] = useState({});
  const adminProfile = (data.profiles || []).find((x) => x.is_admin);
  const perms = adminProfile?.permissions || {};
  // Items come automatically from Item Catalog — nothing is added here.
  const items = perms.master_items || [];
  const vendors = perms.master_vendors || [];
  const movements = overrides.procurement_movements || perms.procurement_movements || [];
  const locations = overrides.procurement_locations || perms.procurement_locations || [];
  const tools = overrides.procurement_tools || perms.procurement_tools || [];
  const actor = profile?.full_name || profile?.email || 'Team';

  async function saveKey(key, next, message) {
    if (!adminProfile) { setError('Admin profile not found. Refresh and try again.'); return false; }
    const { error } = await supabase.from('profiles')
      .update({ permissions: { ...perms, [key]: next } }).eq('id', adminProfile.id);
    if (error) { setError(error.message); return false; }
    setOverrides((o) => ({ ...o, [key]: next })); setNotice(message); loadData(); return true;
  }

  const stockOf = (item) => movements.filter((m) => m.itemId === item.id).reduce((s, m) => {
    const q = Number(m.qty) || 0;
    return s + (['Received', 'Returned', 'Adjustment'].includes(m.type) ? q : -q);
  }, 0);
  const withStock = items.map((it) => ({ ...it, stock: stockOf(it) }));
  const lowStock = withStock.filter((it) => it.stock > 0 && it.stock <= (Number(it.minOrderQty) || 5));
  const outStock = withStock.filter((it) => it.stock <= 0);
  const stockValue = withStock.reduce((s, it) => s + Math.max(0, it.stock) * (Number(it.rate) || 0), 0);

  const boms = useMemo(() => (data.projects || []).flatMap((proj) =>
    (proj.data?.bom_list || []).map((b) => ({ ...b, proj }))), [data.projects]);
  const approvedBoms = boms.filter((b) => b.approval?.status === 'approved');

  const [form, setForm] = useState({ itemId: '', qty: '', project: '', location: '', vendor: '', note: '' });
  async function addMovement(type) {
    const item = items.find((it) => it.id === form.itemId);
    if (!item) { setError('Select an item first. Items come from Item Catalog.'); return; }
    if (!(Number(form.qty) > 0)) { setError('Enter quantity.'); return; }
    const entry = { id: uid(), itemId: item.id, itemName: item.name, sku: item.sku || '', uom: item.uom || 'Nos',
      type, qty: Number(form.qty), project: form.project, location: form.location, vendor: form.vendor,
      note: form.note, by: actor, when: new Date().toISOString() };
    if (await saveKey('procurement_movements', [entry, ...movements], `${type} saved ✅ ${item.name} × ${form.qty}`)) {
      setForm({ itemId: '', qty: '', project: '', location: '', vendor: '', note: '' });
    }
  }
  const movementForm = (type, extra = {}) => (
    <div className="card" style={{ marginBottom: 16 }}>
      <h3 style={{ marginTop: 0 }}>{type === 'Received' ? 'Receive material' : type === 'Issued' ? 'Issue material' : type + ' entry'}</h3>
      <div className="form-grid">
        <span><label>Item *</label>
          <select value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })}>
            <option value="">Select item (from Item Catalog)</option>
            {withStock.map((it) => <option key={it.id} value={it.id}>{it.name}{it.sku ? ` (${it.sku})` : ''} — stock {it.stock} {it.uom || 'Nos'}</option>)}
          </select></span>
        <span><label>Quantity *</label>
          <input type="number" min="0" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} placeholder="0" /></span>
        {extra.project && <span><label>Project</label>
          <select value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })}>
            <option value="">Select project</option>
            {(data.projects || []).map((p) => <option key={p.id} value={p.client_name}>{p.quotation_no} — {p.client_name}</option>)}
          </select></span>}
        {extra.vendor && <span><label>Vendor</label>
          <select value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })}>
            <option value="">Select vendor</option>
            {vendors.map((v) => <option key={v.code} value={v.name}>{v.name}</option>)}
          </select></span>}
        <span><label>Location</label>
          <select value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })}>
            <option value="">Select location</option>
            {locations.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
          </select></span>
        <span><label>Note</label>
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Optional note" /></span>
      </div>
      <button className="btn primary" style={{ marginTop: 14, borderRadius: 99, padding: '12px 28px' }}
        onClick={() => addMovement(type)}>Save {type}</button>
      {items.length === 0 && <p className="muted">No items yet. Create an item in Technical Design → Item Catalog — it will come here automatically.</p>}
    </div>);

  const movementTable = (list) => (
    <div className="card"><div style={{ overflowX: 'auto' }}><table>
      <thead><tr><th>Date</th><th>Item</th><th>Type</th><th>Qty</th><th>Project / Vendor</th><th>Location</th><th>By</th><th>Note</th><th></th></tr></thead>
      <tbody>{list.map((m) => <tr key={m.id}>
        <td>{fmtDate(m.when)}</td><td><b>{m.itemName}</b>{m.sku && <small className="muted" style={{ display: 'block' }}>{m.sku}</small>}</td>
        <td><span className="chip" style={{ margin: 0 }}>{m.type}</span></td>
        <td>{['Received', 'Returned', 'Adjustment'].includes(m.type) ? '+' : '−'}{m.qty} {m.uom}</td>
        <td>{m.project || m.vendor || '—'}</td><td>{m.location || '—'}</td><td>{m.by}</td><td>{m.note || '—'}</td>
        <td>{isAdmin && <button className="btn danger" title="Delete entry" onClick={async () => {
          if (await askDelete({ title: 'Delete Entry', message: `Delete this ${m.type} entry for ${m.itemName}? Stock will change.`, confirmLabel: 'Delete' }))
            saveKey('procurement_movements', movements.filter((x) => x.id !== m.id), 'Entry deleted.');
        }}>🗑</button>}</td>
      </tr>)}</tbody></table></div>
      {list.length === 0 && <p className="muted">No entries yet.</p>}
    </div>);

  const [locForm, setLocForm] = useState({ name: '', type: 'Warehouse' });
  const [toolForm, setToolForm] = useState({ name: '', qty: '', location: '', status: 'Available' });

  return (<>
    <h1 style={{ marginBottom: 4 }}>Procurement</h1>
    <p className="muted" style={{ marginTop: 0 }}>Items come automatically from Item Catalog. Stock changes only from your receiving / issuance entries.</p>
    <div className="row" style={{ marginBottom: 18 }}>
      {SUBS.map((t) => <button key={t} className={'btn' + (sub === t ? ' primary' : '')}
        style={{ borderRadius: 99 }} onClick={() => setSub(t)}>{t}</button>)}
    </div>

    {sub === 'Dashboard' && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
        {[['Total SKUs', items.length], ['Stock value', inr(stockValue)], ['Low stock', lowStock.length],
          ['Out of stock', outStock.length], ['Approved BOMs', approvedBoms.length], ['Movements', movements.length]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small>
            <div className="big">{value}</div></div>)}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Low / out of stock</h3>
        {[...outStock, ...lowStock].length === 0 ? <p className="muted">No low stock items.</p>
          : [...outStock, ...lowStock].map((it) => <div key={it.id} className="spread" style={{ padding: '10px 0', borderBottom: '1px dashed var(--border)' }}>
              <span><b>{it.name}</b><small className="muted" style={{ display: 'block' }}>{it.sku || ''} · {it.category || ''}</small></span>
              <b style={{ color: it.stock <= 0 ? '#ff7b72' : '#ffb74d' }}>{it.stock} {it.uom || 'Nos'}</b></div>)}
      </div>
      <h3>Recent movements</h3>
      {movementTable(movements.slice(0, 8))}
    </>}

    {sub === 'All Items' && <>
      <div className="row" style={{ marginBottom: 14 }}>
        <input placeholder="🔍 Search item, SKU, brand…" value={search} style={{ flex: 2, minWidth: 220 }}
          onChange={(e) => setSearch(e.target.value)} />
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option value="">Category: All</option>
          {[...new Set(items.map((it) => it.category).filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="card"><div style={{ overflowX: 'auto' }}><table>
        <thead><tr><th>Item</th><th>SKU</th><th>Category</th><th>Material Type</th><th>Brand</th><th>UOM</th><th>Stock</th><th>Status</th><th>Price</th></tr></thead>
        <tbody>{withStock.filter((it) => (!catFilter || it.category === catFilter)
          && (!search || JSON.stringify(it).toLowerCase().includes(search.toLowerCase())))
          .map((it) => <tr key={it.id}>
            <td><b>{it.name}</b>{it.dimensions && <small className="muted" style={{ display: 'block' }}>{it.dimensions}</small>}</td>
            <td>{it.sku || '—'}</td><td>{it.category || '—'}</td><td>{it.materialType || '—'}</td>
            <td>{it.brand || '—'}</td><td>{it.uom || 'Nos'}</td><td><b>{it.stock}</b></td>
            <td><span className="chip" style={{ margin: 0, color: it.stock <= 0 ? '#ff7b72' : it.stock <= (Number(it.minOrderQty) || 5) ? '#ffb74d' : '#00c9a7' }}>
              {it.stock <= 0 ? 'Out of stock' : it.stock <= (Number(it.minOrderQty) || 5) ? 'Low stock' : 'In stock'}</span></td>
            <td>{it.rate ? inr(it.rate) : '—'}</td>
          </tr>)}</tbody></table></div>
        {items.length === 0 && <p className="muted">No items yet. Create an item in Technical Design → Item Catalog — it will come here automatically.</p>}
      </div>
    </>}

    {sub === 'Material Issuance' && <>{movementForm('Issued', { project: true })}
      <h3>Issuance history</h3>{movementTable(movements.filter((m) => m.type === 'Issued'))}</>}

    {sub === 'Stock Movements' && <>
      <div className="row" style={{ marginBottom: 14 }}>
        {['All', 'Received', 'Issued', 'Returned', 'Damaged', 'Adjustment'].map((t) =>
          <button key={t} className={'btn' + (moveFilter === t ? ' primary' : '')} style={{ borderRadius: 99 }}
            onClick={() => setMoveFilter(t)}>{t}</button>)}
      </div>
      {movementTable(movements.filter((m) => moveFilter === 'All' || m.type === moveFilter))}
    </>}

    {sub === 'Replenishment' && <div className="card"><div style={{ overflowX: 'auto' }}><table>
      <thead><tr><th>Item</th><th>Stock</th><th>Min Order Qty</th><th>Suggested order</th><th>Vendor</th></tr></thead>
      <tbody>{withStock.filter((it) => it.stock <= (Number(it.minOrderQty) || 0) || it.stock <= 0).map((it) => {
        const need = Math.max((Number(it.minOrderQty) || 10) * 2 - it.stock, Number(it.minOrderQty) || 10);
        const pack = Number(it.unitsPerPack) || 0;
        const suggested = pack ? Math.ceil(need / pack) * pack : need;
        return <tr key={it.id}><td><b>{it.name}</b><small className="muted" style={{ display: 'block' }}>{it.sku || ''}</small></td>
          <td>{it.stock} {it.uom || 'Nos'}</td><td>{it.minOrderQty || '—'}</td>
          <td><b>{suggested} {it.uom || 'Nos'}</b>{pack ? <small className="muted" style={{ display: 'block' }}>{suggested / pack} × {it.purchaseUom || 'pack'} of {pack}</small> : null}</td>
          <td>{it.vendor || (it.preferredVendors || []).filter(Boolean).join(', ') || '—'}</td></tr>;
      })}</tbody></table></div>
      {items.length === 0 && <p className="muted">No items yet — catalog items will come here automatically.</p>}
    </div>}

    {sub === 'Locations' && <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Add location</h3>
        <div className="form-grid">
          <span><label>Location name *</label>
            <input value={locForm.name} onChange={(e) => setLocForm({ ...locForm, name: e.target.value })} placeholder="e.g. Main Warehouse" /></span>
          <span><label>Type</label>
            <select value={locForm.type} onChange={(e) => setLocForm({ ...locForm, type: e.target.value })}>
              {['Warehouse', 'Factory', 'Site', 'Office'].map((t) => <option key={t}>{t}</option>)}</select></span>
        </div>
        <button className="btn primary" style={{ marginTop: 14, borderRadius: 99 }} onClick={async () => {
          if (!locForm.name.trim()) { setError('Type location name.'); return; }
          if (await saveKey('procurement_locations', [...locations, { id: uid(), ...locForm, name: locForm.name.trim() }], 'Location added ✅'))
            setLocForm({ name: '', type: 'Warehouse' });
        }}>+ Add Location</button>
      </div>
      <div className="card">
        {locations.length === 0 ? <p className="muted">No locations yet. Add your warehouse / site above.</p>
          : locations.map((l) => {
            const qty = movements.filter((m) => m.location === l.name)
              .reduce((s, m) => s + (['Received', 'Returned', 'Adjustment'].includes(m.type) ? Number(m.qty) || 0 : -(Number(m.qty) || 0)), 0);
            return <div key={l.id} className="spread" style={{ padding: '12px 0', borderBottom: '1px dashed var(--border)' }}>
              <span><b>{l.name}</b><small className="muted" style={{ display: 'block' }}>{l.type} · net stock qty {qty}</small></span>
              {isAdmin && <button className="btn danger" onClick={async () => {
                if (await askDelete({ title: 'Delete Location', message: `Delete location ${l.name}?`, confirmLabel: 'Delete' }))
                  saveKey('procurement_locations', locations.filter((x) => x.id !== l.id), 'Location deleted.');
              }}>🗑</button>}
            </div>;
          })}
      </div>
    </>}

    {sub === 'Procurement BOMs' && <div className="card"><div style={{ overflowX: 'auto' }}><table>
      <thead><tr><th>BOM</th><th>Project</th><th>Type</th><th>Items</th><th>Required</th><th>Approval</th><th></th></tr></thead>
      <tbody>{boms.map((b) => <tr key={b.id}>
        <td><b>{b.code}</b></td><td>{b.proj.client_name}</td><td>{b.type} · {b.kind}</td>
        <td>{(b.rows || []).length}</td><td>{b.required_date ? fmtDate(b.required_date) : '—'}</td>
        <td><span className="chip" style={{ margin: 0 }}>{b.approval?.status || 'draft'}</span></td>
        <td><button className="btn" style={{ borderRadius: 99 }} onClick={() => { setSelectedBom(b); setSub('BOM Details'); }}>Open</button></td>
      </tr>)}</tbody></table></div>
      {boms.length === 0 && <p className="muted">No BOMs yet. BOMs created in Technical Design will show here.</p>}
    </div>}

    {sub === 'Receiving History' && <>{movementForm('Received', { vendor: true })}
      <h3>Receiving history</h3>{movementTable(movements.filter((m) => m.type === 'Received'))}</>}

    {sub === 'Returns & Damage' && <>
      {movementForm('Returned', { project: true })}
      {movementForm('Damaged', { project: true })}
      <h3>Returns & damage history</h3>
      {movementTable(movements.filter((m) => ['Returned', 'Damaged'].includes(m.type)))}
    </>}

    {sub === 'Tools & Consumables' && <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Add tool / consumable</h3>
        <div className="form-grid">
          <span><label>Name *</label><input value={toolForm.name} onChange={(e) => setToolForm({ ...toolForm, name: e.target.value })} placeholder="e.g. Drill machine" /></span>
          <span><label>Quantity</label><input type="number" value={toolForm.qty} onChange={(e) => setToolForm({ ...toolForm, qty: e.target.value })} /></span>
          <span><label>Location</label>
            <select value={toolForm.location} onChange={(e) => setToolForm({ ...toolForm, location: e.target.value })}>
              <option value="">Select location</option>
              {locations.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}</select></span>
          <span><label>Status</label>
            <select value={toolForm.status} onChange={(e) => setToolForm({ ...toolForm, status: e.target.value })}>
              {['Available', 'Issued', 'Under repair', 'Damaged'].map((t) => <option key={t}>{t}</option>)}</select></span>
        </div>
        <button className="btn primary" style={{ marginTop: 14, borderRadius: 99 }} onClick={async () => {
          if (!toolForm.name.trim()) { setError('Type tool name.'); return; }
          if (await saveKey('procurement_tools', [...tools, { id: uid(), ...toolForm, name: toolForm.name.trim() }], 'Tool added ✅'))
            setToolForm({ name: '', qty: '', location: '', status: 'Available' });
        }}>+ Add Tool</button>
      </div>
      <div className="card">
        {tools.length === 0 ? <p className="muted">No tools yet. Add your tools above — nothing is added automatically.</p>
          : tools.map((t) => <div key={t.id} className="spread" style={{ padding: '12px 0', borderBottom: '1px dashed var(--border)' }}>
              <span><b>{t.name}</b><small className="muted" style={{ display: 'block' }}>Qty {t.qty || 0} · {t.location || 'No location'} · {t.status}</small></span>
              {isAdmin && <button className="btn danger" onClick={async () => {
                if (await askDelete({ title: 'Delete Tool', message: `Delete ${t.name}?`, confirmLabel: 'Delete' }))
                  saveKey('procurement_tools', tools.filter((x) => x.id !== t.id), 'Tool deleted.');
              }}>🗑</button>}
            </div>)}
      </div>
    </>}

    {sub === 'Reports' && <div className="card">
      <h3 style={{ marginTop: 0 }}>Reports</h3>
      <p className="muted">Stock report from your catalog items and movements.</p>
      <div className="row">
        <button className="btn primary" style={{ borderRadius: 99 }} onClick={() => {
          const rows = withStock.map((it) => ({ Item: it.name, SKU: it.sku || '', Category: it.category || '',
            'Material Type': it.materialType || '', Brand: it.brand || '', UOM: it.uom || 'Nos',
            Stock: it.stock, Price: it.rate || 0, 'Stock Value': Math.max(0, it.stock) * (Number(it.rate) || 0) }));
          const ws = XLSX.utils.json_to_sheet(rows);
          const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Stock');
          XLSX.writeFile(wb, 'Jogur_Procurement_Stock_Report.xlsx');
        }}>⬇ Export Stock Report (Excel)</button>
        <button className="btn" style={{ borderRadius: 99 }} onClick={() => {
          const rows = movements.map((m) => ({ Date: fmtDate(m.when), Item: m.itemName, SKU: m.sku, Type: m.type,
            Qty: m.qty, UOM: m.uom, Project: m.project || '', Vendor: m.vendor || '', Location: m.location || '', By: m.by, Note: m.note || '' }));
          const ws = XLSX.utils.json_to_sheet(rows);
          const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Movements');
          XLSX.writeFile(wb, 'Jogur_Procurement_Movements.xlsx');
        }}>⬇ Export Movements (Excel)</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginTop: 18 }}>
        {[['Total SKUs', items.length], ['Stock value', inr(stockValue)], ['Received entries', movements.filter((m) => m.type === 'Received').length],
          ['Issued entries', movements.filter((m) => m.type === 'Issued').length], ['Returns', movements.filter((m) => m.type === 'Returned').length],
          ['Damaged', movements.filter((m) => m.type === 'Damaged').length]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
      </div>
    </div>}

    {sub === 'BOM Details' && (!selectedBom
      ? <div className="card"><p className="muted">Select a BOM from Procurement BOMs to see details.</p>
          <button className="btn primary" style={{ borderRadius: 99 }} onClick={() => setSub('Procurement BOMs')}>Go to Procurement BOMs</button></div>
      : <div className="card">
          <div className="spread"><span><h3 style={{ margin: 0 }}>{selectedBom.code} — {selectedBom.proj.client_name}</h3>
            <small className="muted">{selectedBom.type} · {selectedBom.kind} · Approval: {selectedBom.approval?.status || 'draft'}
              {selectedBom.required_date ? ` · Required ${fmtDate(selectedBom.required_date)}` : ''}</small></span>
            <button className="btn" style={{ borderRadius: 99 }} onClick={() => setTab('technical')}>Open in Technical Design</button></div>
          <div style={{ overflowX: 'auto', marginTop: 14 }}><table>
            <thead><tr><th>Item</th><th>Specification</th><th>Required Qty</th><th>Stock Available</th><th>Shortage</th></tr></thead>
            <tbody>{(selectedBom.rows || []).map((r, i) => {
              const cat = withStock.find((it) => it.name.toLowerCase() === (r.material || '').toLowerCase());
              const stock = cat ? cat.stock : 0;
              const shortage = Math.max(0, (Number(r.qty) || 0) - stock);
              return <tr key={r.id || i}><td><b>{r.material}</b></td><td>{r.specification || '—'}</td>
                <td>{r.qty} {r.unit || 'Nos'}</td><td>{stock} {r.unit || 'Nos'}</td>
                <td style={{ color: shortage ? '#ff7b72' : '#00c9a7', fontWeight: 700 }}>{shortage || '—'}</td></tr>;
            })}</tbody></table></div>
          {(selectedBom.rows || []).length === 0 && <p className="muted">No items in this BOM.</p>}
        </div>)}
  </>);
}
