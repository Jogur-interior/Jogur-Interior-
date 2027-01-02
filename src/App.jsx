import * as XLSX from 'xlsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, isConfigured, BUCKET } from './lib/supabaseClient';
import { inr, uid, today, fmtDate, fmtSize, qtyFromSize, detectFileType, greeting } from './lib/utils';
import { STARTER_RATES, blankProject, roomsFromPackage, projectTotals, QUICK_MATERIALS, ROLE_PRESETS, DEFAULT_PERMISSIONS } from './lib/data';
import { downloadQuotationPdf, downloadBomPdf } from './lib/pdf';
import { Dashboard, PHASES } from './Dashboard';
import { TechnicalDesign } from './TechnicalDesign';
import { Procurement, PurchaseProcurement } from './Procurement';
import { askDelete, DeleteConfirmHost } from './lib/deleteConfirm';
import { adminProfileOf, moveToDeleted, saveDeletedItems } from './lib/trash';
import { PersonAvatar, PersonName, AvatarPicker, GenderPicker, avatarOf, genderOf } from './lib/avatar';

const PROJECT_STATUSES = ['To be taken', 'In Progress', 'On Track', 'Delayed', 'On Hold', 'In Review', 'Cancelled', 'Planning', 'Completed', 'Invoiced'];
const STATUS_COLORS = { 'To be taken': '#b8c4ce', 'In Progress': '#f5c518', 'On Track': '#2ecc71', 'Delayed': '#e74c3c', 'On Hold': '#e67e22', 'In Review': '#9b59b6', 'Cancelled': '#7f8c8d', 'Planning': '#3498db', 'Completed': '#00c853', 'Invoiced': '#c9a24b' };
const projStatus = (proj) => proj?.data?.status || 'To be taken';
const nextQuotationNo = (projects) => {
  const year = new Date().getFullYear();
  const nums = (projects || []).map((p) => {
    const m = String(p.quotation_no || p.data?.quotation_no || '').match(new RegExp(`^JI-${year}-(\\d+)$`));
    return m ? Number(m[1]) : 0;
  });
  return `JI-${year}-${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`;
};
const DOC_FOLDERS = ['Quotation Revisions', 'Sales to Designs', 'Design to Technical Designs', 'Technical Designs to Production', 'Technical Designs to Procurement', 'Technical Designs to Execution', 'Production to Execution', 'Execution to Client Handover'];
const projProgress = (proj) => Math.min(100, Math.max(0, Number(proj?.data?.progress) || 0));
async function updateProjectField(proj, patch, setNotice, setError, loadData) {
  const actor = window.__actor || 'Team member';
  const notes = [];
  if (patch.start_date && patch.start_date !== proj.data?.start_date) notes.push(`📅 ${actor} updated Start Date of ${proj.client_name || 'project'} to ${fmtDate(patch.start_date)}`);
  if (patch.end_date && patch.end_date !== proj.data?.end_date) notes.push(`📅 ${actor} updated End Date of ${proj.client_name || 'project'} to ${fmtDate(patch.end_date)}`);
  if (patch.status && patch.status !== proj.data?.status) notes.push(`🔄 ${actor} changed Status of ${proj.client_name || 'project'} to ${patch.status}`);
  if (patch.owner && patch.owner !== proj.data?.owner) notes.push(`👤 ${actor} changed Owner of ${proj.client_name || 'project'} to ${patch.owner}`);
  const activity = [...(proj.data?.activity || []), ...notes.map((text) => ({ id: uid(), text, when: new Date().toISOString() }))].slice(-50);
  const { error } = await supabase.from('projects').update({ data: { ...proj.data, ...patch, activity, updated_by_name: actor }, updated_at: new Date().toISOString() }).eq('id', proj.id);
  if (error) setError(error.message); else loadData();
}
function StatusSelect({ proj, canEdit, setNotice, setError, loadData }) {
  const st = projStatus(proj);
  return (<select className="status-select" disabled={!canEdit} value={st} style={{ background: STATUS_COLORS[st] || '#888' }}
    onClick={(e) => e.stopPropagation()}
    onChange={(e) => updateProjectField(proj, { status: e.target.value, progress: e.target.value === 'Completed' || e.target.value === 'Invoiced' ? 100 : projProgress(proj) }, setNotice, setError, loadData)}>
    {PROJECT_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
  </select>);
}
function ProjectMeta({ proj, profiles }) {
  const pct = projProgress(proj);
  return (<div className="proj-meta">
    <PersonName profiles={profiles} name={proj?.data?.owner || '—'} size={24} />
    <span className="proj-progress"><span style={{ width: pct + '%' }} /></span><b>{pct}%</b>
    <span>📅 {proj?.data?.start_date ? fmtDate(proj.data.start_date) : '—'} → {proj?.data?.end_date ? fmtDate(proj.data.end_date) : '—'}</span>
  </div>);
}


// Blank-screen recovery (2027-01-02): a corrupt/old/empty localStorage cache
// must never crash render or leave a black screen. Validate shape, keep only
// array slices of plain objects, drop anything else and remove bad cache.
const DATA_KEYS = ['projects', 'folders', 'subfolders', 'files', 'boms', 'payments', 'accounts', 'rates', 'profiles'];
const emptyData = () => ({ projects: [], folders: [], subfolders: [], files: [], boms: [], payments: [], accounts: [], rates: STARTER_RATES, profiles: [] });
function normalizeData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = emptyData();
  for (const key of DATA_KEYS) {
    const v = raw[key];
    if (v === undefined) continue;
    if (!Array.isArray(v)) return null;
    out[key] = v.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
  }
  if (!out.rates.length) out.rates = STARTER_RATES;
  return out;
}
function readDataCache() {
  try {
    const raw = localStorage.getItem('ji-data-cache');
    if (!raw) return null;
    const norm = normalizeData(JSON.parse(raw));
    if (!norm) { localStorage.removeItem('ji-data-cache'); return null; }
    return norm;
  } catch { try { localStorage.removeItem('ji-data-cache'); } catch { /* ignore */ } return null; }
}
const safeLocalGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

const DEPARTMENTS = ['Admin', 'Sales Department', 'Design Department', 'Technical Design Department',
  'Procurement Department', 'Production Department', 'Execution Department', 'Team Head'];

const TABS = [
  ['dashboard', 'Dashboard', '▦'], ['savedProjects', 'Projects', '▤'], ['quotation', 'Quotation', '✎'],
  ['documents', 'Documents', '🗂'], ['technical', 'Technical Design', '✎'], ['purchase', 'Procurement', '🧾'], ['tracker', 'Project Tracker', '◎'], ['procurement', 'Store Management', '🛒'],
  ['payments', 'Payments', '₹'], ['rateLibrary', 'My Rate Library', '☰'], ['team', 'Team', '👥'],
];

function SetupScreen() {
  return (
    <div className="login-wrap"><div className="login-card">
      <div className="logo"><div className="logo-mark">JI</div><div><b>Jogur Interior</b><small>Interior Design & Construction</small></div></div>
      <h1>App setup pending</h1>
      <p className="muted">This app needs its cloud database connected before login works. This is a one-time setup.</p>
      <ol style={{ lineHeight: 1.9 }}>
        <li>Create a free project at <b>supabase.com</b></li>
        <li>Open <b>SQL Editor</b> and run the file <b>supabase/schema.sql</b></li>
        <li>Create your Admin user in <b>Authentication → Users</b></li>
        <li>Add <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b> in Vercel → Settings → Environment Variables</li>
        <li>Redeploy the app</li>
      </ol>
      <p className="muted">Full simple steps are in README.md. Call / WhatsApp: +91 96066 57028</p>
    </div></div>
  );
}

function PublicQuotation({ token }) {
  const [snap, setSnap] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!supabase) { setErr('App setup pending.'); return; }
    supabase.rpc('get_shared_quotation', { share_token: token })
      .then(({ data, error }) => { if (error || !data) setErr('This quotation link is not available.'); else setSnap(data); });
  }, [token]);
  if (err) return <div className="login-wrap"><div className="login-card"><h1>Jogur Interior</h1><p>{err}</p><p className="muted">Call / WhatsApp: +91 96066 57028</p></div></div>;
  if (!snap) return <div className="login-wrap"><p>Loading quotation…</p></div>;
  const t = projectTotals(snap);
  return (
    <div className="main">
      <div className="banner" style={{ padding: '14px 18px', marginBottom: 12 }}><small>JOGUR INTERIOR · BENGALURU</small><h1>Project Quotation</h1>
        <p>Prepared exclusively for <b>{snap.client_name}</b> · {snap.project_type} · {snap.location}</p>
        <span className="chip">{snap.quotation_no}</span><span className="chip">Grand Total {inr(t.grand)}</span></div>
      {(snap.rooms || []).map((room) => (
        <div className="card" key={room.id} style={{ marginBottom: 14 }}>
          <div className="spread"><h3>{room.name}</h3><b>{inr(t.roomTotals[room.id])}</b></div>
          <table><thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>{(room.items || []).map((it) => (
              <tr key={it.id}><td>{it.name}<div className="muted">{it.specification}</div></td><td>{it.size}</td>
                <td>{it.qty} {it.unit}</td><td>{inr(it.rate)}</td><td>{inr((Number(it.qty) || 0) * (Number(it.rate) || 0))}</td></tr>))}
            </tbody></table>
        </div>
      ))}
      <div className="card"><h3>Summary</h3>
        <p>Subtotal: <b>{inr(t.subtotal)}</b>{Number(snap.design_fee) ? <> · Design fees: <b>{inr(snap.design_fee)}</b></> : null}
          {t.discount ? <> · Discount: <b>-{inr(t.discount)}</b></> : null} · GST ({snap.gst_pct}%): <b>{inr(t.gst)}</b></p>
        <p className="big">{inr(t.grand)}</p>
        <h3>Payment Stages</h3>
        {(snap.payment_stages || []).map((s, i) => <p key={i}>{s.label} ({s.pct}%) — <b>{inr((t.grand * s.pct) / 100)}</b></p>)}
        <h3>Project Timeline</h3>
        {(snap.timeline || []).map((s, i) => <p key={i}>{s.label} — <span className="muted">{s.when}</span></p>)}
        <div className="row">
          <a className="btn primary" href="tel:+919606657028">Call Jogur Interior</a>
          <a className="btn gold" href="https://wa.me/919606657028" target="_blank" rel="noreferrer">WhatsApp</a>
          <button className="btn" onClick={() => downloadQuotationPdf(snap)}>Download PDF</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const shareMatch = window.location.pathname.match(/^\/q\/(.+)$/);
  if (shareMatch) { let tok = shareMatch[1]; try { tok = decodeURIComponent(tok); } catch (e) {} return <PublicQuotation token={tok} />; }
  if (!isConfigured) return <SetupScreen />;
  return <TeamApp />;
}

