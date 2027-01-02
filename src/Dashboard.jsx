import React from 'react';
import { inr, fmtDate, greeting } from './lib/utils';
import { projectTotals } from './lib/data';
import { PersonAvatar, PersonName } from './lib/avatar';
const isArchived = (proj) => Boolean(proj?.data?.archived);
const projStatus = (proj) => proj?.data?.status || 'To be taken';
export const PHASES = [
  ['Sales Phase', ['Quotations & Payment Details', 'Sales Handover']],
  ['Design Phase', ['Design']],
  ['Technical Design Phase', ['Technical Design']],
  ['Procurement Phase', ['Procurement']],
  ['Production Phase', ['Production']],
  ['Execution Phase', ['Modular', 'Non Modular']],
  ['Post Installation & Handover Phase', ['Handover and Closure']],
];
export function Dashboard({ data, profile, canTab, setTab }) {
  data = { ...data, projects: data.projects.filter((p) => !isArchived(p)) };
  const totals = data.projects.map((p) => Number(p.grand_total) || projectTotals(p.data).grand);
  const totalValue = totals.reduce((a, b) => a + b, 0);
  const received = data.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const thisMonth = data.projects.filter((p) => { const d = new Date(p.created_at); const n = new Date(); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); }).length;
  const me = (profile?.full_name || '').toLowerCase();
  const isMe = (name) => name && me && String(name).toLowerCase() === me;

  const allTasks = data.projects.flatMap((p) => (p.data?.tasks || []).map((t) => ({ ...t, project: p })));
  const openTasks = allTasks.filter((t) => !t.done && t.status !== 'Completed');
  const closedTasks = allTasks.filter((t) => t.done || t.status === 'Completed');
  const myTasks = openTasks.filter((t) => isMe(t.owner) || !t.owner).slice(0, 10);

  const phaseRows = data.projects.flatMap((p) => PHASES.map(([phaseName, groups]) => {
    const ph = { name: phaseName, groups };
    const tasks = (p.data?.tasks || []).filter((t) => groups.includes(t.group));
    const done = tasks.filter((t) => t.done || t.status === 'Completed').length;
    const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
    const meta = p.data?.phases?.[ph.name] || {};
    return { name: ph.name, project: p, pct, owner: meta.owner || p.data?.owner || '', closed: pct === 100 || meta.status === 'Completed' };
  })).filter((x) => (x.project.data?.tasks || []).length);
  const openPhases = phaseRows.filter((x) => !x.closed);
  const closedPhases = phaseRows.filter((x) => x.closed);
  const myPhases = openPhases.filter((x) => isMe(x.owner) || !x.owner).slice(0, 10);

  const allIssues = data.projects.flatMap((p) => (p.data?.issues || []).map((i) => ({ ...i, project: p })));
  const openIssues = allIssues.filter((i) => i.status !== 'Completed' && i.status !== 'Cancelled');
  const closedIssues = allIssues.filter((i) => i.status === 'Completed' || i.status === 'Cancelled');
  const myIssues = openIssues.filter((i) => isMe(i.assignee)).slice(0, 10);

  const byOwner = {};
  data.projects.forEach((p) => { const o = p.data?.owner || 'Unassigned'; byOwner[o] = (byOwner[o] || 0) + 1; });
  const ownerRows = Object.entries(byOwner).sort((a, b) => b[1] - a[1]);
  const maxOwner = Math.max(1, ...ownerRows.map((x) => x[1]));
  const COLORS = ['#5b3df5', '#c7d7ea', '#7ac74f', '#1e88e5', '#f48fb1', '#4db6ac', '#c9a24b', '#9b59b6', '#00acc1', '#e67e22'];

  const taskByOwner = {};
  allTasks.forEach((t) => { const o = t.owner || 'Unassigned'; taskByOwner[o] = taskByOwner[o] || { open: 0, closed: 0 }; if (t.done || t.status === 'Completed') taskByOwner[o].closed++; else taskByOwner[o].open++; });
  const taskOwnerRows = Object.entries(taskByOwner).sort((a, b) => (b[1].open + b[1].closed) - (a[1].open + a[1].closed));
  const maxTaskOwner = Math.max(1, ...taskOwnerRows.map((x) => x[1].open + x[1].closed));

  const Stat = ({ label, value, tab }) => (
    <div className="card" style={{ textAlign: 'center', cursor: tab ? 'pointer' : 'default' }} onClick={() => tab && setTab(tab)}>
      <span className="muted">{label}</span><div className="big">{value}</div>
    </div>);
  const ListCard = ({ title, items, empty, tab }) => (
    <div className="card"><div className="spread"><h3>{title}</h3>{tab && <button className="btn" onClick={() => setTab(tab)}>View More</button>}</div>
      {items.length === 0 ? <p className="muted" style={{ textAlign: 'center', padding: 24 }}>🔍<br />{empty}</p> :
        items.map((x, i) => <div key={i} style={{ padding: '9px 2px', borderBottom: '1px solid var(--border)' }}>
          <b>{x.title}</b><br /><small className="muted">{x.sub}</small>
          <span style={{ float: 'right', color: '#2ecc71', fontSize: 12 }}>{x.right || ''}</span></div>)}
    </div>);

  const adminPerms = [...(data.profiles || [])].filter((x) => x.is_admin)
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))[0]?.permissions || {};
  const catalogItems = adminPerms.master_items || [];
  const movements = adminPerms.procurement_movements || [];
  const stockOf = (item) => movements.filter((m) => (m.itemId || m.item_id) === item.id || (m.itemName || m.item_name) === item.name)
    .reduce((sum, m) => sum + (['Received', 'Returned', 'Adjustment'].includes(m.type) ? Number(m.qty) || 0 : -(Number(m.qty) || 0)), 0);
  const pendingApprovals = data.projects.flatMap((p) => p.data?.bom_list || [])
    .filter((b) => ['Pending', 'pending', 'Pending Approval'].includes(b.status) || b.approval?.status === 'pending').length;
  const outOfStock = catalogItems.filter((i) => stockOf(i) <= 0).length;
  const lowStock = catalogItems.filter((i) => { const st = stockOf(i); return st > 0 && st <= (Number(i.minOrderQty || i.reorder_level) || 5); }).length;
  const overdueProjects = data.projects.filter((p) => p.data?.end_date && projStatus(p) !== 'Completed'
    && new Date(p.data.end_date) < new Date(new Date().toDateString())).length;
  const critical = outOfStock + overdueProjects;
  const needsAttention = lowStock + openIssues.length;
  const toReview = openTasks.filter((t) => t.status === 'In Review').length
    + data.projects.filter((p) => projStatus(p) === 'In Review').length;
  const attentionTotal = pendingApprovals + critical + needsAttention + toReview;
  const pctOf = (n) => attentionTotal ? (n / attentionTotal) * 100 : 0;
  const donut = attentionTotal
    ? `conic-gradient(#ff7043 0 ${pctOf(pendingApprovals)}%, #e91e63 ${pctOf(pendingApprovals)}% ${pctOf(pendingApprovals + critical)}%, #ff9800 ${pctOf(pendingApprovals + critical)}% ${pctOf(pendingApprovals + critical + needsAttention)}%, #00bfa5 ${pctOf(pendingApprovals + critical + needsAttention)}% 100%)`
    : 'conic-gradient(rgba(255,255,255,.25) 0 100%)';

  return (<>
    <div className="banner"><small>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</small>
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}><PersonAvatar profile={profile} name={profile?.full_name || 'Niranjan Jogur'} size={56} /> <span>{greeting()}, {profile?.full_name || 'Niranjan Jogur'}.</span></h1>
      <p>BOMs, approvals and the item catalogue at a glance.</p>
      <span className="chip">Jogur Interior</span><span className="chip">{data.projects.length} projects</span>
      <div className="attention-card" style={{ position: 'absolute', right: 22, top: 22, background: 'rgba(20,16,12,.92)', borderRadius: 18, padding: '16px 20px', display: 'flex', gap: 18, alignItems: 'center', color: '#fff', maxWidth: '92%' }}>
        <div style={{ width: 104, height: 104, borderRadius: '50%', background: donut, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <div style={{ width: 78, height: 78, borderRadius: '50%', background: '#171310', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
            <span><b style={{ fontSize: 30, lineHeight: 1 }}>{attentionTotal}</b><br /><small style={{ letterSpacing: 1 }}>NEED YOU</small></span>
          </div>
        </div>
        <div style={{ fontSize: 15, minWidth: 190 }}>
          <div style={{ letterSpacing: 2, opacity: .75, marginBottom: 8 }}>ATTENTION</div>
          <div className="spread" style={{ gap: 24 }}><span><span style={{ color: '#ff7043' }}>■</span> Approvals for you</span><b>{pendingApprovals}</b></div>
          <div className="spread" style={{ gap: 24 }}><span><span style={{ color: '#e91e63' }}>■</span> Critical</span><b>{critical}</b></div>
          <div className="spread" style={{ gap: 24 }}><span><span style={{ color: '#ff9800' }}>■</span> Needs attention</span><b>{needsAttention}</b></div>
          <div className="spread" style={{ gap: 24 }}><span><span style={{ color: '#00bfa5' }}>■</span> To review</span><b>{toReview}</b></div>
        </div>
      </div>
      <p style={{ marginTop: 18, fontWeight: 600 }}>● {pendingApprovals} approvals waiting on you · {outOfStock} items out of stock · {lowStock} items running low</p>
    </div>
    <div className="grid">
      <div className="card"><span className="muted">Total projects</span><div className="big">{data.projects.length}</div></div>
      <div className="card"><span className="muted">Total quotation value</span><div className="big">{inr(totalValue)}</div></div>
      {canTab('payments') && <div className="card"><span className="muted">Total received</span><div className="big">{inr(received)}</div></div>}
      {canTab('payments') && <div className="card"><span className="muted">Balance pending</span><div className="big">{inr(Math.max(0, totalValue - received))}</div></div>}
      <div className="card"><span className="muted">Projects this month</span><div className="big">{thisMonth}</div></div>
      <div className="card"><span className="muted">Average quotation</span><div className="big">{inr(data.projects.length ? totalValue / data.projects.length : 0)}</div></div>
    </div>

    <div className="row" style={{ margin: '18px 0' }}>
      {canTab('quotation') && <button className="btn primary" onClick={() => setTab('quotation')}>+ Add Quotation / New Project</button>}
      {canTab('payments') && <button className="btn" onClick={() => setTab('payments')}>Payments</button>}
      {canTab('rateLibrary') && <button className="btn" onClick={() => setTab('rateLibrary')}>My Rate Library</button>}
    </div>
    <h2>Recent projects</h2>
    {data.projects.length === 0 ? <div className="card"><p className="muted">No projects yet. Tap + Add Quotation / New Project to create your first quotation.</p></div> :
      <div className="grid">{data.projects.slice(0, 6).map((p) => (
        <div className="card" key={p.id}><h3>{p.client_name || 'Client'}</h3>
          <p className="muted">{p.project_type} · {p.quotation_no}<br />{fmtDate(p.updated_at)}</p>
          <p className="big" style={{ fontSize: 22 }}>{inr(p.grand_total)}</p>
        </div>))}</div>}

    {(() => {
      const bomRecords = data.projects.filter((x) => !x.data?.archived).flatMap((proj) => {
        const list = proj.data?.bom_list;
        if (Array.isArray(list) && list.length) return list.map((r) => ({ ...r, proj }));
        const f = data.folders.find((x) => x.project_id === proj.id);
        const b = f && data.boms.find((x) => x.folder_id === f.id);
        if (!b && !proj.data?.bom_approval) return [];
        return [{ code: 'BOM-' + (proj.quotation_no || ''), rows: b?.rows || [], approval: proj.data?.bom_approval || null, created_at: b?.created_at || proj.created_at, updated_at: b?.updated_at || proj.updated_at, proj }];
      });
      const bomRows = bomRecords.flatMap((b) => b.rows || []);
      const bomTotal = bomRows.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
      const bomThisWeek = bomRecords.filter((b) => Date.now() - new Date(b.updated_at || b.created_at) < 7 * 864e5).length;
      const pendingBoms = bomRecords.filter((x) => x.approval?.status === 'pending');
      const awaiting = openIssues.length + pendingBoms.length + openTasks.filter((t) => t.status === 'In Review').length;
      const delivered = data.projects.filter((x) => ['Completed', 'Invoiced'].includes(projStatus(x))).length;
      const underWay = data.projects.filter((x) => ['In Progress', 'On Track', 'Delayed', 'In Review'].includes(projStatus(x))).length;
      const notStarted = Math.max(0, data.projects.length - delivered - underWay);
      const byStage = PHASES.map(([name]) => ({ name: name.replace(' Phase', ''), count: phaseRows.filter((x) => x.name === name && !x.closed && x.pct > 0).length }));
      const maxStage = Math.max(1, ...byStage.map((x) => x.count));
      const activity = data.projects.flatMap((x) => (x.data?.activity || []).map((a) => ({ ...a, project: x })))
        .sort((a, b) => new Date(b.when) - new Date(a.when)).slice(0, 8);
      const fileActivity = data.files.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 4)
        .map((f) => ({ id: f.id, text: `📎 File uploaded: ${f.name}`, when: f.created_at }));
      const live = [...activity, ...fileActivity].sort((a, b) => new Date(b.when) - new Date(a.when)).slice(0, 8);
      const ago = (d) => { const h = Math.max(0, Math.round((Date.now() - new Date(d)) / 36e5)); return h < 1 ? 'now' : h < 24 ? h + 'h ago' : Math.round(h / 24) + 'd ago'; };
      const Donut = ({ pct, label, color }) => (
        <div style={{ width: 112, height: 112, borderRadius: '50%', margin: '10px auto', display: 'grid', placeItems: 'center',
          background: `conic-gradient(${color} ${pct * 3.6}deg, var(--card2) 0)` }}>
          <div style={{ width: 84, height: 84, borderRadius: '50%', background: 'var(--card)', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
            <div><b style={{ fontSize: 20 }}>{pct}%</b><br /><small className="muted">{label}</small></div>
          </div></div>);
      const approvalPct = allTasks.length ? Math.round((closedTasks.length / allTasks.length) * 100) : 0;
      return (<>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 16, marginTop: 18 }}>
          <div className="card">
            <div className="spread"><div><small className="muted">TECHNICAL DESIGN</small><h2 style={{ margin: 2 }}>Design studio</h2></div>
              <button className="btn" onClick={() => setTab('technical')}>Open →</button></div>
            <small className="muted">BOM LIFECYCLE</small>
            <div className="big">{bomRecords.length} <small style={{ fontSize: 14 }}>live BOMs</small>
              {bomThisWeek > 0 && <span className="chip">{bomThisWeek} updated this week</span>}</div>
            <div style={{ height: 10, borderRadius: 99, background: 'var(--card2)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: (bomRecords.length ? 100 : 0) + '%', background: '#00c9a7' }} /></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
              <span><b>{awaiting}</b><br /><small className="muted">Awaiting approval</small></span>
              <span><b>{closedTasks.length}</b><br /><small className="muted">Tasks approved/done</small></span>
              <span><b>{openTasks.length}</b><br /><small className="muted">Sent / in progress</small></span>
              <span><b>{inr(bomTotal)}</b><br /><small className="muted">BOM material value</small></span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><small className="muted">BOM ITEMS</small><Donut pct={bomRecords.length ? 100 : 0} label="LIVE" color="#e91e63" />
                <p className="muted" style={{ textAlign: 'center' }}>{bomRows.length} material lines</p></div>
              <div><small className="muted">APPROVAL RATE</small><Donut pct={approvalPct} label="APPROVED" color="#00c9a7" />
                <p className="muted" style={{ textAlign: 'center' }}>{closedTasks.length} done, {openTasks.length} open</p></div>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 16 }}>
            <div className="card">
              <small className="muted">APPROVALS</small><h2 style={{ margin: 2 }}>Waiting on you</h2>
              <div className="big">{awaiting} <small style={{ fontSize: 14 }}>requests to decide</small></div>
              <div style={{ height: 6, borderRadius: 99, background: '#e53935' }} />
              {pendingBoms.map((x) => <div key={x.proj.id + x.code} style={{ padding: '10px 2px', borderBottom: '1px solid var(--border)' }}>
                <b>BOM approval — {x.proj.client_name}</b><br /><small className="muted">● {x.code} · requested by {x.approval.by}</small></div>)}
              {openIssues.slice(0, 3).map((i) => <div key={i.id} style={{ padding: '10px 2px', borderBottom: '1px solid var(--border)' }}>
                <b>{i.name}</b><br /><small className="muted">● Issue · {i.project.client_name} · {i.reporter || ''}</small></div>)}
              {awaiting === 0 && <p className="muted">Nothing waiting. All clear ✅</p>}
            </div>
            <div className="card">
              <h3>📁 My projects <span className="chip">{data.projects.filter((x) => isMe(x.data?.owner)).length}</span></h3>
              <p className="muted">{data.projects.filter((x) => isMe(x.data?.owner)).map((x) => x.client_name).join(', ') || 'Projects assigned to you will show here. Set Owner in Projects.'}</p>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 16, marginTop: 16 }}>
          <div className="card">
            <div className="spread"><div><small className="muted">INVENTORY</small><h2 style={{ margin: 2 }}>Stores</h2></div>
              <button className="btn" onClick={() => setTab('technical')}>Open →</button></div>
            <small className="muted">STOCK HEALTH · {bomRows.length} BOM material items</small>
            <Donut pct={bomRows.length ? Math.round((bomRows.filter((r) => Number(r.qty) > 0).length / bomRows.length) * 100) : 0} label="HEALTHY" color="#00c9a7" />
            <p>● Healthy <b style={{ float: 'right' }}>{bomRows.length}</b><br />
               ● Low / to order <b style={{ float: 'right' }}>{bomRows.filter((r) => !Number(r.qty)).length}</b></p>
            <p className="muted">Material list is inside Documents → project → Required Materials List. Import/Export Excel there.</p>
          </div>

          <div className="card">
            <div className="spread"><div><small className="muted">PORTFOLIO</small><h2 style={{ margin: 2 }}>Projects</h2></div>
              <button className="btn" onClick={() => setTab('savedProjects')}>Open →</button></div>
            <small className="muted">PROJECT JOURNEY</small>
            <div style={{ display: 'flex', height: 12, borderRadius: 99, overflow: 'hidden', background: 'var(--card2)', margin: '10px 0' }}>
              <div style={{ width: (data.projects.length ? notStarted / data.projects.length * 100 : 0) + '%', background: '#666' }} />
              <div style={{ width: (data.projects.length ? underWay / data.projects.length * 100 : 0) + '%', background: '#e53935' }} />
              <div style={{ width: (data.projects.length ? delivered / data.projects.length * 100 : 0) + '%', background: '#00c9a7' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>● Under way<div className="big">{underWay}</div></span>
              <span>● Not started<div className="big">{notStarted}</div></span>
              <span>● Delivered<div className="big">{delivered}</div></span>
            </div>
            <small className="muted">UNDER WAY, BY STAGE</small>
            {byStage.map((x) => <div key={x.name} style={{ margin: '8px 0' }}>
              <div className="spread"><span>{x.name}</span><b>{x.count}</b></div>
              <div style={{ height: 6, background: 'var(--card2)', borderRadius: 99 }}>
                <div style={{ height: '100%', width: (x.count / maxStage * 100) + '%', background: '#e53935', borderRadius: 99 }} /></div></div>)}
          </div>

          <div className="card">
            <small className="muted">ACTIVITY</small><h2 style={{ margin: 2 }}>Live</h2>
            <small className="muted">TODAY</small>
            {live.length === 0 ? <p className="muted">No activity yet. Uploads and date updates will show here.</p> :
              live.map((a) => <div key={a.id} style={{ padding: '10px 2px', borderBottom: '1px solid var(--border)' }}>
                <b>{a.text}</b><span className="muted" style={{ float: 'right' }}>{ago(a.when)}</span></div>)}
          </div>
        </div>
      </>);
    })()}

    <h2 style={{ marginTop: 26 }}>Global Dashboard</h2>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 16 }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Stat label="Open Phases" value={openPhases.length} tab="phases" />
        <Stat label="Closed Phases" value={closedPhases.length} tab="phases" />
        <Stat label="Open Tasks" value={openTasks.length} tab="tasks" />
        <Stat label="Closed Tasks" value={closedTasks.length} tab="tasks" />
        <Stat label="Open Issues" value={openIssues.length} tab="issues" />
        <Stat label="Closed Issues" value={closedIssues.length} tab="issues" />
      </div>
      <div style={{ display: 'grid', gap: 16 }}>
        <ListCard title="My Issues" tab="issues" empty="No issues assigned to you yet."
          items={myIssues.map((i) => ({ title: i.name, sub: i.project.client_name, right: i.status }))} />
        <ListCard title="My Phases" tab="phases" empty="No open phases."
          items={myPhases.map((x) => ({ title: x.name, sub: x.project.client_name, right: x.pct + '% · Upcoming' }))} />
        <ListCard title="My Tasks" tab="tasks" empty="No open tasks."
          items={myTasks.map((t) => ({ title: t.name, sub: t.project.client_name, right: t.status }))} />
      </div>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16, marginTop: 16 }}>
      <div className="card"><h3>Projects by Owners</h3><p className="muted">Total: {data.projects.length} Projects</p>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 220, paddingTop: 20, overflowX: 'auto' }}>
          {ownerRows.map(([name, count], i) => (
            <div key={name} style={{ textAlign: 'center', minWidth: 54 }}>
              <b>{count}</b>
              <div style={{ height: Math.max(8, (count / maxOwner) * 160), background: COLORS[i % COLORS.length], borderRadius: '6px 6px 0 0', margin: '6px auto 0', width: 44 }} />
              <span style={{ display: 'grid', justifyItems: 'center', gap: 4, marginTop: 6 }}>
                <PersonAvatar profiles={data.profiles} name={name} size={30} />
                <small className="muted">{name}</small></span>
            </div>))}
        </div><p className="muted" style={{ textAlign: 'center' }}>Owner</p></div>

      <div className="card"><h3>Task Completion by Owner</h3><p className="muted">Total: {allTasks.length} Tasks</p>
        {taskOwnerRows.map(([name, v]) => (
          <div key={name} style={{ display: 'grid', gridTemplateColumns: '150px 1fr 44px', gap: 8, alignItems: 'center', margin: '8px 0' }}>
            <small style={{ minWidth: 0 }}><PersonName profiles={data.profiles} name={name} size={24} /></small>
            <div style={{ display: 'flex', height: 20, background: 'var(--card2)', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ width: (v.open / maxTaskOwner) * 100 + '%', background: '#039be5' }} title={'Open ' + v.open} />
              <div style={{ width: (v.closed / maxTaskOwner) * 100 + '%', background: '#b2dfdb' }} title={'Closed ' + v.closed} />
            </div><b>{v.open + v.closed}</b>
          </div>))}
        <p className="muted">■ Open (blue) · ■ Closed (light) · Count (Task)</p></div>
    </div>

  </>);
}

