import { useState } from 'react';
import { supabase } from './lib/supabaseClient';
import { uid, fmtDate } from './lib/utils';
const isArchived = (proj) => Boolean(proj?.data?.archived);
export function TechnicalDesign({ data, loadData, setTab, setNotice, setError, isAdmin, profile }) {
  const canApprove = isAdmin || /technical.*head|department head/i.test(profile?.role || '');
  const projects = data.projects.filter((x) => !isArchived(x));
  const bomRows = data.boms.flatMap((b) => b.rows || []);
  const pending = projects.filter((x) => x.data?.bom_approval?.status === 'pending');
  const approved = projects.filter((x) => x.data?.bom_approval?.status === 'approved');
  const rejected = projects.filter((x) => x.data?.bom_approval?.status === 'rejected');
  const draft = Math.max(0, projects.length - pending.length - approved.length - rejected.length);
  const decided = approved.length + rejected.length;
  const rate = decided ? Math.round((approved.length / decided) * 100) : 0;
  async function decide(proj, status) {
    if (!canApprove) { setError('Only Admin and Technical Department Head can approve or reject BOM.'); return; }
    const actor = window.__actor || 'Admin';
    const activity = [...(proj.data?.activity || []), { id: uid(), text: status === 'approved' ? `✅ ${actor} approved BOM of ${proj.client_name}` : `❌ ${actor} rejected BOM of ${proj.client_name}`, when: new Date().toISOString() }].slice(-50);
    const { error } = await supabase.from('projects').update({ data: { ...proj.data, bom_approval: { status, by: actor, when: new Date().toISOString() }, activity } }).eq('id', proj.id);
    if (error) setError(error.message); else { setNotice(status === 'approved' ? 'BOM approved ✅ Ready for procurement.' : 'BOM rejected.'); loadData(); }
  }
  const folderOf = (proj) => data.folders.find((f) => f.project_id === proj.id);
  const itemsOf = (proj) => { const f = folderOf(proj); const b = f && data.boms.find((x) => x.folder_id === f.id); return b?.rows?.length || 0; };
  function openEditor(proj) {
    const f = folderOf(proj); const b = f && data.boms.find((x) => x.folder_id === f.id);
    setBomRowsEdit(b?.rows?.length ? b.rows : [{ id: uid(), material: '', specification: '', size: '', unit: 'Nos', qty: 1, rate: 0 }]);
    setOpenBom(proj); setSub('boms');
  }
  async function saveBom() {
    const f = folderOf(openBom);
    if (!f) { setError('Client folder not found. Save quotation first.'); return; }
    const rows = bomRowsEdit.filter((r) => r.material.trim());
    const existing = data.boms.find((x) => x.folder_id === f.id);
    const res = existing
      ? await supabase.from('boms').update({ rows, updated_at: new Date().toISOString() }).eq('id', existing.id)
      : await supabase.from('boms').insert({ folder_id: f.id, rows });
    if (res.error) setError(res.error.message);
    else { setNotice('BOM saved ✅'); loadData(); }
  }
  const [sub, setSub] = useState('dashboard');
  const [openBom, setOpenBom] = useState(null);
  const [bomRowsEdit, setBomRowsEdit] = useState([]);
  const units = [...new Set(bomRows.map((r) => r.unit).filter(Boolean))];
  const materials = [...new Set(bomRows.map((r) => r.material).filter(Boolean))];
  return (<>
    <div className="row" style={{ marginBottom: 14 }}>
      {[['dashboard','▦ Dashboard'],['boms',`▤ BOMs ${pending.length ? '('+pending.length+')' : ''}`],['catalog','⬡ Item Catalog'],['master','▦ Master Data']].map(([k,label]) => (
        <button key={k} className={'btn' + (sub === k ? ' primary' : '')} onClick={() => setSub(k)}>{label}</button>))}
    </div>
    {sub === 'catalog' && <div className="card">
      <div className="spread"><h2>Item Catalog</h2><span className="row">
        <button className="btn" onClick={() => setNotice('Import Items: use Documents → project → Import Excel for BOM items.')}>⬆ Import Items</button>
        <button className="btn primary" onClick={() => setNotice('Add Item will be enabled when you give item details.')}>+ Add Item</button></span></div>
      <div className="row"><input placeholder="🔍 Name, SKU, article number, brand, dimensions…" style={{ flex: 2 }} />
        <select><option>Everything</option></select><select><option>All words</option></select></div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn">Category: All ▾</button><button className="btn">Material type: All ▾</button>
        <button className="btn">Brand: All ▾</button><button className="btn">All items ▾</button><button className="btn">More filters ▾</button>
      </div>
      <p className="muted" style={{ marginTop: 16 }}>0 of 0 items</p>
      <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr>
        <th>Image</th><th>SKU</th><th>Item Name</th><th>Article No</th><th>Material Type</th><th>Thickness</th><th>UOM</th><th>Brand</th><th>Vendor</th><th>Status</th><th>Actions</th>
      </tr></thead><tbody><tr><td colSpan="11" className="muted" style={{ textAlign: 'center', padding: 28 }}>No items in catalog yet.</td></tr></tbody></table></div>
    </div>}

    {sub === 'master' && (() => {
      const cats = [['AC','Accessories'],['ACT','Acoustic Panel'],['AP','Appliances'],['CT','Countertop & Stone'],['E&L','Electricals & Lights'],['EB','Edgeband'],['FN','Fasteners'],['GL','Glass & Mirror'],['HD','Handles'],['HW','Hardware'],['MT','Maintenance'],['OC','Office Consumables'],['OT','Others'],['PL','Plumbing'],['SC','Shop Consumables']];
      return <div className="card">
        <div className="row">{['Categories','Material Types','Manufacturers','Vendors','UOMs','Dimensions'].map((t, i) =>
          <button key={t} className={'btn' + (i === 0 ? ' primary' : '')} onClick={() => i > 0 && setNotice(t + ': no records yet.')}>{t}</button>)}</div>
        <div className="spread" style={{ marginTop: 14 }}><p className="muted">Manage SKU categories for inventory items</p>
          <button className="btn primary" onClick={() => setNotice('Tell me category name and code, I will add it.')}>+ Add Category</button></div>
        <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr>
          <th>Code</th><th>Name</th><th>Description</th><th>Request Scope</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{cats.map(([code, name]) => <tr key={code}><td>{code}</td><td>{name}</td><td className="muted">-</td>
            <td>{name === 'Maintenance' ? <span className="chip">Maintenance</span> : name.includes('Consumables') ? <span className="chip">Consumable</span> : '-'}</td>
            <td><span className="chip" style={{ color: '#00c9a7' }}>Active</span></td><td className="muted">✎ 🗑</td></tr>)}</tbody></table></div>
      </div>;
    })()}

    {sub === 'boms' && (() => {
      const q = (window.__bomQ || '').toLowerCase();
      const list = projects.filter((x) => !q || (x.client_name + x.quotation_no).toLowerCase().includes(q));
      return <div>
        <div className="spread"><span><h1 style={{ margin: 0 }}>Bills of Materials</h1>
          <p className="muted">Find a BOM, review its approval, or continue its handoff.</p></span>
          <button className="btn primary" onClick={() => projects[0] ? openEditor(projects[0]) : setNotice('Create a project quotation first, then add BOM here.')}>+ Create BOM</button></div>
        <div className="grid">
          <div className="card"><span className="muted">Drafts</span><div className="big">{draft}</div></div>
          <div className="card"><span className="muted">Pending approval</span><div className="big">{pending.length}</div></div>
          <div className="card"><span className="muted">Ready for procurement</span><div className="big">{approved.length}</div></div>
          <div className="card"><span className="muted">In procurement</span><div className="big">{approved.length}</div></div>
        </div>
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row">
            <span className="chip">All BOMs {projects.length}</span><span className="chip">My BOMs {projects.filter((x) => x.data?.owner === window.__actor).length}</span>
            <span className="chip">Drafts {draft}</span><span className="chip">Pending approval {pending.length}</span>
            <span className="chip">Awaiting my approval {canApprove ? pending.length : 0}</span>
            <span className="chip">Ready for procurement {approved.length}</span><span className="chip">Needs my action {canApprove ? pending.length : 0}</span>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <input placeholder="🔍 BOM ID, project name / code, or assignee…" style={{ flex: 2 }}
              onChange={(e) => { window.__bomQ = e.target.value; setSub('boms'); loadData(); }} />
            <select><option>Created newest</option><option>Created oldest</option></select>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <select><option>All projects</option></select><select><option>All types</option><option>Modular</option><option>Non-Modular</option><option>Hardware</option></select>
            <select><option>Main and additional</option></select><select><option>All assignees</option></select><select><option>Any creation date</option></select>
          </div>
          <p className="muted">{list.length} of {projects.length} BOMs</p>
          <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr>
            <th>BOM</th><th>PROJECT</th><th>TYPE</th><th>WORKFLOW / APPROVAL</th><th>REQUIRED</th><th>ITEMS</th><th>CREATED</th><th>ACTIONS</th>
          </tr></thead><tbody>
            {list.map((proj) => { const st = proj.data?.bom_approval?.status; return <tr key={proj.id}>
              <td><b>BOM-{proj.quotation_no}</b><br /><small className="muted">{proj.data?.bom_approval?.by || proj.data?.owner || ''} · Rev 1.0</small></td>
              <td><b>{proj.client_name}</b><br /><small className="muted">{proj.project_type}</small></td>
              <td><span className="chip">Modular</span> <span className="chip">Main</span></td>
              <td>{st === 'approved' ? 'In procurement' : st === 'pending' ? 'Pending approval' : 'Draft'}<br />
                <small className="muted">Approval: </small><span className="chip">{st ? st[0].toUpperCase() + st.slice(1) : '—'}</span></td>
              <td>{proj.data?.end_date ? fmtDate(proj.data.end_date) : '—'}</td>
              <td>▤ {itemsOf(proj)}</td><td>{fmtDate(proj.created_at)}</td>
              <td><button className="btn" onClick={() => openEditor(proj)}>👁 Open full BOM</button>
                {canApprove && st === 'pending' && <span className="row" style={{ marginTop: 6 }}>
                  <button className="btn" style={{ color: '#ff7b72' }} onClick={() => decide(proj, 'rejected')}>Reject</button>
                  <button className="btn primary" style={{ background: '#00c9a7' }} onClick={() => decide(proj, 'approved')}>Approve</button></span>}</td>
            </tr>; })}
          </tbody></table></div>
          <p className="muted">BOM approval is only for Admin and Technical Department Head.</p>
          {openBom && <div className="card" style={{ marginTop: 16 }}>
            <div className="spread"><h2>BOM — {openBom.client_name} ({openBom.quotation_no})</h2>
              <button className="btn" onClick={() => setOpenBom(null)}>✕ Close</button></div>
            <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr>
              <th>Material</th><th>Specification</th><th>Size</th><th>Unit</th><th>Qty</th><th>Rate ₹</th><th>Amount</th><th></th></tr></thead>
              <tbody>{bomRowsEdit.map((r, i) => <tr key={r.id}>
                {['material','specification','size','unit'].map((k) => <td key={k}><input value={r[k] || ''} onChange={(e) => setBomRowsEdit(bomRowsEdit.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x))} /></td>)}
                <td><input type="number" value={r.qty} style={{ width: 70 }} onChange={(e) => setBomRowsEdit(bomRowsEdit.map((x, j) => j === i ? { ...x, qty: Number(e.target.value) } : x))} /></td>
                <td><input type="number" value={r.rate} style={{ width: 90 }} onChange={(e) => setBomRowsEdit(bomRowsEdit.map((x, j) => j === i ? { ...x, rate: Number(e.target.value) } : x))} /></td>
                <td>₹{((r.qty || 0) * (r.rate || 0)).toLocaleString('en-IN')}</td>
                <td><button className="btn" onClick={() => setBomRowsEdit(bomRowsEdit.filter((_, j) => j !== i))}>✕</button></td>
              </tr>)}</tbody></table></div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => setBomRowsEdit([...bomRowsEdit, { id: uid(), material: '', specification: '', size: '', unit: 'Nos', qty: 1, rate: 0 }])}>+ Add Material</button>
              <button className="btn primary" onClick={saveBom}>💾 Save BOM</button>
              {openBom.data?.bom_approval?.status !== 'pending' && openBom.data?.bom_approval?.status !== 'approved' &&
                <button className="btn" onClick={async () => { await saveBom();
                  const { error } = await supabase.from('projects').update({ data: { ...openBom.data, bom_approval: { status: 'pending', by: window.__actor || 'Team member', when: new Date().toISOString() } } }).eq('id', openBom.id);
                  if (error) setError(error.message); else { setNotice('BOM approval requested from Admin / Technical Head.'); loadData(); } }}>Request Approval</button>}
              <b>Total ₹{bomRowsEdit.reduce((sum, r) => sum + (r.qty || 0) * (r.rate || 0), 0).toLocaleString('en-IN')}</b>
            </div>
          </div>}
        </div>
      </div>;
    })()}

    {sub === 'dashboard' && <>
    <div className="banner" style={{ background: 'linear-gradient(105deg,#8e0e4f,#d81b60 45%,#e53935)' }}>
      <small>TECHNICAL DESIGN | {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</small>
      <h1>Design studio</h1><p>BOMs, items, and master data at a glance</p>
      <p>● {pending.length} request{pending.length === 1 ? '' : 's'} wait on your approval.</p>
      <div style={{ display: 'flex', gap: 34, flexWrap: 'wrap', marginTop: 18 }}>
        <span><b style={{ fontSize: 34 }}>{data.boms.length}</b><br /><small>Total BOMs</small></span>
        <span><b style={{ fontSize: 34 }}>{pending.length}</b><br /><small>● Awaiting my approval</small></span>
        <span><b style={{ fontSize: 34 }}>{approved.length}</b><br /><small>● Ready for Procurement</small></span>
        <span><b style={{ fontSize: 34 }}>{bomRows.length}</b><br /><small>Total Items</small></span>
        <span className="card" style={{ background: 'rgba(0,0,0,.35)', color: '#fff' }}>
          <small>BOM TYPE DISTRIBUTION</small>
          <p style={{ margin: '6px 0' }}><b style={{ fontSize: 26 }}>{data.boms.length}</b> BOMs</p>
          <small>● Modular — To Production<br />● Non-Modular — To Execution<br />● Hardware — To Execution fit-out</small>
        </span>
      </div>
      <button className="btn" style={{ float: 'right' }} onClick={() => { setSub('boms'); if (projects[0]) openEditor(projects[0]); }}>+ New BOM</button>
    </div>

    <div className="card" style={{ marginTop: 18 }}>
      <h2>Approvals &amp; Procurement Handoff {pending.length > 0 && <span className="chip">{pending.length} pending</span>}</h2>
      <p className="muted">Review pending BOMs and send approved BOMs to procurement</p>
      <h3>🕐 Pending Approvals</h3>
      {pending.length === 0 ? <p className="muted">No pending BOM approvals. Team can request approval from Documents → project.</p> :
        pending.map((proj) => (
          <div key={proj.id} className="spread" style={{ padding: '14px 6px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 10 }}>
            <span><b>BOM-{proj.quotation_no || proj.id.slice(0, 6)}</b> <span className="chip">MODULAR</span> <span className="chip">Urgent</span><br />
              <small className="muted">{proj.client_name} · {itemsOf(proj)} items · Submitted by <b>{proj.data.bom_approval.by}</b> · {fmtDate(proj.data.bom_approval.when)}{proj.data?.end_date ? ` · Required by ${fmtDate(proj.data.end_date)}` : ''}</small></span>
            <span className="row">
              <button className="btn" onClick={() => setTab('documents')}>👁 View</button>
              {canApprove && <><button className="btn" style={{ color: '#ff7b72' }} onClick={() => decide(proj, 'rejected')}>⊗ Reject</button>
              <button className="btn primary" style={{ background: '#00c9a7' }} onClick={() => decide(proj, 'approved')}>✓ Approve</button></>}
            </span>
          </div>))}
    </div>

    <div className="card" style={{ marginTop: 18 }}>
      <small className="muted">WORKFLOW STAGES BREAKDOWN</small><h2 style={{ marginTop: 2 }}>BOM Status Pipeline</h2>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="card" style={{ flex: 1, minWidth: 160 }}><small className="muted">Draft</small><div className="big">{draft}</div></div><span>→</span>
        <div className="card" style={{ flex: 1, minWidth: 160, borderLeft: '4px solid #e53935' }}><small className="muted">Active / Pending</small><div className="big">{pending.length}</div></div><span>→</span>
        <div className="card" style={{ flex: 1, minWidth: 160, borderLeft: '4px solid #00c9a7' }}><small className="muted">Approved</small><div className="big">{approved.length}</div></div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 92, height: 92, borderRadius: '50%', display: 'grid', placeItems: 'center', margin: 'auto',
            background: `conic-gradient(#00c9a7 ${rate * 3.6}deg, var(--card2) 0)` }}>
            <div style={{ width: 70, height: 70, borderRadius: '50%', background: 'var(--card)', display: 'grid', placeItems: 'center' }}><b>{rate}%</b></div></div>
          <b>Approval Rate</b><br /><small className="muted">Share of decided BOMs approved</small>
        </div>
      </div>
      <small className="muted">STATUS SPLIT · {projects.length} projects</small>
      <div style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', background: 'var(--card2)', margin: '8px 0' }}>
        <div style={{ width: (projects.length ? draft / projects.length * 100 : 0) + '%', background: '#666' }} />
        <div style={{ width: (projects.length ? pending.length / projects.length * 100 : 0) + '%', background: '#e53935' }} />
        <div style={{ width: (projects.length ? approved.length / projects.length * 100 : 0) + '%', background: '#00c9a7' }} />
      </div>
      <p className="muted">● {draft} Draft &nbsp; ● {pending.length} Active &nbsp; ● {approved.length} Approved &nbsp; ● {rejected.length} Rejected</p>
    </div>

    <div className="card" style={{ marginTop: 18 }}>
      <h2>Latest Bills of Materials</h2>
      {projects.length === 0 ? <p className="muted">No projects yet.</p> : projects.map((proj) => (
        <div key={proj.id} className="spread" style={{ padding: '11px 2px', borderBottom: '1px solid var(--border)' }}>
          <span><b>{proj.client_name}</b><br /><small className="muted">{proj.quotation_no} · {itemsOf(proj)} BOM items</small></span>
          <span className="row"><b>{proj.data?.bom_approval?.status === 'approved' ? '✅ Approved' : proj.data?.bom_approval?.status === 'pending' ? '🕐 Pending' : proj.data?.bom_approval?.status === 'rejected' ? '❌ Rejected' : 'Draft'}</b>
          {proj.data?.bom_approval?.status !== 'pending' && proj.data?.bom_approval?.status !== 'approved' &&
            <button className="btn" onClick={async () => { const actor = window.__actor || 'Team member';
              const { error } = await supabase.from('projects').update({ data: { ...proj.data, bom_approval: { status: 'pending', by: actor, when: new Date().toISOString() } } }).eq('id', proj.id);
              if (error) setError(error.message); else { setNotice('BOM approval requested.'); loadData(); } }}>Request Approval</button>}</span>
        </div>))}
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 16, marginTop: 16 }}>
      <div className="card"><small className="muted">LATEST BILLS OF MATERIALS</small><h2 style={{ marginTop: 2 }}>Recent BOMs</h2>
        {projects.slice(0, 5).map((proj) => <div key={proj.id} className="spread" style={{ padding: '10px 2px', borderBottom: '1px solid var(--border)' }}>
          <span><b>BOM-{proj.quotation_no}</b><br /><small className="muted">{proj.client_name} · {fmtDate(proj.updated_at)}</small></span>
          <span><span className="chip">● Active</span>{proj.data?.bom_approval?.status === 'approved' && <span className="chip">● Approved</span>}</span></div>)}
      </div>
      <div className="card"><h2>📁 My projects</h2>
        <p className="muted">Projects where you are the owner show here. Set Owner in Projects tab.</p>
        {projects.filter((x) => (x.data?.owner || '') === (window.__actor || '')).map((x) => <p key={x.id}>📁 <b>{x.client_name}</b></p>)}
      </div>
    </div>
    <div className="card" style={{ marginTop: 16 }}>
      <small className="muted">ACTIVE RECORDS BY TYPE</small><h2 style={{ marginTop: 2 }}>Master Data Overview</h2>
      <div className="grid">
        {[['Categories', units.length],['Material Types', materials.length],['Manufacturers', 0],['Brands', 0],['Vendors', 0],['UOMs', units.length]].map(([label, n]) => (
          <div key={label} className="card"><div className="big">{n}</div><span className="muted">{label}</span></div>))}
      </div>
    </div>
    <h2 style={{ marginTop: 22 }}>Quick Actions</h2><p className="muted">Shortcuts across Technical Design</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
      <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setTab('documents')}><b>+ New BOM</b><br /><small className="muted">Start a new bill of materials</small></button>
      <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setSub('catalog')}><b>⬡ Item Catalog</b><br /><small className="muted">Browse the item catalog</small></button>
      <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setSub('master')}><b>▦ Master Data</b><br /><small className="muted">Categories, brands, vendors, UOMs and more</small></button>
    </div>
    </>}

  </>);
}