function TeamApp() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [tab, setTabState] = useState(() => { try { return sessionStorage.getItem('ji-active-tab') || 'dashboard'; } catch { return 'dashboard'; } });
  const [tabNonce, setTabNonce] = useState(0);
  const setTab = (t) => { setTabNonce((n) => n + 1); setTabState(t); try { sessionStorage.setItem('ji-active-tab', t); } catch { /* ignore */ } };
  const [data, setData] = useState(() => readDataCache() || emptyData());
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [theme, setTheme] = useState(() => (safeLocalGet('ji-theme') === 'light' ? 'light' : 'dark'));
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifState, setNotifState] = useState(() => { try { const n = JSON.parse(localStorage.getItem('ji-notifs') || 'null'); return { read: Array.isArray(n?.read) ? n.read : [], deleted: Array.isArray(n?.deleted) ? n.deleted : [] }; } catch { return { read: [], deleted: [] }; } });
  const saveNotifState = (next) => { setNotifState(next); localStorage.setItem('ji-notifs', JSON.stringify(next)); };
  const [showProfile, setShowProfile] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [editProfile, setEditProfile] = useState(null);
  const [collapsed, setCollapsed] = useState(() => safeLocalGet('ji-sidebar') === '1');
  const [mobileNav, setMobileNav] = useState(false);
  const notifRef = useRef(null);
  // Mobile pull-to-refresh (2027-01-02): drag down at top of main area to reload data.
  const mainRef = useRef(null);
  const [pullDist, setPullDist] = useState(0);
  const [pullReady, setPullReady] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const ptrRef = useRef({ startX: 0, startY: 0, raw: 0, active: false, refreshing: false });
  const ptrGuardRef = useRef({});
  ptrGuardRef.current = { mobileNav, showDeleted, editProfile, showNotifications };
  useEffect(() => { if (!showNotifications) return; const close = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotifications(false); }; document.addEventListener('mousedown', close); document.addEventListener('touchstart', close); return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); }; }, [showNotifications]);
  useEffect(() => { if (!notice && !error) return; const id = setTimeout(() => { setNotice(''); setError(''); }, 7000); return () => clearTimeout(id); }, [notice, error]);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('ji-theme', theme); }, [theme]);

  useEffect(() => {
    const el = mainRef.current;
    if (!el || !window.matchMedia('(pointer: coarse)').matches) return undefined;
    const blockedTarget = (t) => {
      if (!t || !t.closest) return true;
      if (t.closest('input, select, textarea, [contenteditable="true"], .modal-card, .notif-panel, [data-no-pull-refresh]')) return true;
      // Horizontal scroll areas (wide tables) keep their own gesture.
      let node = t;
      while (node && node !== el) {
        if (node.scrollWidth > node.clientWidth + 4 && ['auto', 'scroll'].includes(getComputedStyle(node).overflowX)) return true;
        node = node.parentElement;
      }
      return false;
    };
    const overlayOpen = () => {
      const g = ptrGuardRef.current;
      return g.mobileNav || g.showDeleted || g.editProfile || g.showNotifications
        || document.querySelector('.modal-card, .nav-backdrop');
    };
    const reset = () => { ptrRef.current.active = false; ptrRef.current.raw = 0; setPullDist(0); setPullReady(false); };
    const onStart = (e) => {
      if (ptrRef.current.refreshing || e.touches.length !== 1 || el.scrollTop > 0 || overlayOpen() || blockedTarget(e.target)) return;
      ptrRef.current.startX = e.touches[0].clientX;
      ptrRef.current.startY = e.touches[0].clientY;
      ptrRef.current.raw = 0;
      ptrRef.current.active = true;
    };
    const onMove = (e) => {
      const ptr = ptrRef.current;
      if (!ptr.active || ptr.refreshing || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - ptr.startX;
      const dy = e.touches[0].clientY - ptr.startY;
      if (dy <= 0 || el.scrollTop > 0) { if (dy < -4) reset(); return; }
      if (Math.abs(dx) > Math.abs(dy)) { reset(); return; }
      e.preventDefault();
      ptr.raw = dy;
      setPullDist(Math.min(dy * 0.45, 56));
      setPullReady(dy > 55);
    };
    const onEnd = async () => {
      const ptr = ptrRef.current;
      if (!ptr.active) { reset(); return; }
      const shouldRefresh = ptr.raw > 55 && !ptr.refreshing;
      ptr.active = false; ptr.raw = 0; setPullReady(false);
      if (!shouldRefresh) { setPullDist(0); return; }
      ptr.refreshing = true; setRefreshing(true); setPullReady(true); setPullDist(48);
      // Spinner ALWAYS hides within 1.8s, whatever loadData does (error,
      // timeout or a stuck query); the fetch itself continues in background.
      const hide = () => { ptr.refreshing = false; setRefreshing(false); setPullReady(false); setPullDist(0); };
      const forceHide = setTimeout(hide, 1800);
      try { await Promise.race([loadData(), new Promise((r) => setTimeout(r, 1800))]); } catch { /* loadData reports its own error */ }
      finally { clearTimeout(forceHide); hide(); }
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', reset, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', reset);
      ptrRef.current.active = false; ptrRef.current.refreshing = false; ptrRef.current.raw = 0;
      setPullDist(0); setPullReady(false); setRefreshing(false);
    };
  }, [session, profile]);
  // Changing tab always clears any pull/refresh spinner state.
  useEffect(() => {
    ptrRef.current.active = false; ptrRef.current.refreshing = false; ptrRef.current.raw = 0;
    setPullDist(0); setPullReady(false); setRefreshing(false);
  }, [tab]);

  const isAdmin = Boolean(profile?.is_admin);
  const perms = isAdmin
    ? { ...(profile?.permissions || {}),
        tabs: { dashboard: true, savedProjects: true, quotation: true, documents: true, technical: true, procurement: true, purchase: true, design: true, bom: true, payments: true, tasks: true, phases: true, issues: true, rateLibrary: true, team: true },
        actions: { viewQuotation: true, editQuotation: true, createClientLink: true, download: true, upload: true, delete: true, editPayments: true, editRates: true, approveBom: true, editBom: true, viewBom: true, manageTeam: true, archiveProjects: true, editTasks: true, whatsappClient: true } }
    : (profile?.permissions || DEFAULT_PERMISSIONS);
  const canTab = (t) => {
    if (isAdmin) return true;
    if (perms.tabs && Object.prototype.hasOwnProperty.call(perms.tabs, t)) return Boolean(perms.tabs[t]);
    if (t === 'team') return Boolean(perms.actions?.manageTeam);
    if (t === 'tasks' || t === 'phases' || t === 'issues' || t === 'tracker') return Boolean(perms.tabs?.savedProjects);
    if (t === 'documents' || t === 'technical') return Boolean(perms.tabs?.design || perms.tabs?.bom);
    return Boolean(perms.tabs?.[t]);
  };
  const can = (a) => (a === 'delete' || a === 'archiveProjects' || a === 'createClientLink') ? isAdmin : Boolean(perms.actions?.[a]);

  useEffect(() => {
    let alive = true;
    // Never hang on a blank/loading screen: auth check times out to Login.
    const authTimeout = (promise, ms = 8000) => Promise.race([
      Promise.resolve(promise).catch(() => ({ data: {} })),
      new Promise((resolve) => setTimeout(() => resolve({ data: {}, timedOut: true }), ms)),
    ]);
    const forceDone = setTimeout(() => { if (alive) setAuthLoading(false); }, 10000);
    (async () => {
      try {
        const { data: d } = await authTimeout(supabase.auth.getSession());
        if (d?.session) { if (alive) { setSession(d.session); setAuthLoading(false); } return; }
        // No live session in memory: try one refresh from the saved login before showing Login.
        const { data: r } = await authTimeout(supabase.auth.refreshSession());
        if (alive) setSession(r?.session || null);
      } catch (e) { if (alive) setSession(null); }
      finally { clearTimeout(forceDone); if (alive) setAuthLoading(false); }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') { setSession(null); return; }
      if (s) setSession(s); // never clear a good login on a transient empty event
    });
    const wake = () => { if (document.visibilityState === 'visible') supabase.auth.getSession().then(({ data: d }) => { if (d.session) setSession(d.session); }); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => { alive = false; clearTimeout(forceDone); sub.subscription.unsubscribe(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake); };
  }, []);

  useEffect(() => { if (session?.user) loadProfileAndData(session.user); }, [session?.user?.id]);

  async function loadProfileAndData(user) {
    // Show cached app instantly on reload; fresh data replaces it in background.
    let hasCache = false;
    try {
      const cp = JSON.parse(localStorage.getItem('ji-profile-cache') || 'null');
      if (cp && typeof cp === 'object' && cp.id === user.id) { setProfile(cp); hasCache = Boolean(readDataCache()); }
      else if (cp) { try { localStorage.removeItem('ji-profile-cache'); } catch { /* ignore */ } }
    } catch { /* ignore */ }
    setLoading(!hasCache); setError('');
    const withTimeout = (promise, ms = 20000) => Promise.race([
      promise,
      new Promise((resolve) => setTimeout(() => resolve({ data: null, error: { message: 'Loading timed out. Check internet and tap Refresh.' } }), ms)),
    ]);
    try {
      let { data: prof, error: pe } = await withTimeout(supabase.from('profiles').select('*').eq('id', user.id).single());
      if (pe || !prof) {
        // First-ever user becomes admin (safe RPC in schema.sql).
        try { await withTimeout(supabase.rpc('claim_admin_if_first'), 8000); } catch (e) { /* ignore */ }
        const retry = await withTimeout(supabase.from('profiles').select('*').eq('id', user.id).single());
        prof = retry.data; pe = retry.error;
      }
      if (pe && !hasCache) setError('Profile not found. Ask Admin to check Team setup. ' + pe.message);
      // Fill name/email from account metadata if profile is blank.
      // Role/permissions stay at safe defaults (not Admin) until Admin sets them in Team tab.
      if (prof && (!prof.full_name || !prof.email)) {
        const meta = user.user_metadata || {};
        const fill = {};
        if (!prof.full_name && (meta.full_name || meta.name)) fill.full_name = meta.full_name || meta.name;
        if (!prof.email && user.email) fill.email = user.email;
        if (Object.keys(fill).length) {
          const { data: updated } = await supabase.from('profiles').update(fill).eq('id', user.id).select().single();
          if (updated) prof = updated; else prof = { ...prof, ...fill };
        }
      }
      if (prof) { setProfile(prof); try { localStorage.setItem('ji-profile-cache', JSON.stringify(prof)); } catch { /* ignore */ } }
      await loadData();
    } catch (e) {
      setError('Could not load your projects. ' + (e?.message || e));
    } finally {
      setLoading(false);
    }
  }

  async function loadData() {
    // Concurrent calls share one request instead of downloading everything many times.
    if (window.__loadDataPromise) return window.__loadDataPromise;
    // A timed-out / failed query returns data:null and NEVER wipes the
    // previous data to empty (that zeroed BOM/project counts on refresh).
    const withTimeout = (promise, ms = 12000) => Promise.race([
      Promise.resolve(promise).catch((e) => ({ data: null, error: { message: e?.message || 'Network error. Check internet and refresh.' } })),
      new Promise((resolve) => setTimeout(() => resolve({ data: null, error: { message: 'Loading timed out. Check internet and refresh.' } }), ms)),
    ]);
    const run = (async () => {
      try {
        // All queries start together (parallel) and each slice updates as
        // soon as it arrives, so one slow query cannot hang the rest.
        const slices = [
          ['projects', supabase.from('projects').select('*').order('created_at', { ascending: false })],
          ['folders', supabase.from('client_folders').select('id,project_id,name,project_type,quotation_no,created_at').order('created_at', { ascending: false })],
          ['subfolders', supabase.from('subfolders').select('id,folder_id,name,kind,created_at').order('created_at', { ascending: false })],
          ['files', supabase.from('folder_files').select('id,folder_id,subfolder_id,name,file_type,kind,storage_path,size_bytes,created_at,uploaded_by').order('created_at', { ascending: false })],
          ['boms', supabase.from('boms').select('*').order('created_at', { ascending: false })],
          ['payments', supabase.from('payments').select('*').order('created_at', { ascending: false })],
          ['accounts', supabase.from('payment_accounts').select('*').order('created_at', { ascending: false })],
          ['rates', supabase.from('rate_library').select('*').order('created_at', { ascending: false })],
          ['profiles', supabase.from('profiles').select('*').order('created_at', { ascending: false })],
        ];
        const results = await Promise.all(slices.map(async ([key, query]) => {
          const res = await withTimeout(query);
          if (!res.error && Array.isArray(res.data)) {
            setData((prev) => {
              let value = res.data;
              if (key === 'rates') value = value.length ? [...value].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)) : prev.rates;
              if (key === 'profiles' && !value.length) value = prev.profiles;
              return { ...prev, [key]: value };
            });
          }
          return res;
        }));
        const firstErr = results.find((r) => r.error);
        if (firstErr) {
          // Keep previous data and old cache; only tell the user.
          setError(firstErr.error.message);
        } else {
          // Cache only a fully successful load, never a partial/empty one.
          setData((prev) => {
            try { localStorage.setItem('ji-data-cache', JSON.stringify(prev)); } catch { /* cache full: ignore */ }
            return prev;
          });
        }
      } catch (e) {
        setError(e?.message || 'Could not refresh. Check internet and try again.');
      }
    })();
    // In-flight flag always cleared, even on error/timeout.
    window.__loadDataPromise = run.finally(() => { window.__loadDataPromise = null; });
    return window.__loadDataPromise;
  }

  async function login(e) {
    e.preventDefault(); setAuthErr('');
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) setAuthErr(err.message);
  }


  if (authLoading) return (<div className="login-wrap"><div style={{ textAlign: 'center' }}>
      <div className="logo-mark" style={{ margin: '0 auto 14px', width: 56, height: 56 }}>JI</div>
      <p style={{ color: '#e8c877', fontSize: 18, fontWeight: 700, margin: 0 }}>Loading Jogur Interior App…</p>
      <div className="loading-spinner" style={{ marginTop: 18 }} />
      <p className="muted">Please wait a moment</p>
    </div></div>);
  if (!session) return (
    <div className="login-wrap"><form className="login-card" onSubmit={login}>
      <div className="logo"><div className="logo-mark">JI</div><div><b>Jogur Interior</b><small>Interior Design & Construction</small></div></div>
      <h1>Welcome</h1><p className="muted">Login with the email and password given by Admin.</p>
      {authErr && <div className="error">{authErr}</div>}
      <label>Email</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      <div style={{ height: 12 }} />
      <label>Password</label><input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      <div style={{ height: 18 }} />
      <button className="btn primary" style={{ width: '100%', padding: 14 }}>Login</button>
      <p className="muted" style={{ textAlign: 'center' }}>You will stay logged in on this phone/browser until you tap Logout.<br />Your interiors, exactly as promised.<br />+91 96066 57028</p>
    </form></div>
  );
  if (profile && profile.is_active === false) return (
    <div className="login-wrap"><div className="login-card"><h1>Access stopped</h1>
      <p className="muted">Your login is deactivated. Please contact Admin.</p>
      <button className="btn" onClick={() => { try { localStorage.removeItem('ji-data-cache'); localStorage.removeItem('ji-profile-cache'); } catch {} supabase.auth.signOut(); }}>Logout</button></div></div>
  );

  window.__actor = profile?.full_name || session?.user?.email || 'Team member';
  const nameOf = (id) => {
    if (!id) return null;
    const hit = data.profiles.find((x) => x.id === id || x.email === id);
    if (hit?.full_name) return hit.full_name;
    if (id === session?.user?.id) return profile?.full_name || session?.user?.email || null;
    return hit?.email || null;
  };
  const fileUploaderName = (f) => {
    const direct = nameOf(f.uploaded_by);
    if (direct) return direct;
    // Older auto-generated PDFs (quotation/BOM) were saved without uploaded_by.
    // Resolve the person from the linked project, which records who saved it.
    const folder = (data.folders || []).find((x) => x.id === f.folder_id);
    const proj = (data.projects || []).find((x) => x.id === folder?.project_id)
      || (data.projects || []).find((x) => x.quotation_no && (f.name || '').startsWith(x.quotation_no));
    const savedBy = proj?.data?.updated_by_name;
    if (savedBy && savedBy !== 'Team member') return savedBy;
    return 'Team member';
  };
  const activityTitle = (text) => {
    if (/approved BOM/i.test(text)) return 'BOM Approved';
    if (/rejected BOM/i.test(text)) return 'BOM Rejected';
    if (/requested BOM approval/i.test(text)) return 'BOM Approval Requested';
    if (/deleted BOM/i.test(text)) return 'BOM Deleted';
    if (/updated (End|Start) Date/i.test(text)) return 'Project Date Updated';
    if (/changed Status/i.test(text)) return 'Project Status Changed';
    if (/changed Owner/i.test(text)) return 'Project Owner Changed';
    if (/uploaded file/i.test(text)) return 'File Uploaded';
    if (/archived/i.test(text)) return 'Project Archived';
    return 'Project Activity';
  };
  const notifications = [
    ...data.files.map((f) => ({ id: 'f' + f.id, icon: '📎', title: 'File Uploaded',
      text: `${fileUploaderName(f)} uploaded file ${f.name} in Documents`, when: f.created_at })),
    ...data.projects.filter((x) => !isArchived(x)).flatMap((x) => (Array.isArray(x.data?.activity) ? x.data.activity : []).filter((a) => a && typeof a.text === 'string').map((a) => ({
      id: 'a' + a.id, icon: (a.text.match(/^\S+/) || ['🔔'])[0], title: activityTitle(a.text),
      text: a.text.replace(/^\S+\s*/, ''), when: a.when }))),
    ...data.projects.filter((x) => !isArchived(x)).map((x) => ({ id: 'p' + x.id, icon: '📁', title: 'Project Updated',
      text: `${x.data?.updated_by_name || 'Team member'} updated Project ${x.client_name || 'Client'} (${x.quotation_no || ''})`, when: x.updated_at || x.created_at })),
    ...(canTab('payments') ? data.payments.map((x) => ({ id: 'pay' + x.id, icon: '💰', title: 'Payment Received',
      text: `Payment ${inr(x.amount)} received (${x.stage || x.method || ''})`, when: x.created_at })) : []),
  ].sort((a, b) => new Date(b.when) - new Date(a.when)).slice(0, 30)
    .filter((n) => !notifState.deleted.includes(n.id + n.when))
    .map((n) => ({ ...n, key: n.id + n.when, read: notifState.read.includes(n.id + n.when) }));
  const unreadCount = notifications.filter((n) => !n.read).length;
  const visibleTabs = TABS.filter(([t]) => canTab(t));
  const activeTab = canTab(tab) ? tab : (visibleTabs[0]?.[0] || 'dashboard');
  const deletedItems = adminProfileOf(data.profiles)?.permissions?.deleted_items || [];
  const deletedFilesAll = adminProfileOf(data.profiles)?.permissions?.deleted_files || [];
  async function restoreDeleted(entry) {
    if (!isAdmin) return;
    const pl = entry.payload || {};
    try {
      if (entry.type === 'project') {
        if (!data.projects.some((x) => x.id === pl.id)) {
          const { error } = await supabase.from('projects').insert(pl); if (error) throw error;
        }
        // Recreate the linked Documents folder if project delete removed it.
        if (!(data.folders || []).some((f) => f.project_id === pl.id)) {
          await supabase.from('client_folders').insert({
            project_id: pl.id, name: pl.client_name || 'Client',
            project_type: pl.project_type || '', quotation_no: pl.quotation_no || '',
          });
        }
      } else if (entry.type === 'payment') {
        if (!data.payments.some((x) => x.id === pl.id)) {
          const { error } = await supabase.from('payments').insert(pl); if (error) throw error;
        }
      } else if (entry.type === 'rate') {
        const { id, ...rest } = pl;
        const { error } = await supabase.from('rate_library').insert(rest); if (error) throw error;
      } else if (['task', 'issue', 'bom'].includes(entry.type)) {
        const proj = data.projects.find((x) => x.id === pl.projectId);
        if (!proj) { setError('Project not found. Restore project first.'); return; }
        const key = entry.type === 'task' ? 'tasks' : entry.type === 'issue' ? 'issues' : 'bom_list';
        const existingItems = proj.data?.[key] || [];
        const next = { ...proj.data, [key]: existingItems.some((x) => x.id && x.id === pl.item?.id) ? existingItems : [...existingItems, pl.item] };
        const { error } = await supabase.from('projects').update({ data: next }).eq('id', proj.id); if (error) throw error;
      } else if (entry.type === 'master') {
        const admin = adminProfileOf(data.profiles);
        const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', admin.id).single();
        const permsNow = latest?.permissions || {};
        const curList = permsNow[pl.key] || [];
        await supabase.from('profiles').update({ permissions: { ...permsNow,
          [pl.key]: curList.some((x) => x.id && x.id === pl.item?.id) ? curList : [...curList, pl.item] } }).eq('id', admin.id);
      } else if (entry.type === 'file') {
        const f = pl;
        if (!data.folders.some((x) => x.id === f.folder_id))
          await supabase.from('client_folders').insert({ id: f.folder_id, name: f.folder_name || 'Restored folder' });
        if (f.subfolder_id && !data.subfolders.some((x) => x.id === f.subfolder_id))
          await supabase.from('subfolders').insert({ id: f.subfolder_id, folder_id: f.folder_id, kind: 'design', name: f.subfolder_name || 'Restored' });
        const { folder_name, subfolder_name, deleted_by, deleted_at, ...file } = f;
        if (!(data.files || []).some((x) => x.id === file.id)) {
          const { error } = await supabase.from('folder_files').insert(file); if (error) throw error;
        }
        const admin = adminProfileOf(data.profiles);
        const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', admin.id).single();
        await supabase.from('profiles').update({ permissions: { ...(latest?.permissions || {}),
          deleted_files: (latest?.permissions?.deleted_files || []).filter((x) => x.id !== f.id) } }).eq('id', admin.id);
        setNotice(`${entry.name} restored ✅`); loadData(); return;
      }
      await saveDeletedItems(data.profiles, deletedItems.filter((x) => x.id !== entry.id));
      setNotice(`${entry.name} restored ✅`); loadData();
    } catch (e) { setError(e.message || String(e)); }
  }
  async function deleteDeletedForever(entry) {
    if (!isAdmin) return;
    if (!(await askDelete({ title: 'Delete Forever', message: `Permanently delete ${entry.name}? This cannot be undone.`, confirmLabel: 'Delete Forever' }))) return;
    if (entry.type === 'file') {
      const { data: refs } = await supabase.from('folder_files').select('id').eq('storage_path', entry.payload.storage_path);
      if (!refs?.length) await supabase.storage.from(BUCKET).remove([entry.payload.storage_path]);
      const admin = adminProfileOf(data.profiles);
      const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', admin.id).single();
      await supabase.from('profiles').update({ permissions: { ...(latest?.permissions || {}),
        deleted_files: (latest?.permissions?.deleted_files || []).filter((x) => x.id !== entry.payload.id) } }).eq('id', admin.id);
    } else {
      await saveDeletedItems(data.profiles, deletedItems.filter((x) => x.id !== entry.id));
    }
    setNotice('Deleted forever.'); loadData();
  }
  const ctx = { data, setData, loadData, profile, isAdmin, perms, can, canTab, setTab, setNotice, setError };

  return (<>
    <DeleteConfirmHost />
    {(pullDist > 2 || refreshing) && (
      <div className="ptr-spinner" aria-live="polite" style={{ transform: `translate(-50%, ${refreshing ? 10 : Math.max(pullDist - 34, -34)}px)`, opacity: refreshing ? 1 : Math.min(pullDist / 40, 1) }}>
        <svg className={refreshing ? 'ptr-spin' : ''} style={{ transform: refreshing ? undefined : `rotate(${Math.min(pullDist * 4, 220)}deg)` }} width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M20 12a8 8 0 1 1-2.34-5.66" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M20.5 3.5v4h-4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>)}
    <div className="layout">
      {mobileNav && <div className="nav-backdrop" onClick={() => setMobileNav(false)} />}
      <aside className={"sidebar" + (collapsed ? " collapsed" : "") + (mobileNav ? " mobile-open" : "")}>
        <div className="logo"><div className="logo-mark">JI</div><div className="logo-text"><b>Jogur Interior</b><small>Team App</small></div>
          <button className="collapse-btn" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => { const v = !collapsed; setCollapsed(v); localStorage.setItem('ji-sidebar', v ? '1' : '0'); }}>{collapsed ? '›' : '‹'}</button></div>
        {visibleTabs.map(([t, label, icon]) => (
          <button key={t} title={label} className={'nav-item' + (!showProfile && activeTab === t ? ' active' : '')} onClick={() => { setShowProfile(false); setTab(t); setMobileNav(false); }}><span>{icon}</span>{label}</button>
        ))}
        <div className="sidebar-bottom">
          <div className="theme-toggle">
            <button className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}>☀ Light</button>
            <button className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}>🌙 Dark</button>
          </div>
          <button className={'nav-item' + (showProfile ? ' active' : '')} title="Profile" onClick={() => { setShowProfile(true); setMobileNav(false); document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' }); }}><span>👤</span>Profile</button>
          <button className="nav-item" title="Logout" onClick={() => { try { localStorage.removeItem('ji-data-cache'); localStorage.removeItem('ji-profile-cache'); } catch {} supabase.auth.signOut(); }}><span>↩</span>Logout</button>
          <div className="user-chip">
            <PersonAvatar profile={profile} name={profile?.full_name || session.user.email} size={42} />
            <div style={{ minWidth: 0 }}><b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{profile?.full_name || session.user.email}</b>
            <div className="muted">{isAdmin ? 'Admin' : (profile?.role || 'Team')}</div></div>
          </div>
        </div>
      </aside>
      <main className="main" ref={mainRef}>
        <div className="topbar">
          <button className="hamburger" aria-label="Open menu" onClick={() => setMobileNav(true)}>☰</button>
          <b style={{ fontSize: 18, flex: 1 }}>{showProfile ? 'Profile' : (TABS.find(([t]) => t === activeTab)?.[1] || 'Dashboard')}</b>
          {isAdmin && <button className="btn" onClick={() => setShowDeleted(true)}>🗑 Deleted ({deletedItems.length + deletedFilesAll.length})</button>}
          {isAdmin && showDeleted && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(3px)', zIndex: 260, display: 'grid', placeItems: 'center', padding: 16 }}
              onClick={() => setShowDeleted(false)}>
              <div style={{ width: 'min(780px,100%)', maxHeight: '86vh', overflowY: 'auto', background: 'var(--card, #1d1d1d)', color: 'var(--text, #fff)', border: '1px solid var(--border)', borderRadius: 18, padding: 24 }}
                onClick={(e) => e.stopPropagation()}>
                <div className="spread"><h2 style={{ margin: 0 }}>🗑 Deleted — All Tabs</h2>
                  <button className="btn" onClick={() => setShowDeleted(false)}>✕ Close</button></div>
                <p className="muted">Only Admin can see and restore. Deleted from Projects, Quotation, Documents, Technical, Procurement, Store, Tasks, Issues, Payments and Rate Library will show here.</p>
                {deletedItems.length + deletedFilesAll.length > 0 && (
                  <div className="row" style={{ margin: '12px 0' }}>
                    <button className="btn primary" onClick={async () => {
                      const entries = [...deletedFilesAll.map((f) => ({ id: 'file-' + f.id, type: 'file', name: f.name, payload: f })), ...deletedItems];
                      for (const entry of entries) await restoreDeleted(entry);
                      setNotice('All deleted items restored ✅'); loadData();
                    }}>↩ Restore all</button>
                    <button className="btn danger" onClick={async () => {
                      if (!(await askDelete({ title: 'Delete All Forever', message: 'Permanently delete all deleted items? This cannot be undone.', confirmLabel: 'Delete All' }))) return;
                      const paths = deletedFilesAll.map((f) => f.storage_path).filter(Boolean);
                      if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
                      const admin = adminProfileOf(data.profiles);
                      const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', admin.id).single();
                      await supabase.from('profiles').update({ permissions: { ...(latest?.permissions || {}), deleted_files: [], deleted_items: [] } }).eq('id', admin.id);
                      setNotice('All deleted items deleted forever.'); loadData();
                    }}>Delete all</button>
                  </div>)}
                {deletedItems.length + deletedFilesAll.length === 0 ? <p className="muted">Nothing deleted.</p> :
                  [...deletedFilesAll.map((f) => ({ id: 'file-' + f.id, type: 'file', name: f.name, tab: 'Documents', deleted_by: f.deleted_by, deleted_at: f.deleted_at, payload: f })),
                   ...deletedItems].map((entry) => (
                    <div key={entry.id} className="spread" style={{ padding: '13px 4px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 10 }}>
                      <span><b>{entry.name}</b><br />
                        <small className="muted">{entry.tab || entry.type} · Deleted by {entry.deleted_by || '—'} · {fmtDate(entry.deleted_at)}</small></span>
                      <span className="row">
                        <button className="btn primary" onClick={() => restoreDeleted(entry)}>↩ Restore</button>
                        <button className="btn danger" onClick={() => deleteDeletedForever(entry)}>Delete forever</button>
                      </span>
                    </div>))}
              </div>
            </div>)}
          <div style={{ position: 'relative' }} ref={notifRef}>
            <button className="bell" onClick={() => setShowNotifications(!showNotifications)} aria-label="Notifications">🔔{unreadCount > 0 && <span className="bell-badge">{unreadCount}</span>}</button>
            {showNotifications && <div className="notif-panel" style={{ padding: 0, width: 'min(430px,92vw)', maxHeight: '78vh' }}>
              <div className="spread" style={{ padding: '16px 18px', borderBottom: '1px solid var(--border)' }}>
                <b style={{ fontSize: 18 }}>🔔 Messages</b>
                <span className="row" style={{ gap: 16 }}>
                  <button style={{ background: 'none', border: 'none', color: 'var(--text)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                    onClick={() => saveNotifState({ ...notifState, read: [...new Set([...notifState.read, ...notifications.map((n) => n.key)])] })}>✓ Mark all read</button>
                  <button style={{ background: 'none', border: 'none', color: 'var(--muted)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                    onClick={() => saveNotifState({ ...notifState, deleted: [...new Set([...notifState.deleted, ...notifications.map((n) => n.key)])] })}>Clear all</button>
                </span>
              </div>
              {notifications.length === 0 ? <p className="muted" style={{ padding: 18 }}>No messages yet.</p> : (() => {
                const timeAgo = (when) => {
                  const mins = Math.max(1, Math.round((Date.now() - new Date(when)) / 60000));
                  if (mins < 60) return `${mins}m ago`;
                  const hrs = Math.round(mins / 60);
                  if (hrs < 24) return `${hrs}h ago`;
                  const days = Math.round(hrs / 24);
                  return days === 1 ? '1 day ago' : `${days} days ago`;
                };
                const groupOf = (when) => {
                  const d = new Date(when); const now = new Date();
                  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
                  const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
                  return diff <= 0 ? 'TODAY' : diff === 1 ? 'YESTERDAY' : diff < 7 ? 'THIS WEEK' : 'EARLIER';
                };
                const groups = ['TODAY', 'YESTERDAY', 'THIS WEEK', 'EARLIER']
                  .map((g) => [g, notifications.filter((n) => groupOf(n.when) === g)])
                  .filter(([, items]) => items.length);
                return groups.map(([group, items]) => (
                  <div key={group}>
                    <div style={{ padding: '14px 18px 8px', fontSize: 12, letterSpacing: 1.2, color: 'var(--muted)', fontWeight: 700 }}>{group}</div>
                    {items.map((n) => (
                      <div key={n.key} onClick={() => { if (!n.read) saveNotifState({ ...notifState, read: [...notifState.read, n.key] }); }}
                        style={{ display: 'flex', gap: 14, padding: '14px 18px', cursor: 'pointer',
                          background: n.read ? 'transparent' : 'rgba(233,30,99,.08)',
                          borderLeft: n.read ? '3px solid transparent' : '3px solid var(--gold)',
                          borderBottom: '1px solid var(--border)' }}>
                        <span style={{ width: 44, height: 44, flex: '0 0 44px', borderRadius: 12, display: 'grid', placeItems: 'center',
                          background: 'var(--card2)', fontSize: 19 }}>{n.icon}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b style={{ fontSize: 15.5 }}>{n.title || 'Message'}</b>
                          <div className="muted" style={{ fontSize: 13.5, marginTop: 3, lineHeight: 1.45 }}>{n.text}</div>
                          <small className="muted" style={{ display: 'block', marginTop: 6 }}>🕐 {timeAgo(n.when)}</small>
                          <span className="row" style={{ marginTop: 6, gap: 14 }}>
                            {!n.read && <button style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 12, cursor: 'pointer', padding: 0 }}
                              onClick={(e) => { e.stopPropagation(); saveNotifState({ ...notifState, read: [...notifState.read, n.key] }); }}>✓ Mark as read</button>}
                            <button style={{ background: 'none', border: 'none', color: '#ff7b72', fontSize: 12, cursor: 'pointer', padding: 0 }}
                              onClick={(e) => { e.stopPropagation(); saveNotifState({ ...notifState, deleted: [...notifState.deleted, n.key] }); }}>🗑 Delete</button>
                          </span>
                        </div>
                        {!n.read && <span style={{ width: 10, height: 10, flex: '0 0 10px', borderRadius: '50%', background: '#f44336', marginTop: 6 }} />}
                      </div>))}
                  </div>));
              })()}
            </div>}
          </div>
        </div>
        {showProfile && (() => {
          const myProjects = data.projects.filter((x) => !isArchived(x) && (x.data?.owner || '').toLowerCase() === (profile?.full_name || '').toLowerCase());
          const modules = visibleTabs;
          return (<div style={{ marginBottom: 22 }}>
            <div className="banner" style={{ background: 'linear-gradient(105deg,#4a3a14,#8a6a24 45%,#e53935)' }}>
              <small>PROFILE</small>
              <h1 style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}><PersonAvatar profile={profile} name={profile?.full_name || 'Niranjan Jogur'} size={64} /> {profile?.full_name || 'Niranjan Jogur'}</h1>
              <p>{session.user.email}</p>
              <span className="chip">{isAdmin ? 'Admin' : (profile?.role || 'Team')}</span><span className="chip">{perms.department ? `${perms.department} · ${perms.departmentPosition || 'Department Member'}` : 'Jogur Interior'}</span>
              <p>● Email verified · member since {profile?.created_at ? fmtDate(profile.created_at) : '—'}</p>
              <div style={{ display: 'flex', gap: 34, flexWrap: 'wrap' }}>
                <span><b style={{ fontSize: 32 }}>{myProjects.length}</b><br /><small>Project teams</small></span>
                <span><b style={{ fontSize: 32 }}>{modules.length}</b><br /><small>Modules open to you</small></span>
              </div>
              <button className="btn" style={{ position: 'absolute', top: 22, right: 22, background: '#fff', color: '#111', border: 'none', borderRadius: 99, padding: '10px 20px' }}
                onClick={() => setEditProfile({ name: profile?.full_name || '', phone: perms.phone || '', bio: perms.bio || '', avatar_url: avatarOf(profile), gender: genderOf(profile) })}>✎ Edit profile</button>
              <div style={{ position: 'absolute', right: 22, bottom: 22, background: 'rgba(20,16,14,.88)', borderRadius: 18, padding: '16px 20px', display: 'flex', gap: 18, alignItems: 'center', color: '#fff' }}>
                <span style={{ width: 74, height: 74, borderRadius: '50%', display: 'grid', placeItems: 'center', textAlign: 'center',
                  background: `conic-gradient(#e91e63 ${Math.round(modules.length / TABS.length * 360)}deg, #4a4a4a 0deg)` }}>
                  <span style={{ width: 58, height: 58, borderRadius: '50%', background: '#241f1c', display: 'grid', placeItems: 'center' }}>
                    <span><b style={{ fontSize: 20 }}>{modules.length}</b><br /><small style={{ fontSize: 9 }}>OF {TABS.length}</small></span>
                  </span>
                </span>
                <span><small style={{ letterSpacing: 1.2, opacity: .75 }}>MODULE ACCESS</small><br />
                  <b>{modules.length} of {TABS.length} modules</b><br />
                  <small>● Open to you&nbsp;&nbsp;<b>{modules.length}</b><br />● Not assigned&nbsp;&nbsp;<b>{TABS.length - modules.length}</b></small></span>
              </div>
            </div>

            <div className="card" style={{ marginTop: 16 }}>
              <div className="spread" style={{ alignItems: 'flex-start' }}>
                <span><small className="muted">INTRODUCTION</small><h2 style={{ marginTop: 2 }}>About</h2>
                <p className="muted">A short introduction visible to your team</p></span>
                <button className="btn" style={{ borderRadius: 99, padding: '8px 18px' }}
                  onClick={() => setEditProfile({ name: profile?.full_name || '', phone: perms.phone || '', bio: perms.bio || '', avatar_url: avatarOf(profile), gender: genderOf(profile) })}>✎ Edit</button>
              </div>
              {perms.bio
                ? <p>{perms.bio}</p>
                : <p className="muted" style={{ border: '1px dashed var(--border)', borderRadius: 12, padding: '14px 16px' }}>No bio yet — tell your team about yourself.</p>}
            </div>

            {isAdmin && (() => {
              const LIMIT = 1024 * 1024 * 1024; // 1 GB Supabase free plan file storage
              const seenPaths = new Set();
              const allFiles = [...(data.files || []), ...deletedFilesAll].filter((f) => {
                const key = f.storage_path || f.id;
                if (!key || seenPaths.has(key)) return false;
                seenPaths.add(key); return true;
              });
              const known = allFiles.filter((f) => Number(f.size_bytes) > 0);
              const used = known.reduce((s, f) => s + Number(f.size_bytes), 0);
              const unknownCount = allFiles.length - known.length;
              const pct = Math.min(100, (used / LIMIT) * 100);
              const remaining = Math.max(0, LIMIT - used);
              const fmt = (b) => b >= 1024 * 1024 * 1024 ? (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
                : b >= 1024 * 1024 ? (b / (1024 * 1024)).toFixed(1) + ' MB'
                : b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : Math.round(b) + ' B';
              const warn = pct > 80;
              const barColor = warn ? '#f44336' : pct > 60 ? '#ff9800' : '#00c853';
              return (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                <span><small className="muted" style={{ letterSpacing: 1.4 }}>ADMIN ONLY</small>
                  <h2 style={{ margin: '2px 0' }}>🗄 Storage</h2>
                  <span className="muted" style={{ fontSize: 13.5 }}>File storage used by Documents, quotation and BOM PDFs</span></span>
                <span className="chip" style={{ margin: 0, background: warn ? 'rgba(244,67,54,.16)' : 'rgba(0,200,83,.16)', color: warn ? '#f44336' : '#00c853', border: 'none', fontWeight: 700 }}>
                  {pct.toFixed(1)}% used</span>
              </div>
              <p style={{ margin: '16px 0 8px' }}><b style={{ fontSize: 26 }}>{fmt(used)}</b>
                <span className="muted"> used of 1 GB · {fmt(remaining)} remaining · {allFiles.length} file{allFiles.length === 1 ? '' : 's'}</span></p>
              <div style={{ height: 14, borderRadius: 99, background: 'var(--card2)', border: '1px solid var(--border)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: Math.max(pct, used > 0 ? 1 : 0) + '%', background: barColor, borderRadius: 99, transition: 'width .4s' }} />
              </div>
              {warn && <p style={{ color: '#f44336', fontWeight: 700, margin: '12px 0 0' }}>⚠ Storage is more than 80% full. Delete old files forever from Deleted, or upgrade Supabase plan.</p>}
              {unknownCount > 0 && <p className="muted" style={{ margin: '10px 0 0', fontSize: 13.5 }}>{unknownCount} file{unknownCount === 1 ? '' : 's'} with unknown size not counted above.</p>}
              <p className="muted" style={{ margin: '10px 0 0', fontSize: 13.5 }}>Supabase free plan file storage. Database is separate (500 MB). This counts app files including Deleted files; exact total is in Supabase → Usage.</p>
            </div>);
            })()}

            {(() => {
              const head = data.profiles.find((x) => x.id !== session.user.id
                && x.permissions?.department && x.permissions.department === perms.department
                && x.permissions?.departmentPosition === 'Department Head');
              const managerName = isAdmin ? '— (you are Admin)' : (head?.full_name || head?.email || 'Niranjan Jogur');
              const adminProfile = data.profiles.find((x) => x.is_admin);
              const adminName = adminProfile?.full_name || adminProfile?.email || 'Niranjan Jogur';
              const deptHeadName = perms.departmentPosition === 'Department Head'
                ? `${profile?.full_name || profile?.email || 'You'} (you)`
                : (head?.full_name || head?.email || (perms.department ? 'Not assigned yet' : '—'));
              const notAssigned = TABS.filter(([t]) => !modules.some(([m]) => m === t));
              const iconBox = (icon) => (
                <span style={{ width: 44, height: 44, flex: '0 0 44px', borderRadius: 12, display: 'grid', placeItems: 'center',
                  background: 'rgba(233,30,99,.14)', fontSize: 19 }}>{icon}</span>);
              const cardHead = (icon, small, title, sub) => (
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>{iconBox(icon)}
                  <span><small className="muted" style={{ letterSpacing: 1.4 }}>{small}</small>
                    <h2 style={{ margin: '2px 0' }}>{title}</h2>
                    <span className="muted" style={{ fontSize: 13.5 }}>{sub}</span></span></div>);
              const inner = { background: 'var(--card2)', borderRadius: 14, padding: '14px 16px' };
              const ago = (when) => {
                if (!when) return '—';
                const hrs = Math.round((Date.now() - new Date(when)) / 3600000);
                return hrs < 1 ? 'Just now' : hrs < 24 ? `${hrs}h ago` : `${Math.round(hrs / 24)} days ago`;
              };
              return (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.9fr) minmax(280px,1fr)', gap: 16, marginTop: 16 }} className="profile-grid">
              <div className="card">
                {cardHead('👥', 'ORGANISATION', 'Your team', 'Who you work with and who approves your requests')}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 22, marginTop: 18 }} className="profile-grid">
                  <div style={inner}>
                    <p style={{ margin: '4px 0' }}><span style={{ color: '#f44336' }}>●</span> Team: <b>{perms.department || 'Jogur Interior'}</b>
                      {perms.department ? ` · ${perms.departmentPosition || 'Department Member'}` : ''}</p>
                    <p style={{ margin: '10px 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span style={{ color: '#e91e63' }}>●</span> Manager: <PersonName profiles={data.profiles} name={managerName} size={28} /></p>
                    {(isAdmin || perms.departmentPosition === 'Department Head') && <>
                      {!isAdmin && <p style={{ margin: '10px 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span style={{ color: '#ff9800' }}>●</span> Department Head: <PersonName profiles={data.profiles} name={deptHeadName.replace(' (you)', '')} size={28} /></p>}
                      <p style={{ margin: '10px 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span style={{ color: '#9c27b0' }}>●</span> Admin: <PersonName profiles={data.profiles} name={adminName} size={28} /></p>
                    </>}
                    <p className="muted" style={{ borderTop: '1px solid var(--border)', paddingTop: 12, margin: '12px 0 4px', fontSize: 13.5 }}>
                      ⇄ Approval routing is off — anyone with the approve permission can approve.</p>
                  </div>
                  <div>
                    <h3 style={{ marginTop: 2 }}>Your projects</h3>
                    {myProjects.length ? myProjects.map((x) => <p key={x.id}>📁 <b>{x.client_name}</b> <span className="muted">{x.quotation_no} · {projStatus(x)}</span></p>)
                      : <p className="muted">You are not owner of any project yet. Set Owner in Projects tab.</p>}
                  </div>
                </div>
              </div>

              <div className="card">
                {cardHead('✉', 'REACH', 'Contact', 'How your team can reach you')}
                <div style={{ ...inner, marginTop: 18, display: 'flex', gap: 14 }}>
                  <span style={{ width: 40, height: 40, flex: '0 0 40px', borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--card)' }}>✉</span>
                  <span style={{ flex: 1, minWidth: 0 }}><span className="muted" style={{ fontSize: 13 }}>Email</span>
                    <span className="chip" style={{ float: 'right', margin: 0, background: 'rgba(0,200,83,.16)', color: '#00c853', border: 'none', fontWeight: 700 }}>● Verified</span>
                    <br /><b style={{ wordBreak: 'break-all' }}>{session.user.email}</b>
                    <br /><small className="muted">Synced from your sign-in account</small></span>
                </div>
                <div style={{ ...inner, marginTop: 12, display: 'flex', gap: 14 }}>
                  <span style={{ width: 40, height: 40, flex: '0 0 40px', borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--card)' }}>📞</span>
                  <span><span className="muted" style={{ fontSize: 13 }}>Phone</span><br />
                    <b>{perms.phone || (isAdmin ? '+91 96066 57028' : 'Not provided')}</b></span>
                </div>
              </div>

              <div className="card">
                {cardHead('🛡', 'PERMISSIONS', 'Role & access', "What you're assigned to and can reach")}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 26, marginTop: 18 }} className="profile-grid">
                  <div>
                    <div style={{ ...inner, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="muted">Role</span>
                      <span className="chip" style={{ margin: 0, background: 'linear-gradient(90deg,#e91e63,#f44336)', color: '#fff', border: 'none', fontWeight: 700 }}>
                        {isAdmin ? 'Admin' : (profile?.role || 'Team')}</span>
                    </div>
                    <p style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>🏢 <span className="muted" style={{ flex: 1 }}>Department</span>
                      <span style={{ textAlign: 'right' }}><b>{perms.department || (isAdmin ? 'Admin — Jogur Interior' : 'Not assigned')}</b>
                      <br /><small className="muted">Managed by administrators</small></span></p>
                    {perms.department && <p style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>👤 <span className="muted" style={{ flex: 1 }}>Position</span>
                      <b>{perms.departmentPosition || 'Department Member'}</b></p>}
                    <p style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                      🔗 <span className="muted" style={{ flex: 1 }}>Reports to</span>
                      <span style={{ textAlign: 'right' }}><b>{managerName}</b>
                      {!isAdmin && <small className="muted"> ({head ? 'department head' : 'admin'})</small>}</span></p>
                    <p style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                      📅 <span className="muted" style={{ flex: 1 }}>Member since</span>
                      <b>{profile?.created_at ? new Date(profile.created_at).toLocaleString('en-IN') : '—'}</b></p>
                  </div>
                  <div>
                    <div className="spread"><h3 style={{ margin: 0 }}>Module access</h3>
                      <span><b>{modules.length}</b> <span className="muted">of {TABS.length} open</span></span></div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
                      {modules.map(([t, label]) => (
                        <span key={t} style={{ background: 'rgba(233,30,99,.13)', borderRadius: 12, padding: '13px 14px', fontWeight: 700, fontSize: 14 }}>
                          <span style={{ display: 'inline-grid', placeItems: 'center', width: 24, height: 24, borderRadius: '50%',
                            background: '#f44336', color: '#fff', marginRight: 9, fontSize: 13 }}>✓</span>{label}</span>))}
                    </div>
                    {notAssigned.length > 0 && <>
                      <p className="muted" style={{ margin: '16px 0 8px' }}>🔒 Not assigned · {notAssigned.length}</p>
                      <div className="row">{notAssigned.map(([t, label]) => (
                        <span key={t} className="chip" style={{ margin: 0, background: 'transparent', border: '1px dashed var(--border)', color: 'var(--muted)' }}>{label}</span>))}</div>
                    </>}
                  </div>
                </div>
              </div>

              <div className="card">
                {cardHead('🔑', 'ACCOUNT', 'Security', 'Sign-in and account security details')}
                <div style={{ ...inner, marginTop: 18, display: 'flex', gap: 14 }}>
                  <span style={{ width: 40, height: 40, flex: '0 0 40px', borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--card)' }}>→</span>
                  <span><span className="muted" style={{ fontSize: 13 }}>Signed in with</span><br /><b>Email &amp; password</b></span>
                </div>
                <p style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <span className="muted">🕐 Last sign-in</span><b>{ago(session.user.last_sign_in_at)}</b></p>
                <p style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <span className="muted">📅 Account created</span>
                  <b>{profile?.created_at ? new Date(profile.created_at).toLocaleString('en-IN') : '—'}</b></p>
                <div className="row" style={{ marginTop: 14 }}>
                  <button className="btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀ Light mode' : '🌙 Dark mode'}</button>
                  <button className="btn danger" onClick={() => { try { localStorage.removeItem('ji-data-cache'); localStorage.removeItem('ji-profile-cache'); } catch {} supabase.auth.signOut(); }}>Logout</button>
                </div>
              </div>
            </div>);
            })()}
          </div>);
        })()}
        {editProfile && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 140, display: 'grid', placeItems: 'center', padding: 16 }}
            onClick={() => setEditProfile(null)}>
            <div className="card modal-card" style={{ width: 'min(520px,100%)' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-scroll">
              <div className="spread"><h2 style={{ margin: 0 }}>Edit profile</h2>
                <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setEditProfile(null)}>✕</button></div>
              <p className="muted">Update how your photo, name, phone, and bio appear across the app.</p>
              <AvatarPicker name={editProfile.name || profile?.full_name || session.user.email}
                value={editProfile.avatar_url || ''} gender={editProfile.gender || ''} onError={setError}
                onChange={(avatar_url) => setEditProfile({ ...editProfile, avatar_url })} />
              <GenderPicker value={editProfile.gender || ''}
                onChange={(gender) => setEditProfile({ ...editProfile, gender })} />
              <label style={{ marginTop: 14 }}>Name</label>
              <input value={editProfile.name} onChange={(e) => setEditProfile({ ...editProfile, name: e.target.value })} />
              <label style={{ marginTop: 14 }}>Phone</label>
              <input value={editProfile.phone} placeholder="Optional"
                onChange={(e) => setEditProfile({ ...editProfile, phone: e.target.value })} />
              <label style={{ marginTop: 14 }}>Bio <span style={{ float: 'right' }}>{editProfile.bio.length}/2000</span></label>
              <textarea rows={4} maxLength={2000} value={editProfile.bio} placeholder="Tell your team about yourself"
                onChange={(e) => setEditProfile({ ...editProfile, bio: e.target.value })} />
              </div>
              <div className="modal-footer">
                <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setEditProfile(null)}>Cancel</button>
                <button className="btn primary" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={async () => {
                  const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', session.user.id).single();
                  const nextProfile = { ...profile,
                    full_name: editProfile.name.trim() || profile?.full_name,
                    permissions: { ...(latest?.permissions || profile?.permissions || {}),
                      phone: editProfile.phone.trim(), bio: editProfile.bio.trim(),
                      avatar_url: editProfile.avatar_url || '', gender: editProfile.gender || '' } };
                  const { error } = await supabase.from('profiles').update({
                    full_name: nextProfile.full_name, permissions: nextProfile.permissions,
                  }).eq('id', session.user.id);
                  if (error) setError(error.message);
                  else {
                    setProfile(nextProfile);
                    setData((prev) => ({ ...prev, profiles: (prev.profiles || []).map((x) => x.id === nextProfile.id ? nextProfile : x) }));
                    try { localStorage.setItem('ji-profile-cache', JSON.stringify(nextProfile)); } catch { /* ignore */ }
                    setEditProfile(null); setNotice('Profile saved. Photo and name updated everywhere ✅'); loadData();
                  }
                }}>Save changes</button>
              </div>
            </div>
          </div>)}
        {(notice || error) && <div className={'toast ' + (error ? 'toast-error' : '')}>
          <span>{error || notice}</span>
          <button onClick={() => { setNotice(''); setError(''); }}>✕</button></div>}
        {!showProfile && (loading ? <div style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          <div><div className="loading-spinner" />
            <p style={{ fontSize: 18, fontWeight: 700, marginTop: 18 }}>Loading your projects…</p>
            <p className="muted">Please wait a moment</p></div></div> : <>
          {activeTab === 'dashboard' && <Dashboard {...ctx} />}
          {activeTab === 'savedProjects' && <SavedProjects {...ctx} />}
          {activeTab === 'tracker' && <ProjectTracker {...ctx} />}
          {activeTab === 'quotation' && <Quotation {...ctx} />}
          {activeTab === 'documents' && <Folders kind="documents" {...ctx} />}
          {activeTab === 'technical' && <TechnicalDesign {...ctx} />}
          {activeTab === 'procurement' && <Procurement {...ctx} />}
          {activeTab === 'purchase' && <PurchaseProcurement {...ctx} />}
          {activeTab === 'payments' && <Payments {...ctx} />}
          {activeTab === 'rateLibrary' && <RateLibrary {...ctx} />}
          {activeTab === 'tasks' && <Tasks key={'tasks-' + tabNonce} {...ctx} />}
          {activeTab === 'phases' && <Phases key={'phases-' + tabNonce} {...ctx} />}
          {activeTab === 'issues' && <Issues key={'issues-' + tabNonce} {...ctx} />}
          {activeTab === 'team' && canTab('team') && <Team {...ctx} />}
        </>)}
      </main>
      <nav className="bottom-nav">
        {visibleTabs.map(([t, label, icon]) => (
          <button key={t} className={!showProfile && activeTab === t ? 'active' : ''} onClick={() => { setShowProfile(false); setTab(t); }}><span>{icon}</span>{label.replace('Saved ', '').replace('My Rate ', 'Rate ')}</button>
        ))}
        <button className={showProfile ? 'active' : ''} onClick={() => { setShowProfile(true); document.querySelector('.main')?.scrollTo({ top: 0 }); }}><span>👤</span>Profile</button>
      </nav>
    </div>
    </>);
}

function paymentSummary(data, projectId, approvedFallback) {
  const account = data.accounts.find((a) => a.project_id === projectId);
  const approved = account?.approved_amount != null ? Number(account.approved_amount) : Number(approvedFallback) || 0;
  const paid = data.payments.filter((p) => p.project_id === projectId).reduce((s, p) => s + Number(p.amount || 0), 0);
  const rawBalance = approved - paid;
  const balance = rawBalance <= 1 ? 0 : rawBalance;
  const pct = approved > 0 ? Math.min(100, Math.round((paid / approved) * 100)) : 0;
  const status = paid <= 0 ? 'Not started' : approved > 0 && balance <= 0 ? 'Fully paid' : pct <= 15 ? 'Advance paid' : 'Part paid';
  return { approved, paid, balance, pct, status };
}

const isArchived = (proj) => Boolean(proj?.data?.archived);
async function setArchived(proj, archived, setNotice, setError, loadData) {
  const label = archived ? 'Archive' : 'Unarchive';
  if (!(await askDelete({ title: `${label} Project`, message: `${label} project for ${proj.client_name || 'Client'}?`, confirmLabel: `${label} Project` }))) return false;
  const { error } = await supabase.from('projects').update({ data: { ...proj.data, archived, updated_by_name: window.__actor || 'Team member' }, updated_at: new Date().toISOString() }).eq('id', proj.id);
  if (error) { setError(error.message); return false; }
  setNotice(archived ? 'Project archived.' : 'Project unarchived.');
  loadData(); return true;
}

function DatePicker({ value, onChange, disabled, color }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const selected = value ? new Date(value + 'T00:00:00') : null;
  const [view, setView] = useState(() => selected || new Date());
  useEffect(() => { if (selected) setView(selected); }, [value]);
  useEffect(() => { if (!open) return; const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('touchstart', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); }; }, [open]);
  const year = view.getFullYear(), month = view.getMonth();
  const first = new Date(year, month, 1);
  const startDay = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startDay; i++) cells.push(new Date(year, month, i - startDay + 1));
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7) cells.push(new Date(year, month, daysInMonth + (cells.length - startDay - daysInMonth) + 1));
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = iso(new Date());
  const move = (months) => setView(new Date(year, month + months, 1));
  return (<span className="datepicker" ref={ref} onClick={(e) => e.stopPropagation()}>
    <button type="button" className="date-btn" disabled={disabled} style={color ? { color, fontWeight: 700 } : undefined}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect();
        setPos({ top: Math.min(r.bottom + 6, window.innerHeight - 360), left: Math.max(8, Math.min(r.left, window.innerWidth - 300)) });
        setOpen(!open); }}>
      📅 {selected ? fmtDate(value) : 'Select date'}</button>
    {open && <div className="calendar" style={pos ? { position: 'fixed', top: pos.top, left: pos.left } : undefined}>
      <div className="cal-head">
        <span><button type="button" onClick={() => move(-12)}>«</button><button type="button" onClick={() => move(-1)}>‹</button></span>
        <b>{view.toLocaleString('en-IN', { month: 'short' })} {year}</b>
        <span><button type="button" onClick={() => move(1)}>›</button><button type="button" onClick={() => move(12)}>»</button></span>
      </div>
      <div className="cal-grid cal-days">{['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="cal-grid">{cells.map((d, i) => (
        <button type="button" key={i}
          className={'cal-cell' + (d.getMonth() !== month ? ' dim' : '') + (iso(d) === value ? ' selected' : '') + (iso(d) === todayIso ? ' today' : '')}
          onClick={() => { onChange(iso(d)); setOpen(false); }}>{d.getDate()}</button>))}</div>
      <button type="button" className="cal-today" onClick={() => { onChange(todayIso); setOpen(false); }}>Today</button>
    </div>}
  </span>);
}


const waClient = (proj, text) => {
  const phone = String(proj?.data?.client_phone || '').replace(/\D/g, '');
  const full = phone.length === 10 ? '91' + phone : phone;
  if (!full) { alert('Client phone number is not added in this project. Open quotation, add Client phone, save.'); return; }
  const encoded = encodeURIComponent(text);
  const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (isMobile) { window.location.href = `whatsapp://send?phone=${full}&text=${encoded}`; }
  else { window.open(`https://web.whatsapp.com/send?phone=${full}&text=${encoded}`, 'jogur-whatsapp'); }
};
const projectUpdateText = (proj) => `Namaste ${proj.client_name || ''},\n\nUpdate from Jogur Interior on your project (${proj.project_type || ''}):\n• Status: ${projStatus(proj)}\n• Work completed: ${projProgress(proj)}%${proj.data?.end_date ? `\n• Expected completion: ${fmtDate(proj.data.end_date)}` : ''}\n\nThank you for trusting Jogur Interior.\n— Niranjan, Jogur Interior\n+91 96066 57028`;
const paymentReminderText = (proj, balance) => `Namaste ${proj.client_name || ''},\n\nGentle payment reminder from Jogur Interior for your project (${proj.quotation_no || ''}).\n• Balance pending: ${inr(balance)}${proj.data?.end_date ? `\n• Project completion date: ${fmtDate(proj.data.end_date)}` : ''}\n\nPlease let us know if you need the payment details. Thank you.\n— Niranjan, Jogur Interior\n+91 96066 57028`;

function CardMenu({ items }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  useEffect(() => { if (!open) return; const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('touchstart', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); }; }, [open]);
  const visible = items.filter(Boolean);
  if (!visible.length) return null;
  return (<div className="card-menu" ref={ref} onClick={(e) => e.stopPropagation()}>
    <button className="dots" aria-label="More options" onClick={(e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const menuH = Math.min(visible.length * 47 + 14, window.innerHeight - 24);
      const top = r.bottom + 6 + menuH > window.innerHeight ? Math.max(8, r.top - menuH - 6) : r.bottom + 6;
      setPos({ top, right: Math.max(8, window.innerWidth - r.right), maxHeight: menuH });
      setOpen(!open);
    }}>⋮</button>
    {open && <div className="card-menu-list" style={pos ? { position: 'fixed', top: pos.top, right: pos.right, maxHeight: pos.maxHeight, overflowY: 'auto' } : undefined}>{visible.map((it, i) => (
      <button key={i} className={it.danger ? 'danger-text' : ''} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>))}</div>}
  </div>);
}


const TASK_TEMPLATE = [
  ['Quotations & Payment Details', ['Quotation Prepared', 'Quotation Shared with Client', 'Advance Payment Received']],
  ['Design', ['Initial Design Consultation With Client', 'Concept Design Development (2D/3D)', 'Material Selection', 'Design Review With Technical Design', 'Site Masking', 'Design Signoff with Client & Presentation', 'Design Package Released For Technical Design', 'Quotation Review as per the Final Design']],
  ['Sales Handover', ['Sales Handover Package']],
  ['Technical Design', ['Infuria Design Development', 'Production Files Review with Team Head', 'Technical Package Review Meeting with Ops team', 'Technical to Procurement Handover Package', 'Technical to Production Handover Package', 'Technical to Execution Handover Package']],
  ['Procurement', ['Inventory Verification & Allocation', 'Request for Quotation', 'PO Issued', 'Modulars BOM Material Status', 'Non-Modular BOM Material Status', 'Hardware & Accessories BOM Material Status']],
  ['Production', ['Production Files Review & Scheduling', 'Production Status', 'Quality Check', 'Sorting & Packing', 'Production To Execution Package Handover']],
  ['Modular', ['Modular Dispatch', 'Modular Installation (Progress report)', 'Snag List Report & Clearance', 'Quality Check', 'Deep Cleaning & Wind-up', 'Final Review with Tech & Design team (on-Site)']],
  ['Non Modular', ['Execution Planning & Scheduling', 'Site Inspection', 'Site Preparation', 'Non-Modular Dispatch', 'Non-Modular Installation (Progress report)', 'Snag List Report & Clearance']],
  ['Handover and Closure', ['Final Project Handover to Client', 'Project Feedback & Testimony', 'Project Closure']],
];
const defaultTasks = () => TASK_TEMPLATE.flatMap(([group, names]) => names.map((name) => ({ id: uid(), group, name, owner: '', status: 'To be taken', done: false })));

// Department given in Team access automatically maps to its task groups and phases.
const DEPT_TASK_GROUPS = {
  'Sales Department': ['Quotations & Payment Details', 'Sales Handover'],
  'Design Department': ['Design'],
  'Technical Design Department': ['Technical Design'],
  'Procurement Department': ['Procurement'],
  'Production Department': ['Production'],
  'Execution Department': ['Modular', 'Non Modular', 'Handover and Closure'],
  'Team Head': TASK_TEMPLATE.map(([g]) => g),
};
const DEPT_PHASES = {
  'Sales Department': ['Sales Phase'],
  'Design Department': ['Design Phase'],
  'Technical Design Department': ['Technical Design Phase'],
  'Procurement Department': ['Procurement Phase'],
  'Production Department': ['Production Phase'],
  'Execution Department': ['Execution Phase', 'Post Installation & Handover Phase'],
  'Team Head': ['Sales Phase', 'Design Phase', 'Technical Design Phase', 'Procurement Phase', 'Production Phase', 'Execution Phase', 'Post Installation & Handover Phase'],
};
const deptOf = (profile) => profile?.permissions?.department || '';
const GROUP_DEPARTMENT = {
  'Quotations & Payment Details': 'Sales Department', 'Sales Handover': 'Sales Department',
  'Design': 'Design Department', 'Technical Design': 'Technical Design Department',
  'Procurement': 'Procurement Department', 'Production': 'Production Department',
  'Modular': 'Execution Department', 'Non Modular': 'Execution Department',
  'Handover and Closure': 'Execution Department',
};
const PHASE_DEPARTMENT = {
  'Sales Phase': 'Sales Department', 'Design Phase': 'Design Department',
  'Technical Design Phase': 'Technical Design Department', 'Procurement Phase': 'Procurement Department',
  'Production Phase': 'Production Department', 'Execution Phase': 'Execution Department',
  'Post Installation & Handover Phase': 'Execution Department',
};
// Assign dropdown: only that department's members and heads (+ Team Head / Admin).
function DepartmentOwnerSelect({ profiles, department, value, disabled, onChange }) {
  const people = profiles.filter((x) => x.is_admin
    || x.permissions?.department === department
    || x.permissions?.department === 'Team Head');
  const names = people.map((x) => x.full_name || x.email);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0, maxWidth: '100%' }}>
      <PersonAvatar profiles={profiles} name={value || 'Unassigned'} size={28} />
    <select className="owner-input" disabled={disabled} value={value || ''} style={{ minWidth: 0 }}
      title={department ? `Only ${department} members and heads` : 'Assign owner'}
      onChange={(e) => onChange(e.target.value)}>
      <option value="">👤 Unassigned</option>
      {value && !names.includes(value) && <option value={value}>{value}</option>}
      {people.map((x) => {
        const name = x.full_name || x.email;
        return <option key={x.id} value={name}>{name}</option>;
      })}
      {people.length === 0 && <option value="" disabled>No {department} member yet — add in Team</option>}
    </select></span>);
}



