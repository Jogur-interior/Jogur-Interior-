import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from './lib/supabaseClient';
import { uid, fmtDate } from './lib/utils';
import { askDelete } from './lib/deleteConfirm';
import { moveToDeleted } from './lib/trash';
import { downloadRfqPdf } from './lib/pdf';

const SUBS = ['Dashboard', 'All Items', 'Material Issuance', 'Stock Movements', 'Replenishment',
  'Locations', 'Procurement BOMs', 'Receiving History', 'Returns & Damage', 'Tools & Consumables', 'Reports', 'BOM Details'];
const inr = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function Procurement({ data, loadData, setNotice, setError, isAdmin, profile, setTab }) {
  const [sub, setSubState] = useState(() => { try { return localStorage.getItem('ji-store-sub') || 'Dashboard'; } catch { return 'Dashboard'; } });
  const setSub = (v) => { setSubState(v); try { localStorage.setItem('ji-store-sub', v); } catch { /* ignore */ } };
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [moveFilter, setMoveFilter] = useState('All');
  const [selectedBom, setSelectedBom] = useState(null);
  const [overrides, setOverrides] = useState({});
  const adminProfile = [...(data.profiles || [])].filter((x) => x.is_admin).sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))[0];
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
    const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', adminProfile.id).single();
    const { error } = await supabase.from('profiles')
      .update({ permissions: { ...(latest?.permissions || perms), [key]: next } }).eq('id', adminProfile.id);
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
    if (!Number(form.qty) || (type !== 'Adjustment' && Number(form.qty) < 0)) { setError(type === 'Adjustment' ? 'Enter quantity. Use minus number to reduce stock, e.g. -5.' : 'Enter quantity.'); return; }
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
        <td><span className="row" style={{ flexWrap: 'nowrap' }}>
          <button className="btn" title="Edit entry" onClick={() => setEditMove({ ...m })}>✎</button>
          {isAdmin && <button className="btn danger" title="Delete entry" onClick={async () => {
          if (await askDelete({ title: 'Delete Entry', message: `Delete this ${m.type} entry for ${m.itemName}? Stock will change.`, confirmLabel: 'Delete' }))
            saveKey('procurement_movements', movements.filter((x) => x.id !== m.id), 'Entry deleted.');
        }}>🗑</button>}</span></td>
      </tr>)}</tbody></table></div>
      {list.length === 0 && <p className="muted">No entries yet.</p>}
    </div>);

  const [locForm, setLocForm] = useState({ name: '', type: 'Warehouse' });
  const [toolForm, setToolForm] = useState({ name: '', qty: '', location: '', status: 'Available' });
  const [editMove, setEditMove] = useState(null);
  const [replView, setReplView] = useState('Alerts');
  const [replSearch, setReplSearch] = useState('');
  const [replType, setReplType] = useState('All Types');
  const [replStatus, setReplStatus] = useState('All Status');
  const [moveSearch, setMoveSearch] = useState('');
  const [moveLoc, setMoveLoc] = useState('All Locations');
  const [moveUser, setMoveUser] = useState('All Users');
  const [locView, setLocView] = useState('Warehouses');
  const [editLoc, setEditLoc] = useState(null);
  const [pbomSearch, setPbomSearch] = useState('');
  const [pbomStatus, setPbomStatus] = useState('All Statuses');
  const [recvView, setRecvView] = useState('Receiving History');
  const [retView, setRetView] = useState('Pending');
  const [toolView, setToolView] = useState('Tool Loans');
  const [reportItem, setReportItem] = useState('');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [bomView, setBomView] = useState('BOM View');
  const [bomSearch, setBomSearch] = useState('');
  const acks = overrides.procurement_alert_acks || perms.procurement_alert_acks || {};

  return (<>
    <h1 style={{ marginBottom: 4 }}>Store & Inventory Management</h1>
    <p className="muted" style={{ marginTop: 0 }}>▦ Inventory · Items come automatically from Item Catalog. Stock changes only from your receiving / issuance entries.</p>
    <div className="row" style={{ marginBottom: 18, borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
      {SUBS.map((t) => {
        const badge = t === 'Dashboard' ? outStock.length + lowStock.length
          : t === 'Replenishment' ? lowStock.length + outStock.length
          : t === 'Receiving History' ? movements.filter((m) => m.type === 'Received').length : 0;
        return <button key={t} className="btn"
          style={{ border: 'none', background: 'transparent', borderRadius: 0, padding: '8px 10px',
            color: sub === t ? '#ff5c8a' : 'var(--muted)', fontWeight: sub === t ? 800 : 500,
            borderBottom: sub === t ? '2px solid #e91e63' : '2px solid transparent' }}
          onClick={() => setSub(t)}>{t}{badge ? <span className="chip" style={{ margin: '0 0 0 6px', background: '#ff9800', color: '#111', border: 'none', fontWeight: 800 }}>{badge}</span> : null}</button>;
      })}
    </div>
    {editMove && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 140, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setEditMove(null)}>
        <div className="card" style={{ width: 'min(480px,100%)' }} onClick={(e) => e.stopPropagation()}>
          <h3 style={{ marginTop: 0 }}>Edit {editMove.type} entry</h3>
          <p className="muted">{editMove.itemName} · {fmtDate(editMove.when)}</p>
          <div className="form-grid">
            <span><label>Quantity</label><input type="number" value={editMove.qty}
              onChange={(e) => setEditMove({ ...editMove, qty: e.target.value })} /></span>
            <span><label>Location</label>
              <select value={editMove.location || ''} onChange={(e) => setEditMove({ ...editMove, location: e.target.value })}>
                <option value="">Select location</option>
                {locations.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}</select></span>
            <span><label>Project</label><input value={editMove.project || ''}
              onChange={(e) => setEditMove({ ...editMove, project: e.target.value })} /></span>
            <span><label>Note</label><input value={editMove.note || ''}
              onChange={(e) => setEditMove({ ...editMove, note: e.target.value })} /></span>
          </div>
          <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
            <button className="btn" style={{ borderRadius: 99 }} onClick={() => setEditMove(null)}>Cancel</button>
            <button className="btn primary" style={{ borderRadius: 99 }} onClick={async () => {
              if (!(Number(editMove.qty) > 0)) { setError('Enter quantity.'); return; }
              if (await saveKey('procurement_movements',
                movements.map((m) => m.id === editMove.id ? { ...editMove, qty: Number(editMove.qty) } : m), 'Entry updated ✅'))
                setEditMove(null);
            }}>Save</button>
          </div>
        </div>
      </div>)}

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
        <thead><tr><th>Item</th><th>SKU</th><th>Category</th><th>Material Type</th><th>Brand</th><th>UOM</th><th>Stock</th><th>Status</th><th>Price</th><th>Edit</th></tr></thead>
        <tbody>{withStock.filter((it) => (!catFilter || it.category === catFilter)
          && (!search || JSON.stringify(it).toLowerCase().includes(search.toLowerCase())))
          .map((it) => <tr key={it.id}>
            <td><b>{it.name}</b>{it.dimensions && <small className="muted" style={{ display: 'block' }}>{it.dimensions}</small>}</td>
            <td>{it.sku || '—'}</td><td>{it.category || '—'}</td><td>{it.materialType || '—'}</td>
            <td>{it.brand || '—'}</td><td>{it.uom || 'Nos'}</td><td><b>{it.stock}</b></td>
            <td><span className="chip" style={{ margin: 0, color: it.stock <= 0 ? '#ff7b72' : it.stock <= (Number(it.minOrderQty) || 5) ? '#ffb74d' : '#00c9a7' }}>
              {it.stock <= 0 ? 'Out of stock' : it.stock <= (Number(it.minOrderQty) || 5) ? 'Low stock' : 'In stock'}</span></td>
            <td>{it.rate ? inr(it.rate) : '—'}</td>
            <td><button className="btn" title="Adjust stock" onClick={() => { setForm({ ...form, itemId: it.id }); setSub('Stock Movements'); }}>✎ Stock</button></td>
          </tr>)}</tbody></table></div>
        {items.length === 0 && <p className="muted">No items yet. Create an item in Technical Design → Item Catalog — it will come here automatically.</p>}
      </div>
    </>}

    {sub === 'Material Issuance' && <>{movementForm('Issued', { project: true })}
      <h3>Issuance history</h3>{movementTable(movements.filter((m) => m.type === 'Issued'))}</>}

    {sub === 'Stock Movements' && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 16 }}>
        {[['Total Transactions', movements.length, 'All entries'],
          ['Inward', movements.filter((m) => m.type === 'Received').length, 'Stock received'],
          ['Outward', movements.filter((m) => m.type === 'Issued').length, 'Stock consumed'],
          ['Adjustments', movements.filter((m) => m.type === 'Adjustment').length, 'Manual changes']]
          .map(([label, value, sub2]) => <div key={label} className="card"><small className="muted">{label}</small>
            <div className="big">{value}</div><small className="muted">{sub2}</small></div>)}
      </div>
      {movementForm('Adjustment')}
      <div className="row" style={{ marginBottom: 14 }}>
        <input placeholder="🔍 Search by SKU or name..." value={moveSearch} style={{ flex: 2, minWidth: 200 }}
          onChange={(e) => setMoveSearch(e.target.value)} />
        <select value={moveFilter} onChange={(e) => setMoveFilter(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option value="All">All Types</option>
          {['Received', 'Issued', 'Returned', 'Damaged', 'Adjustment'].map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={moveLoc} onChange={(e) => setMoveLoc(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option>All Locations</option>
          {locations.map((l) => <option key={l.id}>{l.name}</option>)}
        </select>
        <select value={moveUser} onChange={(e) => setMoveUser(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option>All Users</option>
          {[...new Set(movements.map((m) => m.by).filter(Boolean))].map((u) => <option key={u}>{u}</option>)}
        </select>
      </div>
      {movementTable(movements.filter((m) => (moveFilter === 'All' || m.type === moveFilter)
        && (moveLoc === 'All Locations' || m.location === moveLoc)
        && (moveUser === 'All Users' || m.by === moveUser)
        && (!moveSearch || `${m.itemName} ${m.sku}`.toLowerCase().includes(moveSearch.toLowerCase()))))}
    </>}

    {sub === 'Replenishment' && <>
      <h2 style={{ marginBottom: 4 }}>Replenishment</h2>
      <p className="muted" style={{ marginTop: 0 }}>Detect shortages, raise replenishment orders, and hand off to procurement.</p>
      <div className="row" style={{ marginBottom: 16 }}>
        {['Alerts', 'Orders'].map((t) => <button key={t} className={'btn' + (replView === t ? ' primary' : '')}
          style={{ borderRadius: 99 }} onClick={() => setReplView(t)}>{t === 'Alerts' ? '🔔 ' : '🧾 '}{t}
          {t === 'Alerts' && (lowStock.length + outStock.length) ? ` (${lowStock.length + outStock.length})` : ''}</button>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14, marginBottom: 16 }}>
        {[['Critical Alerts', outStock.length, 'Out of stock items'],
          ['Low Stock Warnings', lowStock.length, 'Below reorder level'],
          ['Overstock Alerts', withStock.filter((it) => it.stock > (Number(it.minOrderQty) || 0) * 5 && it.minOrderQty).length, 'Above max level']]
          .map(([label, value, sub2]) => <div key={label} className="card"><small className="muted">{label}</small>
            <div className="big">{value}</div><small className="muted">{sub2}</small></div>)}
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        <input placeholder="🔍 Search by item name or SKU..." value={replSearch} style={{ flex: 2, minWidth: 200 }}
          onChange={(e) => setReplSearch(e.target.value)} />
        <select value={replType} onChange={(e) => setReplType(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option>All Types</option><option>Out of Stock</option><option>Low Stock</option>
        </select>
        <select value={replStatus} onChange={(e) => setReplStatus(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option>All Status</option><option>Unacknowledged</option><option>Acknowledged</option>
        </select>
      </div>
      {replView === 'Alerts' ? <>
        <h3>Stock Alerts</h3>
        <div className="card"><div style={{ overflowX: 'auto' }}><table>
          <thead><tr><th>Alert Type</th><th>Item</th><th>Free Stock</th><th>Reorder Level</th><th>Status</th><th>Acknowledged By</th><th>Actions</th></tr></thead>
          <tbody>{[...outStock, ...lowStock]
            .filter((it) => (!replSearch || `${it.name} ${it.sku || ''}`.toLowerCase().includes(replSearch.toLowerCase()))
              && (replType === 'All Types' || (replType === 'Out of Stock' ? it.stock <= 0 : it.stock > 0))
              && (replStatus === 'All Status' || (replStatus === 'Acknowledged' ? acks[it.id] : !acks[it.id])))
            .map((it) => <tr key={it.id}>
              <td><span className="chip" style={{ margin: 0, background: it.stock <= 0 ? '#e91e63' : '#ff9800', color: it.stock <= 0 ? '#fff' : '#111', border: 'none', fontWeight: 800 }}>
                {it.stock <= 0 ? 'Out of Stock' : 'Low Stock'}</span></td>
              <td><b>{it.name}</b><small className="muted" style={{ display: 'block' }}>{it.sku || ''}</small></td>
              <td>{Math.max(0, it.stock)} {it.uom || 'Nos'} free</td>
              <td>{it.minOrderQty || 5} {it.uom || 'Nos'}</td>
              <td><span className="chip" style={{ margin: 0, color: acks[it.id] ? '#00c9a7' : '#ffb74d' }}>
                {acks[it.id] ? 'Acknowledged' : 'Unacknowledged'}</span></td>
              <td>{acks[it.id] ? `${acks[it.id].by}` : '—'}</td>
              <td><button className="btn" style={{ borderRadius: 99 }} onClick={() =>
                saveKey('procurement_alert_acks', { ...acks, [it.id]: acks[it.id] ? undefined : { by: actor, when: new Date().toISOString() } },
                  acks[it.id] ? 'Alert reopened.' : 'Alert acknowledged ✅')}>
                {acks[it.id] ? 'Reopen' : 'Acknowledge'}</button></td>
            </tr>)}</tbody></table></div>
          {items.length === 0 && <p className="muted">No items yet — catalog items will come here automatically.</p>}
          {items.length > 0 && outStock.length + lowStock.length === 0 && <p className="muted">No stock alerts. All items are in stock.</p>}
        </div>
      </> : <div className="card"><div style={{ overflowX: 'auto' }}><table>
        <thead><tr><th>Item</th><th>Stock</th><th>Reorder Level</th><th>Suggested order</th><th>Vendor</th><th>Status</th></tr></thead>
        <tbody>{[...outStock, ...lowStock].map((it) => {
          const need = Math.max((Number(it.minOrderQty) || 10) * 2 - it.stock, Number(it.minOrderQty) || 10);
          const pack = Number(it.unitsPerPack) || 0;
          const suggested = pack ? Math.ceil(need / pack) * pack : need;
          return <tr key={it.id}><td><b>{it.name}</b><small className="muted" style={{ display: 'block' }}>{it.sku || ''}</small></td>
            <td>{it.stock} {it.uom || 'Nos'}</td><td>{it.minOrderQty || 5}</td>
            <td><b>{suggested} {it.uom || 'Nos'}</b>{pack ? <small className="muted" style={{ display: 'block' }}>{suggested / pack} × {it.purchaseUom || 'pack'} of {pack}</small> : null}</td>
            <td>{it.vendor || (it.preferredVendors || []).filter(Boolean).join(', ') || '—'}</td>
            <td><span className="chip" style={{ margin: 0, color: acks[it.id] ? '#00c9a7' : '#ffb74d' }}>{acks[it.id] ? 'In Progress' : 'To Order'}</span></td></tr>;
        })}</tbody></table></div>
        {outStock.length + lowStock.length === 0 && <p className="muted">No replenishment orders needed.</p>}
      </div>}
    </>}

    {sub === 'Locations' && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 16 }}>
        {[['Total Warehouses', locations.filter((l) => l.type === 'Warehouse').length],
          ['Total Locations', locations.length],
          ['Total Capacity', locations.reduce((sum, l) => sum + (Number(l.capacity) || 0), 0)],
          ['Locations In Use', locations.filter((l) => movements.some((m) => m.location === l.name)).length]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        {['Warehouses', 'All Locations', 'Stock by Location'].map((t) =>
          <button key={t} className={'btn' + (locView === t ? ' primary' : '')} style={{ borderRadius: 99 }}
            onClick={() => setLocView(t)}>{t}</button>)}
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Add location</h3>
        <div className="form-grid">
          <span><label>Location name *</label>
            <input value={locForm.name} onChange={(e) => setLocForm({ ...locForm, name: e.target.value })} placeholder="e.g. Main Warehouse" /></span>
          <span><label>Type</label>
            <select value={locForm.type} onChange={(e) => setLocForm({ ...locForm, type: e.target.value })}>
              {['Warehouse', 'Factory', 'Site', 'Office'].map((t) => <option key={t}>{t}</option>)}</select></span>
          <span><label>Capacity</label>
            <input type="number" value={locForm.capacity || ''} onChange={(e) => setLocForm({ ...locForm, capacity: e.target.value })} placeholder="0" /></span>
        </div>
        <button className="btn primary" style={{ marginTop: 14, borderRadius: 99 }} onClick={async () => {
          if (!locForm.name.trim()) { setError('Type location name.'); return; }
          if (await saveKey('procurement_locations', [...locations, { id: uid(), ...locForm, name: locForm.name.trim() }], 'Location added ✅'))
            setLocForm({ name: '', type: 'Warehouse', capacity: '' });
        }}>+ Add Location</button>
      </div>
      <div className="card">
        {locations.length === 0 ? <p className="muted">No locations yet. Add your warehouse / site above.</p>
          : locations.filter((l) => locView !== 'Warehouses' || l.type === 'Warehouse').map((l) => {
            const qty = movements.filter((m) => m.location === l.name)
              .reduce((s, m) => s + (['Received', 'Returned', 'Adjustment'].includes(m.type) ? Number(m.qty) || 0 : -(Number(m.qty) || 0)), 0);
            return <div key={l.id} className="spread" style={{ padding: '12px 0', borderBottom: '1px dashed var(--border)' }}>
              <span><b>🏭 {l.name}</b> <span className="chip" style={{ margin: 0, color: '#00c9a7' }}>Active</span>
                <small className="muted" style={{ display: 'block' }}>{l.type} · Capacity {l.capacity || 0} · net stock qty {qty}</small>
                {editLoc?.id === l.id && <span className="row" style={{ marginTop: 10 }}>
                  <input value={editLoc.name} style={{ width: 180 }} onChange={(e) => setEditLoc({ ...editLoc, name: e.target.value })} />
                  <select value={editLoc.type} style={{ width: 'auto' }} onChange={(e) => setEditLoc({ ...editLoc, type: e.target.value })}>
                    {['Warehouse', 'Factory', 'Site', 'Office'].map((t) => <option key={t}>{t}</option>)}</select>
                  <input type="number" value={editLoc.capacity || ''} style={{ width: 110 }} placeholder="Capacity"
                    onChange={(e) => setEditLoc({ ...editLoc, capacity: e.target.value })} />
                  <button className="btn primary" style={{ borderRadius: 99 }} onClick={async () => {
                    if (await saveKey('procurement_locations', locations.map((x) => x.id === l.id ? editLoc : x), 'Location updated ✅')) setEditLoc(null);
                  }}>Save</button>
                  <button className="btn" style={{ borderRadius: 99 }} onClick={() => setEditLoc(null)}>Cancel</button>
                </span>}</span>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
              <button className="btn" title="Edit location" onClick={() => setEditLoc({ ...l })}>✎</button>
              {isAdmin && <button className="btn danger" onClick={async () => {
                if (await askDelete({ title: 'Delete Location', message: `Delete location ${l.name}?`, confirmLabel: 'Delete' }))
                  saveKey('procurement_locations', locations.filter((x) => x.id !== l.id), 'Location deleted.');
              }}>🗑</button>}</span>
            </div>;
          })}
      </div>
    </>}

    {sub === 'Procurement BOMs' && <>
      <h2 style={{ marginBottom: 12 }}>Procurement BOMs</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14, marginBottom: 16 }}>
        {[['Draft BOMs', boms.filter((b) => !b.approval?.status || b.approval.status === 'draft').length],
          ['Pending approval (all)', boms.filter((b) => b.approval?.status === 'pending').length],
          ['Approved', approvedBoms.length],
          ['Pending IROs', boms.filter((b) => b.approval?.status === 'pending').length],
          ['Total Items', boms.reduce((sum, b) => sum + (b.rows || []).length, 0)]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <b>IRO Handoff Queue</b>
        <p className="muted" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>Inventory Replenishment Orders sent to procurement appear below — convert one into a Procurement BOM.
          Use <b>Create Manual BOM</b> in Technical Design to start a Procurement BOM without an IRO for ad-hoc stock orders.</p>
        <button className="btn primary" style={{ marginTop: 12, borderRadius: 99 }} onClick={() => setTab('technical')}>Create Manual BOM</button>
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        <input placeholder="🔍 Search by BOM number..." value={pbomSearch} style={{ flex: 2, minWidth: 200 }}
          onChange={(e) => setPbomSearch(e.target.value)} />
        <select value={pbomStatus} onChange={(e) => setPbomStatus(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
          <option>All Statuses</option>
          {['draft', 'pending', 'approved', 'rejected'].map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <div className="card"><div style={{ overflowX: 'auto' }}><table>
        <thead><tr><th>BOM Number</th><th>Created Date</th><th>Created By</th><th>Status</th><th>Items Count</th><th>Type</th><th>Trigger Source</th><th>Actions</th></tr></thead>
        <tbody>{boms.filter((b) => (!pbomSearch || `${b.code} ${b.proj.client_name}`.toLowerCase().includes(pbomSearch.toLowerCase()))
          && (pbomStatus === 'All Statuses' || (b.approval?.status || 'draft') === pbomStatus))
          .map((b) => <tr key={b.id}>
            <td><b>{b.code}</b><small className="muted" style={{ display: 'block' }}>{b.proj.client_name}</small></td>
            <td>{fmtDate(b.created_at)}</td><td>{b.created_by || '—'}</td>
            <td><span className="chip" style={{ margin: 0, color: b.approval?.status === 'approved' ? '#00c9a7' : b.approval?.status === 'rejected' ? '#ff7b72' : '#ffb74d' }}>
              {(b.approval?.status || 'draft').toUpperCase()}</span></td>
            <td>{(b.rows || []).length} items</td><td>{b.type}</td><td>{b.kind === 'Additional' ? 'Manual' : 'Auto'}</td>
            <td><span className="row" style={{ flexWrap: 'nowrap' }}>
              <button className="btn" title="View" onClick={() => { setSelectedBom(b); setSub('BOM Details'); }}>👁</button>
              <button className="btn" title="Edit in Technical Design" onClick={() => setTab('technical')}>✎</button>
            </span></td>
          </tr>)}</tbody></table></div>
        {boms.length === 0 && <p className="muted">No BOMs yet. BOMs created in Technical Design will show here.</p>}
      </div>
    </>}

    {sub === 'Receiving History' && <>
      <h2 style={{ marginBottom: 4 }}>Receiving</h2>
      <p className="muted" style={{ marginTop: 0 }}>Receive items against purchase orders, put away vendor replacements, resolve excess, triage incoming QC failures, and review past receipts.</p>
      <div className="row" style={{ marginBottom: 16 }}>
        {['Pending Receipt', 'Replacements', 'Incoming QC Failures', 'Excess', 'Receiving History'].map((t) =>
          <button key={t} className={'btn' + (recvView === t ? ' primary' : '')} style={{ borderRadius: 99 }}
            onClick={() => setRecvView(t)}>{t}</button>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 16 }}>
        {[['Pending POs', approvedBoms.length], ['Overdue', approvedBoms.filter((b) => b.required_date && b.required_date < new Date().toISOString().slice(0, 10)).length],
          ['Items Pending', approvedBoms.reduce((sum, b) => sum + (b.rows || []).length, 0)],
          ['Total Value', inr(movements.filter((m) => m.type === 'Received').reduce((sum, m) => {
            const it = items.find((x) => x.id === m.itemId); return sum + (Number(m.qty) || 0) * (Number(it?.rate) || 0); }, 0))]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
      </div>
      {recvView !== 'Receiving History' && <div className="card" style={{ marginBottom: 16 }}>
        <p className="muted" style={{ margin: 0 }}>No {recvView.toLowerCase()} entries yet. Receiving entries you save below will show in Receiving History.</p></div>}
      {movementForm('Received', { vendor: true })}
      <h3>Receiving history</h3>{movementTable(movements.filter((m) => m.type === 'Received'))}</>}

    {sub === 'Returns & Damage' && <>
      <h2 style={{ marginBottom: 4 }}>Returns & Damage</h2>
      <p className="muted" style={{ marginTop: 0 }}>Receive returned and damaged material, restock or quarantine, and manage write-offs.</p>
      <div className="row" style={{ marginBottom: 16 }}>
        {['Pending', 'Damage', 'Returns'].map((t) =>
          <button key={t} className={'btn' + (retView === t ? ' primary' : '')} style={{ borderRadius: 99 }}
            onClick={() => setRetView(t)}>{t}</button>)}
      </div>
      {movements.filter((m) => ['Returned', 'Damaged'].includes(m.type)).length === 0 &&
        <div className="card" style={{ marginBottom: 16, textAlign: 'center', padding: 34 }}>
          <b>Awaiting Receipt</b>
          <p className="muted">No pending dispositions. Returns awaiting warehouse processing will appear here.</p>
        </div>}
      {movementForm('Returned', { project: true })}
      {movementForm('Damaged', { project: true })}
      <h3>Returns & damage history</h3>
      {movementTable(movements.filter((m) => ['Returned', 'Damaged'].includes(m.type)))}
    </>}

    {sub === 'Tools & Consumables' && <>
      <h2 style={{ marginBottom: 4 }}>Tools & Consumables</h2>
      <p className="muted" style={{ marginTop: 0 }}>Issue returnable machinery to carpenters and electricians, track returns and overdue tools, and issue consumables to workers.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 16 }}>
        {[['Out on Loan', tools.filter((t) => t.status === 'Issued').length],
          ['Overdue', tools.filter((t) => t.status === 'Issued').length],
          ['Under Repair', tools.filter((t) => t.status === 'Under repair').length],
          ['Available', tools.filter((t) => t.status === 'Available').length]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
      </div>
      <div className="row" style={{ marginBottom: 16 }}>
        {['Tool Loans', 'Asset Register', 'Consumables', 'Workers'].map((t) =>
          <button key={t} className={'btn' + (toolView === t ? ' primary' : '')} style={{ borderRadius: 99 }}
            onClick={() => setToolView(t)}>{t}</button>)}
      </div>
      {tools.length === 0 && <div className="card" style={{ marginBottom: 16, textAlign: 'center', padding: 34 }}>
        <b>No tool loans</b><p className="muted">Issue a tool to a carpenter or electrician to start tracking returns.</p></div>}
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
              <span><b>{t.name}</b><small className="muted" style={{ display: 'block' }}>Qty {t.qty || 0} · {t.location || 'No location'}</small>
                <select value={t.status} style={{ width: 'auto', marginTop: 8, borderRadius: 99 }}
                  onChange={(e) => saveKey('procurement_tools', tools.map((x) => x.id === t.id ? { ...x, status: e.target.value } : x), 'Tool status updated ✅')}>
                  {['Available', 'Issued', 'Under repair', 'Damaged'].map((st) => <option key={st}>{st}</option>)}
                </select></span>
              {isAdmin && <button className="btn danger" onClick={async () => {
                if (await askDelete({ title: 'Delete Tool', message: `Delete ${t.name}?`, confirmLabel: 'Delete' }))
                  saveKey('procurement_tools', tools.filter((x) => x.id !== t.id), 'Tool deleted.');
              }}>🗑</button>}
            </div>)}
      </div>
    </>}

    {sub === 'Reports' && <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>📊 Generate Reports</h3>
        <p className="muted">Select a report type and configure filters to generate comprehensive inventory insights</p>
        <div className="form-grid">
          <span><label>Report Type</label>
            <select><option>Stock Ledger Report</option><option>Stock Report</option><option>Material Issuance Report</option></select></span>
          <span><label>Select Item</label>
            <select value={reportItem} onChange={(e) => setReportItem(e.target.value)}>
              <option value="">Choose an item...</option>
              {items.map((it) => <option key={it.id} value={it.id}>{it.name}{it.sku ? ` (${it.sku})` : ''}</option>)}
            </select></span>
          <span><label>Date Range — From</label>
            <input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} /></span>
          <span><label>To</label>
            <input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} /></span>
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn primary" style={{ borderRadius: 99 }} onClick={() => {
            const rows = withStock.map((it) => ({ Item: it.name, SKU: it.sku || '', Category: it.category || '',
              'Material Type': it.materialType || '', Brand: it.brand || '', UOM: it.uom || 'Nos',
              Stock: it.stock, Price: it.rate || 0, 'Stock Value': Math.max(0, it.stock) * (Number(it.rate) || 0) }));
            const ws = XLSX.utils.json_to_sheet(rows);
            const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Stock');
            XLSX.writeFile(wb, 'Jogur_Store_Stock_Report.xlsx');
          }}>⬇ Export Stock Report (Excel)</button>
          <button className="btn" style={{ borderRadius: 99 }} onClick={() => {
            const rows = movements.map((m) => ({ Date: fmtDate(m.when), Item: m.itemName, SKU: m.sku, Type: m.type,
              Qty: m.qty, UOM: m.uom, Project: m.project || '', Vendor: m.vendor || '', Location: m.location || '', By: m.by, Note: m.note || '' }));
            const ws = XLSX.utils.json_to_sheet(rows);
            const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Movements');
            XLSX.writeFile(wb, 'Jogur_Store_Movements.xlsx');
          }}>⬇ Export Movements (Excel)</button>
        </div>
        {!reportItem
          ? <div style={{ textAlign: 'center', padding: '34px 12px' }}><div style={{ fontSize: 42, opacity: .5 }}>⬡</div>
              <p className="muted">Please select an item to view its stock ledger</p></div>
          : movementTable(movements.filter((m) => m.itemId === reportItem
              && (!reportFrom || m.when.slice(0, 10) >= reportFrom)
              && (!reportTo || m.when.slice(0, 10) <= reportTo)))}
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Material Issuance Report</h3>
        <p className="muted">Track material requests approved and issued by inventory team</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 16 }}>
          {[['Total Requests', movements.filter((m) => m.type === 'Issued').length],
            ['Total Items Issued', movements.filter((m) => m.type === 'Issued').reduce((sum, m) => sum + (Number(m.qty) || 0), 0)],
            ['Avg Processing Time', '—'],
            ['Fulfillment Rate', movements.filter((m) => m.type === 'Issued').length ? Math.round((movements.filter((m) => m.type === 'Issued').length / Math.max(1, movements.length)) * 100) + '%' : '—']]
            .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
        </div>
        {movementTable(movements.filter((m) => m.type === 'Issued'))}
      </div>
    </>}

    {sub === 'BOM Details' && <>
      <h2 style={{ marginBottom: 4 }}>BOM Details</h2>
      <p className="muted" style={{ marginTop: 0 }}>View which items are included in each BOM and track stock reservations</p>
      {(() => {
        const allRows = boms.flatMap((b) => (b.rows || []).map((r) => ({ ...r, bom: b })));
        const uniqueItems = new Set(allRows.map((r) => (r.material || '').toLowerCase())).size;
        const totalCost = allRows.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
        const shortageRows = allRows.filter((r) => {
          const cat = withStock.find((it) => it.name.toLowerCase() === (r.material || '').toLowerCase());
          return (Number(r.qty) || 0) > (cat ? cat.stock : 0);
        });
        const procuredPct = allRows.length ? Math.round(((allRows.length - shortageRows.length) / allRows.length) * 100) : 100;
        const shownBoms = boms.filter((b) => !bomSearch
          || `${b.code} ${b.proj.client_name} ${(b.rows || []).map((r) => r.material).join(' ')}`.toLowerCase().includes(bomSearch.toLowerCase()));
        return (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14, marginBottom: 16 }}>
            {[['Total BOMs', boms.length, `${boms.length} Technical, ${boms.filter((b) => b.workflow === 'in_procurement').length} in Procurement`],
              ['Items in BOMs', uniqueItems, 'Unique items across all BOMs'],
              ['Total Project Cost', inr(totalCost), ''],
              ['Materials Procured', procuredPct + '%', `${100 - procuredPct}% still needed`],
              ['Items Reserved', allRows.length - shortageRows.length, 'Stock reservations active'],
              ['Items with Shortage', shortageRows.length, 'Need procurement']]
              .map(([label, value, sub2]) => <div key={label} className="card"><small className="muted">{label}</small>
                <div className="big">{value}</div><small className="muted">{sub2}</small></div>)}
          </div>
          <div className="row" style={{ marginBottom: 14 }}>
            <input placeholder="🔍 Search BOMs or items..." value={bomSearch} style={{ flex: 2, minWidth: 200 }}
              onChange={(e) => setBomSearch(e.target.value)} />
            <button className="btn" style={{ borderRadius: 99 }} onClick={() => {
              const rows = shownBoms.map((b) => ({ BOM: b.code, Project: b.proj.client_name, Type: b.type,
                Items: (b.rows || []).length, Status: b.approval?.status || 'draft',
                Cost: (b.rows || []).reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0) }));
              const ws = XLSX.utils.json_to_sheet(rows);
              const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'BOM Details');
              XLSX.writeFile(wb, 'Jogur_BOM_Details.xlsx');
            }}>⬇ Excel</button>
          </div>
          <div className="row" style={{ marginBottom: 14 }}>
            {['BOM View', 'Item View'].map((t) =>
              <button key={t} className={'btn' + (bomView === t ? ' primary' : '')} style={{ borderRadius: 99, flex: 1 }}
                onClick={() => setBomView(t)}>{t}</button>)}
          </div>
          {bomView === 'BOM View' ? <>
            <h3>Technical Design BOMs</h3>
            <div className="card"><div style={{ overflowX: 'auto' }}><table>
              <thead><tr><th>BOM ID</th><th>Project Name</th><th>BOM Type</th><th>Items</th><th>Reserved</th><th>Procured</th><th>BOM Cost</th><th>Shortage</th><th>Status</th><th>Edit</th></tr></thead>
              <tbody>{shownBoms.map((b) => {
                const rows = b.rows || [];
                const short = rows.filter((r) => {
                  const cat = withStock.find((it) => it.name.toLowerCase() === (r.material || '').toLowerCase());
                  return (Number(r.qty) || 0) > (cat ? cat.stock : 0);
                }).length;
                const pct = rows.length ? Math.round(((rows.length - short) / rows.length) * 100) : 100;
                return <tr key={b.id}>
                  <td><button className="btn" style={{ border: 'none', background: 'transparent', color: '#ff5c8a', padding: 0 }}
                    onClick={() => setSelectedBom(selectedBom?.id === b.id ? null : b)}>{b.code}</button></td>
                  <td>{b.proj.client_name}</td>
                  <td><span className="chip" style={{ margin: 0 }}>{b.type}</span>
                    {b.kind === 'Additional' && <small className="muted" style={{ display: 'block' }}>Additional</small>}</td>
                  <td>{rows.length}</td><td>{rows.length - short || '—'}</td>
                  <td><div style={{ background: 'var(--border)', borderRadius: 99, height: 8, width: 90 }}>
                      <div style={{ background: '#00c9a7', borderRadius: 99, height: 8, width: pct + '%' }} /></div>
                    <small className="muted">{pct}% {pct === 100 ? 'Fully procured' : ''}</small></td>
                  <td>{inr(rows.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0))}</td>
                  <td style={{ color: short ? '#ff7b72' : 'inherit', fontWeight: 700 }}>{short || '—'}</td>
                  <td><span className="chip" style={{ margin: 0, color: '#00c9a7' }}>{b.approval?.status || 'active'}</span></td>
                  <td><button className="btn" title="Edit in Technical Design" onClick={() => setTab('technical')}>✎</button></td>
                </tr>;
              })}</tbody></table></div>
              {boms.length === 0 && <p className="muted">No BOMs yet. BOMs created in Technical Design will show here.</p>}
            </div>
            {selectedBom && <div className="card" style={{ marginTop: 16 }}>
              <div className="spread"><h3 style={{ margin: 0 }}>{selectedBom.code} — {selectedBom.proj.client_name}</h3>
                <button className="btn" style={{ borderRadius: 99 }} onClick={() => setTab('technical')}>✎ Edit BOM</button></div>
              <div style={{ overflowX: 'auto', marginTop: 12 }}><table>
                <thead><tr><th>Item</th><th>Specification</th><th>Required Qty</th><th>Stock Available</th><th>Shortage</th></tr></thead>
                <tbody>{(selectedBom.rows || []).map((r, i) => {
                  const cat = withStock.find((it) => it.name.toLowerCase() === (r.material || '').toLowerCase());
                  const stock = cat ? cat.stock : 0;
                  const shortage = Math.max(0, (Number(r.qty) || 0) - stock);
                  return <tr key={r.id || i}><td><b>{r.material}</b></td><td>{r.specification || '—'}</td>
                    <td>{r.qty} {r.unit || 'Nos'}</td><td>{stock} {r.unit || 'Nos'}</td>
                    <td style={{ color: shortage ? '#ff7b72' : '#00c9a7', fontWeight: 700 }}>{shortage || '—'}</td></tr>;
                })}</tbody></table></div>
            </div>}
          </> : <div className="card"><div style={{ overflowX: 'auto' }}><table>
            <thead><tr><th>Item</th><th>Required in BOMs</th><th>Stock</th><th>Shortage</th></tr></thead>
            <tbody>{[...new Set(allRows.map((r) => r.material))].map((name) => {
              const required = allRows.filter((r) => r.material === name).reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
              const cat = withStock.find((it) => it.name.toLowerCase() === (name || '').toLowerCase());
              const stock = cat ? cat.stock : 0;
              return <tr key={name}><td><b>{name}</b></td><td>{required}</td><td>{stock}</td>
                <td style={{ color: required > stock ? '#ff7b72' : '#00c9a7', fontWeight: 700 }}>{Math.max(0, required - stock) || '—'}</td></tr>;
            })}</tbody></table></div>
            {allRows.length === 0 && <p className="muted">No BOM items yet.</p>}
          </div>}
        </>);
      })()}
    </>}
  </>);
}

export function PurchaseProcurement({ data, loadData, setNotice, setError, isAdmin, profile, setTab }) {
  const [sub, setSubState] = useState(() => { try { return localStorage.getItem('ji-purchase-sub') || 'Dashboard'; } catch { return 'Dashboard'; } });
  const setSub = (v) => { setSubState(v); try { localStorage.setItem('ji-purchase-sub', v); } catch { /* ignore */ } };
  const [overrides, setOverrides] = useState({});
  const [rfqForm, setRfqForm] = useState({ title: '', vendor: '', items: '', requiredDate: '', status: 'Draft' });
  const [poForm, setPoForm] = useState({ vendor: '', items: '', amount: '', expectedDate: '', status: 'Draft' });
  const [editRfq, setEditRfq] = useState(null);
  const [editPo, setEditPo] = useState(null);
  const adminProfile = [...(data.profiles || [])].filter((x) => x.is_admin).sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))[0];
  const perms = adminProfile?.permissions || {};
  const vendors = perms.master_vendors || [];
  const catalogItems = perms.master_items || [];
  const rfqs = overrides.procurement_rfqs || perms.procurement_rfqs || [];
  const pos = overrides.procurement_pos || perms.procurement_pos || [];
  const movements = perms.procurement_movements || [];
  const actor = profile?.full_name || profile?.email || 'Team';
  const boms = (data.projects || []).flatMap((proj) => (proj.data?.bom_list || []).map((b) => ({ ...b, proj })));
  const approvedBoms = boms.filter((b) => b.approval?.status === 'approved');

  async function saveKey(key, next, message) {
    if (!adminProfile) { setError('Admin profile not found. Refresh and try again.'); return false; }
    const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', adminProfile.id).single();
    const { error } = await supabase.from('profiles')
      .update({ permissions: { ...(latest?.permissions || perms), [key]: next } }).eq('id', adminProfile.id);
    if (error) { setError(error.message); return false; }
    setOverrides((o) => ({ ...o, [key]: next })); setNotice(message); loadData(); return true;
  }
  const stamp = () => new Date().toISOString().slice(0, 10).replaceAll('-', '');

  return (<>
    <h1 style={{ marginBottom: 4 }}>Procurement</h1>
    <p className="muted" style={{ marginTop: 0 }}>RFQs, purchase orders and vendors. Items come from Item Catalog, stock is in Store Management.</p>
    <div className="row" style={{ marginBottom: 18, borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
      {['Dashboard', 'RFQs', 'Purchase Orders', 'Vendors', 'Approved BOMs'].map((t) =>
        <button key={t} className="btn" style={{ border: 'none', background: 'transparent', borderRadius: 0, padding: '8px 10px',
          color: sub === t ? '#ff5c8a' : 'var(--muted)', fontWeight: sub === t ? 800 : 500,
          borderBottom: sub === t ? '2px solid #e91e63' : '2px solid transparent' }}
          onClick={() => setSub(t)}>{t}</button>)}
    </div>

    {sub === 'Dashboard' && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
        {[['Open RFQs', rfqs.filter((r) => !['Approved', 'Cancelled'].includes(r.status)).length],
          ['Purchase Orders', pos.length],
          ['PO Value', inr(pos.reduce((s, p) => s + (Number(p.amount) || 0), 0))],
          ['Vendors', vendors.length],
          ['Approved BOMs', approvedBoms.length],
          ['Catalog Items', catalogItems.length]]
          .map(([label, value]) => <div key={label} className="card"><small className="muted">{label}</small><div className="big">{value}</div></div>)}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Recent Purchase Orders</h3>
        {pos.length === 0 ? <p className="muted">No purchase orders yet. Create one in Purchase Orders tab.</p>
          : pos.slice(0, 6).map((p) => <div key={p.id} className="spread" style={{ padding: '10px 0', borderBottom: '1px dashed var(--border)' }}>
              <span><b>{p.code}</b> · {p.vendor}<small className="muted" style={{ display: 'block' }}>{p.items}</small></span>
              <span><b>{inr(p.amount)}</b> <span className="chip" style={{ margin: 0 }}>{p.status}</span></span></div>)}
      </div>
    </>}

    {sub === 'RFQs' && <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{editRfq ? 'Edit RFQ' : 'Create RFQ'}</h3>
        <div className="form-grid">
          <span><label>Title *</label><input value={(editRfq || rfqForm).title}
            onChange={(e) => editRfq ? setEditRfq({ ...editRfq, title: e.target.value }) : setRfqForm({ ...rfqForm, title: e.target.value })}
            placeholder="e.g. Plywood and laminate for Mr. Sachin" /></span>
          <span><label>Vendor</label>
            <select value={(editRfq || rfqForm).vendor}
              onChange={(e) => editRfq ? setEditRfq({ ...editRfq, vendor: e.target.value }) : setRfqForm({ ...rfqForm, vendor: e.target.value })}>
              <option value="">Select vendor</option>
              {vendors.map((v) => <option key={v.code} value={v.name}>{v.name}</option>)}</select></span>
          <span><label>Required date</label><input type="date" value={(editRfq || rfqForm).requiredDate || ''}
            onChange={(e) => editRfq ? setEditRfq({ ...editRfq, requiredDate: e.target.value }) : setRfqForm({ ...rfqForm, requiredDate: e.target.value })} /></span>
          <span><label>Status</label>
            <select value={(editRfq || rfqForm).status}
              onChange={(e) => editRfq ? setEditRfq({ ...editRfq, status: e.target.value }) : setRfqForm({ ...rfqForm, status: e.target.value })}>
              {['Draft', 'Sent', 'Quoted', 'Approved', 'Cancelled'].map((t) => <option key={t}>{t}</option>)}</select></span>
        </div>
        <label style={{ marginTop: 12 }}>Items</label>
        <textarea rows={3} value={(editRfq || rfqForm).items} placeholder="One item per line with quantity"
          onChange={(e) => editRfq ? setEditRfq({ ...editRfq, items: e.target.value }) : setRfqForm({ ...rfqForm, items: e.target.value })} />
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" style={{ borderRadius: 99 }} onClick={async () => {
            const f = editRfq || rfqForm;
            if (!f.title.trim()) { setError('Type RFQ title.'); return; }
            if (editRfq) {
              if (await saveKey('procurement_rfqs', rfqs.map((r) => r.id === editRfq.id ? editRfq : r), 'RFQ updated ✅')) setEditRfq(null);
            } else if (await saveKey('procurement_rfqs',
              [{ id: uid(), code: `RFQ-${stamp()}-${String(Math.max(0, ...rfqs.map((x) => Number((x.code || '').split('-').pop()) || 0)) + 1).padStart(3, '0')}`, ...rfqForm, by: actor, when: new Date().toISOString() }, ...rfqs], 'RFQ created ✅')) {
              setRfqForm({ title: '', vendor: '', items: '', requiredDate: '', status: 'Draft' });
            }
          }}>{editRfq ? 'Save RFQ' : '+ Create RFQ'}</button>
          {editRfq && <button className="btn" style={{ borderRadius: 99 }} onClick={() => setEditRfq(null)}>Cancel edit</button>}
        </div>
        {vendors.length === 0 && <p className="muted">No vendors yet — add vendors in Technical Design → Master Data → Vendors.</p>}
      </div>
      <div className="card"><div style={{ overflowX: 'auto' }}><table>
        <thead><tr><th>RFQ</th><th>Vendor</th><th>Items</th><th>Required</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{rfqs.map((r) => <tr key={r.id}>
          <td><b>{r.code}</b><small className="muted" style={{ display: 'block' }}>{r.title}</small>
          {r.category && <span className="chip" style={{ margin: '4px 4px 0 0' }}>{r.category}</span>}
          {(r.bomCodes || []).map((c) => <span key={c} className="chip" style={{ margin: '4px 4px 0 0' }}>{c}</span>)}</td>
          <td>{r.vendor || '—'}</td><td style={{ whiteSpace: 'pre-line' }}>{r.items || '—'}</td>
          <td>{r.requiredDate ? fmtDate(r.requiredDate) : '—'}</td>
          <td><select value={r.status} style={{ width: 'auto', borderRadius: 99 }}
            onChange={(e) => saveKey('procurement_rfqs', rfqs.map((x) => x.id === r.id ? { ...x, status: e.target.value } : x), 'RFQ status updated ✅')}>
            {['Draft', 'Sent', 'Quoted', 'Approved', 'Cancelled'].map((t) => <option key={t}>{t}</option>)}</select></td>
          <td><span className="row" style={{ flexWrap: 'nowrap' }}>
            <button className="btn" title="Download RFQ PDF" onClick={() => {
              downloadRfqPdf(r, vendors.find((v) => v.name === r.vendor));
              setNotice('RFQ PDF downloaded ✅');
            }}>PDF</button>
            <button className="btn" title="Edit RFQ" onClick={() => setEditRfq({ ...r })}>✎</button>
            <button className="btn" title="Create PO from RFQ" onClick={() => { setPoForm({ vendor: r.vendor || '', items: r.items || '', amount: '', expectedDate: r.requiredDate || '', status: 'Draft' }); setSub('Purchase Orders'); }}>PO</button>
            {isAdmin && <button className="btn danger" onClick={async () => {
              if (await askDelete({ title: 'Delete RFQ', message: `Delete ${r.code}? Admin can restore from Deleted.`, confirmLabel: 'Delete' })) {
                await moveToDeleted(data.profiles, [{ type: 'master', tab: 'Procurement · RFQ', name: r.code, payload: { key: 'procurement_rfqs', item: r } }]);
                saveKey('procurement_rfqs', rfqs.filter((x) => x.id !== r.id), 'RFQ deleted.');
              }
            }}>🗑</button>}
          </span></td>
        </tr>)}</tbody></table></div>
        {rfqs.length === 0 && <p className="muted">No RFQs yet.</p>}
      </div>
    </>}

    {sub === 'Purchase Orders' && <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{editPo ? 'Edit Purchase Order' : 'Create Purchase Order'}</h3>
        <div className="form-grid">
          <span><label>Vendor *</label>
            <select value={(editPo || poForm).vendor}
              onChange={(e) => editPo ? setEditPo({ ...editPo, vendor: e.target.value }) : setPoForm({ ...poForm, vendor: e.target.value })}>
              <option value="">Select vendor</option>
              {vendors.map((v) => <option key={v.code} value={v.name}>{v.name}</option>)}</select></span>
          <span><label>Amount ₹</label><input type="number" value={(editPo || poForm).amount}
            onChange={(e) => editPo ? setEditPo({ ...editPo, amount: e.target.value }) : setPoForm({ ...poForm, amount: e.target.value })} /></span>
          <span><label>Expected date</label><input type="date" value={(editPo || poForm).expectedDate || ''}
            onChange={(e) => editPo ? setEditPo({ ...editPo, expectedDate: e.target.value }) : setPoForm({ ...poForm, expectedDate: e.target.value })} /></span>
          <span><label>Status</label>
            <select value={(editPo || poForm).status}
              onChange={(e) => editPo ? setEditPo({ ...editPo, status: e.target.value }) : setPoForm({ ...poForm, status: e.target.value })}>
              {['Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled'].map((t) => <option key={t}>{t}</option>)}</select></span>
        </div>
        <label style={{ marginTop: 12 }}>Items</label>
        <textarea rows={3} value={(editPo || poForm).items} placeholder="One item per line with quantity"
          onChange={(e) => editPo ? setEditPo({ ...editPo, items: e.target.value }) : setPoForm({ ...poForm, items: e.target.value })} />
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" style={{ borderRadius: 99 }} onClick={async () => {
            const f = editPo || poForm;
            if (!f.vendor) { setError('Select vendor.'); return; }
            if (editPo) {
              if (await saveKey('procurement_pos', pos.map((p) => p.id === editPo.id ? editPo : p), 'Purchase order updated ✅')) setEditPo(null);
            } else if (await saveKey('procurement_pos',
              [{ id: uid(), code: `PO-${stamp()}-${String(Math.max(0, ...pos.map((x) => Number((x.code || '').split('-').pop()) || 0)) + 1).padStart(3, '0')}`, ...poForm, by: actor, when: new Date().toISOString() }, ...pos], 'Purchase order created ✅')) {
              setPoForm({ vendor: '', items: '', amount: '', expectedDate: '', status: 'Draft' });
            }
          }}>{editPo ? 'Save PO' : '+ Create PO'}</button>
          {editPo && <button className="btn" style={{ borderRadius: 99 }} onClick={() => setEditPo(null)}>Cancel edit</button>}
        </div>
      </div>
      <div className="card"><div style={{ overflowX: 'auto' }}><table>
        <thead><tr><th>PO</th><th>Vendor</th><th>Items</th><th>Amount</th><th>Expected</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{pos.map((p) => <tr key={p.id}>
          <td><b>{p.code}</b><small className="muted" style={{ display: 'block' }}>{fmtDate(p.when)} · {p.by}</small></td>
          <td>{p.vendor}</td><td style={{ whiteSpace: 'pre-line' }}>{p.items || '—'}</td>
          <td>{inr(p.amount)}</td><td>{p.expectedDate ? fmtDate(p.expectedDate) : '—'}</td>
          <td><select value={p.status} style={{ width: 'auto', borderRadius: 99 }}
            onChange={(e) => saveKey('procurement_pos', pos.map((x) => x.id === p.id ? { ...x, status: e.target.value } : x), 'PO status updated ✅')}>
            {['Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled'].map((t) => <option key={t}>{t}</option>)}</select></td>
          <td><span className="row" style={{ flexWrap: 'nowrap' }}>
            <button className="btn" title="Edit PO" onClick={() => setEditPo({ ...p })}>✎</button>
            <button className="btn" title="Receive in Store" onClick={() => setTab('procurement')}>Receive</button>
            {isAdmin && <button className="btn danger" onClick={async () => {
              if (await askDelete({ title: 'Delete PO', message: `Delete ${p.code}? Admin can restore from Deleted.`, confirmLabel: 'Delete' })) {
                await moveToDeleted(data.profiles, [{ type: 'master', tab: 'Procurement · PO', name: p.code, payload: { key: 'procurement_pos', item: p } }]);
                saveKey('procurement_pos', pos.filter((x) => x.id !== p.id), 'Purchase order deleted.');
              }
            }}>🗑</button>}
          </span></td>
        </tr>)}</tbody></table></div>
        {pos.length === 0 && <p className="muted">No purchase orders yet.</p>}
      </div>
    </>}

    {sub === 'Vendors' && <div className="card">
      <div className="spread"><h3 style={{ margin: 0 }}>Vendors</h3>
        <button className="btn primary" style={{ borderRadius: 99 }} onClick={() => setTab('technical')}>Add / Edit Vendors</button></div>
      <p className="muted">Vendors come from Technical Design → Master Data → Vendors.</p>
      {vendors.length === 0 ? <p className="muted">No vendors yet.</p>
        : vendors.map((v) => <div key={v.code} className="spread" style={{ padding: '12px 0', borderBottom: '1px dashed var(--border)' }}>
            <span><b>{v.name}</b><small className="muted" style={{ display: 'block' }}>{v.code}{v.phone ? ` · ${v.phone}` : ''}{v.email ? ` · ${v.email}` : ''}</small></span>
            <span className="chip" style={{ margin: 0 }}>{pos.filter((p) => p.vendor === v.name).length} POs</span>
          </div>)}
    </div>}

    {sub === 'Approved BOMs' && <div className="card"><div style={{ overflowX: 'auto' }}><table>
      <thead><tr><th>BOM</th><th>Project</th><th>Type</th><th>Items</th><th>Required</th><th>Actions</th></tr></thead>
      <tbody>{approvedBoms.map((b) => <tr key={b.id}>
        <td><b>{b.code}</b></td><td>{b.proj.client_name}</td><td>{b.type} · {b.kind}</td>
        <td>{(b.rows || []).length}</td><td>{b.required_date ? fmtDate(b.required_date) : '—'}</td>
        <td><span className="row" style={{ flexWrap: 'nowrap' }}>
          <button className="btn" style={{ borderRadius: 99 }} onClick={() => {
            setRfqForm({ title: `Material for ${b.proj.client_name} (${b.code})`, vendor: '',
              items: (b.rows || []).map((r) => `${r.material} — ${r.qty} ${r.unit || 'Nos'}`).join('\n'),
              requiredDate: b.required_date || '', status: 'Draft' });
            setSub('RFQs');
          }}>Create RFQ</button>
          <button className="btn" title="Edit BOM" onClick={() => setTab('technical')}>✎</button>
        </span></td>
      </tr>)}</tbody></table></div>
      {approvedBoms.length === 0 && <p className="muted">No approved BOMs yet. Approved BOMs from Technical Design will show here for RFQ / PO.</p>}
    </div>}
  </>);
}
