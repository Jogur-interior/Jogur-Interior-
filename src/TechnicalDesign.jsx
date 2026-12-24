import { useState } from 'react';
import { supabase } from './lib/supabaseClient';
import { uid, fmtDate } from './lib/utils';
const isArchived = (proj) => Boolean(proj?.data?.archived);
export function TechnicalDesign({ data, loadData, setTab, setNotice, setError, isAdmin }) {
  const projects = data.projects.filter((x) => !isArchived(x));
  const bomRows = data.boms.flatMap((b) => b.rows || []);
  const pending = projects.filter((x) => x.data?.bom_approval?.status === 'pending');
  const approved = projects.filter((x) => x.data?.bom_approval?.status === 'approved');
  const rejected = projects.filter((x) => x.data?.bom_approval?.status === 'rejected');
  const draft = Math.max(0, projects.length - pending.length - approved.length - rejected.length);
  const decided = approved.length + rejected.length;
  const rate = decided ? Math.round((approved.length / decided) * 100) : 0;
  async function decide(proj, status) {
    if (!isAdmin) { setError('Only Admin can approve or reject BOM.'); return; }
    const actor = window.__actor || 'Admin';
    const activity = [...(proj.data?.activity || []), { id: uid(), text: status === 'approved' ? `✅ ${actor} approved BOM of ${proj.client_name}` : `❌ ${actor} rejected BOM of ${proj.client_name}`, when: new Date().toISOString() }].slice(-50);
    const { error } = await supabase.from('projects').update({ data: { ...proj.data, bom_approval: { status, by: actor, when: new Date().toISOString() }, activity } }).eq('id', proj.id);
    if (error) setError(error.message); else { setNotice(status === 'approved' ? 'BOM approved ✅ Ready for procurement.' : 'BOM rejected.'); loadData(); }
  }
  const folderOf = (proj) => data.folders.find((f) => f.project_id === proj.id);
  const itemsOf = (proj) => { const f = folderOf(proj); const b = f && data.boms.find((x) => x.folder_id === f.id); return b?.rows?.length || 0; };
  const [sub, setSub] = useState('dashboard');
  const units = [...new Set(bomRows.map((r) => r.unit).filter(Boolean))];
  const materials = [...new Set(bomRows.map((r) => r.material).filter(Boolean))];
  return (<>
    <div className="row" style={{ marginBottom: 14 }}>
      {[['dashboard','▦ Dashboard'],['boms',`▤ BOMs ${pending.length ? '('+pending.length+')' : ''}`],['catalog','⬡ Item Catalog'],['master','▦ Master Data']].map(([k,label]) => (
        <button key={k} className={'btn' + (sub === k ? ' primary' : '')} onClick={() => setSub(k)}>{label}</button>))}
    </div>
    {sub === 'catalog' && <div className="card"><h2>Item Catalog</h2>
      <p className="muted">{materials.length} materials from your BOMs. Add materials in Documents → project → Required Materials List.</p>
      {materials.length === 0 ? <p className="muted">No items yet.</p> : materials.map((m) => <p key={m}>⬡ <b>{m}</b></p>)}</div>}
    {sub === 'master' && <div className="card"><h2>Master Data</h2>
      <p>Categories, brands, vendors, UOMs and more — counts below come from your BOM items.</p>
      <div className="grid">
        <div className="card"><div className="big">{units.length}</div><span className="muted">UOMs ({units.join(', ') || '—'})</span></div>
        <div className="card"><div className="big">{materials.length}</div><span className="muted">Material Types</span></div>
        <div className="card"><div className="big">{data.rates.length}</div><span className="muted">Rate Library Items</span></div>
      </div></div>}
    {sub === 'boms' && <div className="card"><h2>BOMs</h2>
      {projects.map((proj) => <div key={proj.id} className="spread" style={{ padding: '11px 2px', borderBottom: '1px solid var(--border)' }}>
        <span><b>BOM-{proj.quotation_no}</b><br /><small className="muted">{proj.client_name} · {itemsOf(proj)} items</small></span>
        <b>{proj.data?.bom_approval?.status || 'Draft'}</b></div>)}</div>}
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
      <button className="btn" style={{ float: 'right' }} onClick={() => setTab('documents')}>+ New BOM</button>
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
              {isAdmin && <><button className="btn" style={{ color: '#ff7b72' }} onClick={() => decide(proj, 'rejected')}>⊗ Reject</button>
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