function ViewMenu({ label, views, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (!open) return; const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('touchstart', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); }; }, [open]);
  return (<div className="view-menu" ref={ref}>
    <button className="view-btn" onClick={() => setOpen(!open)}>{value} ▾</button>
    {open && <div className="view-list">
      <div className="view-head">⌄ Predefined Views</div>
      {views.map((v) => <button key={v} className={v === value ? 'on' : ''} onClick={() => { onChange(v); setOpen(false); }}>{v}</button>)}
    </div>}
  </div>);
}

function ProjectPicker({ title, projects, profiles, onOpen }) {
  return (<>
    <div className="banner"><small>{title}</small><h1>Select project</h1><p>Click a project line to open its {title.toLowerCase()}.</p></div>
    {projects.length === 0 ? <div className="card"><p className="muted">No projects yet. Create a quotation first.</p></div> :
    <div className="proj-table">
      <div className="proj-row proj-head"><span>Project Name</span><span>%</span><span>Owner</span><span>Status</span><span>Start Date</span><span>End Date</span><span></span></div>
      {projects.map((x) => { const t = x.data?.tasks || [];
        const done = t.filter((y) => y.done || y.status === 'Completed').length;
        const pct = projProgress(x); const st = projStatus(x);
        return (<div className="proj-row clickable" key={x.id} onClick={() => onOpen(x.id)}>
          <span><b>📁 {x.client_name || 'Client'}</b><br /><small className="muted">{x.project_type} · {x.quotation_no} · {t.length ? `${done} of ${t.length} tasks completed` : 'Tasks not added yet'}</small></span>
          <span><span className="proj-progress"><span style={{ width: pct + '%' }} /></span> {pct}%</span>
          <span><PersonName profiles={profiles} name={x.data?.owner || '—'} size={26} /></span>
          <span><span className="status-pill" style={{ background: STATUS_COLORS[st] || '#b8c4ce' }}>{st}</span></span>
          <span>{x.data?.start_date ? fmtDate(x.data.start_date) : '—'}</span>
          <span>{x.data?.end_date ? fmtDate(x.data.end_date) : '—'}
            {x.data?.end_date && pct < 100 && new Date(x.data.end_date) < new Date(new Date().toDateString()) &&
              <small style={{ color: '#ff7b72', fontWeight: 800, display: 'block' }}>Delayed by {Math.round((new Date(new Date().toDateString()) - new Date(x.data.end_date)) / 86400000)} day(s)</small>}</span>
          <span style={{ fontSize: 20 }}>›</span>
        </div>); })}
    </div>}
  </>);
}

function Tasks({ data, loadData, can, setNotice, setError, isAdmin, setTab, profile, initialProjectId, onBack }) {
  const projects = data.projects.filter((x) => !isArchived(x));
  const [projectId, setProjectId] = useState(initialProjectId || null);
  const proj = projects.find((x) => x.id === projectId);
  const tasks = proj?.data?.tasks?.length ? proj.data.tasks : [];
  const doneCount = tasks.filter((t) => t.done || t.status === 'Completed').length;
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
  const canEdit = can('editTasks') || can('editQuotation');
  const [view, setView] = useState('All Open');
  const [justCompleted, setJustCompleted] = useState([]);
  const myName = profile?.full_name || profile?.email || '';
  const overdue = proj?.data?.end_date && new Date(proj.data.end_date) < new Date(new Date().toDateString());
  const taskVisible = (t) => {
    const done = t.done || t.status === 'Completed';
    const mine = t.owner && (t.owner === myName || t.owner === profile?.email);
    switch (view) {
      case 'All Open': return !done || justCompleted.includes(t.id);
      case 'All Closed': return done;
      case 'All Overdue & Open': return !done && overdue;
      case 'Unassigned': return !t.owner;
      case 'My Open': return mine && (!done || justCompleted.includes(t.id));
      case 'My Closed': return mine && done;
      case 'My Overdue & Open': return mine && !done && overdue;
      case "Today's Tasks": return !done && (t.status === 'In Progress' || t.status === 'On Track');
      default: return true;
    }
  };

  async function saveTasks(next, msg) {
    const done = next.filter((t) => t.done || t.status === 'Completed').length;
    const progress = next.length ? Math.round((done / next.length) * 100) : 0;
    const localToday = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
    const phases = { ...(proj.data.phases || {}) };
    PHASES.forEach(([name, groups]) => {
      const pt = next.filter((t) => groups.includes(t.group));
      const allDone = pt.length > 0 && pt.every((t) => t.done || t.status === 'Completed');
      if (allDone && !phases[name]?.completed_at) phases[name] = { ...(phases[name] || {}), completed_at: localToday };
      if (!allDone && phases[name]?.completed_at && phases[name]?.status !== 'Completed') phases[name] = { ...phases[name], completed_at: null };
    });
    const { error } = await supabase.from('projects').update({
      data: { ...proj.data, updated_by_name: window.__actor || 'Team member', tasks: next, phases, progress, status: progress === 100 ? 'Completed' : (proj.data.status === 'Completed' ? 'In Progress' : proj.data.status) },
      updated_at: new Date().toISOString(),
    }).eq('id', proj.id);
    if (error) setError(error.message); else { if (msg) setNotice(msg); loadData(); }
  }
  const patchTask = (id, patch) => {
    if (patch.done || patch.status === 'Completed') setJustCompleted((x) => x.includes(id) ? x : [...x, id]);
    saveTasks(tasks.map((t) => t.id === id ? { ...t, ...patch } : t));
  };
  function addTask(group) {
    const name = prompt(`New task in ${group}:`);
    if (!name?.trim()) return;
    saveTasks([...tasks, { id: uid(), group, name: name.trim(), owner: '', status: 'To be taken', done: false }], 'Task added.');
  }

  if (!proj) return <ProjectPicker title="Tasks" projects={projects} profiles={data.profiles} onOpen={(id) => { setJustCompleted([]); setProjectId(id); }} />;
  return (<>
    <div className="row" style={{ marginBottom: 14 }}>
      <ViewMenu label="All Tasks" value={view} onChange={setView}
        views={['All Tasks', 'All Open', 'All Closed', 'All Overdue & Open', 'Unassigned', 'My Open', 'My Closed', 'My Overdue & Open', "Today's Tasks"]} />
      <button className="btn" onClick={() => { if (onBack) onBack(); else { setJustCompleted([]); setProjectId(null); sessionStorage.removeItem('selectedProjectId'); } }}>← Back</button>
    </div>
    <div className="banner"><small>TASKS</small><h1>{proj.client_name || 'Client'}</h1>
      <p>{doneCount} of {tasks.length} tasks completed · {pct}% project completed</p>
      <div className="progress" style={{ marginTop: 14, background: 'rgba(255,255,255,.25)' }}><div style={{ width: pct + '%' }} /></div></div>
    <div className="row" style={{ marginBottom: 16 }}>
      {canEdit && tasks.length === 0 && <button className="btn primary" onClick={() => saveTasks(defaultTasks(), 'All tasks added for this project.')}>+ Add all tasks</button>}
      {canEdit && tasks.length > 0 && <button className="btn" onClick={async () => { if (await askDelete({ title: 'Reset Task List', message: 'Reset tasks to the standard list? Current task status will be lost. This cannot be undone.', confirmLabel: 'Reset Tasks' })) saveTasks(defaultTasks(), 'Tasks reset.'); }}>Reset task list</button>}
    </div>
    {tasks.length === 0 ? <div className="card"><p className="muted">No tasks for this project yet. Tap <b>+ Add all tasks</b> — Design, Technical, Procurement, Production, Modular, Non Modular and Handover tasks will come automatically.</p></div> :
    <div className="proj-table">
      <div className="task-row proj-head"><span></span><span>Task Name</span><span>Owner</span><span>Status</span><span></span></div>
      {TASK_TEMPLATE.map(([group]) => {
        const groupTasks = tasks.filter((t) => t.group === group && taskVisible(t));
        if (!groupTasks.length) return null;
        return (<div key={group}>
          <div className="task-group">{group} <span className="muted">({groupTasks.filter((t) => t.done || t.status === 'Completed').length}/{groupTasks.length})</span></div>
          {groupTasks.map((t) => { const done = t.done || t.status === 'Completed'; return (
            <div className="task-row" key={t.id}>
              <input type="checkbox" disabled={!canEdit} checked={done} style={{ width: 20, height: 20 }}
                onChange={(e) => patchTask(t.id, { done: e.target.checked, status: e.target.checked ? 'Completed' : 'To be taken' })} />
              <span style={{ textDecoration: done ? 'line-through' : 'none', opacity: done ? .65 : 1 }}>{t.name}</span>
              <span><DepartmentOwnerSelect profiles={data.profiles} department={GROUP_DEPARTMENT[group]}
                value={t.owner || ''} disabled={!canEdit}
                onChange={(owner) => patchTask(t.id, { owner })} /></span>
              <select className="status-select" disabled={!canEdit} value={t.status || 'To be taken'}
                style={{ background: STATUS_COLORS[t.status] || '#b8c4ce' }}
                onChange={(e) => patchTask(t.id, { status: e.target.value, done: e.target.value === 'Completed' })}>
                {PROJECT_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              {can('delete') ? <button className="dots" title="Delete task" onClick={async () => { if (await askDelete({ title: 'Delete Task', message: `Delete task "${t.name}"?`, confirmLabel: 'Delete Task' })) { await moveToDeleted(data.profiles, [{ type: 'task', tab: 'Tasks', name: t.name, payload: { projectId: proj.id, item: t } }]); saveTasks(tasks.filter((x) => x.id !== t.id), 'Task deleted.'); } }}>✕</button> : <span />}
            </div>); })}
          {canEdit && <div className="task-row"><span /><button className="add-task" onClick={() => addTask(group)}>+ Add Task</button><span /><span /><span /></div>}
        </div>);
      })}
    </div>}
  </>);
}



function Phases({ data, loadData, can, setNotice, setError, setTab, profile, isAdmin, initialProjectId, onBack }) {
  const projects = data.projects.filter((x) => !isArchived(x));
  const [projectId, setProjectId] = useState(initialProjectId || null);
  const proj = projects.find((x) => x.id === projectId);
  const tasks = proj?.data?.tasks || [];
  const saved = proj?.data?.phases || {};
  const canEdit = can('editTasks') || can('editQuotation');
  const [view, setView] = useState('All Phases');
  const myName = profile?.full_name || profile?.email || '';

  async function savePhase(name, patch) {
    const phases = { ...saved, [name]: { ...(saved[name] || {}), ...patch } };
    const { error } = await supabase.from('projects').update({ data: { ...proj.data, phases, updated_by_name: window.__actor || 'Team member' }, updated_at: new Date().toISOString() }).eq('id', proj.id);
    if (error) setError(error.message); else loadData();
  }
  if (!proj) return <ProjectPicker title="Phases" projects={projects} profiles={data.profiles} onOpen={setProjectId} />;
  const totalDone = tasks.filter((t) => t.done || t.status === 'Completed').length;
  const totalPct = tasks.length ? Math.round((totalDone / tasks.length) * 100) : 0;
  return (<>
    <div className="row" style={{ marginBottom: 14 }}>
      <ViewMenu label="All Phases" value={view} onChange={setView}
        views={['All Phases', 'Active', 'Completed', 'Overdue & Open', 'Due this week', 'Due this month', 'Unassigned', 'My Active', 'My Completed']} />
      <button className="btn" onClick={() => { if (onBack) onBack(); else { setProjectId(null); sessionStorage.removeItem('selectedProjectId'); } }}>← Back</button>
    </div>
    <div className="banner"><small>PHASES</small><h1>{proj.client_name || 'Client'}</h1>
      <p>{totalPct}% project completed · {totalDone} of {tasks.length} tasks done</p>
      <div className="progress" style={{ marginTop: 14, background: 'rgba(255,255,255,.25)' }}><div style={{ width: totalPct + '%' }} /></div></div>
    <div className="row" style={{ marginBottom: 16 }}>
      <button className="btn gold" onClick={() => setTab('tasks')}>Open Tasks</button>
    </div>
    {tasks.length === 0 && <div className="card" style={{ marginBottom: 16 }}><p className="muted">Tasks not added yet for this project. Open Tasks tab and tap + Add all tasks — phase % will then calculate automatically.</p></div>}
    <div className="proj-table">
      <div className="phase-row proj-head"><span>Phase Name</span><span>%</span><span>Status</span><span>Owner</span><span>Start Date</span><span>End Date</span><span>Tasks</span></div>
      {PHASES.map(([name, groups]) => {
        const phaseTasks = tasks.filter((t) => groups.includes(t.group));
        const done = phaseTasks.filter((t) => t.done || t.status === 'Completed').length;
        const pct = phaseTasks.length ? Math.round((done / phaseTasks.length) * 100) : 0;
        const info = saved[name] || {};
        const autoStatus = pct === 100 && phaseTasks.length ? 'Completed' : done > 0 ? 'In Progress' : 'To be taken';
        const status = info.status || autoStatus;
        const late = info.end_date && pct < 100 && new Date(info.end_date) < new Date(new Date().toDateString());
        const lateDays = late ? Math.round((new Date(new Date().toDateString()) - new Date(info.end_date)) / 86400000) : 0;
        const mine = info.owner && (info.owner === myName || info.owner === profile?.email);
        const due = info.end_date ? new Date(info.end_date) : null;
        const now = new Date(new Date().toDateString());
        const visible = view === 'All Phases' ? true
          : view === 'Active' ? status !== 'Completed'
          : view === 'Completed' ? status === 'Completed'
          : view === 'Overdue & Open' ? late
          : view === 'Due this week' ? due && due >= now && due <= new Date(now.getTime() + 7 * 86400000)
          : view === 'Due this month' ? due && due.getMonth() === now.getMonth() && due.getFullYear() === now.getFullYear()
          : view === 'Unassigned' ? !info.owner
          : view === 'My Active' ? mine && status !== 'Completed'
          : view === 'My Completed' ? mine && status === 'Completed' : true;
        if (!visible) return null;
        return (<div className="phase-row" key={name}>
          <span style={{ textDecoration: pct === 100 && phaseTasks.length ? 'line-through' : 'none' }}><b>{name}</b></span>
          <span><span className="proj-progress"><span style={{ width: pct + '%' }} /></span> {pct}%</span>
          <select className="status-select" disabled={!canEdit} value={status} style={{ background: STATUS_COLORS[status] || '#b8c4ce' }}
            onChange={(e) => { const v = e.target.value; const d = new Date(); const lt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; savePhase(name, v === 'Completed' ? { status: v, completed_at: info.completed_at || lt } : { status: v, completed_at: null }); }}>
            {PROJECT_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <DepartmentOwnerSelect profiles={data.profiles} department={PHASE_DEPARTMENT[name]}
            value={info.owner || ''} disabled={!canEdit}
            onChange={(owner) => savePhase(name, { owner })} />
          <DatePicker disabled={!canEdit} value={info.start_date || ''} onChange={(v) => savePhase(name, { start_date: v })} />
          <span>{(() => {
            if (!info.end_date) return <DatePicker disabled={!canEdit} value="" onChange={(v) => savePhase(name, { end_date: v })} />;
            const end = new Date(info.end_date + 'T00:00:00');
            const diff = Math.round((end - now) / 86400000); // + future, - past
            const completed = status === 'Completed' || (pct === 100 && phaseTasks.length > 0);
            let label, colour;
            if (completed && info.completed_at) {
              const cd = Math.round((new Date(info.completed_at + 'T00:00:00') - end) / 86400000);
              if (cd > 0) { label = `Completed ${cd} day${cd === 1 ? '' : 's'} late`; colour = '#ff5252'; }
              else if (cd < 0) { label = `Completed ${-cd} day${cd === -1 ? '' : 's'} early`; colour = '#00c853'; }
              else { label = 'Completed on time'; colour = '#00c853'; }
            } else if (diff < 0) { label = `(${-diff} day${diff === -1 ? '' : 's'} ago)`; colour = '#ff5252'; }
            else if (diff > 0) { label = `(${diff} day${diff === 1 ? '' : 's'} to go)`; colour = '#00c853'; }
            else { label = '(Due today)'; colour = '#ff9800'; }
            return (<><DatePicker disabled={!canEdit} value={info.end_date} color={colour} onChange={(v) => savePhase(name, { end_date: v })} />
              <small style={{ color: colour, fontWeight: 800, display: 'block', marginTop: 3 }}>{label}</small></>);
          })()}</span>
          <span>{done} done · {phaseTasks.length - done} pending<br /><span className="proj-progress"><span style={{ width: pct + '%' }} /></span> {pct}%</span>
        </div>);
      })}
    </div>
  </>);
}


function Issues({ data, loadData, can, setNotice, setError, profile, initialProjectId, onBack }) {
  const projects = data.projects.filter((x) => !isArchived(x));
  const [projectId, setProjectId] = useState(initialProjectId || null);
  const proj = projects.find((x) => x.id === projectId);
  const issues = proj?.data?.issues || [];
  const canEdit = can('editTasks') || can('editQuotation');
  const [view, setView] = useState('All Issues');
  const myName = profile?.full_name || profile?.email || '';
  const isMine = (x) => x && (x === myName || x === profile?.email);

  async function saveIssues(next, msg) {
    const { error } = await supabase.from('projects').update({ data: { ...proj.data, issues: next, updated_by_name: window.__actor || 'Team member' }, updated_at: new Date().toISOString() }).eq('id', proj.id);
    if (error) setError(error.message); else { if (msg) setNotice(msg); loadData(); }
  }
  const patch = (id, p) => saveIssues(issues.map((x) => x.id === id ? { ...x, ...p } : x));
  function addIssue() {
    const name = prompt('Issue name:');
    if (!name?.trim()) return;
    saveIssues([...issues, { id: uid(), no: issues.length + 1, name: name.trim(), reporter: myName, created: new Date().toISOString(), status: 'To be taken', tags: '', assignee: '', due: '' }], 'Issue added.');
  }
  const visible = issues.filter((x) => {
    const done = x.status === 'Completed' || x.status === 'Cancelled';
    const overdue = x.due && !done && new Date(x.due) < new Date(new Date().toDateString());
    switch (view) {
      case 'All Open': return !done;
      case 'All Closed': return done;
      case 'My Open': return isMine(x.assignee) && !done;
      case 'My Closed': return isMine(x.assignee) && done;
      case 'Unassigned': return !x.assignee;
      case 'Overdue & Open': return overdue;
      case 'Created Today': return x.created && new Date(x.created).toDateString() === new Date().toDateString();
      case 'Issues Created By Me': return isMine(x.reporter);
      default: return true;
    }
  });

  if (!proj) return <ProjectPicker title="Issues" projects={projects} profiles={data.profiles} onOpen={setProjectId} />;
  return (<>
    <div className="row" style={{ marginBottom: 14 }}>
      <ViewMenu label="All Issues" value={view} onChange={setView}
        views={['All Issues', 'All Open', 'All Closed', 'My Open', 'My Closed', 'Unassigned', 'Overdue & Open', 'Created Today', 'Issues Created By Me']} />
      <button className="btn" onClick={() => onBack ? onBack() : setProjectId(null)}>← Back</button>
    </div>
    <div className="banner"><small>ISSUES</small><h1>{proj.client_name || 'Client'}</h1>
      <p>{issues.filter((x) => x.status !== 'Completed' && x.status !== 'Cancelled').length} open · {issues.length} total issues</p></div>
    <div className="proj-table">
      <div className="issue-row proj-head"><span>ID</span><span>Issue Name</span><span>Reporter</span><span>Created</span><span>Status</span><span>Tags</span><span>Assignee</span><span>Due Date</span><span></span></div>
      {visible.map((x) => (<div className="issue-row" key={x.id}>
        <span className="muted">#{x.no}</span>
        <span><b style={{ textDecoration: x.status === 'Completed' ? 'line-through' : 'none' }}>{x.name}</b></span>
        <span><PersonName profiles={data.profiles} name={x.reporter || '—'} size={26} /></span>
        <span>{fmtDate(x.created)}</span>
        <select className="status-select" disabled={!canEdit} value={x.status || 'To be taken'}
          style={{ background: STATUS_COLORS[x.status] || '#b8c4ce' }} onChange={(e) => patch(x.id, { status: e.target.value })}>
          {PROJECT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
        <input className="owner-input" placeholder="Tag" disabled={!canEdit} defaultValue={x.tags || ''} key={x.id + (x.tags || '')}
          onBlur={(e) => { if (e.target.value !== (x.tags || '')) patch(x.id, { tags: e.target.value }); }} />
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <PersonAvatar profiles={data.profiles} name={x.assignee || 'Unassigned'} size={28} />
          <input className="owner-input" list="issue-owners" placeholder="👤 Unassigned" disabled={!canEdit} style={{ minWidth: 0 }}
            defaultValue={x.assignee || ''} key={x.id + (x.assignee || '')}
            onBlur={(e) => { if (e.target.value !== (x.assignee || '')) patch(x.id, { assignee: e.target.value }); }} /></span>
        <span><DatePicker disabled={!canEdit} value={x.due || ''} onChange={(v) => patch(x.id, { due: v })} />
          {x.due && x.status !== 'Completed' && new Date(x.due) < new Date(new Date().toDateString()) &&
            <small style={{ color: '#ff7b72', fontWeight: 800, display: 'block' }}>Overdue</small>}</span>
        {can('delete') ? <button className="dots" title="Delete issue" onClick={async () => { if (await askDelete({ title: 'Delete Issue', message: `Delete issue "${x.name}"?`, confirmLabel: 'Delete Issue' })) { await moveToDeleted(data.profiles, [{ type: 'issue', tab: 'Issues', name: x.name, payload: { projectId: proj.id, item: x } }]); saveIssues(issues.filter((y) => y.id !== x.id), 'Issue deleted.'); } }}>✕</button> : <span />}
      </div>))}
      {canEdit && <div className="issue-row"><span /><button className="add-task" onClick={addIssue}>+ Add Issue</button><span /><span /><span /><span /><span /><span /><span /></div>}
      <datalist id="issue-owners">{data.profiles.map((x) => <option key={x.id} value={x.full_name || x.email} />)}</datalist>
    </div>
  </>);
}


function ProjectTracker(props) {
  const { data, setTab, loadData, setNotice, setError, can, profile } = props;
  const [detailId, setDetailId] = useState(null);
  const [detailTab, setDetailTab] = useState('Tasks');
  const [showViews, setShowViews] = useState(false);
  const allProjects = data.projects.filter((p) => !isArchived(p));
  const [view, setView] = useState('All Projects');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState([]);
  const [bulkOwner, setBulkOwner] = useState('');
  const myName = profile?.full_name || '';
  const projects = allProjects.filter((p) => {
    const st = projStatus(p);
    const overdue = p.data?.end_date && st !== 'Completed' && new Date(p.data.end_date) < new Date(new Date().toDateString());
    const phaseViews = { 'Sales Phase': 'Sales', 'Design Phase': 'Design', 'Technical Design Phase': 'Technical Design', 'Procurement Phase': 'Procurement', 'Production Phase': 'Production', 'Execution Phase': 'Execution', 'Handover Phase': 'Delivered' };
    const stageOfProject = (() => {
      if (['Completed', 'Invoiced'].includes(st) || projProgress(p) >= 100) return 'Delivered';
      const tasks = p.data?.tasks || [];
      let current = 'Sales';
      PHASES.forEach(([name, groups]) => {
        const pt = tasks.filter((t) => groups.includes(t.group));
        const done = pt.filter((t) => t.done || t.status === 'Completed').length;
        const completed = p.data?.phases?.[name]?.status === 'Completed' || (pt.length && done === pt.length);
        if (!completed && current === 'Sales') current = name.replace(' Phase', '').replace('Post Installation & Handover', 'Execution');
        if (done > 0 && !completed) current = name.replace(' Phase', '').replace('Post Installation & Handover', 'Execution');
      });
      return current;
    })();
    const viewOk = phaseViews[view] ? stageOfProject === phaseViews[view]
      : view === 'All Projects' ? true
      : view === 'In Progress' ? ['In Progress', 'On Track', 'In Review'].includes(st)
      : view === 'Completed' ? ['Completed', 'Invoiced'].includes(st)
      : view === 'Delayed / Overdue' ? st === 'Delayed' || overdue
      : view === 'My Projects' ? p.data?.owner === myName
      : view === 'No Owner' ? !p.data?.owner
      : view === 'Ending This Month' ? p.data?.end_date && new Date(p.data.end_date).getMonth() === new Date().getMonth() && new Date(p.data.end_date).getFullYear() === new Date().getFullYear()
      : true;
    return viewOk && ((p.client_name || '').toLowerCase().includes(q.toLowerCase()) || (p.quotation_no || '').toLowerCase().includes(q.toLowerCase()) || (p.data?.owner || '').toLowerCase().includes(q.toLowerCase()));
  });
  const changeOwners = async (list, owner) => {
    if (!owner || !list.length) return;
    for (const proj of list) {
      await supabase.from('projects').update({
        data: { ...proj.data, owner, updated_by_name: window.__actor || 'Team member' },
        updated_at: new Date().toISOString(),
      }).eq('id', proj.id);
    }
    setNotice(`Owner changed to ${owner} for ${list.length} project(s).`);
    setSelected([]); loadData();
  };
  const bar = (done, total) => {
    const pct = total ? Math.round((done / total) * 100) : 0;
    return (<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
      <b>{done}</b>
      <span style={{ width: 64, height: 16, background: 'rgba(255,255,255,.14)', borderRadius: 3, position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
        <span style={{ position: 'absolute', inset: 0, width: pct + '%', background: '#66bb6a' }} />
        <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 800, color: '#fff' }}>{pct} %</span>
      </span>
      <span className="muted">{total - done}</span></span>);
  };
  const dateCell = (value, isEnd, done) => {
    if (!value) return '—';
    const d = new Date(value + 'T00:00:00');
    const label = d.toLocaleDateString('en-GB');
    if (!isEnd || done) return label;
    const diff = Math.round((d - new Date(new Date().toDateString())) / 86400000);
    if (diff < 0) return <>{label} <span style={{ color: '#ff5252', fontWeight: 700 }}>({-diff} days ago)</span></>;
    if (diff > 0) return <>{label} <span style={{ color: '#00c853', fontWeight: 700 }}>({diff} days to go)</span></>;
    return <>{label} <span style={{ color: '#ff9800', fontWeight: 700 }}>(Due today)</span></>;
  };
  const detail = allProjects.find((p) => p.id === detailId);
  if (detail) return (<>
    <button className="btn" style={{ marginBottom: 12 }} onClick={() => setDetailId(null)}>← Back to Project Tracker</button>
    <div className="banner"><small style={{ letterSpacing: 2 }}>PROJECT TRACKER</small>
      <h1>{detail.client_name || 'Client'}</h1>
      <span className="chip">{detail.quotation_no}</span><span className="chip">{projStatus(detail)}</span>
      <span className="chip">{projProgress(detail)}% completed</span></div>
    <div className="row" style={{ margin: '14px 0' }}>
      {['Tasks', 'Phases', 'Issues'].map((t) => <button key={t} className={'btn' + (detailTab === t ? ' primary' : '')}
        style={{ borderRadius: 99, padding: '10px 22px' }} onClick={() => setDetailTab(t)}>{t}</button>)}
    </div>
    {detailTab === 'Tasks' && <Tasks key={'t' + detail.id} {...props} initialProjectId={detail.id} onBack={() => setDetailId(null)} />}
    {detailTab === 'Phases' && <Phases key={'p' + detail.id} {...props} initialProjectId={detail.id} onBack={() => setDetailId(null)} />}
    {detailTab === 'Issues' && <Issues key={'i' + detail.id} {...props} initialProjectId={detail.id} onBack={() => setDetailId(null)} />}
  </>);
  return (<>
    <div className="banner"><small style={{ letterSpacing: 2 }}>PROJECT TRACKER</small>
      <h1>Project Tracker</h1>
      <p>Tasks, phases and issues update here automatically when your team completes work.</p>
      <span className="chip">{projects.length} of {allProjects.length} projects</span></div>
    <div className="row" style={{ marginBottom: 14, alignItems: 'flex-start' }}>
      <div style={{ position: 'relative' }}>
        <button onClick={() => setShowViews(!showViews)}
          style={{ background: 'transparent', border: 0, color: '#ff5252', fontSize: 17, fontWeight: 800, cursor: 'pointer', padding: '8px 4px' }}>
          {view} <span style={{ fontSize: 13 }}>⌄</span></button>
        {showViews && <><div style={{ position: 'fixed', inset: 0, zIndex: 79 }} onClick={() => setShowViews(false)} />
        <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 80, width: 260, maxHeight: 460, overflowY: 'auto',
          background: 'var(--card, #1d1d1d)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, boxShadow: '0 24px 60px rgba(0,0,0,.65)' }}>
          <small className="muted" style={{ letterSpacing: 1 }}>⌄ PREDEFINED VIEWS</small>
          {['All Projects', 'In Progress', 'Completed', 'Delayed / Overdue', 'My Projects', 'No Owner', 'Ending This Month',
            'Sales Phase', 'Design Phase', 'Technical Design Phase', 'Procurement Phase', 'Production Phase', 'Execution Phase', 'Handover Phase'].map((v) => (
            <button key={v} onClick={() => { setView(v); setShowViews(false); }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', marginTop: 4, borderRadius: 8, border: 0, cursor: 'pointer',
                background: view === v ? 'rgba(233,30,99,.22)' : 'transparent', color: 'inherit', fontWeight: view === v ? 800 : 500 }}>
              {v}</button>))}
        </div></>}
      </div>
      <input placeholder="Search project, ID or owner…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
    </div>
    <div>
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="proj-table-el" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1180 }}>
        <thead><tr style={{ textAlign: 'left' }}>
          {['', 'ID', 'Project Name', '%', 'Owner', 'Status', 'Tasks', 'Phases', 'Issues', 'Start Date', 'End Date'].map((h) =>
            <th key={h} style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{h}</th>)}
        </tr></thead>
        <tbody>
          {projects.map((p) => {
            const tasks = p.data?.tasks || [];
            const taskDone = tasks.filter((t) => t.done || t.status === 'Completed').length;
            const phaseDone = PHASES.filter(([name, groups]) => {
              if (['Completed', 'Invoiced'].includes(projStatus(p)) || projProgress(p) >= 100) return true;
              if (p.data?.phases?.[name]?.status === 'Completed') return true;
              const pt = tasks.filter((t) => groups.includes(t.group));
              return pt.length > 0 && pt.every((t) => t.done || t.status === 'Completed');
            }).length;
            const issues = p.data?.issues || [];
            const issueDone = issues.filter((i) => ['Completed', 'Cancelled'].includes(i.status)).length;
            const owner = p.data?.owner || '—';
            return (<tr key={p.id} style={{ borderLeft: '3px solid #ff9800' }}>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)' }}>
                <input type="checkbox" checked={selected.includes(p.id)} style={{ width: 18, height: 18 }}
                  onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id))} /></td>
              <td className="clickable" onClick={() => { setDetailTab('Tasks'); setDetailId(p.id); }}
                style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{p.quotation_no || '—'}</td>
              <td className="clickable" onClick={() => { setDetailTab('Tasks'); setDetailId(p.id); }}
                style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)' }}><b>{p.client_name || 'Client'}</b></td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)' }}>{projProgress(p)}%</td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
                <span style={{ marginRight: 7, display: 'inline-flex', verticalAlign: 'middle' }}><PersonAvatar profiles={data.profiles} name={owner} size={30} /></span>
                {can('editQuotation') ? <select value={p.data?.owner || ''} onChange={(e) => changeOwners([p], e.target.value)} style={{ maxWidth: 180 }}>
                  <option value="">Select owner</option>
                  {(data.profiles || []).filter((x) => x.is_admin || x.permissions?.departmentPosition === 'Department Head')
                    .map((x) => <option key={x.id} value={x.full_name || x.email}>{x.full_name || x.email}</option>)}
                  {p.data?.owner && !(data.profiles || []).some((x) => (x.full_name || x.email) === p.data.owner) && <option value={p.data.owner}>{p.data.owner}</option>}
                </select> : owner}</td>
              <td style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)', minWidth: 150 }}>
                <StatusSelect proj={p} canEdit={can('editQuotation')} setNotice={setNotice} setError={setError} loadData={loadData} /></td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)' }}>{bar(taskDone, tasks.length)}</td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)' }}>{bar(phaseDone, PHASES.length)}</td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)' }}>{issues.length ? bar(issueDone, issues.length) : <span className="chip" style={{ margin: 0 }}>No Issues</span>}</td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{dateCell(p.data?.start_date, false, false)}</td>
              <td style={{ padding: '14px 12px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{dateCell(p.data?.end_date, true, projStatus(p) === 'Completed')}</td>
            </tr>);
          })}
        </tbody>
      </table>
      {projects.length === 0 && <p className="muted" style={{ padding: 18 }}>No projects yet.</p>}
    </div>
    </div>
  </>);
}

function SavedProjects({ data, loadData, can, canTab, setTab, setNotice, setError, isAdmin, profile }) {
  const canWhatsAppClient = isAdmin || profile?.permissions?.departmentPosition === 'Department Head';
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(() => sessionStorage.getItem('showArchivedProjects') === '1');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [endFilter, setEndFilter] = useState('Any end date');
  const [typeFilter, setTypeFilter] = useState('All projects');
  const [startFrom, setStartFrom] = useState('');
  const [startTo, setStartTo] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState(1);
  const [showMoreStatus, setShowMoreStatus] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [detailTab, setDetailTab] = useState('Overview');
  const active = data.projects.filter((p) => !isArchived(p));
  const archived = data.projects.filter((p) => isArchived(p));
  const visible = isAdmin && showArchived ? archived : active;
  const list = visible
    .filter((p) => (p.client_name || '').toLowerCase().includes(q.toLowerCase()) || (p.quotation_no || '').toLowerCase().includes(q.toLowerCase()) || (p.data?.status || '').toLowerCase().includes(q.toLowerCase()))
    .filter((p) => statusFilter === 'All statuses' || (p.data?.status || 'In Progress') === statusFilter)
    .filter((p) => typeFilter === 'All projects' || p.project_type === typeFilter)
    .filter((p) => !startFrom || (p.data?.start_date && p.data.start_date >= startFrom))
    .filter((p) => !startTo || (p.data?.start_date && p.data.start_date <= startTo))
    .filter((p) => {
      if (endFilter === 'Any end date') return true;
      const end = p.data?.end_date;
      if (endFilter === 'No end date') return !end;
      if (!end) return false;
      const now = new Date(); const endDate = new Date(end);
      if (endFilter === 'Overdue') return endDate < new Date(now.toDateString());
      if (endFilter === 'Ending this month') return endDate.getMonth() === now.getMonth() && endDate.getFullYear() === now.getFullYear();
      return true;
    })
    .sort((a, b) => {
      if (!sortKey) return 0;
      const val = (p) => sortKey === 'id' ? (p.quotation_no || '') : sortKey === 'name' ? (p.client_name || '')
        : sortKey === 'status' ? (p.data?.status || '') : sortKey === 'team' ? (p.data?.owner || '')
        : sortKey === 'cost' ? paymentSummary(data, p.id, p.grand_total).paid
        : sortKey === 'agreed' ? Number(p.grand_total || 0)
        : sortKey === 'start' ? (p.data?.start_date || '') : (p.data?.end_date || '');
      const va = val(a); const vb = val(b);
      return (typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb))) * sortDir;
    });
  const sortHead = (label, key) => (
    <th onClick={() => { if (sortKey === key) setSortDir(-sortDir); else { setSortKey(key); setSortDir(1); } }}
      style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>{label} {sortKey === key ? (sortDir === 1 ? '↑' : '↓') : '↕'}</th>);
  const statusOf = (p) => p.data?.status || 'In Progress';
  const underWay = active.filter((p) => ['In Progress', 'On Track', 'Delayed', 'In Review'].includes(statusOf(p))).length;
  const notStarted = active.filter((p) => ['To be taken', 'Planning'].includes(statusOf(p))).length;
  const delivered = active.filter((p) => ['Completed', 'Invoiced'].includes(statusOf(p))).length;
  const onHold = active.filter((p) => statusOf(p) === 'On Hold').length;
  const cancelled = active.filter((p) => statusOf(p) === 'Cancelled').length;
  const hasTeam = active.filter((p) => p.data?.owner).length;
  const teamPct = active.length ? Math.round((hasTeam / active.length) * 100) : 0;
  const STAGES = ['Sales', 'Design', 'Technical Design', 'Procurement', 'Production', 'Execution', 'Delivered'];
  const stageOf = (p) => {
    if (['Completed', 'Invoiced'].includes(statusOf(p)) || projProgress(p) >= 100) return 'Delivered';
    const phases = p.data?.phases || {};
    const tasks = p.data?.tasks || [];
    const phaseState = PHASES.map(([name, groups]) => {
      const pt = tasks.filter((t) => groups.includes(t.group));
      const done = pt.filter((t) => t.done || t.status === 'Completed').length;
      const completed = phases[name]?.status === 'Completed' || (pt.length > 0 && done === pt.length);
      const started = done > 0 || ['In Progress', 'On Track', 'Delayed', 'In Review'].includes(phases[name]?.status);
      return { name: name.replace(' Phase', '').replace('Post Installation & Handover', 'Execution'), completed, started };
    });
    // Furthest phase work has reached wins, so journey moves with actual phase work.
    let current = phaseState.find((x) => !x.completed)?.name || 'Execution';
    phaseState.forEach((x) => { if (x.started && !x.completed) current = x.name; });
    if (phaseState.every((x) => x.completed)) return 'Delivered';
    return current;
  };
  const stageCount = (stage) => active.filter((p) => stageOf(p) === stage).length;
  async function copyProject(p) {
    const copy = { ...p.data, archived: false, client_name: (p.client_name || 'Client') + ' (Copy)', quotation_no: nextQuotationNo(data.projects) };
    const { error } = await supabase.from('projects').insert({ client_name: copy.client_name, project_type: copy.project_type, quotation_no: copy.quotation_no, grand_total: projectTotals(copy).grand, data: copy });
    if (error) setError(error.message); else { setNotice('Project copied.'); loadData(); }
  }
  async function deleteProject(p) {
    if (!isAdmin) return;
    if (!(await askDelete({ title: 'Delete Project', message: `Delete project for ${p.client_name}? Its client folder in Documents will also be removed.`, confirmLabel: 'Delete Project' }))) return;
    await moveToDeleted(data.profiles, [{ type: 'project', tab: 'Projects', name: p.client_name || 'Project', payload: p }]);
    const folder = (data.folders || []).find((f) => f.project_id === p.id)
      || (data.folders || []).find((f) => f.quotation_no && f.quotation_no === p.quotation_no);
    if (folder) {
      await supabase.from('folder_files').delete().eq('folder_id', folder.id);
      await supabase.from('subfolders').delete().eq('folder_id', folder.id);
      await supabase.from('client_folders').delete().eq('id', folder.id);
    }
    const { error } = await supabase.from('projects').delete().eq('id', p.id);
    if (error) setError(error.message); else { setNotice('Project and its Documents folder deleted.'); loadData(); }
  }
  const stat = (num, label, sub) => (
    <div style={{ flex: 1, minWidth: 130, borderLeft: '1px solid rgba(255,255,255,.35)', paddingLeft: 18 }}>
      <div style={{ fontSize: 24, fontWeight: 900, lineHeight: 1 }}>{num}</div>
      <b>{label}</b>{sub && <div style={{ opacity: .85, fontSize: 13 }}>{sub}</div>}
    </div>);

  const detail = data.projects.find((p) => p.id === detailId);
  if (detail) {
    const stage = stageOf(detail);
    const stageIdx = STAGES.indexOf(stage);
    const boms = detail.data?.bom_list || [];
    const folder = (data.folders || []).find((f) => (f.name || '').toLowerCase() === (detail.client_name || '').toLowerCase());
    const subs = folder ? (data.subfolders || []).filter((x) => x.folder_id === folder.id) : [];
    const files = folder ? (data.files || []).filter((x) => x.folder_id === folder.id) : [];
    const docChips = [...DOC_FOLDERS, ...new Set(subs.map((x) => x.name).filter((n) => !DOC_FOLDERS.includes(n)))]
      .map((name) => {
        const ids = subs.filter((x) => x.name === name).map((x) => x.id);
        return `${name} (${files.filter((f) => ids.includes(f.subfolder_id)).length})`;
      });
    const phaseStatus = ([name, groups]) => {
      if (['Completed', 'Invoiced'].includes(statusOf(detail)) || projProgress(detail) >= 100) return 'Completed';
      const pt = tasks.filter((t) => groups.includes(t.group));
      const done = pt.filter((t) => t.done || t.status === 'Completed').length;
      if (pt.length && done === pt.length) return 'Completed';
      const manual = detail.data?.phases?.[name]?.status;
      if (manual && manual !== 'To be taken') return manual;
      return done > 0 ? 'In Progress' : 'To be taken';
    };
    const tasks = detail.data?.tasks || [];
    const issues = detail.data?.issues || [];
    const pay = paymentSummary(data, detail.id, detail.grand_total);
    const owners = [...new Set([detail.data?.owner, ...Object.values(detail.data?.phases || {}).map((x) => x?.owner)].filter(Boolean))];
    const recordRow = (icon, label, count, chips, tab) => (
      <div style={{ padding: '14px 0', borderTop: '1px solid var(--border)' }}>
        <div className="spread" style={{ flexWrap: 'wrap', gap: 10 }}>
          <span><b style={{ fontSize: 20 }}>{count}</b> <b>{icon} {label}</b></span>
          {tab && <button className="btn" onClick={() => { sessionStorage.setItem('selectedProjectId', detail.id); if (tab === 'quotation') sessionStorage.setItem('openProjectId', detail.id); setTab(tab); }}>Open {label}</button>}
        </div>
        {chips?.length ? <div className="row" style={{ flexWrap: 'wrap', marginTop: 8 }}>{chips.map((c, i) => <span className="chip" key={i} style={{ margin: 0 }}>{c}</span>)}</div>
          : <p className="muted" style={{ margin: '6px 0 0' }}>No {label.toLowerCase()} yet.</p>}
      </div>);
    return (<>
      <button className="btn" style={{ marginBottom: 12 }} onClick={() => setDetailId(null)}>← Back to projects</button>
      <div className="banner">
        <small style={{ letterSpacing: 2 }}>PROJECT</small>
        <div className="spread" style={{ flexWrap: 'wrap', gap: 12 }}>
          <h1 style={{ margin: '6px 0' }}>{detail.client_name || 'Client'}</h1>
          <div style={{ background: 'rgba(0,0,0,.45)', borderRadius: 14, padding: '10px 16px' }}>
            <small style={{ letterSpacing: 2 }}>PEOPLE · Team</small><br /><b>{owners.length} people</b>
          </div>
        </div>
        <span className="chip">{detail.quotation_no}</span>
        <span className="chip" style={{ background: STATUS_COLORS[statusOf(detail)], color: '#111', fontWeight: 800 }}>{statusOf(detail)}</span>
        <span className="chip">{stage} · {projProgress(detail)}%</span>
        <div className="row" style={{ marginTop: 18, flexWrap: 'wrap', gap: 28 }}>
          <span><b>{detail.project_type || '—'}</b><br /><small>Project type</small></span>
          <span><b>{detail.data?.start_date ? fmtDate(detail.data.start_date) : '—'}</b><br /><small>Start</small></span>
          <span><b>{detail.data?.end_date ? fmtDate(detail.data.end_date) : '—'}</b><br /><small>End</small></span>
          {canTab('payments') && <span><b>{inr(detail.grand_total)}</b><br /><small>Agreed value · Balance {inr(pay.balance)}</small></span>}
        </div>
      </div>
      <div className="row" style={{ margin: '16px 0' }}>
        {['Overview', 'Team'].map((t) => <button key={t} className={'btn' + (detailTab === t ? ' primary' : '')} style={{ borderRadius: 99 }}
          onClick={() => setDetailTab(t)}>{t}</button>)}
      </div>
      {detailTab === 'Team' ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Project team</h2>
          <p className="muted">People on {detail.client_name} stage by stage.</p>
          {PHASES.map(([name]) => {
            const short = name.replace(' Phase', '');
            const owner = detail.data?.phases?.[name]?.owner;
            const current = stage === short.replace('Post Installation & Handover', 'Execution');
            return (<div key={name} style={{ padding: '12px 14px', border: '1px solid ' + (current ? '#e91e63' : 'var(--border)'), borderRadius: 12, marginBottom: 10 }}>
              <b>{short}</b>{current && <span className="chip" style={{ marginLeft: 8, background: '#00c853', color: '#111', fontWeight: 800 }}>Current stage</span>}
              <div style={{ marginTop: 8 }}>{owner
                ? <PersonName profiles={data.profiles} name={owner} size={34} sub="Owner" />
                : <span className="muted">Nobody on this stage yet.</span>}</div>
            </div>);
          })}
        </div>
      ) : (<>
        <div className="card" style={{ marginBottom: 18 }}>
          <small className="muted" style={{ letterSpacing: 2 }}>PROJECT JOURNEY</small>
          <h2 style={{ margin: '4px 0 4px' }}>Where it stands</h2>
          <b style={{ color: '#e91e63' }}>{stage}</b>
          <div style={{ display: 'flex', marginTop: 28, overflowX: 'auto', paddingBottom: 8 }}>
            {STAGES.map((st, i) => (
              <div key={st} style={{ flex: 1, minWidth: 110, textAlign: 'center', position: 'relative' }}>
                <div style={{ height: 3, background: i <= stageIdx ? '#e91e63' : 'var(--border)', position: 'absolute', top: 7, left: i === 0 ? '50%' : 0, right: i === STAGES.length - 1 ? '50%' : 0 }} />
                <div style={{ width: i === stageIdx ? 18 : 14, height: i === stageIdx ? 18 : 14, borderRadius: '50%', margin: '0 auto', position: 'relative',
                  background: i < stageIdx ? '#e91e63' : i === stageIdx ? '#ff1744' : 'transparent', border: '3px solid ' + (i <= stageIdx ? '#e91e63' : 'var(--muted)') }} />
                <div style={{ marginTop: 10, fontWeight: i === stageIdx ? 900 : 600 }}>{st}</div>
                <small className="muted">{i < stageIdx ? 'passed' : i === stageIdx ? (st === 'Delivered' ? 'delivered' : 'under way') : 'to come'}</small>
              </div>))}
          </div>
          <p className="muted">Read from the project phases and tasks. Stages before current show as passed.</p>
        </div>
        <div className="card">
          <small className="muted" style={{ letterSpacing: 2 }}>IN EACH MODULE</small>
          <h2 style={{ margin: '4px 0 0' }}>Records</h2>
          <p className="muted" style={{ marginTop: 2 }}>All documents and records for this project.</p>
          <div style={{ height: 4, background: '#f44336', borderRadius: 4 }} />
          {recordRow('🧾', 'BOMs', boms.length, boms.map((b) => `${b.code || 'BOM'}${b.bom_kind === 'Additional' || b.kind === 'Additional' ? ' · Additional' : ''} · ${b.status || 'Draft'}`), 'technical')}
          {recordRow('📁', 'Documents', files.length, docChips, 'documents')}
          {files.length > 0 && <div className="row" style={{ flexWrap: 'wrap', marginBottom: 8 }}>{files.slice(0, 20).map((f) => <span className="chip" key={f.id} style={{ margin: 0 }}>📄 {f.name}</span>)}</div>}
          {recordRow('📋', 'Quotation', 1, [`${detail.quotation_no} · ${detail.project_type || ''}`], 'quotation')}
          {recordRow('✓', 'Tasks', tasks.length, [`${tasks.filter((t) => t.done || t.status === 'Completed').length} completed`, `${tasks.filter((t) => !(t.done || t.status === 'Completed')).length} open`], 'tasks')}
          {recordRow('◐', 'Phases', PHASES.length, PHASES.map((ph) => `${ph[0].replace(' Phase', '')}: ${phaseStatus(ph)}`), 'phases')}
          {recordRow('⚠', 'Issues', issues.length, issues.slice(0, 10).map((x) => x.name || 'Issue'), 'issues')}
          {canTab('payments') && recordRow('₹', 'Payments', (data.payments || []).filter((x) => x.project_id === detail.id).length,
            [`Paid ${inr(pay.paid)}`, `Balance ${inr(pay.balance)}`], 'payments')}
        </div>
      </>)}
    </>);
  }
  return (<>
    <div className="banner">
      <div className="spread" style={{ flexWrap: 'wrap', gap: 12 }}>
        <span style={{ letterSpacing: 2, fontSize: 13 }}>PROJECTS · {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</span>
        <span className="row">
          <button className="btn" style={{ borderRadius: 99 }}
            onClick={() => setTab('payments')}>Cost report</button>
        </span>
      </div>
      <h1 style={{ fontSize: 23, margin: '6px 0 3px' }}>▦ Project portfolio</h1>
      <p style={{ margin: 0, opacity: .95 }}>Every Jogur Interior project, from first brief to delivery.</p>
      <span className="chip">{active.length} projects</span>
      <div className="row" style={{ marginTop: 16, alignItems: 'stretch', flexWrap: 'wrap', gap: 18 }}>
        {stat(underWay, 'Under way', active.length ? `${Math.round((underWay / active.length) * 100)}% of the portfolio` : '')}
        {stat(notStarted, 'Not started')}
        {stat(delivered, 'Delivered')}
        {stat(onHold, '● On hold', `${cancelled} cancelled`)}
        <div style={{ background: 'rgba(0,0,0,.45)', borderRadius: 18, padding: 12, display: 'flex', gap: 12, alignItems: 'center', minWidth: 280 }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', border: '7px solid #ff9800', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
            <span><b style={{ fontSize: 18 }}>{teamPct}%</b><br /><small>HAVE A TEAM</small></span>
          </div>
          <div style={{ fontSize: 14 }}>
            <div style={{ letterSpacing: 2, opacity: .8 }}>PROJECT TEAMS</div>
            <div className="spread" style={{ gap: 30 }}><span>● Has a team</span><b>{hasTeam}</b></div>
            <div className="spread" style={{ gap: 30 }}><span>● No team yet</span><b>{active.length - hasTeam}</b></div>
            <small style={{ opacity: .85 }}>Owner set in project counts as team.</small>
          </div>
        </div>
      </div>
    </div>

    <div className="card" style={{ marginBottom: 18 }}>
      <small className="muted" style={{ letterSpacing: 2 }}>STAGE BY STAGE</small>
      <div className="spread"><h2 style={{ margin: '4px 0 14px' }}>Project journey</h2>
        <span className="chip" style={{ margin: 0 }}>Whole portfolio</span></div>
      <div className="row muted" style={{ marginBottom: 14, fontSize: 13 }}>
        <span>■ Not started</span><span style={{ color: '#f44336' }}>■ Under way</span><span style={{ color: '#00c896' }}>■ Delivered</span><span style={{ color: '#ff9800' }}>■ On Hold</span><span style={{ color: '#ab47bc' }}>■ In Review</span>
      </div>
      {(() => {
        const JOURNEY = [...STAGES.filter((x) => x !== 'Delivered'), 'On Hold', 'In Review', 'Delivered'];
        const counts = JOURNEY.map((stage) => stage === 'On Hold' ? onHold
          : stage === 'In Review' ? active.filter((x) => x.data?.status === 'In Review').length
          : stageCount(stage));
        const maxCount = Math.max(1, ...counts);
        const W = 980; const H = 58; const mid = 33;
        const xs = JOURNEY.map((_, i) => 70 + i * ((W - 140) / (JOURNEY.length - 1)));
        const half = counts.map((c) => Math.max(1.5, (c / maxCount) * 17));
        const top = xs.map((x, i) => [x, mid - half[i]]);
        const bottom = xs.map((x, i) => [x, mid + half[i]]).reverse();
        const smooth = (pts) => pts.map((pt, i) => {
          if (i === 0) return `M ${pt[0]} ${pt[1]}`;
          const prev = pts[i - 1]; const cx = (prev[0] + pt[0]) / 2;
          return `C ${cx} ${prev[1]}, ${cx} ${pt[1]}, ${pt[0]} ${pt[1]}`;
        }).join(' ');
        const deliveredX = xs[xs.length - 2];
        return (<div style={{ overflowX: 'auto' }}>
          <svg viewBox={`0 0 ${W} ${H + 52}`} style={{ width: '100%', minWidth: 720, display: 'block' }} role="img" aria-label="Project journey wave">
            <defs>
              <linearGradient id="journeyWave" x1="0" x2="1">
                <stop offset="0%" stopColor="#5a5a5a" />
                <stop offset="38%" stopColor="#8a6a24" />
                <stop offset="72%" stopColor="#f44336" />
                <stop offset="100%" stopColor="#00c896" />
              </linearGradient>
            </defs>
            <path d={`${smooth(top)} L ${W - 8} ${mid - half[half.length - 1]} L ${W - 8} ${mid + half[half.length - 1]} ${smooth(bottom).replace(/^M[^C]+/, `L ${bottom[0][0]} ${bottom[0][1]} `)} L 8 ${mid + half[0]} L 8 ${mid - half[0]} Z`}
              fill="url(#journeyWave)" opacity="0.94" />
            {JOURNEY.map((stage, i) => (
              <g key={stage} textAnchor="middle">
                <text x={xs[i]} y={16} fontSize="16" fontWeight="900" fill={counts[i] ? 'var(--text)' : 'var(--muted)'}>{counts[i]}</text>
                <circle cx={xs[i]} cy={mid} r="6" fill="none" stroke="#fff" strokeWidth="2" opacity={counts[i] ? 1 : 0.45} />
                <text x={xs[i]} y={H + 24} fontSize="13" fontWeight="700" fill="var(--text)">{stage}</text>
              </g>))}
          </svg>
        </div>);
      })()}
      <p className="muted" style={{ marginBottom: 0 }}>Not on the journey: {cancelled} cancelled.</p>
    </div>

    <div className="spread"><h2 style={{ marginBottom: 4 }}>{showArchived ? 'Archived projects' : 'All projects'}</h2>
      {isAdmin && (showArchived
        ? <button className="btn" onClick={() => { setShowArchived(false); sessionStorage.removeItem('showArchivedProjects'); }}>Show active projects</button>
        : <button className="btn gold" onClick={() => setShowArchived(true)}>📦 Archived ({archived.length})</button>)}</div>
    <p className="muted" style={{ marginTop: 0 }}>Search, filter and open a project for its records and team. Archive is only in this Projects tab{isAdmin ? '' : ' and only Admin can archive'} — archived project will hide from all tabs.</p>
    <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
      <input placeholder="Search by name, quotation no, or status" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 2, minWidth: 240 }} />
      <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 'auto' }}>
        <option>All statuses</option>
        {PROJECT_STATUSES.map((x) => <option key={x}>{x}</option>)}
      </select>
      <select value={endFilter} onChange={(e) => setEndFilter(e.target.value)} style={{ width: 'auto' }}>
        {['Any end date', 'Overdue', 'Ending this month', 'No end date'].map((x) => <option key={x}>{x}</option>)}
      </select>
      <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={{ width: 'auto' }}>
        <option>All projects</option>
        {[...new Set(data.projects.map((p) => p.project_type).filter(Boolean))].map((x) => <option key={x}>{x}</option>)}
      </select>
      <label className="muted">Start from <input type="date" value={startFrom} onChange={(e) => setStartFrom(e.target.value)} style={{ width: 'auto' }} /></label>
      <label className="muted">Start to <input type="date" value={startTo} onChange={(e) => setStartTo(e.target.value)} style={{ width: 'auto' }} /></label>
      {(q || statusFilter !== 'All statuses' || endFilter !== 'Any end date' || typeFilter !== 'All projects' || startFrom || startTo) &&
        <button className="btn" onClick={() => { setQ(''); setStatusFilter('All statuses'); setEndFilter('Any end date'); setTypeFilter('All projects'); setStartFrom(''); setStartTo(''); }}>Clear all ✕</button>}
    </div>
    <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap', position: 'relative' }}>
      <b>{list.length} of {visible.length} projects</b>
      <span className="muted">|</span>
      <span className="muted">Quick status:</span>
      {(() => {
        const withCounts = PROJECT_STATUSES.map((x) => [x, visible.filter((p) => statusOf(p) === x).length]).filter(([, c]) => c > 0);
        const first = withCounts.slice(0, 7);
        const more = withCounts.slice(7);
        const dot = (x) => x === 'Completed' || x === 'Invoiced' ? '#00c896' : x === 'Cancelled' ? '#e91e63' : '#f44336';
        const chip = ([x, count]) => (
          <button key={x} className="chip" style={{ cursor: 'pointer', margin: 0, border: statusFilter === x ? '2px solid #e91e63' : '1px solid var(--border)' }}
            onClick={() => { setStatusFilter(statusFilter === x ? 'All statuses' : x); setShowMoreStatus(false); }}>
            <span style={{ color: dot(x) }}>●</span> {x} <b style={{ marginLeft: 6 }}>{count}</b>
          </button>);
        return (<>
          {first.map(chip)}
          {more.length > 0 && (
            <span style={{ position: 'relative' }}>
              <button className="chip" style={{ cursor: 'pointer', margin: 0 }} onClick={() => setShowMoreStatus(!showMoreStatus)}>
                +{more.length} more ⌄
              </button>
              {showMoreStatus && (<>
                <span style={{ position: 'fixed', inset: 0, zIndex: 60 }} onClick={() => setShowMoreStatus(false)} />
                <span style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', zIndex: 61, minWidth: 230,
                  background: 'var(--card, #1d1d1d)', border: '1px solid var(--border)', borderRadius: 14,
                  boxShadow: '0 24px 60px rgba(0,0,0,.5)', padding: 8, display: 'block' }}>
                  {more.map(([x, count]) => (
                    <button key={x} onClick={() => { setStatusFilter(statusFilter === x ? 'All statuses' : x); setShowMoreStatus(false); }}
                      style={{ display: 'flex', justifyContent: 'space-between', width: '100%', padding: '11px 12px',
                        background: statusFilter === x ? 'rgba(233,30,99,.16)' : 'transparent', border: 'none',
                        color: 'var(--text)', borderRadius: 10, cursor: 'pointer', fontSize: 15 }}>
                      <span><span style={{ color: dot(x) }}>●</span>&nbsp; {x}</span><b>{count}</b>
                    </button>))}
                </span>
              </>)}
            </span>)}
        </>);
      })()}
    </div>
    <datalist id="owner-names">{data.profiles.map((x) => <option key={x.id} value={x.full_name || x.email} />)}</datalist>
    <div className="card" style={{ overflowX: 'auto', padding: 0 }}>
      <table style={{ minWidth: 980 }}>
        <thead><tr>{sortHead('Project ID', 'id')}{sortHead('Name', 'name')}{sortHead('Status', 'status')}<th>Phase</th>{sortHead('Team', 'team')}{sortHead('Project Cost', 'cost')}{sortHead('Agreed Value', 'agreed')}{sortHead('Start Date', 'start')}{sortHead('End Date', 'end')}<th></th></tr></thead>
        <tbody>{list.map((p) => { const pay = paymentSummary(data, p.id, p.grand_total); return (
          <tr key={p.id} className="clickable" onClick={() => { setDetailTab('Overview'); setDetailId(p.id); }}>
            <td className="muted">{p.quotation_no || '—'}</td>
            <td><b>{p.client_name || 'Client'}{isArchived(p) ? ' (Archived)' : ''}</b>
              <small className="muted" style={{ display: 'block' }}>{p.project_type} · {projProgress(p)}%{canTab('payments') ? ` · Balance ${inr(pay.balance)}` : ''}</small></td>
            <td onClick={(e) => e.stopPropagation()}><StatusSelect proj={p} canEdit={can('editQuotation')} setNotice={setNotice} setError={setError} loadData={loadData} /></td>
            <td><span className="chip" style={{ margin: 0, background: stageOf(p) === 'Delivered' ? 'rgba(0,200,150,.2)' : 'rgba(201,162,75,.2)', fontWeight: 700 }}>{stageOf(p)}</span></td>
            <td onClick={(e) => e.stopPropagation()}>
              {p.data?.owner
                ? <span className="chip" style={{ background: 'rgba(0,200,150,.18)', display: 'inline-flex', alignItems: 'center' }}><PersonName profiles={data.profiles} name={p.data.owner} size={24} /></span>
                : <span className="chip" style={{ background: 'rgba(255,152,0,.25)' }}>No team</span>}
              <input className="owner-input" list="owner-names" placeholder="Select owner" disabled={!can('editQuotation')}
                defaultValue={p.data?.owner || ''} key={p.id + (p.data?.owner || '')} style={{ display: 'block', marginTop: 6 }}
                onBlur={(e) => { if (e.target.value !== (p.data?.owner || '')) updateProjectField(p, { owner: e.target.value }, setNotice, setError, loadData); }} />
            </td>
            <td>{canTab('payments') ? inr(pay.paid) : '—'}</td>
            <td>{canTab('payments') ? inr(p.grand_total) : '—'}</td>
            <td onClick={(e) => e.stopPropagation()}><DatePicker disabled={!can('editQuotation')} value={p.data?.start_date || ''}
              onChange={(v) => updateProjectField(p, { start_date: v }, setNotice, setError, loadData)} /></td>
            <td onClick={(e) => e.stopPropagation()}><DatePicker disabled={!can('editQuotation')} value={p.data?.end_date || ''}
              onChange={(v) => updateProjectField(p, { end_date: v }, setNotice, setError, loadData)} />
              {p.data?.end_date && projProgress(p) < 100 && new Date(p.data.end_date) < new Date(new Date().toDateString()) &&
                <small style={{ color: '#ff7b72', fontWeight: 800, display: 'block', marginTop: 4 }}>Delayed by {Math.round((new Date(new Date().toDateString()) - new Date(p.data.end_date)) / 86400000)} day(s)</small>}
            </td>
            <td><CardMenu items={[
              canWhatsAppClient && { label: '💬 WhatsApp project update', onClick: () => waClient(p, projectUpdateText(p)) },
              canWhatsAppClient && canTab('payments') && pay.balance > 0 && { label: '💬 WhatsApp payment reminder', onClick: () => waClient(p, paymentReminderText(p, pay.balance)) },
              can('editQuotation') && { label: 'Copy project', onClick: () => copyProject(p) },
              isAdmin && { label: isArchived(p) ? 'Unarchive' : '📦 Archive', onClick: () => setArchived(p, !isArchived(p), setNotice, setError, loadData) },
              isAdmin && { label: 'Delete', danger: true, onClick: () => deleteProject(p) },
            ]} /></td>
          </tr>); })}
        </tbody>
      </table>
      {list.length === 0 && <p className="muted" style={{ padding: 18 }}>No projects found.</p>}
    </div>
  </>);
}

function Quotation({ data, loadData, can, canTab, setNotice, setError, setTab, isAdmin, profile }) {
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const readOnly = !can('editQuotation');
  const rates = data.rates;

  useEffect(() => {
    const wanted = sessionStorage.getItem('openProjectId');
    if (wanted) { sessionStorage.removeItem('openProjectId'); const p = data.projects.find((x) => x.id === wanted); if (p) openProject(p); }
  }, []);

  function openProject(p) { sessionStorage.setItem('selectedProjectId', p.id); setOpenId(p.id); setDraft(JSON.parse(JSON.stringify(p.data))); setShareUrl(''); }
  function newProject() { setOpenId('new'); setDraft({ ...blankProject(rates), quotation_no: nextQuotationNo(data.projects) }); setShareUrl(''); }

  async function save() {
    if (readOnly) return;
    if (!draft.client_name.trim()) { setError('Please enter client name before saving.'); return; }
    setSaving(true);
    const grand = projectTotals(draft).grand;
    if (openId === 'new') draft.quotation_no = nextQuotationNo(data.projects);
    const latest = data.projects.find((x) => x.id === openId)?.data || {};
    const row = { client_name: draft.client_name, project_type: draft.project_type, quotation_no: draft.quotation_no, grand_total: grand, data: { ...draft, tasks: latest.tasks ?? draft.tasks, phases: latest.phases ?? draft.phases, issues: latest.issues ?? draft.issues, bom_list: latest.bom_list ?? draft.bom_list, bom_approval: latest.bom_approval ?? draft.bom_approval, bom_meta: latest.bom_meta ?? draft.bom_meta, activity: latest.activity ?? draft.activity, quote_start_date: draft.quote_start_date || draft.start_date || '', quote_end_date: draft.quote_end_date || draft.end_date || '', start_date: data.projects.find((x) => x.id === openId)?.data?.start_date || draft.quote_start_date || draft.start_date || '', end_date: data.projects.find((x) => x.id === openId)?.data?.end_date || draft.quote_end_date || draft.end_date || '', updated_by_name: window.__actor || 'Team member' }, updated_at: new Date().toISOString() };
    let projectId = openId;
    let result;
    if (openId === 'new') { result = await supabase.from('projects').insert(row).select().single(); projectId = result.data?.id; }
    else result = await supabase.from('projects').update(row).eq('id', openId).select().single();
    if (result.error) { setError(result.error.message); setSaving(false); return; }
    // Auto-create / rename client folder (same folder in Design + BOM).
    let folder = data.folders.find((f) => f.project_id === projectId);
    if (folder) await supabase.from('client_folders').update({ name: draft.client_name, project_type: draft.project_type, quotation_no: draft.quotation_no }).eq('id', folder.id);
    else {
      const ins = await supabase.from('client_folders').insert({ project_id: projectId, name: draft.client_name, project_type: draft.project_type, quotation_no: draft.quotation_no }).select().single();
      folder = ins.data;
    }
    // Auto-upload quotation PDF revision to Sales to Designs folder
    let revMsg = '';
    try {
      if (folder?.id) {
        let sub = (data.subfolders || []).find((x) => x.folder_id === folder.id && x.name === 'Quotation Revisions');
        if (!sub) {
          const si = await supabase.from('subfolders').insert({ folder_id: folder.id, kind: 'design', name: 'Quotation Revisions' }).select().single();
          sub = si.data;
        }
        const prevRevs = (data.files || []).filter((f) => f.folder_id === folder.id && /Quotation-R\d+(-FINAL)?\.pdf$/i.test(f.name || ''))
          .sort((a, b) => Number((b.name.match(/R(\d+)/) || [])[1] || 0) - Number((a.name.match(/R(\d+)/) || [])[1] || 0));
        const latest = prevRevs[0];
        const blob = downloadQuotationPdf({ ...draft, grand_total: grand }, true);
        if (latest && !/-FINAL\.pdf$/i.test(latest.name || '')) {
          // Same working quotation: update the one PDF, do not create another file on every save.
          const up = await supabase.storage.from(BUCKET).upload(latest.storage_path, blob, { contentType: 'application/pdf', upsert: true });
          if (!up.error) {
            await supabase.from('folder_files').update({ size_bytes: blob.size, uploaded_by: profile?.id || latest.uploaded_by || null }).eq('id', latest.id);
            revMsg = ` PDF ${latest.name} updated in Documents → Quotation Revisions (one file only).`;
          }
        } else {
          const rev = prevRevs.reduce((m, f) => Math.max(m, Number((f.name.match(/Quotation-R(\d+)(-FINAL)?\.pdf$/i) || [])[1] ?? -1)), -1) + 1;
          const fileName = `${draft.quotation_no || 'Quotation'}-Quotation-R${rev}.pdf`;
          const path = `${folder.id}/documents/${sub?.id || 'main'}/${Date.now()}-${fileName}`;
          const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'application/pdf' });
          if (!up.error) {
            await supabase.from('folder_files').insert({
              folder_id: folder.id, subfolder_id: sub?.id || null, kind: 'design', name: fileName,
              storage_path: path, size_bytes: blob.size, file_type: 'pdf', uploaded_by: profile?.id || null,
            });
            revMsg = ` PDF R${rev} saved in Documents → Quotation Revisions. Tick Final Quotation when it is final.`;
          }
        }
      }
    } catch (e) { /* quotation saved even if PDF upload fails */ }
    setOpenId(projectId); setSaving(false); setNotice('Quotation saved.' + revMsg);
    loadData();
  }

  async function createClientLink() {
    if (!can('createClientLink')) { setError('You do not have Create client link permission.'); return; }
    if (openId === 'new') { setError('Save the quotation first, then create client link.'); return; }
    const token = uid() + uid();
    const { error } = await supabase.from('share_links').insert({ token, project_id: openId, snapshot: draft });
    if (error) { setError(error.message); return; }
    setShareUrl(`${window.location.origin}/q/${token}`);
    setNotice('Client link created. Copy it or send on WhatsApp.');
  }

  if (!draft) {
    const list = data.projects.filter((p) => !isArchived(p)).filter((p) => (p.client_name || '').toLowerCase().includes(q.toLowerCase()));
    return (<>
      <div className="spread"><h1>Quotation</h1>
        {!readOnly && <button className="btn primary" style={{ padding: '14px 20px', fontSize: 17 }} onClick={newProject}>+ Add Quotation / New Project</button>}</div>
      <div className="row" style={{ margin: '12px 0 16px' }}><input placeholder="Search client folder…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
</div>
      {list.length === 0 ? <div className="card"><p className="muted">No client folders yet. Tap + Add Quotation / New Project to create your first quotation.</p></div> :
        <div className="proj-table">
          <div className="proj-row proj-head"><span>Project Name</span><span>%</span><span>Owner</span><span>Status</span><span>Start Date</span><span>End Date</span><span></span></div>
          {list.map((p) => (<div className="proj-row clickable" key={p.id} onClick={() => openProject(p)}>
            <span><b>📁 {p.client_name || 'Client'}{isArchived(p) ? ' (Archived)' : ''}</b><br /><small className="muted">{p.project_type} · {p.quotation_no} · {inr(p.grand_total)}</small></span>
            <span><span className="proj-progress"><span style={{ width: projProgress(p) + '%' }} /></span> {projProgress(p)}%</span>
            <span><PersonName profiles={data.profiles} name={p.data?.owner || '—'} size={26} /></span>
            <span><StatusSelect proj={p} canEdit={!readOnly} setNotice={setNotice} setError={setError} loadData={loadData} /></span>
            <span>{p.data?.start_date ? fmtDate(p.data.start_date) : '—'}</span>
            <span>{p.data?.end_date ? fmtDate(p.data.end_date) : '—'}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 12 }} onClick={(e) => e.stopPropagation()}>
              <CardMenu items={[
                { label: 'Open Quotation', onClick: () => openProject(p) },
                isAdmin && { label: 'Delete', danger: true, onClick: async () => {
                  if (!(await askDelete({ title: 'Delete Project', message: `Delete project for ${p.client_name}? Its client folder in Documents will also be removed.`, confirmLabel: 'Delete Project' }))) return;
                  await moveToDeleted(data.profiles, [{ type: 'project', tab: 'Quotation', name: p.client_name || 'Project', payload: p }]);
                  const folder = (data.folders || []).find((f) => f.project_id === p.id)
                    || (data.folders || []).find((f) => f.quotation_no && f.quotation_no === p.quotation_no);
                  if (folder) {
                    await supabase.from('folder_files').delete().eq('folder_id', folder.id);
                    await supabase.from('subfolders').delete().eq('folder_id', folder.id);
                    await supabase.from('client_folders').delete().eq('id', folder.id);
                  }
                  const { error } = await supabase.from('projects').delete().eq('id', p.id);
                  if (error) setError(error.message); else { setNotice('Project and its Documents folder deleted.'); loadData(); }
                } },
              ]} />
            </span>
          </div>))}</div>}
    </>);
  }

  const t = projectTotals(draft);
  const pay = openId !== 'new' ? paymentSummary(data, openId, t.grand) : null;
  const set = (patch) => setDraft({ ...draft, ...patch });
  const setRoom = (ri, room) => { const rooms = [...draft.rooms]; rooms[ri] = room; set({ rooms }); };
  const setItem = (ri, ii, patch) => {
    const room = { ...draft.rooms[ri], items: [...draft.rooms[ri].items] };
    room.items[ii] = { ...room.items[ii], ...patch };
    setRoom(ri, room);
  };

  function applyPackage(pkg, tier) {
    set({ package: pkg, tier, project_type: pkg === 'Blank' ? draft.project_type : pkg, rooms: pkg === 'Blank' ? [] : roomsFromPackage(pkg, tier, rates) });
  }
  function updateRates() {
    if (!confirm('Update rates in this quotation? Only this open quotation will change. Completed projects will not change.')) return;
    let skipped = 0;
    const rooms = draft.rooms.map((room) => ({
      ...room,
      items: room.items.map((it) => {
        const r = rates.find((x) => x.item === (it.libraryItem || it.name));
        if (!r) { skipped++; return it; }
        return { ...it, rate: Number(r[draft.tier.toLowerCase()]) || it.rate };
      }),
    }));
    set({ rooms });
    setNotice(`Rates updated in this quotation.${skipped ? ` ${skipped} custom item(s) not changed.` : ''} Tap Save to keep.`);
  }

  return (<>
    {openId !== 'new' && (() => {
      const folder = (data.folders || []).find((f) => f.project_id === openId);
      const manualFinal = Boolean(draft.final_quotation_manual);
      const finalFile = manualFinal && folder ? (data.files || []).find((f) => f.folder_id === folder.id && /-FINAL\.pdf$/i.test(f.name || '')) : null;
      const revFiles = folder ? (data.files || []).filter((f) => f.folder_id === folder.id && /Quotation-R\d+(-FINAL)?\.pdf$/i.test(f.name || ''))
        .sort((a, b) => Number((b.name.match(/R(\d+)/) || [])[1] || 0) - Number((a.name.match(/R(\d+)/) || [])[1] || 0)) : [];
      const latestRev = revFiles[0];
      const toggleFinal = async (checked) => {
        if (!folder) { setError('Save quotation first, then tick Final Quotation.'); return; }
        if (!latestRev && checked) { setError('Save quotation first, then tick Final Quotation.'); return; }
        for (const old of revFiles.filter((f) => /-FINAL\.pdf$/i.test(f.name || ''))) {
          await supabase.from('folder_files').update({ name: old.name.replace(/-FINAL\.pdf$/i, '.pdf') }).eq('id', old.id);
        }
        set({ final_quotation_manual: checked });
        const proj = (data.projects || []).find((x) => x.id === openId);
        if (proj) await supabase.from('projects').update({ data: { ...proj.data, final_quotation_manual: checked } }).eq('id', openId);
        if (checked && latestRev) {
          const finalName = latestRev.name.replace(/(-FINAL)?\.pdf$/i, '-FINAL.pdf');
          await supabase.from('folder_files').update({ name: finalName }).eq('id', latestRev.id);
          let sales = (data.subfolders || []).find((x) => x.folder_id === folder.id && x.name === 'Sales to Designs');
          if (!sales) {
            const si = await supabase.from('subfolders').insert({ folder_id: folder.id, kind: 'design', name: 'Sales to Designs' }).select().single();
            sales = si.data;
          }
          const existingSales = (data.files || []).find((f) => f.folder_id === folder.id && f.subfolder_id === sales?.id && /Quotation-R\d+-FINAL\.pdf$/i.test(f.name || ''));
          // Copy the PDF to its own storage path so Sales copy and revision
          // never share one blob (deleting one must not break the other).
          const salesPath = `${folder.id}/sales-final-${Date.now()}-${finalName}`;
          const cp = await supabase.storage.from(BUCKET).copy(latestRev.storage_path, salesPath);
          const usePath = cp.error ? latestRev.storage_path : salesPath;
          if (existingSales) {
            const oldPath = existingSales.storage_path;
            await supabase.from('folder_files').update({ name: finalName, storage_path: usePath, size_bytes: latestRev.size_bytes, uploaded_by: profile?.id || existingSales.uploaded_by || null }).eq('id', existingSales.id);
            if (oldPath && oldPath !== usePath && oldPath !== latestRev.storage_path) {
              const { data: refs } = await supabase.from('folder_files').select('id').eq('storage_path', oldPath);
              if (!refs?.length) await supabase.storage.from(BUCKET).remove([oldPath]);
            }
          } else {
            await supabase.from('folder_files').insert({
              folder_id: folder.id, subfolder_id: sales?.id || null, kind: 'design', name: finalName,
              storage_path: usePath, size_bytes: latestRev.size_bytes, file_type: 'pdf', uploaded_by: profile?.id || null,
            });
          }
          setNotice('Final Quotation saved in Documents → Sales to Designs ✅');
        } else {
          const sales = (data.subfolders || []).find((x) => x.folder_id === folder.id && x.name === 'Sales to Designs');
          if (sales) {
            const salesFinals = (data.files || []).filter((x) => x.folder_id === folder.id && x.subfolder_id === sales.id && /Quotation-R\d+-FINAL\.pdf$/i.test(x.name || ''));
            await supabase.from('folder_files').delete().eq('folder_id', folder.id).eq('subfolder_id', sales.id).like('name', '%Quotation-R%-FINAL.pdf');
            for (const sf of salesFinals) {
              if (!sf.storage_path) continue;
              const { data: refs } = await supabase.from('folder_files').select('id').eq('storage_path', sf.storage_path);
              if (!refs?.length) await supabase.storage.from(BUCKET).remove([sf.storage_path]);
            }
          }
          setNotice('Final Quotation mark removed.');
        }
        loadData();
      };
      return (<div style={{ margin: '0 0 10px', display: 'flex', justifyContent: 'flex-end' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, borderRadius: 99, padding: '8px 14px', cursor: 'pointer',
          border: `1px solid ${finalFile ? '#2e7d32' : 'var(--border)'}`,
          background: finalFile ? 'rgba(46,125,50,.15)' : 'transparent', fontWeight: 700 }}>
          <input type="checkbox" checked={manualFinal} disabled={readOnly}
            onChange={(e) => toggleFinal(e.target.checked)} style={{ width: 20, height: 20 }} />
          {finalFile ? `✅ Final Quotation — ${finalFile.name}` : `Final Quotation${latestRev ? ` — tick to mark ${latestRev.name} final` : ' — save quotation, then tick'}`}
        </label>
      </div>);
    })()}
    <div className="spread"><button className="btn" onClick={() => { setDraft(null); setOpenId(null); }}>← Back to client folders</button>
      <div className="row">
        {can('download') && <button className="btn gold" onClick={() => downloadQuotationPdf(draft)}>Download PDF</button>}
        {can('createClientLink') && <button className="btn" onClick={createClientLink}>Create client link</button>}
        {!readOnly && <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save Quotation'}</button>}
      </div></div>
    {shareUrl && <div className="card" style={{ margin: '14px 0' }}><h3>Client link ready</h3>
      <input readOnly value={shareUrl} onFocus={(e) => e.target.select()} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={() => navigator.clipboard?.writeText(shareUrl)}>Copy link</button>
        <a className="btn gold" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent('Hello, your Jogur Interior quotation is ready: ' + shareUrl)}`}>Send on WhatsApp</a>
      </div><p className="muted">Anyone with this link can open this quotation. Do not share it publicly.</p></div>}
    {pay && canTab('payments') && <div className="card" style={{ margin: '14px 0' }}><div className="spread">
      <span>Payments — Paid <b>{inr(pay.paid)}</b> · Balance <b>{inr(pay.balance)}</b></span>
      <button className="btn" onClick={() => setTab('payments')}>Open Payments</button></div></div>}
    <div className="card" style={{ margin: '14px 0' }}><h3>Client Details</h3>
      <div className="form-grid">
        <div><label>Client name</label><input disabled={readOnly} value={draft.client_name} onChange={(e) => set({ client_name: e.target.value })} /></div>
        <div><label>Client phone</label><input disabled={readOnly} value={draft.client_phone} onChange={(e) => set({ client_phone: e.target.value })} /></div>
        <div><label>Project type</label><input disabled={readOnly} value={draft.project_type} onChange={(e) => set({ project_type: e.target.value })} /></div>
        <div><label>Location</label><input disabled={readOnly} value={draft.location} onChange={(e) => set({ location: e.target.value })} /></div>
        <div><label>Quotation No.</label><input disabled={readOnly} value={draft.quotation_no} onChange={(e) => set({ quotation_no: e.target.value })} /></div>
        <div><label>Quotation start date (final — locked after save)</label><DatePicker disabled={readOnly || openId !== 'new'} value={draft.quote_start_date || draft.start_date || ''} onChange={(v) => set({ quote_start_date: v })} /></div>
        <div><label>Quotation end date (final — locked after save)</label><DatePicker disabled={readOnly || openId !== 'new'} value={draft.quote_end_date || draft.end_date || ''} onChange={(v) => set({ quote_end_date: v })} /></div>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        {['2BHK', '3BHK', 'Blank'].map((pkg) => <button key={pkg} disabled={readOnly} className={'btn' + (draft.package === pkg ? ' primary' : '')} onClick={() => applyPackage(pkg, draft.tier)}>{pkg}</button>)}
        {['Standard', 'Premium', 'Luxury'].map((tier) => <button key={tier} disabled={readOnly} className={'btn' + (draft.tier === tier ? ' gold' : '')} onClick={() => applyPackage(draft.package, tier)}>{tier}</button>)}
        {!readOnly && <button className="btn" onClick={updateRates}>↻ Update rates</button>}
      </div>
      <p className="muted">Changing package/tier reloads preset items. Size example: 10 x 6 → Qty 60 automatically.</p>
    </div>

    {!readOnly && <button className="btn primary" style={{ marginBottom: 14 }} onClick={() => set({ rooms: [...draft.rooms, { id: uid(), name: 'New Room', items: [] }] })}>+ Add Room</button>}
    {draft.rooms.map((room, ri) => (
      <div className="card" key={room.id} style={{ marginBottom: 14 }}>
        <div className="spread">
          <input disabled={readOnly} value={room.name} style={{ maxWidth: 320, fontWeight: 800, fontSize: 18 }} onChange={(e) => setRoom(ri, { ...room, name: e.target.value })} />
          <span><b>{inr(t.roomTotals[room.id])}</b>{!readOnly && <button className="btn danger" style={{ marginLeft: 10 }} onClick={async () => { if (await askDelete({ title: 'Delete Room', message: `Delete room "${room.name}" and its items? This cannot be undone.`, confirmLabel: 'Delete Room' })) set({ rooms: draft.rooms.filter((_, i) => i !== ri) }); }}>Remove Room</button>}</span>
        </div>
        <div style={{ overflowX: 'auto' }}><table>
          <thead><tr><th style={{ minWidth: 170 }}>Item</th><th style={{ minWidth: 110 }}>Size L x W (ft)</th><th style={{ minWidth: 190 }}>Specification</th><th>Unit</th><th style={{ minWidth: 90 }}>Qty</th><th style={{ minWidth: 110 }}>Rate ₹</th><th>Amount</th><th></th></tr></thead>
          <tbody>{room.items.map((it, ii) => (
            <tr key={it.id}>
              <td><input disabled={readOnly} value={it.name} onChange={(e) => setItem(ri, ii, { name: e.target.value })} /></td>
              <td><input disabled={readOnly} placeholder="10 x 6" value={it.size} onChange={(e) => { const qv = qtyFromSize(e.target.value); setItem(ri, ii, qv === null ? { size: e.target.value } : { size: e.target.value, qty: qv }); }} /></td>
              <td><input disabled={readOnly} value={it.specification} onChange={(e) => setItem(ri, ii, { specification: e.target.value })} /></td>
              <td><input disabled={readOnly} value={it.unit} style={{ width: 90 }} onChange={(e) => setItem(ri, ii, { unit: e.target.value })} /></td>
              <td><input disabled={readOnly} type="number" value={it.qty} onChange={(e) => setItem(ri, ii, { qty: Number(e.target.value) })} /></td>
              <td><input disabled={readOnly} type="number" value={it.rate} onChange={(e) => setItem(ri, ii, { rate: Number(e.target.value) })} /></td>
              <td><b>{inr((Number(it.qty) || 0) * (Number(it.rate) || 0))}</b></td>
              <td>{!readOnly && <button className="btn danger" title="Delete item" onClick={async () => { if (await askDelete({ title: 'Delete Item', message: `Delete item "${it.name}"? This cannot be undone.`, confirmLabel: 'Delete Item' })) setRoom(ri, { ...room, items: room.items.filter((_, i) => i !== ii) }); }}>✕</button>}</td>
            </tr>))}</tbody></table></div>
        {!readOnly && <div className="row" style={{ marginTop: 10 }}>
          <select id={`add-${room.id}`} defaultValue="" style={{ maxWidth: 320 }}>
            <option value="">Add item from rate library…</option>
            {rates.map((r) => <option key={r.id} value={r.item}>{r.room} — {r.item}</option>)}
          </select>
          <button className="btn" onClick={() => {
            const sel = document.getElementById(`add-${room.id}`); const r = rates.find((x) => x.item === sel.value);
            if (!r) return;
            setRoom(ri, { ...room, items: [...room.items, { id: uid(), name: r.item, size: '', specification: r.specification, unit: r.unit, qty: r.unit === 'Lump sum' ? 1 : 0, rate: Number(r[draft.tier.toLowerCase()]) || 0, libraryItem: r.item }] });
            sel.value = '';
          }}>+ Add Item</button>
          <button className="btn" onClick={() => setRoom(ri, { ...room, items: [...room.items, { id: uid(), name: 'Custom item', size: '', specification: '', unit: 'Sq.ft', qty: 0, rate: 0 }] })}>+ Custom Item</button>
        </div>}
      </div>
    ))}
    {!readOnly && <button className="btn primary" onClick={() => set({ rooms: [...draft.rooms, { id: uid(), name: 'New Room', items: [] }] })}>+ Add Room</button>}

    <div className="card" style={{ marginTop: 16 }}><h3>Room-wise Overall Amount</h3>
      {draft.rooms.map((room) => (
        <div className="spread" key={room.id} style={{ padding: '9px 2px', borderBottom: '1px solid var(--border)' }}>
          <span>{room.name} overall amount</span><b>{inr(t.roomTotals[room.id] || 0)}</b>
        </div>))}
      <div className="spread" style={{ paddingTop: 12 }}><span><b>All rooms subtotal</b></span><b>{inr(t.subtotal)}</b></div>
    </div>

    <div className="card" style={{ marginTop: 16 }}><h3>Summary</h3>
      <div className="form-grid">
        <div><label>Design / professional fees ₹</label><input disabled={readOnly} type="number" value={draft.design_fee} onChange={(e) => set({ design_fee: Number(e.target.value) })} /></div>
        <div><label>Discount %</label><input disabled={readOnly} type="number" value={draft.discount_pct} onChange={(e) => set({ discount_pct: Number(e.target.value) })} /></div>
        <div><label>GST %</label><input disabled={readOnly} type="number" value={draft.gst_pct} onChange={(e) => set({ gst_pct: Number(e.target.value) })} /></div>
      </div>
      <p>Subtotal <b>{inr(t.subtotal)}</b> · Discount <b>-{inr(t.discount)}</b> · GST <b>{inr(t.gst)}</b></p>
      <p className="big">Grand Total {inr(t.grand)}</p>
      <h3>Payment Stages</h3>
      {draft.payment_stages.map((s, i) => (
        <div className="row" key={i} style={{ marginBottom: 8 }}>
          <input disabled={readOnly} value={s.label} style={{ flex: 2 }} onChange={(e) => { const a = [...draft.payment_stages]; a[i] = { ...a[i], label: e.target.value }; set({ payment_stages: a }); }} />
          <input disabled={readOnly} type="number" value={s.pct} style={{ flex: 0.5 }} onChange={(e) => { const a = [...draft.payment_stages]; a[i] = { ...a[i], pct: Number(e.target.value) }; set({ payment_stages: a }); }} />
          <b style={{ minWidth: 120 }}>{inr((t.grand * (Number(s.pct) || 0)) / 100)}</b>
        </div>))}
      <h3>Project Timeline</h3>
      {draft.timeline.map((s, i) => (
        <div className="row" key={i} style={{ marginBottom: 8 }}>
          <input disabled={readOnly} value={s.label} style={{ flex: 2 }} onChange={(e) => { const a = [...draft.timeline]; a[i] = { ...a[i], label: e.target.value }; set({ timeline: a }); }} />
          <input disabled={readOnly} value={s.when} style={{ flex: 1 }} onChange={(e) => { const a = [...draft.timeline]; a[i] = { ...a[i], when: e.target.value }; set({ timeline: a }); }} />
        </div>))}
      {!readOnly && <button className="btn primary" disabled={saving} onClick={save} style={{ marginTop: 12, padding: '14px 22px' }}>{saving ? 'Saving…' : 'Save Quotation'}</button>}
    </div>
  </>);
}

function Folders({ kind, data, loadData, can, setNotice, setError, isAdmin, profile }) {
  const [folderId, setFolderId] = useState(null);
  const [subId, setSubId] = useState(null);
  const [q, setQ] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const adminProfile = [...(data.profiles || [])].filter((x) => x.is_admin)
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))[0];
  const deletedFiles = adminProfile?.permissions?.deleted_files || [];
  async function saveTrash(nextOrFn) {
    if (!adminProfile) return;
    const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', adminProfile.id).single();
    const permsNow = latest?.permissions || adminProfile.permissions || {};
    const next = typeof nextOrFn === 'function' ? nextOrFn(permsNow.deleted_files || []) : nextOrFn;
    await supabase.from('profiles').update({
      permissions: { ...permsNow, deleted_files: next },
    }).eq('id', adminProfile.id);
  }
  async function moveToTrash(files) {
    if (!files.length) return;
    const entries = files.map((f) => ({ ...f,
      folder_name: data.folders.find((x) => x.id === f.folder_id)?.name || '',
      subfolder_name: data.subfolders.find((x) => x.id === f.subfolder_id)?.name || '',
      deleted_by: window.__actor || 'Team member', deleted_at: new Date().toISOString() }));
    await saveTrash((cur) => [...entries, ...cur.filter((x) => !entries.some((e) => e.id === x.id))]);
  }
  async function restoreFile(entry) {
    if (!isAdmin) return;
    // Recreate folder/subfolder if they were deleted too
    if (!data.folders.some((f) => f.id === entry.folder_id)) {
      await supabase.from('client_folders').insert({ id: entry.folder_id, name: entry.folder_name || 'Restored folder' });
    }
    if (entry.subfolder_id && !data.subfolders.some((x) => x.id === entry.subfolder_id)) {
      await supabase.from('subfolders').insert({ id: entry.subfolder_id, folder_id: entry.folder_id, kind: 'design', name: entry.subfolder_name || 'Restored' });
    }
    const { folder_name, subfolder_name, deleted_by, deleted_at, ...file } = entry;
    if (!(data.files || []).some((x) => x.id === file.id)) {
      const { error } = await supabase.from('folder_files').insert(file);
      if (error) { setError(error.message); return; }
    }
    await saveTrash((cur) => cur.filter((x) => x.id !== entry.id));
    setNotice(`File ${entry.name} restored ✅`); loadData();
  }
  async function deleteForever(entry) {
    if (!isAdmin) return;
    if (!(await askDelete({ title: 'Delete Forever', message: `Permanently delete ${entry.name}? This cannot be undone.`, confirmLabel: 'Delete Forever' }))) return;
    const { data: refs } = await supabase.from('folder_files').select('id').eq('storage_path', entry.storage_path);
    if (!refs?.length) await supabase.storage.from(BUCKET).remove([entry.storage_path]);
    await saveTrash((cur) => cur.filter((x) => x.id !== entry.id));
    setNotice('File deleted forever.'); loadData();
  }
  const folderProject = (f) => data.projects.find((p) => p.id === f.project_id);
  const folderArchived = (f) => isArchived(folderProject(f));
  const isDesign = true;
  const folder = data.folders.find((f) => f.id === folderId);
  const sub = data.subfolders.find((s) => s.id === subId);
  const filesHere = data.files.filter((f) => f.folder_id === folderId && (subId ? f.subfolder_id === subId : !f.subfolder_id));
  const subsHere = data.subfolders.filter((s) => s.folder_id === folderId);

  async function newFolder() {
    const name = prompt('Client / project folder name:');
    if (!name?.trim()) return;
    const { error } = await supabase.from('client_folders').insert({ name: name.trim() });
    if (error) setError(error.message); else { setNotice('Folder created.'); loadData(); }
  }
  async function newSubfolder() {
    const name = prompt(isDesign ? 'New folder name (example: 3D, 2D, Site Photos):' : 'New folder name (example: Plywood, Hardware):');
    if (!name?.trim()) return;
    const { error } = await supabase.from('subfolders').insert({ folder_id: folderId, kind: 'design', name: name.trim() });
    if (error) setError(error.message); else { setNotice('Folder created inside client folder.'); loadData(); }
  }
  async function renameSub(s) {
    const name = prompt('Rename folder:', s.name);
    if (!name?.trim()) return;
    const { error } = await supabase.from('subfolders').update({ name: name.trim() }).eq('id', s.id);
    if (error) setError(error.message); else loadData();
  }
  async function deleteSub(s) {
    if (!(await askDelete({ title: 'Delete Folder', message: `Delete folder "${s.name}"?`, confirmLabel: 'Delete Folder' }))) return;
    const deleteFilesAlso = await askDelete({ title: 'Delete Files Also?', message: 'Delete the files inside also? This cannot be undone.\n\nTap "Keep Files" to keep them in the main client folder.', confirmLabel: 'Delete Files Also', cancelLabel: 'Keep Files' });
    if (!deleteFilesAlso) {
      await supabase.from('folder_files').update({ subfolder_id: null }).eq('subfolder_id', s.id);
    } else {
      const inside = data.files.filter((f) => f.subfolder_id === s.id);
      await moveToTrash(inside);
      await supabase.from('folder_files').delete().eq('subfolder_id', s.id);
    }
    const { error } = await supabase.from('subfolders').delete().eq('id', s.id);
    if (error) setError(error.message); else { setSubId(null); setNotice('Folder deleted.'); loadData(); }
  }
  async function deleteFolder(f) {
    if (!(await askDelete({ title: 'Delete Folder', message: `Delete folder "${f.name}" from Documents?\n\nAll files and folders inside will be deleted. Quotation project will stay. This cannot be undone.`, confirmLabel: 'Delete Folder' }))) return;
    const inside = data.files.filter((x) => x.folder_id === f.id);
    await moveToTrash(inside);
    await supabase.from('folder_files').delete().eq('folder_id', f.id);
    await supabase.from('subfolders').delete().eq('folder_id', f.id);
    await supabase.from('boms').delete().eq('folder_id', f.id);
    const { error } = await supabase.from('client_folders').delete().eq('id', f.id);
    if (error) setError(error.message); else { setFolderId(null); setNotice('Folder deleted from Documents.'); loadData(); }
  }
  async function upload(e) {
    const chosen = [...e.target.files];
    e.target.value = '';
    if (!chosen.length) return;
    setUploading(true);
    for (const file of chosen) {
      const safe = file.name.replace(/[^\w.\- ]/g, '_');
      const path = `${folderId}/documents/${subId || 'main'}/${Date.now()}-${safe}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file);
      if (up.error) { setError(`${file.name}: ${up.error.message}`); continue; }
      const ins = await supabase.from('folder_files').insert({
        folder_id: folderId, subfolder_id: subId, kind: 'design', name: file.name, storage_path: path,
        size_bytes: file.size, file_type: detectFileType(file.name), uploaded_by: profile?.id || null,
      });
      if (ins.error) setError(ins.error.message);
    }
    setUploading(false);
    const linked = folderProject(folder);
    if (linked) {
      const actor = window.__actor || 'Team member';
      const activity = [...(linked.data?.activity || []), { id: uid(), actor_name: actor, text: `📎 ${actor} uploaded file in Documents of ${linked.client_name || folder.name}`, when: new Date().toISOString() }].slice(-50);
      await supabase.from('projects').update({ data: { ...linked.data, activity } }).eq('id', linked.id);
    }
    setNotice('Files uploaded. Team can now see them on mobile and laptop.'); loadData();
  }
  const [preview, setPreview] = useState(null);
  async function openFile(f) {
    const { data: signed, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.storage_path, 3600);
    if (error) setError(error.message); else setPreview({ file: f, url: signed.signedUrl });
  }
  async function generateFinalPdf() {
    const proj = folderProject(folder);
    if (!proj) { setError('Project not found for this folder.'); return; }
    const draft = { ...proj.data, client_name: proj.client_name, project_type: proj.project_type, quotation_no: proj.quotation_no, grand_total: proj.grand_total, rooms: proj.data?.rooms || [] };
    const prevRevs = (data.files || []).filter((f) => f.folder_id === folder.id && /Quotation-R\d+(-FINAL)?\.pdf$/i.test(f.name || ''));
    const rev = prevRevs.reduce((m, f) => Math.max(m, Number((f.name.match(/Quotation-R(\d+)(-FINAL)?\.pdf$/i) || [])[1] ?? -1)), -1) + 1;
    const fileName = `${proj.quotation_no || 'Quotation'}-Quotation-R${rev}.pdf`;
    const blob = downloadQuotationPdf(draft, true);
    const path = `${folder.id}/documents/${subId || 'main'}/${Date.now()}-${fileName}`;
    const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'application/pdf' });
    if (up.error) { setError(up.error.message); return; }
    await supabase.from('folder_files').insert({ folder_id: folder.id, subfolder_id: subId, kind: 'design', name: fileName, storage_path: path, size_bytes: blob.size, file_type: 'pdf', uploaded_by: profile?.id || null });
    setNotice(`Quotation PDF R${rev} created. Tick Final Quotation in Quotation page to mark final.`); loadData();
  }
  async function downloadFile(f) {
    const { data: signed, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.storage_path, 3600, { download: f.name });
    if (error) { setError(error.message); return; }
    const a = document.createElement('a'); a.href = signed.signedUrl; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  async function deleteFile(f) {
    if (!(await askDelete({ title: 'Delete File', message: `Delete file ${f.name}?`, confirmLabel: 'Delete File' }))) return;
    await moveToTrash([f]);
    const { error } = await supabase.from('folder_files').delete().eq('id', f.id);
    if (error) setError(error.message); else { setNotice('File deleted.'); loadData(); }
  }

  if (!folder) {
    const list = data.folders.filter((f) => !folderArchived(f))
      .filter((f) => !f.quotation_no || data.projects.some((p) => p.quotation_no === f.quotation_no || p.id === f.project_id))
      .filter((f) => f.name.toLowerCase().includes(q.toLowerCase()));
    const archivedList = data.folders.filter((f) => folderArchived(f));
    const modalStyle = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(3px)', zIndex: 250, display: 'grid', placeItems: 'center', padding: 16 };
    const windowStyle = { width: 'min(760px,100%)', maxHeight: '85vh', overflowY: 'auto', background: 'var(--card, #1d1d1d)', color: 'var(--text, #fff)', border: '1px solid var(--border)', borderRadius: 18, padding: 24, boxShadow: '0 30px 80px rgba(0,0,0,.6)' };
    return (<>
      <div className="spread"><h1>Documents</h1>
        {can('upload') && <button className="btn primary" onClick={newFolder}>+ New Folder</button>}</div>
      <p className="muted">Client folders are created automatically when you save a quotation. Inside each project: Sales to Designs, Design to Technical, Production, Procurement, Execution and Client Handover folders.</p>
      <div className="row" style={{ margin: '10px 0 16px' }}><input placeholder="Search client folder…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        {isAdmin && <button className="btn" onClick={() => setShowTrash(true)}>🗑 Deleted Files ({deletedFiles.length}) — Admin only</button>}</div>
      {isAdmin && showTrash && (
        <div style={modalStyle} onClick={() => setShowTrash(false)}>
          <div style={windowStyle} onClick={(e) => e.stopPropagation()}>
            <div className="spread"><h2 style={{ margin: 0 }}>🗑 Deleted Files</h2>
              <button className="btn" onClick={() => setShowTrash(false)}>✕ Close</button></div>
            <p className="muted">Only Admin can see and restore deleted files.</p>
          {deletedFiles.length === 0 ? <p className="muted">No deleted files.</p> :
            deletedFiles.map((entry) => (
              <div key={entry.id} className="spread" style={{ padding: '12px 4px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 10 }}>
                <span><b>{entry.name}</b><br />
                  <small className="muted">{entry.folder_name}{entry.subfolder_name ? ` › ${entry.subfolder_name}` : ''} · Deleted by {entry.deleted_by} · {fmtDate(entry.deleted_at)}</small></span>
                <span className="row">
                  <button className="btn" onClick={() => openFile(entry)}>👁 View</button>
                  <button className="btn primary" onClick={() => restoreFile(entry)}>↩ Restore</button>
                  <button className="btn danger" onClick={() => deleteForever(entry)}>Delete forever</button>
                </span>
              </div>))}
          </div>
        </div>)}

      {list.length === 0 ? <div className="card"><p className="muted">No client folders yet. Save a quotation or tap + New Folder.</p></div> :
        <div className="proj-table">
          <div className="proj-row proj-head"><span>Project Name</span><span>%</span><span>Owner</span><span>Status</span><span>Start Date</span><span>End Date</span><span></span></div>
          {list.map((f) => {
          const dc = data.files.filter((x) => x.folder_id === f.id && x.kind === 'design').length;
          const bc = data.files.filter((x) => x.folder_id === f.id && x.kind === 'bom').length;
          const proj = folderProject(f);
          return (<div className="proj-row clickable" key={f.id} onClick={() => { setFolderId(f.id); setSubId(null); }}>
            <span><b>📁 {f.name}{folderArchived(f) ? ' (Archived)' : ''}</b><br /><small className="muted">{f.project_type || ''} {f.quotation_no || ''} · Files: {dc + bc}</small></span>
            <span>{proj ? <><span className="proj-progress"><span style={{ width: projProgress(proj) + '%' }} /></span> {projProgress(proj)}%</> : '—'}</span>
            <span><PersonName profiles={data.profiles} name={proj?.data?.owner || '—'} size={26} /></span>
            <span>{proj ? <StatusSelect proj={proj} canEdit={can('editQuotation')} setNotice={setNotice} setError={setError} loadData={loadData} /> : '—'}</span>
            <span>{proj?.data?.start_date ? fmtDate(proj.data.start_date) : '—'}</span>
            <span>{proj?.data?.end_date ? fmtDate(proj.data.end_date) : '—'}</span>
            <CardMenu items={[
              can('delete') && { label: 'Delete folder', danger: true, onClick: () => deleteFolder(f) },
            ]} />
          </div>);
        })}</div>}
    </>);
  }

  return (<>
    <button className="btn" onClick={() => subId ? setSubId(null) : setFolderId(null)}>← Back</button>
    <h1>{folder.name} {sub ? `› ${sub.name}` : ''}</h1>
    <p className="muted">Upload 3D, 2D PDF, DWG, DXF, Excel, photos, ZIP — file type is detected automatically. Open a handover folder and upload inside it.</p>
    <div className="row" style={{ margin: '14px 0' }}>
      {can('upload') && <label className="btn primary" style={{ color: '#fff', margin: 0 }}>
        {uploading ? 'Uploading…' : '⬆ Upload files'}
        <input type="file" multiple hidden disabled={uploading} 
          onChange={upload} /></label>}
      {can('upload') && !subId && <button className="btn gold" onClick={newSubfolder}>+ Create New Folder</button>}
      {!subId && can('delete') && <button className="btn danger" onClick={() => deleteFolder(folder)}>Delete folder</button>}
    </div>

    {!subId && <>
      <h2>Folders</h2>
      <div className="proj-table">
        <div className="doc-row proj-head"><span>Name</span><span>Files</span><span></span></div>
        {DOC_FOLDERS.map((name) => {
          const existingSub = subsHere.find((x) => x.name === name);
          const count = existingSub ? data.files.filter((f) => f.subfolder_id === existingSub.id).length : 0;
          return (<div className="doc-row clickable" key={name} onClick={async () => {
            if (existingSub) { setSubId(existingSub.id); return; }
            const { data: created, error } = await supabase.from('subfolders').insert({ folder_id: folderId, kind: 'design', name }).select().single();
            if (error) setError(error.message); else { await loadData(); setSubId(created.id); }
          }}>
            <span><b>📁 {name}</b></span><span className="muted">{count} file(s)</span><span style={{ fontSize: 20 }}>›</span>
          </div>);
        })}
        {subsHere.filter((x) => !DOC_FOLDERS.includes(x.name)).map((s) => {
          const count = data.files.filter((f) => f.subfolder_id === s.id).length;
          return (<div className="doc-row clickable" key={s.id} onClick={() => setSubId(s.id)}>
            <span><b>📁 {s.name}</b></span><span className="muted">{count} file(s)</span>
            <span className="row" onClick={(e) => e.stopPropagation()}>
              {can('upload') && <button className="btn" onClick={() => renameSub(s)}>Rename</button>}
              {can('delete') && <button className="btn danger" onClick={() => deleteSub(s)}>Delete</button>}
            </span>
          </div>);
        })}
      </div>
    </>}

    <div className="spread" style={{ marginTop: 22 }}><h2 style={{ margin: 0 }}>{sub ? `Files in ${sub.name}` : 'Files'}</h2>
      {sub?.name === 'Quotation Revisions' && can('upload') &&
        <button className="btn primary" onClick={generateFinalPdf}>Generate Quotation PDF</button>}</div>
    {preview && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', zIndex: 300, display: 'grid', placeItems: 'center', padding: 16 }}
        onClick={() => setPreview(null)}>
        <div style={{ width: 'min(980px,100%)', height: '90vh', background: 'var(--card, #1d1d1d)', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column' }}
          onClick={(e) => e.stopPropagation()}>
          <div className="spread" style={{ marginBottom: 12 }}>
            <b style={{ wordBreak: 'break-word' }}>{preview.file.name}</b>
            <button aria-label="Close preview" onClick={() => setPreview(null)}
              style={{ background: 'transparent', border: 0, color: 'inherit', fontSize: 26, cursor: 'pointer', lineHeight: 1 }}>✕</button>
          </div>
          {/\.(png|jpe?g|gif|webp)$/i.test(preview.file.name)
            ? <img src={preview.url} alt={preview.file.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', margin: 'auto' }} />
            : <iframe title={preview.file.name} src={preview.url} style={{ flex: 1, width: '100%', border: 0, borderRadius: 10, background: '#fff' }} />}
        </div>
      </div>)}
    {filesHere.length === 0 ? <div className="card"><p className="muted">No files here yet.</p></div> :
      <div className="proj-table">
        <div className="doc-row proj-head"><span>Name</span><span>Size · Date</span><span></span></div>
        {filesHere.map((f) => (
          <div className="doc-row clickable" key={f.id} onClick={() => can('download') && openFile(f)}>
            <span><span className="pill pink" style={{ marginRight: 8 }}>{f.file_type || detectFileType(f.name)}</span>
              <b style={{ wordBreak: 'break-word' }}>{f.name}</b>
              {/-FINAL\.pdf$/i.test(f.name || '') && <span style={{ marginLeft: 8, color: '#66bb6a', fontWeight: 800 }}>✅ FINAL</span>}</span>
            <span className="muted">{fmtSize(f.size_bytes)} · {fmtDate(f.created_at)}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 14 }} onClick={(e) => e.stopPropagation()}>
              <CardMenu items={[
                can('download') && { label: '👁 Preview', onClick: () => openFile(f) },
                can('download') && { label: '⬇ Download', onClick: () => downloadFile(f) },
                can('delete') && { label: 'Delete', danger: true, onClick: () => deleteFile(f) },
              ]} />
            </span>
          </div>))}
      </div>}

  </>);
}

function BomTable({ folder, data, loadData, can, setNotice, setError, isAdmin }) {
  const proj = data.projects.find((x) => x.id === folder.project_id);
  const approval = proj?.data?.bom_approval || null;
  async function setApproval(status) {
    if (!proj) { setError('Project not found for this folder.'); return; }
    const actor = window.__actor || 'Team member';
    const bom_approval = { status, by: actor, when: new Date().toISOString() };
    const activity = [...(proj.data?.activity || []), { id: uid(), text: status === 'approved' ? `✅ ${actor} approved BOM of ${proj.client_name}` : status === 'rejected' ? `❌ ${actor} rejected BOM of ${proj.client_name}` : `🕐 ${actor} requested BOM approval for ${proj.client_name}`, when: new Date().toISOString() }].slice(-50);
    const { error } = await supabase.from('projects').update({ data: { ...proj.data, bom_approval, activity } }).eq('id', proj.id);
    if (error) setError(error.message);
    else { setNotice(status === 'approved' ? 'BOM approved ✅' : status === 'rejected' ? 'BOM rejected.' : 'BOM approval requested. Admin will see it in Waiting on you.'); loadData(); }
  }
  const existing = data.boms.find((b) => b.folder_id === folder.id);
  const [rows, setRows] = useState(existing?.rows || []);
  useEffect(() => { setRows(existing?.rows || []); }, [existing?.id]);
  const total = rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
  const readOnly = !can('upload');

  async function save(next = rows) {
    const payload = { folder_id: folder.id, rows: next, updated_at: new Date().toISOString() };
    const res = existing
      ? await supabase.from('boms').update(payload).eq('id', existing.id)
      : await supabase.from('boms').insert(payload);
    if (res.error) setError(res.error.message); else { setNotice('BOM materials saved.'); loadData(); }
  }
  const setRow = (i, patch) => { const a = [...rows]; a[i] = { ...a[i], ...patch }; setRows(a); };
  function exportExcel() {
    const dataOut = rows.map((r) => ({ Room: r.room, Item: r.item, Specification: r.specification, Unit: r.unit, Standard: Number(r.standard) || 0, Premium: Number(r.premium) || 0, Luxury: Number(r.luxury) || 0 }));
    const ws = XLSX.utils.json_to_sheet(dataOut);
    ws['!cols'] = [{ wch: 28 }, { wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rate Library');
    XLSX.writeFile(wb, 'Jogur_Rate_Library.xlsx');
    setNotice('Rate library Excel downloaded.');
  }
  async function importExcel(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const pick = (r, names) => { for (const n of names) { const k = Object.keys(r).find((x) => x.trim().toLowerCase() === n); if (k) return r[k]; } return ''; };
      const imported = raw.map((r) => ({
        id: 'new-' + uid(),
        room: String(pick(r, ['room']) || ''),
        item: String(pick(r, ['item', 'material', 'name']) || ''),
        specification: String(pick(r, ['specification', 'spec', 'description']) || ''),
        unit: String(pick(r, ['unit']) || 'Nos'),
        standard: Number(pick(r, ['standard'])) || 0,
        premium: Number(pick(r, ['premium'])) || 0,
        luxury: Number(pick(r, ['luxury'])) || 0,
      })).filter((r) => r.item.trim());
      if (!imported.length) { setError('No rates found in that Excel. First row must be: Room, Item, Specification, Unit, Standard, Premium, Luxury'); return; }
      const next = rows.length && confirm(`Import ${imported.length} rates?\n\nOK = add below current list\nCancel = replace current list`) ? [...rows, ...imported] : imported;
      setRows(next);
      setNotice(`${imported.length} rates imported. Tap Save rates to save.`);
    } catch (err) { setError('Could not read that Excel file: ' + err.message); }
  }

  return (<div className="card" style={{ marginTop: 24 }}>
    <div className="spread"><h2>Required Materials List</h2><b>Total {inr(total)}</b></div>
    {!readOnly && <div className="row" style={{ marginBottom: 12 }}>
      <select id="quick-material" defaultValue="" style={{ maxWidth: 300 }}>
        <option value="">Quick add material…</option>
        {QUICK_MATERIALS.map(([m]) => <option key={m} value={m}>{m}</option>)}
      </select>
      <button className="btn" onClick={() => {
        const sel = document.getElementById('quick-material');
        const found = QUICK_MATERIALS.find(([m]) => m === sel.value);
        if (found) setRows([...rows, { id: uid(), material: found[0], specification: '', size: '', unit: found[1], qty: 0, rate: 0 }]);
        sel.value = '';
      }}>+ Add Material</button>
      <button className="btn" onClick={() => setRows([...rows, { id: uid(), material: '', specification: '', size: '', unit: 'Nos', qty: 0, rate: 0 }])}>+ Blank Row</button>
      <label className="btn gold" style={{ margin: 0 }}>⬆ Import Excel<input type="file" hidden accept=".xlsx,.xls,.csv" onChange={importExcel} /></label>
      <button className="btn" onClick={exportExcel}>⬇ Export Excel</button>
    </div>}
    <div style={{ overflowX: 'auto' }}><table>
      <thead><tr><th style={{ minWidth: 170 }}>Material</th><th>Specification</th><th>Size</th><th>Unit</th><th>Qty</th><th>Rate ₹</th><th>Amount</th><th></th></tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.id || i}>
          <td><input disabled={readOnly} value={r.material} onChange={(e) => setRow(i, { material: e.target.value })} /></td>
          <td><input disabled={readOnly} value={r.specification} onChange={(e) => setRow(i, { specification: e.target.value })} /></td>
          <td><input disabled={readOnly} value={r.size} onChange={(e) => setRow(i, { size: e.target.value })} /></td>
          <td><select disabled={readOnly} value={r.unit} onChange={(e) => setRow(i, { unit: e.target.value })}>
            {['Nos', 'Sheets', 'Sq.ft', 'R.ft', 'Litre', 'Kg', 'Set'].map((u) => <option key={u}>{u}</option>)}</select></td>
          <td><input disabled={readOnly} type="number" value={r.qty} style={{ width: 90 }} onChange={(e) => setRow(i, { qty: Number(e.target.value) })} /></td>
          <td><input disabled={readOnly} type="number" value={r.rate} style={{ width: 110 }} onChange={(e) => setRow(i, { rate: Number(e.target.value) })} /></td>
          <td><b>{inr((Number(r.qty) || 0) * (Number(r.rate) || 0))}</b></td>
          <td>{!readOnly && <button className="btn danger" title="Delete item" onClick={async () => { if (await askDelete({ title: 'Delete Item', message: `Delete item "${r.material || 'this item'}"? This cannot be undone.`, confirmLabel: 'Delete Item' })) setRows(rows.filter((_, x) => x !== i)); }}>✕</button>}</td>
        </tr>))}</tbody></table></div>
    <div className="row" style={{ marginTop: 14 }}>
      {!readOnly && <button className="btn primary" onClick={() => save()}>Save BOM</button>}
      {can('download') && <button className="btn gold" onClick={() => downloadBomPdf(folder.name, rows)}>Download BOM PDF</button>}
      <button className="btn" onClick={() => {
        const text = `BOM — ${folder.name}\n` + rows.map((r) => `${r.material} — ${r.qty} ${r.unit} x ${inr(r.rate)} = ${inr((Number(r.qty) || 0) * (Number(r.rate) || 0))}`).join('\n') + `\nTotal: ${inr(total)}`;
        navigator.clipboard?.writeText(text); setNotice('BOM list copied. Paste it in WhatsApp.');
      }}>Copy list for WhatsApp</button>
    </div>
  </div>);
}

function Payments({ data, setData, loadData, can, setNotice, setError, isAdmin }) {
  const [openId, setOpenId] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');
  const [form, setForm] = useState({ date: today(), amount: '', method: 'UPI', stage: 'Booking advance', reference: '' });
  const [editingId, setEditingId] = useState(null);
  const project = data.projects.find((p) => p.id === openId);
  const summaries = data.projects.filter((p) => !isArchived(p)).map((p) => ({ p, ...paymentSummary(data, p.id, p.grand_total) }));
  const totalApproved = summaries.reduce((s, x) => s + x.approved, 0);
  const totalReceived = summaries.reduce((s, x) => s + x.paid, 0);

  async function addPayment() {
    if (!(Number(form.amount) > 0)) { setError('Enter payment amount.'); return; }
    const payload = {
      project_id: openId, payment_date: form.date, amount: Number(form.amount),
      method: form.method, stage: form.stage, reference: form.reference,
    };
    if (editingId) {
      const id = editingId;
      setData((d) => ({ ...d, payments: d.payments.map((x) => x.id === id ? { ...x, ...payload } : x) }));
      setEditingId(null); setForm({ ...form, amount: '', reference: '' }); setNotice('Payment updated ✅');
      const { error } = await supabase.from('payments').update(payload).eq('id', id);
      if (error) { setError(error.message); loadData(); }
      return;
    }
    const { data: inserted, error } = await supabase.from('payments').insert(payload).select().single();
    if (error) setError(error.message);
    else {
      if (inserted) setData((d) => ({ ...d, payments: [inserted, ...d.payments] }));
      setForm({ ...form, amount: '', reference: '' }); setNotice('Payment added.');
    }
  }
  function editPayment(pay) {
    setEditingId(pay.id);
    setForm({ date: pay.payment_date, amount: pay.amount, method: pay.method || 'UPI', stage: pay.stage || 'Booking advance', reference: pay.reference || '' });
  }
  async function deletePayment(pay) {
    if (!(await askDelete({ title: 'Delete Payment', message: 'Delete this payment entry?', confirmLabel: 'Delete Payment' }))) return;
    await moveToDeleted(data.profiles, [{ type: 'payment', tab: 'Payments', name: `Payment ${inr(pay.amount)}`, payload: pay }]);
    const { error } = await supabase.from('payments').delete().eq('id', pay.id);
    if (error) setError(error.message); else loadData();
  }
  async function setApproved(value) {
    if (value === '' || value == null || Number.isNaN(Number(value))) { setError('Enter approved amount.'); return; }
    const existing = data.accounts.find((a) => a.project_id === openId);
    const res = existing
      ? await supabase.from('payment_accounts').update({ approved_amount: Number(value) }).eq('id', existing.id)
      : await supabase.from('payment_accounts').insert({ project_id: openId, approved_amount: Number(value) });
    if (res.error) setError(res.error.message); else { setNotice('Approved amount saved.'); loadData(); }
  }

  if (project) {
    const s = paymentSummary(data, project.id, project.grand_total);
    const entries = data.payments.filter((p) => p.project_id === project.id)
      .sort((a, b) => new Date(b.payment_date) - new Date(a.payment_date));
    const stages = project.data?.payment_stages || [];
    let running = s.paid;
    return (<>
      <button className="btn" onClick={() => { setOpenId(null); setEditingId(null); }}>← Back to Payments</button>
      <h1>{project.client_name}</h1>
      <div className="grid">
        <div className="card"><span className="muted">Approved amount</span><div className="big">{inr(s.approved)}</div>
          {can('editPayments') && <div className="row"><input type="number" id="approved-amt" defaultValue={s.approved} />
            <button className="btn" onClick={() => setApproved(document.getElementById('approved-amt').value)}>Save</button></div>}
          <p className="muted">Change this only if client approved at a negotiated amount.</p></div>
        <div className="card"><span className="muted">Total paid</span><div className="big">{inr(s.paid)}</div></div>
        <div className="card"><span className="muted">Balance to pay</span><div className="big">{inr(s.balance)}</div>
          <div className="progress"><div style={{ width: s.pct + '%' }} /></div><p>{s.pct}% paid · <span className={"pill " + (s.status === "Fully paid" ? "green" : s.status === "Not started" ? "pink" : "orange")}>{s.status}</span></p></div>
      </div>
      <div className="card" style={{ marginTop: 16 }}><h3>Stage Plan</h3>
        {stages.map((st, i) => {
          const due = (s.approved * (Number(st.pct) || 0)) / 100;
          const covered = Math.max(0, Math.min(due, running)); running -= covered;
          const label = covered >= due && due > 0 ? 'Paid' : covered > 0 ? 'Part paid' : 'Pending';
          return <p key={i}>{st.label} ({st.pct}%) — <b>{inr(due)}</b> <span className={'pill ' + (label === 'Paid' ? 'green' : label === 'Part paid' ? 'orange' : 'pink')}>{label}</span></p>;
        })}
      </div>
      {can('editPayments') && !editingId && <div className="card" style={{ marginTop: 16 }}><h3>Add Payment</h3>
        <div className="form-grid">
          <div><label>Date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div><label>Amount ₹</label><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div><label>Method</label><select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
            {['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Card'].map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><label>Stage / note</label><select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
            {['Booking advance', 'Production', 'Before dispatch', 'Handover', 'Other'].map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><label>Reference / UTR (optional)</label><input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></div>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={addPayment}>+ Add Payment</button>
        </div>
      </div>}
      {editingId && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(3px)', zIndex: 280, display: 'grid', placeItems: 'center', padding: 16 }}
          onClick={() => setEditingId(null)}>
          <div className="card" style={{ width: 'min(760px,100%)', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread"><h3 style={{ margin: 0 }}>Edit Payment</h3>
              <button aria-label="Close" onClick={() => setEditingId(null)} style={{ background: 'transparent', border: 0, color: 'inherit', fontSize: 24, cursor: 'pointer' }}>✕</button></div>
            <div className="form-grid" style={{ marginTop: 14 }}>
              <div><label>Date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div><label>Amount ₹</label><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div><label>Method</label><select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Card'].map((m) => <option key={m}>{m}</option>)}</select></div>
              <div><label>Stage / note</label><select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
                {['Booking advance', 'Production', 'Before dispatch', 'Handover', 'Other'].map((m) => <option key={m}>{m}</option>)}</select></div>
              <div><label>Reference / UTR (optional)</label><input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></div>
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn primary" onClick={addPayment}>Update Payment</button>
              <button className="btn" onClick={() => setEditingId(null)}>Cancel</button>
            </div>
          </div>
        </div>)}
      <h2>Payment Entries</h2>
      {entries.length === 0 ? <div className="card"><p className="muted">No payments added yet.</p></div> :
        <div className="card"><table><thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Stage</th><th>Reference</th><th></th></tr></thead>
          <tbody>{entries.map((pay) => <tr key={pay.id}><td>{fmtDate(pay.payment_date)}</td><td><b>{inr(pay.amount)}</b></td>
            <td>{pay.method}</td><td>{pay.stage}</td><td>{pay.reference}</td>
            <td><CardMenu items={[
              can('editPayments') && { label: '✏️ Edit', onClick: () => editPayment(pay) },
              can('delete') && { label: 'Delete', danger: true, onClick: () => deletePayment(pay) },
            ]} /></td></tr>)}</tbody></table></div>}
    </>);
  }

  const list = summaries.filter(({ p, balance, status }) =>
    (p.client_name || '').toLowerCase().includes(q.toLowerCase()) &&
    (filter === 'All' || (filter === 'Balance pending' && balance > 0) || (filter === 'Fully paid' && status === 'Fully paid')));
  return (<>
    <div className="banner"><small>PAYMENTS</small><h1>Client payments</h1><p>Approved, paid and balance for every project.</p></div>
    <div className="grid">
      <div className="card"><span className="muted">Total approved</span><div className="big">{inr(totalApproved)}</div></div>
      <div className="card"><span className="muted">Total received</span><div className="big">{inr(totalReceived)}</div></div>
      <div className="card"><span className="muted">Total balance pending</span><div className="big">{inr(totalApproved - totalReceived)}</div></div>
    </div>
    <div className="row" style={{ margin: '16px 0' }}>
      <input placeholder="Search client…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 340 }} />
      {['All', 'Balance pending', 'Fully paid'].map((f) => <button key={f} className={'btn' + (filter === f ? ' primary' : '')} onClick={() => setFilter(f)}>{f}</button>)}
    </div>
    <div className="proj-table">
      <div className="proj-row proj-head"><span>Project Name</span><span>Approved</span><span>Paid</span><span>Balance</span><span>% Paid</span><span>Status</span><span></span></div>
      {list.map(({ p, approved, paid, balance, pct, status }) => (
        <div className="proj-row clickable" key={p.id} onClick={() => setOpenId(p.id)}>
          <span><b>{p.client_name}</b><br /><small className="muted">{p.project_type} · {p.quotation_no}</small></span>
          <span><b>{inr(approved)}</b></span>
          <span>{inr(paid)}</span>
          <span>{inr(balance)}</span>
          <span><span className="proj-progress"><span style={{ width: pct + '%' }} /></span> {pct}%</span>
          <span><span className={"pill " + (status === "Fully paid" ? "green" : status === "Not started" ? "pink" : "orange")}>{status}</span></span>
          <span onClick={(e) => e.stopPropagation()}>
            <CardMenu items={[
              { label: 'Open', onClick: () => setOpenId(p.id) },
              can('editPayments') && { label: '✏️ Edit', onClick: () => setOpenId(p.id) },
              isAdmin && { label: 'Delete', danger: true, onClick: async () => {
                if (!(await askDelete({ title: 'Delete Project', message: `Delete project for ${p.client_name}? Its client folder in Documents will also be removed.`, confirmLabel: 'Delete Project' }))) return;
                await moveToDeleted(data.profiles, [{ type: 'project', tab: 'Payments', name: p.client_name || 'Project', payload: p }]);
                const folder = (data.folders || []).find((f) => f.project_id === p.id);
                if (folder) {
                  await supabase.from('folder_files').delete().eq('folder_id', folder.id);
                  await supabase.from('subfolders').delete().eq('folder_id', folder.id);
                  await supabase.from('client_folders').delete().eq('id', folder.id);
                }
                const { error } = await supabase.from('projects').delete().eq('id', p.id);
                if (error) setError(error.message);
                else { setData((d) => ({ ...d, projects: d.projects.filter((x) => x.id !== p.id) })); setNotice('Project deleted.'); }
              } },
            ]} />
          </span>
        </div>))}
    </div>
    {list.length === 0 && <div className="card"><p className="muted">No payment projects found. Save a quotation first.</p></div>}
  </>);
}

function RateLibrary({ data, loadData, can, setNotice, setError }) {
  const [rows, setRows] = useState(data.rates);
  useEffect(() => { setRows(data.rates); }, [data.rates]);
  const readOnly = !can('editRates');
  const setRow = (i, patch) => { const a = [...rows]; a[i] = { ...a[i], ...patch }; setRows(a); };
  function exportExcel() {
    const dataOut = rows.map((r) => ({ Room: r.room, Item: r.item, Specification: r.specification, Unit: r.unit, Standard: Number(r.standard) || 0, Premium: Number(r.premium) || 0, Luxury: Number(r.luxury) || 0 }));
    const ws = XLSX.utils.json_to_sheet(dataOut);
    ws['!cols'] = [{ wch: 28 }, { wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rate Library');
    XLSX.writeFile(wb, 'Jogur_Rate_Library.xlsx');
    setNotice('Rate library Excel downloaded.');
  }
  async function importExcel(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const pick = (r, names) => { for (const n of names) { const k = Object.keys(r).find((x) => x.trim().toLowerCase() === n); if (k) return r[k]; } return ''; };
      const imported = raw.map((r) => ({
        id: 'new-' + uid(),
        room: String(pick(r, ['room']) || ''),
        item: String(pick(r, ['item', 'material', 'name']) || ''),
        specification: String(pick(r, ['specification', 'spec', 'description']) || ''),
        unit: String(pick(r, ['unit']) || 'Nos'),
        standard: Number(pick(r, ['standard'])) || 0,
        premium: Number(pick(r, ['premium'])) || 0,
        luxury: Number(pick(r, ['luxury'])) || 0,
      })).filter((r) => r.item.trim());
      if (!imported.length) { setError('No rates found in that Excel. First row must be: Room, Item, Specification, Unit, Standard, Premium, Luxury'); return; }
      const next = rows.length && confirm(`Import ${imported.length} rates?\n\nOK = add below current list\nCancel = replace current list`) ? [...rows, ...imported] : imported;
      setRows(next);
      setNotice(`${imported.length} rates imported. Tap Save rates to save.`);
    } catch (err) { setError('Could not read that Excel file: ' + err.message); }
  }

  const [savingRates, setSavingRates] = useState(false);
  async function save() {
    if (savingRates) return; setSavingRates(true);
    try {
    for (const [i, r] of rows.entries()) {
      const payload = {
        room: r.room, item: r.item, specification: r.specification, unit: r.unit,
        standard: Number(r.standard) || 0, premium: Number(r.premium) || 0, luxury: Number(r.luxury) || 0, sort_order: i,
      };
      const res = String(r.id).startsWith('rate-') || String(r.id).startsWith('new-')
        ? await supabase.from('rate_library').insert(payload)
        : await supabase.from('rate_library').update(payload).eq('id', r.id);
      if (res.error) { setError(res.error.message); return; }
    }
    setNotice('Rates saved. New quotations will use these rates. Saved quotations change only with Update rates.');
    loadData();
    } finally { setSavingRates(false); }
  }
  async function removeRow(r, i) {
    if (!(await askDelete({ title: 'Delete Item', message: `Delete ${r.item} from rate library?`, confirmLabel: 'Delete Item' }))) return;
    await moveToDeleted(data.profiles, [{ type: 'rate', tab: 'My Rate Library', name: r.item, payload: r }]);
    if (!String(r.id).startsWith('rate-') && !String(r.id).startsWith('new-')) {
      const { error } = await supabase.from('rate_library').delete().eq('id', r.id);
      if (error) { setError(error.message); return; }
    }
    setRows(rows.filter((_, x) => x !== i));
  }

  return (<>
    <div className="spread"><h1>My Rate Library</h1>
      {!readOnly && <div className="row">
        <button className="btn" onClick={() => setRows([...rows, { id: 'new-' + uid(), room: 'Living Room', item: 'New item', specification: '', unit: 'Sq.ft', standard: 0, premium: 0, luxury: 0 }])}>+ Add Item</button>
        <button className="btn primary" onClick={save}>Save rates</button></div>}</div>
    <p className="muted">Internal only — clients never see this. Starter rates are placeholders; change them to your actual rates and tap Save rates.</p>
    <div className="card" style={{ overflowX: 'auto' }}><table>
      <thead><tr><th style={{ minWidth: 130 }}>Room</th><th style={{ minWidth: 170 }}>Item</th><th style={{ minWidth: 200 }}>Specification</th><th>Unit</th><th>Standard ₹</th><th>Premium ₹</th><th>Luxury ₹</th><th></th></tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.id}>
          <td><input disabled={readOnly} value={r.room} onChange={(e) => setRow(i, { room: e.target.value })} /></td>
          <td><input disabled={readOnly} value={r.item} onChange={(e) => setRow(i, { item: e.target.value })} /></td>
          <td><input disabled={readOnly} value={r.specification || ''} onChange={(e) => setRow(i, { specification: e.target.value })} /></td>
          <td><input disabled={readOnly} value={r.unit} style={{ width: 90 }} onChange={(e) => setRow(i, { unit: e.target.value })} /></td>
          {['standard', 'premium', 'luxury'].map((k) => (
            <td key={k}><input disabled={readOnly} type="number" value={r[k]} style={{ width: 110 }} onChange={(e) => setRow(i, { [k]: Number(e.target.value) })} /></td>))}
          <td>{can('delete') && <button className="btn danger" onClick={() => removeRow(r, i)}>✕</button>}</td>
        </tr>))}</tbody></table></div>
    {!readOnly && <button className="btn primary" style={{ marginTop: 14, padding: '14px 22px' }} onClick={save}>Save rates</button>}
  </>);
}

const TAB_LABELS = { dashboard: 'Dashboard', savedProjects: 'Projects', tracker: 'Project Tracker', quotation: 'Quotation', documents: 'Documents',
  technical: 'Technical Design', procurement: 'Store Management', purchase: 'Procurement', payments: 'Payments', tasks: 'Tasks', phases: 'Phases', issues: 'Issues',
  rateLibrary: 'My Rate Library', team: 'Team' };
const ACTION_LABELS = { viewQuotation: 'View quotation', editQuotation: 'Edit quotation', createClientLink: 'Create client link',
  download: 'Download PDF/files', upload: 'Upload files', delete: 'Delete', editPayments: 'Add/Edit payments', editRates: 'Edit rates',
  approveBom: 'Approve / Reject BOM', editBom: 'Create / Edit BOM', viewBom: 'View BOM', manageTeam: 'Manage team access',
  archiveProjects: 'Archive projects', editTasks: 'Add/Edit tasks, phases & issues', whatsappClient: 'WhatsApp client messages' };

function Team({ data, loadData, setNotice, setError }) {
  const [editing, setEditing] = useState(null);
  async function saveProfile(p) {
    const { error } = await supabase.from('profiles').update({
      full_name: p.full_name, role: p.role, is_admin: p.is_admin, is_active: p.is_active, permissions: p.permissions,
    }).eq('id', p.id);
    if (error) setError(error.message);
    else { setNotice('Team user saved.'); setEditing(null); loadData(); }
  }
  return (<>
    <h1>Team</h1>
    <div className="card" style={{ marginBottom: 16 }}>
      <h3>Add a team member</h3>
      <ol style={{ lineHeight: 1.9 }}>
        <li>Open <b>Supabase Dashboard → Authentication → Users → Add user</b></li>
        <li>Enter team member email + password, tick <b>Auto Confirm User</b></li>
        <li>Come back here and refresh — the user will appear below</li>
        <li>Tap <b>Edit permissions</b> and tick only what they should access</li>
        <li>Give them the app link, their email and password</li>
      </ol>
      <p className="muted">There is no public signup. Only Admin can add users.</p>
    </div>
    <div className="grid">{data.profiles.map((p) => (
      <div className="card" key={p.id}>
        <h3 style={{ marginTop: 0 }}><PersonName profile={p} size={52}
          sub={`${p.is_admin ? 'Admin — full access' : (p.role || 'Team')} · ${p.is_active === false ? 'Inactive' : 'Active'}`} /></h3>
        <p className="muted" style={{ wordBreak: 'break-all' }}>{p.email}</p>
        <p><span className="chip" style={{ margin: 0, background: 'rgba(233,30,99,.16)', color: '#ff5c8a', border: 'none', fontWeight: 700 }}>
          {p.permissions?.department
            ? `${p.permissions.department} · ${p.permissions.departmentPosition || 'Department Member'}`
            : 'Department not assigned'}</span></p>
        <button className="btn primary" onClick={() => {
          const copy = JSON.parse(JSON.stringify(p));
          const legacyRoles = { Sales: 'Sales Executive', Design: 'Designer', 'Technical Design': 'Technical Designer',
            Procurement: 'Procurement Executive', Production: 'Production Supervisor', Execution: 'Execution Supervisor',
            'Site Supervisor': 'Execution Supervisor', Accounts: 'Procurement Executive',
            'View Only': 'Designer', 'Team Head': 'Designer', 'Technical Department Head': 'Technical Designer', Custom: 'Designer' };
          if (copy.is_admin) copy.role = 'Admin';
          else if (!ROLE_PRESETS[copy.role]) copy.role = legacyRoles[copy.role] || 'Designer';
          copy.permissions = copy.permissions || { tabs: {}, actions: {} };
          copy.permissions.tabs = copy.permissions.tabs || {};
          const t = copy.permissions.tabs;
          if (t.documents === undefined) t.documents = Boolean(t.design || t.bom);
          if (t.technical === undefined) t.technical = Boolean(t.design || t.bom);
          ['tasks', 'phases', 'issues'].forEach((k) => { if (t[k] === undefined) t[k] = Boolean(t.savedProjects); });
          if (t.team === undefined) t.team = Boolean(copy.permissions.actions?.manageTeam);
          if (copy.is_admin) {
            copy.permissions = { ...copy.permissions, ...JSON.parse(JSON.stringify(ROLE_PRESETS.Admin)),
              department: 'Admin', departmentPosition: 'Department Head' };
            // keep shared master/procurement/deleted data
            Object.entries(p.permissions || {}).forEach(([k, v]) => {
              if (k.startsWith('master_') || k.startsWith('procurement_') || k.startsWith('deleted_')) copy.permissions[k] = v;
            });
            copy.permissions.avatar_url = p.permissions?.avatar_url || '';
            copy.permissions.gender = p.permissions?.gender || '';
            copy.permissions.phone = p.permissions?.phone;
            copy.permissions.bio = p.permissions?.bio;
          }
          setEditing(copy);
        }}>Edit permissions</button>
      </div>))}</div>

    {editing && (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', zIndex: 150, display: 'grid', placeItems: 'center', padding: 16 }}
      onClick={() => setEditing(null)}>
    <div className="card modal-card" style={{ width: 'min(980px,100%)' }}
      onClick={(e) => e.stopPropagation()}>
      <div className="modal-scroll">
      <div className="spread"><h2 style={{ margin: 0 }}>Edit: {editing.email}</h2>
        <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setEditing(null)}>✕</button></div>
      <div style={{ margin: '14px 0' }}>
        <AvatarPicker name={editing.full_name || editing.email}
          value={editing.permissions?.avatar_url || ''} gender={editing.permissions?.gender || ''} onError={setError}
          onChange={(avatar_url) => setEditing({ ...editing, permissions: { ...editing.permissions, avatar_url } })} />
        <GenderPicker value={editing.permissions?.gender || ''}
          onChange={(gender) => setEditing({ ...editing, permissions: { ...editing.permissions, gender } })} />
      </div>
      <div className="form-grid">
        <div><label>Full name</label><input value={editing.full_name || ''} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} /></div>
        <div><label>Role</label><select value={editing.role || 'Designer'} onChange={(e) => {
          const role = e.target.value;
          const preset = ROLE_PRESETS[role] || editing.permissions;
          const keep = Object.fromEntries(Object.entries(editing.permissions || {})
            .filter(([k]) => k.startsWith('master_') || k.startsWith('procurement_') || k.startsWith('deleted_')));
          const isAdminRole = role === 'Admin';
          setEditing({ ...editing, role, is_admin: isAdminRole, permissions: { ...JSON.parse(JSON.stringify(preset)), ...keep,
            department: isAdminRole ? 'Admin' : (editing.permissions?.department === 'Admin' ? '' : editing.permissions?.department),
            departmentPosition: isAdminRole ? 'Department Head' : editing.permissions?.departmentPosition,
            phone: editing.permissions?.phone, bio: editing.permissions?.bio, avatar_url: editing.permissions?.avatar_url || '', gender: editing.permissions?.gender || '' } });
        }}>{Object.keys(ROLE_PRESETS).map((r) => <option key={r}>{r}</option>)}</select></div>
        <div><label>Department</label><select value={editing.permissions?.department || ''}
          onChange={(e) => {
            const dep = e.target.value;
            if (dep === 'Admin') {
              const keep = Object.fromEntries(Object.entries(editing.permissions || {})
                .filter(([k]) => k.startsWith('master_') || k.startsWith('procurement_') || k.startsWith('deleted_')));
              setEditing({ ...editing, role: 'Admin', is_admin: true,
                permissions: { ...JSON.parse(JSON.stringify(ROLE_PRESETS.Admin)), ...keep,
                  department: 'Admin', departmentPosition: 'Department Head',
                  phone: editing.permissions?.phone, bio: editing.permissions?.bio, avatar_url: editing.permissions?.avatar_url || '', gender: editing.permissions?.gender || '' } });
            } else {
              setEditing({ ...editing, permissions: { ...editing.permissions, department: dep } });
            }
          }}>
          <option value="">Select department</option>
          {DEPARTMENTS.map((dep) => <option key={dep}>{dep}</option>)}
        </select></div>
        <div><label>Department Head / Member</label>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            {['Department Head', 'Department Member'].map((pos) => (
              <button key={pos} type="button"
                className={'btn' + ((editing.permissions?.departmentPosition || 'Department Member') === pos ? ' primary' : '')}
                style={{ flex: 1, borderRadius: 12, padding: '13px 8px' }}
                onClick={() => setEditing({ ...editing, permissions: { ...editing.permissions, departmentPosition: pos } })}>
                {(editing.permissions?.departmentPosition || 'Department Member') === pos ? '● ' : '○ '}{pos}
              </button>))}
          </div>
        </div>
      </div>
      <h3>Tabs they can see</h3>
      <div className="checks">{Object.entries(TAB_LABELS).map(([k, label]) => (
        <label className="check" key={k}><input type="checkbox" checked={Boolean(editing.permissions?.tabs?.[k])}
          onChange={(e) => setEditing({ ...editing, permissions: { ...editing.permissions, tabs: { ...editing.permissions.tabs, [k]: e.target.checked } } })} />{label}</label>))}</div>
      <h3>Actions they can do</h3>
      <div className="checks">{Object.entries(ACTION_LABELS).map(([k, label]) => (
        <label className="check" key={k}><input type="checkbox" checked={Boolean(editing.permissions?.actions?.[k])}
          onChange={(e) => setEditing({ ...editing, permissions: { ...editing.permissions, actions: { ...editing.permissions.actions, [k]: e.target.checked } } })} />{label}</label>))}</div>
      <div className="checks" style={{ marginTop: 14 }}>
        <label className="check"><input type="checkbox" checked={Boolean(editing.is_admin)} onChange={(e) => {
          if (e.target.checked) {
            const keep = Object.fromEntries(Object.entries(editing.permissions || {})
              .filter(([k]) => k.startsWith('master_') || k.startsWith('procurement_') || k.startsWith('deleted_')));
            setEditing({ ...editing, role: 'Admin', is_admin: true,
              permissions: { ...JSON.parse(JSON.stringify(ROLE_PRESETS.Admin)), ...keep,
                department: 'Admin', departmentPosition: 'Department Head',
                phone: editing.permissions?.phone, bio: editing.permissions?.bio, avatar_url: editing.permissions?.avatar_url || '', gender: editing.permissions?.gender || '' } });
          } else setEditing({ ...editing, is_admin: false, role: editing.role === 'Admin' ? 'Designer' : editing.role });
        }} />Admin (full access — all tabs & actions)</label>
        <label className="check"><input type="checkbox" checked={editing.is_active !== false} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })} />Active (can login)</label>
      </div>
      </div>
      <div className="modal-footer" style={{ justifyContent: 'flex-start' }}>
        <button className="btn primary" onClick={() => saveProfile(editing)}>Save User</button>
        <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
      </div>
    </div>
    </div>)}
  </>);
}
