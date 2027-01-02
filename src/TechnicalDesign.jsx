import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { supabase } from './lib/supabaseClient';
import { uid, fmtDate } from './lib/utils';
import { askDelete } from './lib/deleteConfirm';
import { moveToDeleted } from './lib/trash';
import { PersonName } from './lib/avatar';

const isArchived = (proj) => Boolean(proj?.data?.archived);
const TYPES = [
  ['Modular', 'Factory manufacturing → Production'],
  ['Non-Modular', 'Site installation → Execution'],
  ['Hardware', 'Fit-out hardware → Execution'],
];
const DEFAULT_CATEGORIES = [
  ['AC','Accessories',''],['ACT','Acoustic Panel',''],['AP','Appliances',''],['CT','Countertop & Stone',''],
  ['E&L','Electricals & Lights',''],['EB','Edgeband',''],['FN','Fasteners',''],['GL','Glass & Mirror',''],
  ['HD','Handles',''],['HW','Hardware',''],['MT','Maintenance','Maintenance'],['OC','Office Consumables','Consumable'],
  ['OT','Others',''],['PL','Plumbing',''],['SC','Shop Consumables','Consumable'],['SDF','Solid Surface',''],
  ['SF','Surface Finishes',''],['SFc','Shop Floor','Shop Floor'],['SS','Sliding Shutters',''],
  ['SSM','Tubes, Pipes & Sheets',''],['STN','Stationery','Consumable'],['WD','Wood & Boards',''],
].map(([code, name, scope]) => ({ code, name, description: '', scope, status: 'Active' }));
const DEFAULT_MATERIAL_TYPES = [
  ['AB','Anchor Bolt','Fasteners'],
  ['AEB','Acrylic Edge Banding','Edgeband'],
  ['ANB','Angle Brackets','Fasteners'],
  ['APB','Acrylic Prelam Board','Wood & Boards'],
  ['ARS','Aristo','Sliding Shutters'],
  ['ASH','Acrylic Sheet','Surface Finishes'],
  ['BB','Block Board','Wood & Boards'],
  ['BED','Bed Fittings','Accessories'],
  ['BP','Barcode Printer','Shop Floor'],
  ['BRK','Brackets','Hardware'],
  ['BTS','Bits & Blades','Shop Floor'],
  ['BWP','BWP Plywood','Wood & Boards'],
  ['CAH','C Arc Handel','Handles'],
  ['CANE','Cane','Surface Finishes'],
  ['CC','Cabinet Connectors','Fasteners'],
  ['CEB','Colour Edge Banding','Edgeband'],
  ['CH','Concealed Handles','Handles'],
  ['CHM','Chimney','Appliances'],
  ['CL','Clamps','Plumbing'],
  ['Cn','Corian','Solid Surface'],
  ['COB','COB Lights','Electricals & Lights'],
  ['CON','Consumables','Others'],
  ['CRT','Curtain','Others'],
  ['CS','PVC Casing','Electricals & Lights'],
  ['DH','D Handles','Handles'],
  ['DL','Decorative Louver','Surface Finishes'],
  ['DLP','Decorative Lamps','Electricals & Lights'],
  ['DP','Decorative Panels','Surface Finishes'],
  ['DPS','Decorative Profiles & Strips','Surface Finishes'],
  ['DR','Driver','Electricals & Lights'],
  ['DSH','Designer Handles','Handles'],
  ['EL','Electrical','Maintenance'],
  ['FDM','Folding Door Mechanism','Hardware'],
  ['FEB','Fabric Edge Banding','Edgeband'],
  ['FH','FOLDING HANDLE','Handles'],
  ['FLP','Flexi Ply','Wood & Boards'],
  ['GL','Glue','Shop Floor'],
  ['GP','Gola Profile','Handles'],
  ['Gr','Grid Disk','Shop Consumables'],
  ['GT','Grit Paper','Shop Floor'],
  ['HA','Handles','Handles'],
  ['HDH','HDHMR','Wood & Boards'],
  ['HGB','Hanger and Brackets','Hardware'],
  ['HI','Hinges','Hardware'],
  ['HOB','Hob','Appliances'],
  ['HOT','Others','Hardware'],
  ['HW','Handel washer','Handles'],
  ['JN','PVC Junction Box','Electricals & Lights'],
  ['KA','Kitchen Accessories','Accessories'],
  ['KNB','Knobs','Handles'],
  ['LAM','Laminates','Surface Finishes'],
  ['Lan','Lan Wire','Shop Consumables'],
  ['LI','Lights','Electricals & Lights'],
  ['LO','Locks','Hardware'],
  ['LP','Light Profiles','Electricals & Lights'],
  ['LU','Lubricants','Shop Consumables'],
  ['LV','Levelers and Bushes','Hardware'],
  ['MB','Marine Board','Wood & Boards'],
  ['MCB','MCB & Switchgear','Electricals & Lights'],
  ['MDF','Interior Grade MDF','Wood & Boards'],
  ['MFC','Caps','Fasteners'],
  ['MIN','Mini Fix','Fasteners'],
  ['MRP','MR Plywood','Wood & Boards'],
  ['MST','MS Tubes & Pipes','Tubes, Pipes & Sheets'],
  ['NB','Nuts and Bolts','Fasteners'],
  ['NH','Nylon Hamer','Hardware'],
  ['NL','Nails','Fasteners'],
  ['PA','Puja Accessories','Accessories'],
  ['PH','Profile Handles','Handles'],
  ['PI','PVC Connectors','Electricals & Lights'],
  ['PM','Packing Materials','Shop Consumables'],
  ['PMB','Prelam Marine Board','Wood & Boards'],
  ['PMD','Prelam MDF Board','Wood & Boards'],
  ['PPB','Prelam PB','Wood & Boards'],
  ['PSL','Premium Sofa Legs','Hardware'],
  ['PTO','Push-To Open Mechanism','Hardware'],
  ['PVP','PVC Pipes','Electricals & Lights'],
  ['QC','Quadro Channels','Hardware'],
  ['RL','Rope Light','Electricals & Lights'],
  ['RM','Rubberwood','Wood & Boards'],
  ['SA','Shelf Accessories','Others'],
  ['SC','Screws','Fasteners'],
  ['SD','Shade Net','Shop Consumables'],
  ['SEN','Sensor','Electricals & Lights'],
  ['SFL','Surface Lights','Electricals & Lights'],
  ['SKC','Skirting and Connectors','Hardware'],
  ['SL','LED Strip Lights','Electricals & Lights'],
  ['SP','Switch Plates','Electricals & Lights'],
  ['SPH','Shelf Pins/Holders','Hardware'],
  ['SST','SS Tube','Tubes, Pipes & Sheets'],
  ['SW','Switches','Electricals & Lights'],
  ['TC','Telescopic Channels','Hardware'],
  ['TV','TV-Unit','Others'],
  ['VEN','Veneer','Surface Finishes'],
  ['VG','Ventilation Grills','Hardware'],
  ['WA','Wardrobe Accessories','Accessories'],
  ['WDH','Wooden Handel','Handles'],
  ['WDL','Wooden Legs','Others'],
  ['WH','Wardrobe Handles','Handles'],
  ['WP','Wall Plugs','Fasteners'],
  ['WPR','Wallpaper','Surface Finishes'],
  ['WR','Wires','Electricals & Lights'],
  ['WS','Door Sensor','Electricals & Lights'],
  ['WT','Wall Trim','Surface Finishes'],
].map(([code, name, category]) => ({ code, name, description: '', category, status: 'Active' }));
const DEFAULT_MANUFACTURERS = [
  ['3M','3M',[]],
  ['ATE','Action TESA',['Action TESA']],
  ['ADL','ADAVANCE FLUTES',['ADV FLUTES']],
  ['ADV','Advance Laminates',['Advance']],
  ['AIR','Airolam Laminates',['Airolam']],
  ['ARC','Archidply',['Archidply']],
  ['ARI','Aristo India',['Aristo']],
  ['Artis','Artis',['Artis']],
  ['AXM','Aximica Laminate',['Aximica']],
  ['BM','Blum',['Blum']],
  ['BSH','Bosch',[]],
  ['CEN','Century',['Century','Century Club Prime','Century Sainik / Maxima']],
  ['CRB','Cross Bond',['Cross Bond']],
  ['Dorby','Dorby',['Dorby']],
  ['E3','E3',['E3']],
  ['EB','Ebco',['Ebco','Livsmart','Zipco']],
  ['EUR','Europa',['Europa']],
  ['EXZ','Excluzio',['Excluzio']],
  ['FET','Feather Laminates',['Feather']],
  ['Galaxy','Galaxy Laminate',['Galaxy']],
  ['GI','Ganesh Impex',['Ganesh Impex']],
  ['GRN','Greenlam Laminates',['Greenlam']],
  ['GREEN','Greenpanel',['Greenpanel']],
  ['GRE','Greenply',['Greenply']],
  ['HAF','Hafele',['Hafele']],
  ['HRM','Harmonus',['Harmonus']],
  ['HE','Hettich',["Blaupunkt's",'Hettich']],
  ['Hi','Hikoki',[]],
  ['ILA','ILAM Laminates',['ILAM']],
  ['KAN','Kanachur',['Kanachur']],
  ['LG','Legrand',['Legrand']],
  ['MER','Merino',['Merino']],
  ['MRE','Merino Laminates',['Merino Lam']],
  ['NH','Nandini',['Nandini Hardware Fittings']],
  ['NST','New Star',['New Star']],
  ['NAHP','Nimmi',['Apace Exclusive Handles','Nimmi']],
  ['Oliviya','Oliviya',['Oliviya']],
  ['OSF','Omex Solid Surface',['Omex']],
  ['OZ','Ozone',['Ozone']],
  ['PH','Philips',['Philips']],
  ['PI','Pidilite',['Fevicol','Feviseal']],
  ['PN','Plyneer',['Plyneer']],
  ['PMPL','PM Plus',['PM Plus']],
  ['PS','Poins',['Poins An exclusive furniture fittings']],
  ['RANG','Rang',[]],
  ['RST','Red Star',['Red Star']],
  ['RE','Rehau',['Easy Line','REHAU']],
  ['RT','Royal Touch',['Royal Touch']],
  ['SGB','Saint Gobain',['Saint Gobain']],
  ['Stylam','Stylam Laminate',['Stylam']],
  ['COR','Surfaces',[]],
  ['TERRA','Terra',['Terra']],
  ['TRO','Trojan',['Trojan']],
  ['Virat Link','Virat Link',['Virat Link']],
  ['VIR','Virgo Laminates',['Virgo']],
  ['WI','Wipro',[]],
  ['WSQ','Wood Square',['Wood Square']],
].map(([code, name, brands]) => ({ code, name, description: '', country: 'India', website: '', status: 'Active',
  brands: brands.map((b) => ({ code: b, name: b, description: '' })) }));
const DEFAULT_UOMS = [
  ['Amp','Ampere',''],['Box','Boxes',''],['Ft','Foot',''],['Gm','Grams',''],['Kg','Kilograms',''],
  ['Length','Length','One full standard length of a profile (e.g. 3 m skirting)'],['M','Meter',''],
  ['Mm','Millimeter',''],['Nos','Numbers',''],['Pkts','Packets',''],['Rolls','Rolls',''],
  ['Sets','Sets',''],['Sheets','Sheets',''],['sqft','Square Feet',''],
].map(([code, name, description]) => ({ code, name, description, status: 'Active' }));
function parseDimension(name) {
  const parts = name.split(' x ');
  return { name, length: parts[0] || '', width: parts[1] || '', thickness: parts[2] || '', description: '', status: 'Active' };
}
const DEFAULT_DIMENSIONS = [
  '1.5 M x 50 M',
  '100 Kg',
  '100 Mm',
  '100 Mm x 75 Mm',
  '10 Amp',
  '10 Ft x 4 Ft x 25 Mm',
  '10 Mm',
  '110 Mm',
  '110 Mm x 300 Mm',
  '120 Kg',
  '120 Mm',
  '125 Mm',
  '12 Mm',
  '1350 Mm x 450 Mm',
  '1350 Mm x 600 Mm',
  '1350 Mm x 900 Mm',
  '13 Ft x 3 Ft',
  '150 Kg',
  '150 Mm',
  '175 Kg',
  '180 Gm',
  '200 Kg',
  '200 Mm',
  '2440 Mm x 1220 Mm',
  '20 Gm',
  '250 Mm',
  '20 Mm',
  '25 Mm',
  '225 Mm',
  '22 Mm',
  '25 Mm x 25 Mm',
  '25 Mm x 6 Mm',
  '2900 Mm x 120 Mm x 12 Mm',
  '25 Mm x 8 Mm',
  '300 Mm',
  '270 Gm',
  '30 Mm',
  '350 Mm',
  '400 Gm',
  '40 Kg',
  '400 Mm',
  '40 Mm',
  '450 Mm',
  '470 Mm',
  '500 Mm',
  '50 Kg',
  '50 Mm',
  '50 Mm x 50 Mm',
  '50 Mm x 8 Mm',
  '550 Mm',
  '5 Amp',
  '600 Mm',
  '603 Mm x 461 Mm',
  '60 Mm',
  '5 M',
  '60 N',
  '650 Mm',
  '6 Mm',
  '800 Mm',
  '8 Ft x 2.5 Ft x 6 Mm',
  '8 Ft x 4 Ft',
  '8 Ft x 4 Ft x 1.90 Mm',
  '8 Ft x 4 Ft x 12 Mm',
  '8 Ft x 4 Ft x 16 Mm',
  '8 Ft x 4 Ft x 1 Mm',
  '8 Ft x 4 Ft x 5.4 Mm',
  '8 Ft x 6 Ft',
  '900 Mm',
  '90 Mm',
].map(parseDimension);
const blankRow = () => ({ id: uid(), material: '', specification: '', size: '', unit: 'Nos', qty: 1, rate: 0 });
const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const statusOf = (rec) => rec.approval?.status || 'draft';
const workflowOf = (rec) => {
  const st = statusOf(rec);
  if (st === 'approved') return rec.workflow === 'in_procurement' ? 'In procurement' : 'Ready for procurement';
  if (st === 'pending') return 'Awaiting review';
  if (st === 'rejected') return 'Rejected';
  return 'Draft';
};
function daysLate(dateStr) {
  if (!dateStr) return 0;
  const d = new Date(dateStr + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((today - d) / 864e5);
}

export function TechnicalDesign({ data, setData, loadData, setTab, setNotice, setError, isAdmin, profile }) {
  const actor = profile?.full_name || window.__actor || profile?.email || 'Team member';
  const canApprove = isAdmin || Boolean(profile?.permissions?.actions?.approveBom)
    || /technical.*head|department head/i.test(profile?.role || '')
    || (profile?.permissions?.departmentPosition === 'Department Head'
      && /technical/i.test(profile?.permissions?.department || ''));
  const projects = data.projects.filter((x) => !isArchived(x));
  const folderOf = (proj) => data.folders.find((f) => f.project_id === proj.id);

  // BOM records: new model is projects.data.bom_list (many BOMs per project).
  // Older single BOMs (boms table + bom_approval) are shown as one record.
  const recordsFor = (proj) => {
    const list = proj.data?.bom_list;
    if (Array.isArray(list)) return list.map((r) => ({ ...r, proj }));
    const f = folderOf(proj);
    const b = f && data.boms.find((x) => x.folder_id === f.id);
    const meta = proj.data?.bom_meta || {};
    if (!b && !proj.data?.bom_approval && !meta.type) return [];
    return [{
      id: 'legacy-' + proj.id, code: 'BOM-' + (proj.quotation_no || proj.id.slice(0, 6)),
      type: meta.type || 'Modular', kind: meta.kind || 'Main',
      required_date: meta.required_date || proj.data?.end_date || '',
      assignee: meta.assignee || proj.data?.owner || '', created_by: meta.created_by || proj.data?.bom_approval?.by || proj.data?.owner || '',
      created_at: b?.created_at || proj.created_at, updated_at: b?.updated_at || proj.updated_at,
      version: meta.version || '1.0', rows: b?.rows || [], approval: proj.data?.bom_approval || null,
      workflow: proj.data?.bom_approval?.status === 'approved' ? 'in_procurement' : '', proj, legacy: true,
    }];
  };
  const allRecords = useMemo(() => data.projects.flatMap(recordsFor), [data.projects, data.boms, data.folders]);
  const records = allRecords.filter((r) => !isArchived(r.proj));
  const archivedRecords = allRecords.filter((r) => isArchived(r.proj));
  const pending = records.filter((r) => statusOf(r) === 'pending');
  const approved = records.filter((r) => statusOf(r) === 'approved');
  const rejected = records.filter((r) => statusOf(r) === 'rejected');
  const draftRecs = records.filter((r) => ['draft'].includes(statusOf(r)));
  const readyRecs = approved.filter((r) => r.workflow !== 'in_procurement');
  const inProcRecs = approved.filter((r) => r.workflow === 'in_procurement');
  const totalItems = records.reduce((s, r) => s + (r.rows?.length || 0), 0);
  const decided = approved.length + rejected.length;
  const rate = decided ? Math.round((approved.length / decided) * 100) : 0;
  const isMine = (r) => [r.assignee, r.created_by, r.proj.data?.owner].some((x) => x && (x === actor || x === profile?.email));

  const [sub, setSubState] = useState(() => { try { return sessionStorage.getItem('ji-technical-sub') || 'dashboard'; } catch { return 'dashboard'; } });
  const setSub = (v) => { setSubState(v); try { sessionStorage.setItem('ji-technical-sub', v); } catch { /* ignore */ } };
  const [masterSub, setMasterSub] = useState('Categories');
  const [catOverride, setCatOverride] = useState(null);
  const [catModal, setCatModal] = useState(null); // {mode:'add'|'edit', originalCode}
  const [catForm, setCatForm] = useState({ code: '', name: '', description: '', scope: '' });
  const adminProfile = [...(data.profiles || [])].filter((x) => x.is_admin).sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))[0];
  const categories = catOverride || adminProfile?.permissions?.master_categories || DEFAULT_CATEGORIES;
  async function saveMaster(key, next, message, setOverride) {
    if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return false; }
    if (!adminProfile) { setError('Admin profile not found. Refresh and try again.'); return false; }
    const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', adminProfile.id).single();
    const { error } = await supabase.from('profiles')
      .update({ permissions: { ...(latest?.permissions || adminProfile.permissions || {}), [key]: next } })
      .eq('id', adminProfile.id);
    if (error) { setError(error.message); return false; }
    setOverride(next); setNotice(message); loadData(); return true;
  }
  const saveCategories = (next, message) => saveMaster('master_categories', next, message, setCatOverride);
  const [matOverride, setMatOverride] = useState(null);
  const [matModal, setMatModal] = useState(null);
  const [matForm, setMatForm] = useState({ code: '', name: '', description: '', category: '' });
  const materialTypes = matOverride || adminProfile?.permissions?.master_material_types || DEFAULT_MATERIAL_TYPES;
  async function submitMaterialType() {
    const code = matForm.code.trim(); const name = matForm.name.trim();
    if (!code || !name) { setError('Code and Name are required.'); return; }
    if (!matForm.category) { setError('Please select a Category.'); return; }
    const duplicate = materialTypes.some((m) => m.code.toLowerCase() === code.toLowerCase() && m.code !== matModal.originalCode);
    if (duplicate) { setError(`Material type code ${code} already exists.`); return; }
    const entry = { code, name, description: matForm.description.trim(), category: matForm.category, status: 'Active' };
    const next = matModal.mode === 'add' ? [...materialTypes, entry]
      : materialTypes.map((m) => m.code === matModal.originalCode ? entry : m);
    if (await saveMaster('master_material_types', next,
      matModal.mode === 'add' ? `Material type ${name} added ✅` : `Material type ${name} updated ✅`, setMatOverride)) setMatModal(null);
  }
  async function deleteMaterialType(mat) {
    if (!(await askDelete({ title: 'Delete Material Type', message: `Delete material type ${mat.code} — ${mat.name}?` + ' This cannot be undone.', confirmLabel: 'Delete' }))) return;
    await saveMaster('master_material_types', materialTypes.filter((m) => m.code !== mat.code),
      `Material type ${mat.name} deleted.`, setMatOverride);
  }
  const [mfrOverride, setMfrOverride] = useState(null);
  const [mfrModal, setMfrModal] = useState(null);
  const [mfrForm, setMfrForm] = useState({ code: '', name: '', description: '', country: '', website: '' });
  const [brandModal, setBrandModal] = useState(null); // {mode, fromCode, originalName}
  const [brandForm, setBrandForm] = useState({ code: '', name: '', description: '', manufacturer: '' });
  const manufacturers = mfrOverride || adminProfile?.permissions?.master_manufacturers || DEFAULT_MANUFACTURERS;
  const saveManufacturers = (next, message) => saveMaster('master_manufacturers', next, message, setMfrOverride);
  async function submitManufacturer() {
    const code = mfrForm.code.trim(); const name = mfrForm.name.trim();
    if (!code || !name) { setError('Code and Name are required.'); return; }
    const duplicate = manufacturers.some((m) => m.code.toLowerCase() === code.toLowerCase() && m.code !== mfrModal.originalCode);
    if (duplicate) { setError(`Manufacturer code ${code} already exists.`); return; }
    const entry = { code, name, description: mfrForm.description.trim(), country: mfrForm.country.trim() || 'India',
      website: mfrForm.website.trim(), status: 'Active' };
    const next = mfrModal.mode === 'add' ? [...manufacturers, { ...entry, brands: [] }]
      : manufacturers.map((m) => m.code === mfrModal.originalCode ? { ...m, ...entry } : m);
    if (await saveManufacturers(next, mfrModal.mode === 'add' ? `Manufacturer ${name} added ✅` : `Manufacturer ${name} updated ✅`)) setMfrModal(null);
  }
  async function deleteManufacturer(mfr) {
    if (!(await askDelete({ title: 'Delete Manufacturer', message: `Delete manufacturer ${mfr.code} — ${mfr.name}? Its brands will also be removed.` + ' This cannot be undone.', confirmLabel: 'Delete' }))) return;
    await saveManufacturers(manufacturers.filter((m) => m.code !== mfr.code), `Manufacturer ${mfr.name} deleted.`);
  }
  async function submitBrand() {
    const code = brandForm.code.trim(); const name = brandForm.name.trim();
    if (!code || !name) { setError('Code and Name are required.'); return; }
    if (!brandForm.manufacturer) { setError('Please select a Manufacturer.'); return; }
    const entry = { code, name, description: brandForm.description.trim() };
    let next = manufacturers.map((m) => ({ ...m, brands: [...(m.brands || [])] }));
    if (brandModal.mode === 'edit') {
      const from = next.find((m) => m.code === brandModal.fromCode);
      if (from) from.brands = from.brands.filter((b) => b.name !== brandModal.originalName);
    }
    const target = next.find((m) => m.code === brandForm.manufacturer);
    if (!target) { setError('Manufacturer not found.'); return; }
    if (target.brands.some((b) => b.name.toLowerCase() === name.toLowerCase())) { setError(`Brand ${name} already exists for this manufacturer.`); return; }
    target.brands.push(entry);
    if (await saveManufacturers(next, brandModal.mode === 'add' ? `Brand ${name} added ✅` : `Brand ${name} updated ✅`)) setBrandModal(null);
  }
  async function deleteBrand(mfr, brand) {
    if (!(await askDelete({ title: 'Delete Brand', message: `Delete brand ${brand.name} from ${mfr.name}?` + ' This cannot be undone.', confirmLabel: 'Delete Brand' }))) return;
    const next = manufacturers.map((m) => m.code === mfr.code
      ? { ...m, brands: (m.brands || []).filter((b) => b.name !== brand.name) } : m);
    await saveManufacturers(next, `Brand ${brand.name} deleted.`);
  }
  const VENDOR_COLUMNS = [
    ['code', 'Code'], ['name', 'Name'], ['gst', 'GST Number'], ['pan', 'PAN Number'],
    ['contact', 'Contact Person'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Address'],
    ['city', 'City'], ['state', 'State'], ['paymentTerms', 'Payment Terms'],
  ];
  const [venOverride, setVenOverride] = useState(null);
  const [venModal, setVenModal] = useState(null);
  const [venDetail, setVenDetail] = useState(null);
  const [venForm, setVenForm] = useState({ code: '', name: '', gst: '', pan: '', contact: '', email: '', phone: '', address: '', city: '', state: '', paymentTerms: 'Due on Receipt' });
  const [venCols, setVenCols] = useState(['code', 'name', 'gst', 'contact', 'phone', 'city', 'paymentTerms']);
  const [venColsOpen, setVenColsOpen] = useState(false);
  const vendors = venOverride || adminProfile?.permissions?.master_vendors || [];
  const saveVendors = (next, message) => saveMaster('master_vendors', next, message, setVenOverride);
  async function submitVendor() {
    const name = venForm.name.trim();
    if (!name) { setError('Vendor Name is required.'); return; }
    let code = venForm.code.trim();
    if (!code) {
      const nums = vendors.map((v) => parseInt(String(v.code).replace(/\D/g, ''), 10)).filter((n) => !Number.isNaN(n));
      code = `VEN-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0')}`;
    }
    const duplicate = vendors.some((v) => v.code.toLowerCase() === code.toLowerCase() && v.code !== venModal.originalCode);
    if (duplicate) { setError(`Vendor code ${code} already exists.`); return; }
    const entry = { ...venForm, code, name, status: 'Active' };
    const next = venModal.mode === 'add' ? [...vendors, entry]
      : vendors.map((v) => v.code === venModal.originalCode ? entry : v);
    if (await saveVendors(next, venModal.mode === 'add' ? `Vendor ${name} added ✅` : `Vendor ${name} updated ✅`)) {
      setVenModal(null); setVenDetail(null);
    }
  }
  async function deleteVendor(ven) {
    if (!(await askDelete({ title: 'Delete Vendor', message: `Delete vendor ${ven.code} — ${ven.name}?` + ' This cannot be undone.', confirmLabel: 'Delete Vendor' }))) return;
    if (await saveVendors(vendors.filter((v) => v.code !== ven.code), `Vendor ${ven.name} deleted.`)) setVenDetail(null);
  }
  function openVendorModal(mode, ven) {
    if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
    setVenForm(ven ? { code: ven.code, name: ven.name, gst: ven.gst || '', pan: ven.pan || '', contact: ven.contact || '',
      email: ven.email || '', phone: ven.phone || '', address: ven.address || '', city: ven.city || '',
      state: ven.state || '', paymentTerms: ven.paymentTerms || 'Due on Receipt' }
      : { code: '', name: '', gst: '', pan: '', contact: '', email: '', phone: '', address: '', city: '', state: '', paymentTerms: 'Due on Receipt' });
    setVenModal({ mode, originalCode: ven?.code || null });
  }
  const [uomOverride, setUomOverride] = useState(null);
  const [uomModal, setUomModal] = useState(null);
  const [uomForm, setUomForm] = useState({ code: '', name: '', description: '' });
  const uoms = uomOverride || adminProfile?.permissions?.master_uoms || DEFAULT_UOMS;
  async function submitUom() {
    const code = uomForm.code.trim(); const name = uomForm.name.trim();
    if (!code || !name) { setError('Code and Name are required.'); return; }
    const duplicate = uoms.some((u) => u.code.toLowerCase() === code.toLowerCase() && u.code !== uomModal.originalCode);
    if (duplicate) { setError(`UOM code ${code} already exists.`); return; }
    const entry = { code, name, description: uomForm.description.trim(), status: 'Active' };
    const next = uomModal.mode === 'add' ? [...uoms, entry]
      : uoms.map((u) => u.code === uomModal.originalCode ? entry : u);
    if (await saveMaster('master_uoms', next, uomModal.mode === 'add' ? `UOM ${name} added ✅` : `UOM ${name} updated ✅`, setUomOverride)) setUomModal(null);
  }
  async function deleteUom(uom) {
    if (!(await askDelete({ title: 'Delete UOM', message: `Delete UOM ${uom.code} — ${uom.name}?` + ' This cannot be undone.', confirmLabel: 'Delete UOM' }))) return;
    await saveMaster('master_uoms', uoms.filter((u) => u.code !== uom.code), `UOM ${uom.name} deleted.`, setUomOverride);
  }
  function openUomModal(mode, uom) {
    if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
    setUomForm(uom ? { code: uom.code, name: uom.name, description: uom.description || '' }
      : { code: '', name: '', description: '' });
    setUomModal({ mode, originalCode: uom?.code || null });
  }
  const [dimOverride, setDimOverride] = useState(null);
  const [dimModal, setDimModal] = useState(null);
  const blankDim = { lengthValue: '', lengthUnit: '', widthValue: '', widthUnit: '', thicknessValue: '', thicknessUnit: '', description: '' };
  const [dimForm, setDimForm] = useState(blankDim);
  const dimensions = dimOverride || adminProfile?.permissions?.master_dimensions || DEFAULT_DIMENSIONS;
  function splitPart(part) {
    const m = String(part || '').match(/^([\d.]+)\s*(.*)$/);
    return m ? [m[1], m[2]] : ['', ''];
  }
  function openDimModal(mode, dim) {
    if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
    if (dim) {
      const [lv, lu] = splitPart(dim.length); const [wv, wu] = splitPart(dim.width); const [tv, tu] = splitPart(dim.thickness);
      setDimForm({ lengthValue: lv, lengthUnit: lu, widthValue: wv, widthUnit: wu, thicknessValue: tv, thicknessUnit: tu, description: dim.description || '' });
    } else setDimForm(blankDim);
    setDimModal({ mode, originalName: dim?.name || null });
  }
  async function submitDimension() {
    const part = (v, u) => (v.trim() ? `${v.trim()}${u ? ' ' + u : ''}` : '');
    const length = part(dimForm.lengthValue, dimForm.lengthUnit);
    const width = part(dimForm.widthValue, dimForm.widthUnit);
    const thickness = part(dimForm.thicknessValue, dimForm.thicknessUnit);
    if (!length) { setError('Length value is required.'); return; }
    const name = [length, width, thickness].filter(Boolean).join(' x ');
    const duplicate = dimensions.some((d) => d.name.toLowerCase() === name.toLowerCase() && d.name !== dimModal.originalName);
    if (duplicate) { setError(`Dimension ${name} already exists.`); return; }
    const entry = { name, length, width, thickness, description: dimForm.description.trim(), status: 'Active' };
    const next = dimModal.mode === 'add' ? [...dimensions, entry]
      : dimensions.map((d) => d.name === dimModal.originalName ? entry : d);
    if (await saveMaster('master_dimensions', next,
      dimModal.mode === 'add' ? `Dimension ${name} added ✅` : `Dimension ${name} updated ✅`, setDimOverride)) setDimModal(null);
  }
  async function deleteDimension(dim) {
    if (!(await askDelete({ title: 'Delete Dimension', message: `Delete dimension ${dim.name}?` + ' This cannot be undone.', confirmLabel: 'Delete' }))) return;
    await saveMaster('master_dimensions', dimensions.filter((d) => d.name !== dim.name),
      `Dimension ${dim.name} deleted.`, setDimOverride);
  }
  const CATALOG_COLUMNS = [
    ['image', 'Image'], ['sku', 'SKU'], ['name', 'Item Name'], ['article', 'Article No'],
    ['category', 'Category'], ['materialType', 'Material Type'], ['dimensions', 'Dimensions'],
    ['thickness', 'Thickness'], ['uom', 'UOM'], ['brand', 'Brand'], ['manufacturer', 'Manufacturer'],
    ['vendor', 'Vendor'], ['rate', 'Rate ₹'], ['hsn', 'HSN Code'], ['status', 'Status'],
  ];
  const blankItem = { name: '', sku: '', article: '', category: '', materialType: '', brand: '', manufacturer: '',
    vendor: '', dimensions: '', thickness: '', uom: '', rate: 0, standard: false, description: '', hsn: '', favourite: false,
    purchaseUom: '', unitsPerPack: '', minOrderQty: '', companions: [], preferredVendors: [], standardDescription: '', gstRate: '', image: '' };
  const [itemOverride, setItemOverride] = useState(null);
  const [itemModal, setItemModal] = useState(null);
  const [itemForm, setItemForm] = useState(blankItem);
  const [matTypeOpen, setMatTypeOpen] = useState(false);
  const [matTypeSearch, setMatTypeSearch] = useState('');
  const [skuCatOpen, setSkuCatOpen] = useState(false);
  const [skuCatSearch, setSkuCatSearch] = useState('');
  const [itemFieldOpen, setItemFieldOpen] = useState('');
  const [itemFieldSearch, setItemFieldSearch] = useState('');
  const [itemDraftRestored, setItemDraftRestored] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [catPage, setCatPage] = useState(1);
  const [bomCatSearch, setBomCatSearch] = useState('');
  const [bomSelected, setBomSelected] = useState({});
  const [bomAddCategory, setBomAddCategory] = useState('');
  const [bomAddMaterial, setBomAddMaterial] = useState('');
  const [bomAddBrand, setBomAddBrand] = useState('');
  const [bomAddStandard, setBomAddStandard] = useState('All items');
  const [detailLineSearch, setDetailLineSearch] = useState('');
  const [catSearchIn, setCatSearchIn] = useState('Everything');
  const [catMatch, setCatMatch] = useState('All words');
  const [catFilterCategory, setCatFilterCategory] = useState('');
  const [catFilterMaterial, setCatFilterMaterial] = useState('');
  const [catFilterBrand, setCatFilterBrand] = useState('');
  const [catStandard, setCatStandard] = useState('All items');
  const [catMoreOpen, setCatMoreOpen] = useState(false);
  const [catFilterManufacturer, setCatFilterManufacturer] = useState('');
  const [catFilterUom, setCatFilterUom] = useState('');
  const [catFilterVendor, setCatFilterVendor] = useState('');
  const [openFilter, setOpenFilter] = useState(null);
  const [filterSearch, setFilterSearch] = useState('');
  const [catFilterStatus, setCatFilterStatus] = useState('All items');
  const [catFilterDuplicates, setCatFilterDuplicates] = useState('All items');
  const [catFilterCompanions, setCatFilterCompanions] = useState('All items');
  const [catFilterMissing, setCatFilterMissing] = useState('All');
  const [dimFilters, setDimFilters] = useState({
    length: { match: 'Exactly', unit: 'mm', value: '' },
    width: { match: 'Exactly', unit: 'mm', value: '' },
    thickness: { match: 'Exactly', unit: 'mm', value: '' },
  });
  const [itemDetail, setItemDetail] = useState(null);
  const [catSort, setCatSort] = useState('Newest first (default)');
  const [catCols, setCatCols] = useState(['image', 'sku', 'name', 'article', 'materialType', 'thickness', 'uom', 'brand', 'vendor', 'status']);
  const [catColsOpen, setCatColsOpen] = useState(false);
  const [savedViews, setSavedViews] = useState(() => {
    try { return JSON.parse(localStorage.getItem('ji-catalog-views') || '[]'); } catch { return []; }
  });
  const [viewsOpen, setViewsOpen] = useState(false);
  const catalogItems = itemOverride || adminProfile?.permissions?.master_items || [];
  const allBrands = manufacturers.flatMap((m) => (m.brands || []).map((b) => b.name));
  function itemMatches(item, query, searchIn, match) {
    if (!query.trim()) return true;
    const fields = { Everything: [item.name, item.sku, item.article, item.brand, item.manufacturer, item.vendor,
        item.description, item.materialType, item.dimensions, item.hsn, item.category],
      'SKU / article number': [item.sku, item.article], 'Item name': [item.name], Brand: [item.brand],
      Manufacturer: [item.manufacturer], Vendor: [item.vendor], Description: [item.description],
      'Material type': [item.materialType], Dimensions: [item.dimensions], 'HSN code': [item.hsn] };
    const values = (fields[searchIn] || fields.Everything).filter(Boolean).map((v) => String(v).toLowerCase());
    const hay = values.join(' ');
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (match === 'Exact phrase') return hay.includes(query.toLowerCase().trim());
    if (match === 'Exact field value') return values.some((v) => v === query.toLowerCase().trim());
    if (match === 'Any words') return words.some((w) => hay.includes(w));
    return words.every((w) => hay.includes(w));
  }
  const visibleItems = catalogItems
    .filter((it) => itemMatches(it, catSearch, catSearchIn, catMatch))
    .filter((it) => !catFilterCategory || it.category === catFilterCategory)
    .filter((it) => !catFilterMaterial || it.materialType === catFilterMaterial)
    .filter((it) => !catFilterBrand || it.brand === catFilterBrand)
    .filter((it) => catStandard === 'All items' || (catStandard === 'Standard items' ? it.standard : !it.standard))
    .filter((it) => !catFilterManufacturer || it.manufacturer === catFilterManufacturer)
    .filter((it) => !catFilterUom || it.uom === catFilterUom)
    .filter((it) => !catFilterVendor || it.vendor === catFilterVendor)
    .filter((it) => catFilterStatus === 'All items' || (it.status || 'Active') === catFilterStatus)
    .filter((it) => {
      if (catFilterDuplicates === 'All items') return true;
      const key = (it.sku || it.name || '').toLowerCase();
      const count = catalogItems.filter((x) => (x.sku || x.name || '').toLowerCase() === key).length;
      return catFilterDuplicates === 'Duplicates only' ? count > 1 : count === 1;
    })
    .filter((it) => catFilterCompanions === 'All items'
      || catalogItems.filter((x) => x.materialType && x.materialType === it.materialType).length > 1)
    .filter((it) => {
      if (catFilterMissing === 'All') return true;
      const field = { 'Missing SKU': 'sku', 'Missing Brand': 'brand', 'Missing Vendor': 'vendor',
        'Missing Dimensions': 'dimensions', 'Missing Rate': 'rate', 'Missing HSN code': 'hsn' }[catFilterMissing];
      return field ? !it[field] : true;
    })
    .filter((it) => {
      const toMm = (part) => {
        const m = String(part || '').match(/([\d.]+)\s*(mm|ft|m)?/i);
        if (!m) return null;
        const v = parseFloat(m[1]); const u = (m[2] || 'mm').toLowerCase();
        return u === 'ft' ? v * 304.8 : u === 'm' ? v * 1000 : v;
      };
      const parts = String(it.dimensions || '').split(' x ');
      const itemDims = { length: parts[0], width: parts[1], thickness: it.thickness || parts[2] };
      return ['length', 'width', 'thickness'].every((key) => {
        const f = dimFilters[key];
        if (!f.value) return true;
        const target = toMm(`${f.value} ${f.unit}`); const actual = toMm(itemDims[key]);
        if (actual === null || target === null) return false;
        if (f.match === 'At least') return actual >= target - 0.01;
        if (f.match === 'At most') return actual <= target + 0.01;
        return Math.abs(actual - target) < 0.6;
      });
    })
    .sort((a, b) => {
      const effectiveSort = catSearch.trim() && catSort === 'Newest first (default)' ? 'Best match' : catSort;
      if (effectiveSort === 'Best match') {
        const score = (it) => catSearch.toLowerCase().split(/\s+/).filter(Boolean)
          .reduce((acc, w) => acc + ((it.name || '').toLowerCase().includes(w) ? 3 : 0)
            + ((it.sku || '').toLowerCase().includes(w) ? 2 : 0)
            + (JSON.stringify(it).toLowerCase().includes(w) ? 1 : 0), 0);
        return score(b) - score(a);
      }
      if (effectiveSort === 'Oldest first') return (a.created_at || '').localeCompare(b.created_at || '');
      if (effectiveSort === 'Name A–Z') return a.name.localeCompare(b.name);
      if (effectiveSort === 'Name Z–A') return b.name.localeCompare(a.name);
      if (effectiveSort === 'Rate: Low to High') return (a.rate || 0) - (b.rate || 0);
      if (effectiveSort === 'Rate: High to Low') return (b.rate || 0) - (a.rate || 0);
      return (b.created_at || '').localeCompare(a.created_at || '');
    });
  const CAT_PAGE_SIZE = 50;
  const catPageCount = Math.max(1, Math.ceil(visibleItems.length / CAT_PAGE_SIZE));
  const catPageSafe = Math.min(catPage, catPageCount);
  const pagedItems = visibleItems.slice((catPageSafe - 1) * CAT_PAGE_SIZE, catPageSafe * CAT_PAGE_SIZE);
  function openItemModal(mode, item) {
    if (!isAdmin) { setError('Only Admin can add, edit or delete catalog items.'); return; }
    if (mode === 'add') {
      try {
        const draft = JSON.parse(localStorage.getItem('ji-catalog-item-draft') || 'null');
        if (draft && (draft.name || draft.category || draft.materialType)) {
          setItemForm({ ...blankItem, ...draft }); setItemDraftRestored(true);
        } else { setItemForm(blankItem); setItemDraftRestored(false); }
      } catch { setItemForm(blankItem); setItemDraftRestored(false); }
    } else { setItemForm(item ? { ...blankItem, ...item } : blankItem); setItemDraftRestored(false); }
    setItemModal({ mode, originalId: item?.id || null });
  }
  useEffect(() => {
    if (itemModal?.mode === 'add') {
      try { localStorage.setItem('ji-catalog-item-draft', JSON.stringify(itemForm)); } catch { /* image may be large */ }
    }
  }, [itemForm, itemModal]);
  async function submitItem() {
    const name = itemForm.name.trim();
    if (!name) { setError('Item Name is required.'); return; }
    if (!itemForm.category) { setError('SKU Category is required.'); return; }
    const categoryMaterialTypes = materialTypes.filter((m) => m.category === itemForm.category);
    if (categoryMaterialTypes.length > 0 && !itemForm.materialType) {
      setError(`Select Material Type for ${itemForm.category} first, then create the item.`); return;
    }
    if (!itemForm.uom) { setError('UOM is required.'); return; }
    if (itemForm.gstRate === '' || itemForm.gstRate === undefined) { setError('Select GST Rate.'); return; }
    let sku = itemForm.sku.trim();
    if (!sku) {
      const catCode = categories.find((c) => c.name === itemForm.category)?.code || 'GEN';
      const matCode = materialTypes.find((m) => m.name === itemForm.materialType)?.code || 'GEN';
      const sizePart = (itemForm.dimensions || itemForm.thickness || '').replace(/[^a-z0-9.]+/gi, '').toUpperCase();
      const base = [catCode, matCode, sizePart].filter(Boolean).join('-');
      sku = base; let n = 2;
      while (catalogItems.some((it) => (it.sku || '').toLowerCase() === sku.toLowerCase() && it.id !== itemModal.originalId)) sku = `${base}-${n++}`;
    }
    const duplicate = sku && catalogItems.some((it) => (it.sku || '').toLowerCase() === sku.toLowerCase() && it.id !== itemModal.originalId);
    if (duplicate) { setError(`SKU ${sku} already exists in catalog.`); return; }
    const entry = { ...itemForm, name, sku, rate: Number(itemForm.rate) || 0, status: 'Active',
      id: itemModal.originalId || uid(), created_at: itemModal.mode === 'add' ? new Date().toISOString()
        : (catalogItems.find((it) => it.id === itemModal.originalId)?.created_at || new Date().toISOString()) };
    const next = itemModal.mode === 'add' ? [...catalogItems, entry]
      : catalogItems.map((it) => it.id === itemModal.originalId ? entry : it);
    if (await saveMaster('master_items', next, itemModal.mode === 'add' ? `Item ${name} added ✅` : `Item ${name} updated ✅`, setItemOverride)) {
      try { localStorage.removeItem('ji-catalog-item-draft'); } catch { /* ignore */ }
      setItemDraftRestored(false); setItemModal(null);
    }
  }
  async function deleteItem(item) {
    if (!(await askDelete({ title: 'Delete Item', message: `Delete item ${item.name} from catalog?`, confirmLabel: 'Delete Item' }))) return;
    await moveToDeleted(data.profiles, [{ type: 'master', tab: 'Technical Design · Item Catalog', name: item.name, payload: { key: 'master_items', item } }]);
    await saveMaster('master_items', catalogItems.filter((it) => it.id !== item.id), `Item ${item.name} deleted.`, setItemOverride);
  }
  async function deleteAllItems() {
    if (!isAdmin) { setError('Only Admin can delete catalog items.'); return; }
    if (!catalogItems.length) { setError('No items in catalog.'); return; }
    if (!(await askDelete({ title: 'Delete All Items',
      message: `Delete all ${catalogItems.length} items from Item Catalog?`,
      confirmLabel: 'Delete All Items' }))) return;
    await moveToDeleted(data.profiles, catalogItems.map((item) => ({ type: 'master', tab: 'Technical Design · Item Catalog', name: item.name, payload: { key: 'master_items', item } })));
    await saveMaster('master_items', [], `All ${catalogItems.length} catalog items deleted.`, setItemOverride);
    setCatPage(1);
  }
  async function toggleItemField(item, field, value, message) {
    if (!isAdmin) { setError('Only Admin can change catalog items.'); return; }
    const next = catalogItems.map((it) => it.id === item.id ? { ...it, [field]: value } : it);
    await saveMaster('master_items', next, message, setItemOverride);
  }
  async function importCatalogItems(file) {
    if (!isAdmin) { setError('Only Admin can import catalog items.'); return; }
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const pick = (row, names) => {
        const key = Object.keys(row).find((k) => names.includes(k.trim().toLowerCase()));
        return key ? String(row[key]).trim() : '';
      };
      const existing = new Set(catalogItems.map((it) => (it.sku || it.name).toLowerCase()));
      const added = [];
      json.forEach((row) => {
        const name = pick(row, ['name', 'item name', 'item', 'material']);
        if (!name) return;
        const sku = pick(row, ['sku']);
        if (existing.has((sku || name).toLowerCase())) return;
        existing.add((sku || name).toLowerCase());
        added.push({ ...blankItem, id: uid(), created_at: new Date().toISOString(), name, sku,
          article: pick(row, ['article no', 'article number', 'article']),
          category: pick(row, ['category']), materialType: pick(row, ['material type', 'materialtype']),
          brand: pick(row, ['brand']), manufacturer: pick(row, ['manufacturer']), vendor: pick(row, ['vendor']),
          dimensions: pick(row, ['dimensions', 'dimension', 'size']), thickness: pick(row, ['thickness']),
          uom: pick(row, ['uom', 'unit']) || 'Nos', rate: Number(pick(row, ['rate', 'price', 'rate ₹'])) || 0,
          description: pick(row, ['description', 'specification']), hsn: pick(row, ['hsn code', 'hsn']), status: 'Active' });
      });
      if (!added.length) { setError('No new items found in that file. Check the column names.'); return; }
      await saveMaster('master_items', [...catalogItems, ...added], `${added.length} items imported to catalog ✅`, setItemOverride);
    } catch (e) { setError(e.message || 'Could not import that file.'); }
  }
  function saveCatalogView() {
    const name = window.prompt('Name this view');
    if (!name?.trim()) return;
    const view = { name: name.trim(), search: catSearch, searchIn: catSearchIn, match: catMatch,
      category: catFilterCategory, materialType: catFilterMaterial, brand: catFilterBrand, standard: catStandard,
      manufacturer: catFilterManufacturer, uom: catFilterUom, vendor: catFilterVendor, sort: catSort, cols: catCols };
    const next = [...savedViews.filter((v) => v.name !== view.name), view];
    setSavedViews(next); localStorage.setItem('ji-catalog-views', JSON.stringify(next));
    setNotice(`View "${view.name}" saved ✅`);
  }
  function applyCatalogView(view) {
    setCatSearch(view.search || ''); setCatSearchIn(view.searchIn || 'Everything'); setCatMatch(view.match || 'All words');
    setCatFilterCategory(view.category || ''); setCatFilterMaterial(view.materialType || ''); setCatFilterBrand(view.brand || '');
    setCatStandard(view.standard || 'All items'); setCatFilterManufacturer(view.manufacturer || '');
    setCatFilterUom(view.uom || ''); setCatFilterVendor(view.vendor || ''); setCatSort(view.sort || 'Newest first (default)');
    if (view.cols?.length) setCatCols(view.cols);
    setViewsOpen(false);
  }
  async function submitCategory() {
    const code = catForm.code.trim(); const name = catForm.name.trim();
    if (!code || !name) { setError('Code and Name are required.'); return; }
    const duplicate = categories.some((c) => c.code.toLowerCase() === code.toLowerCase() && c.code !== catModal.originalCode);
    if (duplicate) { setError(`Category code ${code} already exists.`); return; }
    const entry = { code, name, description: catForm.description.trim(), scope: catForm.scope, status: 'Active' };
    const next = catModal.mode === 'add' ? [...categories, entry]
      : categories.map((c) => c.code === catModal.originalCode ? entry : c);
    if (await saveCategories(next, catModal.mode === 'add' ? `Category ${name} added ✅` : `Category ${name} updated ✅`)) setCatModal(null);
  }
  async function deleteCategory(cat) {
    if (!(await askDelete({ title: 'Delete Category', message: `Delete category ${cat.code} — ${cat.name}?` + ' This cannot be undone.', confirmLabel: 'Delete' }))) return;
    await saveCategories(categories.filter((c) => c.code !== cat.code), `Category ${cat.name} deleted.`);
  }
  // BOM list filters
  const [chip, setChip] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [fProject, setFProject] = useState('');
  const [fType, setFType] = useState('');
  const [fKind, setFKind] = useState('');
  const [fAssignee, setFAssignee] = useState('');
  const [fCreated, setFCreated] = useState('');
  const [assignedMe, setAssignedMe] = useState(false);
  const [perPage, setPerPage] = useState(25);
  // Editor
  const [editor, setEditor] = useState(null); // {id|null, projectId, isNew, original}
  const [rows, setRows] = useState([]);
  const [bomType, setBomType] = useState('');
  const [requiredDate, setRequiredDate] = useState('');
  const [assignee, setAssignee] = useState(actor);
  const [projSearch, setProjSearch] = useState('');
  const [projOpen, setProjOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  // Clicking anywhere outside an open dropdown/menu closes it automatically.
  useEffect(() => {
    const closeAll = (e) => {
      if (e.target.closest && e.target.closest('[data-popup]')) return;
      setOpenFilter(null); setCatColsOpen(false); setViewsOpen(false);
      setVenColsOpen(false); setRowMenu(null); setActionsOpen(false); setProjOpen(false); setMatTypeOpen(false); setSkuCatOpen(false); setItemFieldOpen('');
    };
    document.addEventListener('mousedown', closeAll);
    document.addEventListener('touchstart', closeAll);
    return () => { document.removeEventListener('mousedown', closeAll); document.removeEventListener('touchstart', closeAll); };
  }, []);
  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [manual, setManual] = useState({ material: '', specification: '', size: '', unit: 'Nos', qty: 1, rate: 0 });
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState(null);
  const [rowMenu, setRowMenu] = useState(null); // {rec, top, left}
  const [rootCause, setRootCause] = useState('');
  const [additionalReason, setAdditionalReason] = useState('');
  const [additionalNote, setAdditionalNote] = useState('');
  const fileRef = useRef(null);

  const editorProj = editor ? projects.find((p) => p.id === editor.projectId) : null;
  const editorKind = (() => {
    if (!editor?.projectId) return '';
    if (!editor.isNew && editor.original?.kind) return editor.original.kind;
    const others = records.filter((r) => r.proj.id === editor.projectId && r.id !== editor.id);
    return others.length ? 'Additional' : 'Main';
  })();
  const needsAttention = editor ? (!editor.projectId ? 1 : 0) + (!bomType ? 1 : 0) : 0;
  const qtyByUnit = rows.reduce((m, r) => { if (r.material?.trim()) m[r.unit || 'Nos'] = (m[r.unit || 'Nos'] || 0) + (Number(r.qty) || 0); return m; }, {});
  const editorTotal = rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
  const editorStatus = editor?.original ? statusOf(editor.original) : 'draft';

  function openNew() {
    setEditor({ id: null, projectId: '', isNew: true, original: null });
    setRows([]); setBomType(''); setRequiredDate(''); setAssignee(actor); setRootCause(''); setAdditionalReason(''); setAdditionalNote(''); setDetail(null);
    setProjSearch(''); setProjOpen(false); setActionsOpen(false); setSub('boms');
    window.scrollTo({ top: 0 });
  }
  function openRecord(rec) {
    setEditor({ id: rec.id, projectId: rec.proj.id, isNew: false, original: rec });
    setRows((rec.rows || []).map((r) => ({ ...blankRow(), ...r })));
    setBomType(rec.type || ''); setRequiredDate(rec.required_date || '');
    setAssignee(rec.assignee || rec.created_by || actor);
    setRootCause(rec.root_cause || ''); setAdditionalReason(rec.additional_reason || ''); setAdditionalNote(rec.additional_note || ''); setDetail(null);
    setProjSearch(''); setProjOpen(false); setActionsOpen(false); setSub('boms');
    window.scrollTo({ top: 0 });
  }
  function closeEditor() { setEditor(null); setActionsOpen(false); }

  async function persistRecord(proj, record, activityText) {
    // Materialise legacy record too, so nothing old is lost.
    const existing = recordsFor(proj).map(({ proj: _p, legacy: _l, ...r }) => r);
    const list = existing.some((r) => r.id === record.id)
      ? existing.map((r) => (r.id === record.id ? record : r))
      : [...existing, record];
    const activity = [...(proj.data?.activity || []), { id: uid(), text: activityText, when: new Date().toISOString() }].slice(-50);
    const nextData = {
      ...proj.data, bom_list: list,
      bom_meta: { type: record.type, kind: record.kind, required_date: record.required_date, assignee: record.assignee, created_by: record.created_by, version: record.version },
      bom_approval: record.approval || { status: 'draft', by: actor, when: new Date().toISOString() },
      activity, updated_by_name: actor,
    };
    const { error } = await supabase.from('projects').update({ data: nextData, updated_at: new Date().toISOString() }).eq('id', proj.id);
    if (error) throw error;
    // Mirror all BOM rows into the boms table (folder-based storage/backup).
    const f = folderOf(proj);
    if (f) {
      const mirrorRows = list.flatMap((r) => (r.rows || []).map((row) => ({ ...row, bom_code: r.code, bom_type: r.type })));
      const existingBom = data.boms.find((x) => x.folder_id === f.id);
      const res = existingBom
        ? await supabase.from('boms').update({ rows: mirrorRows, updated_at: new Date().toISOString() }).eq('id', existingBom.id)
        : await supabase.from('boms').insert({ folder_id: f.id, rows: mirrorRows });
      if (res.error) throw res.error;
    }
    return list;
  }

  async function saveEditor(requestApproval = false) {
    if (!editorProj) { setError('Select a project first.'); return false; }
    if (!bomType) { setError('Choose a BOM type first — Modular, Non-Modular or Hardware.'); return false; }
    if (requestApproval && !requiredDate) { setError('Pick the required date before you send this BOM for approval.'); return false; }
    const cleanRows = rows.filter((r) => r.material?.trim());
    if (requestApproval && cleanRows.length === 0) { setError('Add at least one item before requesting approval.'); return false; }
    if (requestApproval && editorKind === 'Additional' && !additionalReason) { setError('Pick the reason for the additional BOM before you send it for approval.'); window.scrollTo({ top: 0, behavior: 'smooth' }); return false; }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const orig = editor.original;
      const changed = orig && (JSON.stringify(orig.rows || []) !== JSON.stringify(cleanRows) || orig.type !== bomType || (orig.required_date || '') !== requiredDate || (orig.root_cause || '') !== rootCause || (orig.additional_reason || '') !== additionalReason || (orig.additional_note || '') !== additionalNote);
      let approval = orig?.approval || null;
      let workflow = orig?.workflow || '';
      if (requestApproval) { approval = { status: 'pending', by: actor, when: now }; workflow = ''; }
      else if (changed && ['pending', 'approved'].includes(statusOf(orig))) {
        approval = { status: 'draft', by: actor, when: now }; workflow = '';
      }
      const stamp = now.slice(0, 10).replaceAll('-', '');
      const record = {
        id: editor.id && !String(editor.id).startsWith('legacy-') ? editor.id : (editor.id || uid()),
        code: orig?.code || `BOM-${stamp}-${String(Math.max(0, ...records.map((r) => Number((r.code || '').split('-').pop()) || 0)) + 1).padStart(4, '0')}`,
        type: bomType, kind: editorKind, required_date: requiredDate,
        assignee: assignee || actor, created_by: orig?.created_by || actor,
        created_at: orig?.created_at || now, updated_at: now,
        version: orig?.version || '1.0', rows: cleanRows, approval, workflow,
        root_cause: editorKind === 'Additional' ? rootCause : '', additional_reason: editorKind === 'Additional' ? additionalReason : '', additional_note: editorKind === 'Additional' ? additionalNote : '',
      };
      await persistRecord(editorProj, record,
        requestApproval ? `📤 ${actor} requested BOM approval for ${editorProj.client_name} (${record.code})`
          : `📋 ${actor} saved BOM ${record.code} for ${editorProj.client_name}`);
      try {
        const folder = (data.folders || []).find((f) => f.project_id === editorProj.id);
        if (folder) {
          let sub = (data.subfolders || []).find((x) => x.folder_id === folder.id && x.name === 'Sales to Designs');
          if (!sub) {
            const si = await supabase.from('subfolders').insert({ folder_id: folder.id, kind: 'design', name: 'Sales to Designs' }).select().single();
            sub = si.data;
          }
          const fileName = `${record.code}-BOM.pdf`;
          const blob = exportBomPdf({ ...record, proj: editorProj }, true);
          const existing = (data.files || []).find((f) => f.folder_id === folder.id && f.name === fileName);
          if (existing) {
            await supabase.storage.from('client-files').upload(existing.storage_path, blob, { contentType: 'application/pdf', upsert: true });
            await supabase.from('folder_files').update({ size_bytes: blob.size, subfolder_id: sub?.id || existing.subfolder_id, uploaded_by: profile?.id || existing.uploaded_by || null }).eq('id', existing.id);
          } else {
            const path = `${folder.id}/documents/${sub?.id || 'main'}/${Date.now()}-${fileName}`;
            const up = await supabase.storage.from('client-files').upload(path, blob, { contentType: 'application/pdf' });
            if (!up.error) await supabase.from('folder_files').insert({
              folder_id: folder.id, subfolder_id: sub?.id || null, kind: 'design', name: fileName,
              storage_path: path, size_bytes: blob.size, file_type: 'pdf', uploaded_by: profile?.id || null,
            });
          }
        }
      } catch (e) { /* BOM saved even if PDF upload fails */ }
      setNotice(requestApproval ? 'BOM sent for approval ✅ PDF saved in Documents → Sales to Designs (one file per BOM).'
        : changed && ['pending', 'approved'].includes(statusOf(orig || {})) ? 'BOM saved ✅ Changes need approval again — tap Request Approval.'
        : 'BOM saved ✅');
      setEditor({ id: record.id, projectId: editorProj.id, isNew: false, original: { ...record, proj: editorProj } });
      setRows(cleanRows);
      loadData();
      return true;
    } catch (e) { setError(e.message || 'Could not save BOM.'); return false; }
    finally { setSaving(false); }
  }

  async function decide(rec, status) {
    if (!canApprove) { setError('Only Admin and Technical Department Head can approve or reject BOM.'); return; }
    try {
      const { proj, legacy: _l, ...rest } = rec;
      const record = { ...rest, approval: { status, by: actor, when: new Date().toISOString() },
        workflow: status === 'approved' ? 'ready' : '', updated_at: new Date().toISOString() };
      await persistRecord(proj, record, status === 'approved' ? `✅ ${actor} approved BOM ${rec.code} of ${proj.client_name}` : `❌ ${actor} rejected BOM ${rec.code} of ${proj.client_name}`);
      setNotice(status === 'approved' ? 'BOM approved ✅ Ready for procurement.' : 'BOM rejected.');
      if (editor?.id === rec.id) setEditor({ ...editor, original: { ...record, proj } });
      if (detail?.id === rec.id && detail?.proj?.id === proj.id) setDetail({ ...record, proj });
      loadData();
    } catch (e) { setError(e.message); }
  }
  async function requestApproval(rec) {
    if (!rec.required_date) { openRecord(rec); setError('Pick the required date, then tap Request Approval.'); return; }
    if (!(rec.rows || []).length) { openRecord(rec); setError('Add at least one item, then tap Request Approval.'); return; }
    try {
      const { proj, legacy: _l, ...rest } = rec;
      const record = { ...rest, approval: { status: 'pending', by: actor, when: new Date().toISOString() }, workflow: '', updated_at: new Date().toISOString() };
      await persistRecord(proj, record, `📤 ${actor} requested BOM approval for ${proj.client_name} (${rec.code})`);
      setNotice('BOM approval requested from Admin / Technical Head.');
      loadData();
    } catch (e) { setError(e.message); }
  }
  // Group BOM items by SKU category + vendor across BOMs -> one RFQ per vendor/category.
  async function createGroupedRfqs(recs) {
    const groups = {};
    recs.forEach((rec) => {
      (rec.rows || []).forEach((r) => {
        const cat = catalogItems.find((it) => it.name.toLowerCase() === (r.material || '').toLowerCase());
        const category = cat?.category || rec.type || 'General';
        const vendor = cat?.vendor || (cat?.preferredVendors || []).filter(Boolean)[0] || '';
        const key = `${vendor || 'No vendor'}|${category}`;
        if (!groups[key]) groups[key] = { vendor, category, projects: new Set(), bomCodes: new Set(), items: {} };
        const g = groups[key];
        g.projects.add(rec.proj.client_name); g.bomCodes.add(rec.code);
        const itemKey = `${r.material}|${r.unit || 'Nos'}`;
        if (!g.items[itemKey]) g.items[itemKey] = { material: r.material, unit: r.unit || 'Nos', qty: 0, projects: new Set() };
        g.items[itemKey].qty += Number(r.qty) || 0;
        g.items[itemKey].projects.add(rec.proj.client_name);
      });
    });
    const existing = adminProfile?.permissions?.procurement_rfqs || [];
    const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const newRfqs = Object.values(groups)
      .filter((g) => !existing.some((x) => x.category === g.category && (x.vendor || '') === g.vendor
        && [...g.bomCodes].every((code) => (x.bomCodes || []).includes(code))))
      .map((g, i) => ({
        id: uid(), code: `RFQ-${stamp}-${String(Math.max(0, ...existing.map((x) => Number((x.code || '').split('-').pop()) || 0)) + i + 1).padStart(3, '0')}`,
        title: `${g.category} material for ${[...g.projects].join(', ')}`,
        vendor: g.vendor, category: g.category,
        projects: [...g.projects], bomCodes: [...g.bomCodes],
        items: Object.values(g.items).map((it) =>
          `${it.material} — ${it.qty} ${it.unit} (${[...it.projects].join(', ')})`).join('\n'),
        requiredDate: recs.map((r) => r.required_date).filter(Boolean).sort()[0] || '',
        status: 'Draft', by: actor, when: new Date().toISOString(), auto: true,
      }));
    if (newRfqs.length) {
      const { error } = await supabase.from('profiles')
        .update({ permissions: { ...(adminProfile.permissions || {}), procurement_rfqs: [...newRfqs, ...existing] } })
        .eq('id', adminProfile.id);
      if (error) throw error;
    }
    return newRfqs.length;
  }
  async function sendToProcurement(rec) {
    try {
      const rfqCount = await createGroupedRfqs([rec]);
      const { proj, legacy: _l, ...rest } = rec;
      const record = { ...rest, workflow: 'in_procurement', updated_at: new Date().toISOString() };
      await persistRecord(proj, record, `🏭 ${actor} sent BOM ${rec.code} of ${proj.client_name} to procurement`);
      setNotice(`BOM sent to Procurement ✅ ${rec.proj.client_name}${rfqCount ? ` · ${rfqCount} RFQ created in Procurement tab` : ''}`);
      loadData();
    } catch (e) { setError(e.message); }
  }
  async function sendAllToProcurement() {
    if (!readyRecs.length) return;
    try {
      const rfqCount = await createGroupedRfqs(readyRecs);
      const byProject = {};
      readyRecs.forEach((rec) => { (byProject[rec.proj.id] = byProject[rec.proj.id] || []).push(rec); });
      for (const recs of Object.values(byProject)) {
        let proj = recs[0].proj;
        for (const rec of recs) {
          const { proj: _p, legacy: _l, ...rest } = rec;
          const list = await persistRecord(proj, { ...rest, workflow: 'in_procurement', updated_at: new Date().toISOString() },
            `🏭 ${actor} sent BOM ${rec.code} of ${proj.client_name} to procurement`);
          proj = { ...proj, data: { ...proj.data, bom_list: list } };
        }
      }
      setNotice(`${readyRecs.length} BOMs sent to Procurement ✅ ${rfqCount} grouped RFQ${rfqCount === 1 ? '' : 's'} created — same category + same vendor combined in one RFQ.`);
      loadData();
    } catch (e) { setError(e.message); }
  }

  async function deleteRecord(rec) {
    if (!isAdmin) { setError('Only Admin can delete a BOM.'); return; }
    setRowMenu(null);
    if (!(await askDelete({ title: 'Delete BOM', message: `Delete ${rec.code} and its lines?`, confirmLabel: 'Delete BOM' }))) return;
    const { proj: _proj, legacy: _legacy, ...bomItem } = rec;
    await moveToDeleted(data.profiles, [{ type: 'bom', tab: 'Technical Design · BOM', name: rec.code, payload: { projectId: rec.proj.id, item: bomItem } }]);
    await performDelete(rec);
  }
  async function performDelete(rec) {
    try {
      const proj = rec.proj;
      const remaining = recordsFor(proj).filter((r) => r.id !== rec.id).map(({ proj: _p, legacy: _l, ...r }) => r);
      const last = remaining[remaining.length - 1];
      const activity = [...(proj.data?.activity || []), { id: uid(), text: `🗑 ${actor} deleted BOM ${rec.code} of ${proj.client_name}`, when: new Date().toISOString() }].slice(-50);
      const nextData = { ...proj.data, bom_list: remaining, activity, updated_by_name: actor,
        bom_approval: last?.approval || null,
        bom_meta: last ? { type: last.type, kind: last.kind, required_date: last.required_date, assignee: last.assignee, created_by: last.created_by, version: last.version } : {} };
      // Remove from screen immediately - no page refresh needed.
      setRowMenu(null);
      if (detail?.id === rec.id) setDetail(null);
      if (editor?.id === rec.id) setEditor(null);
      if (setData) setData((prev) => ({ ...prev,
        projects: prev.projects.map((x) => x.id === proj.id ? { ...x, data: nextData } : x) }));
      const { error } = await supabase.from('projects').update({ data: nextData, updated_at: new Date().toISOString() }).eq('id', proj.id);
      if (error) throw error;
      const f = folderOf(proj);
      if (f) {
        const mirrorRows = remaining.flatMap((r) => (r.rows || []).map((row) => ({ ...row, bom_code: r.code, bom_type: r.type })));
        const existingBom = data.boms.find((x) => x.folder_id === f.id);
        if (existingBom) {
          const res = remaining.length
            ? await supabase.from('boms').update({ rows: mirrorRows, updated_at: new Date().toISOString() }).eq('id', existingBom.id)
            : await supabase.from('boms').delete().eq('id', existingBom.id);
          if (res.error) throw res.error;
        }
      }
      setNotice(`BOM ${rec.code} deleted.`);
      await loadData();
    } catch (e) { setError(e.message || 'Could not delete BOM.'); loadData(); }
  }
  function exportExcel() {
    const clean = rows.filter((r) => r.material?.trim());
    if (!clean.length) { setError('No items to export yet. Save your changes before exporting.'); return; }
    const ws = XLSX.utils.json_to_sheet(clean.map((r) => ({
      Material: r.material, Specification: r.specification || '', Size: r.size || '', Unit: r.unit || 'Nos',
      Qty: Number(r.qty) || 0, Rate: Number(r.rate) || 0, Amount: (Number(r.qty) || 0) * (Number(r.rate) || 0),
    })));
    ws['!cols'] = [{ wch: 34 }, { wch: 30 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BOM');
    XLSX.writeFile(wb, `${editor.original?.code || 'BOM'}-${editorProj?.client_name || 'project'}.xlsx`);
    setNotice('BOM Excel downloaded.');
  }
  async function importExcel(file) {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const pick = (row, names) => { const k = Object.keys(row).find((x) => names.includes(x.trim().toLowerCase())); return k ? row[k] : ''; };
      const imported = json.map((row) => ({
        id: uid(),
        material: String(pick(row, ['material', 'item', 'name', 'item name']) || '').trim(),
        specification: String(pick(row, ['specification', 'spec', 'description']) || ''),
        size: String(pick(row, ['size']) || ''),
        unit: String(pick(row, ['unit', 'uom']) || 'Nos'),
        qty: Number(pick(row, ['qty', 'quantity'])) || 1,
        rate: Number(pick(row, ['rate', 'rate ₹', 'price'])) || 0,
      })).filter((r) => r.material);
      if (!imported.length) { setError('No materials found. First row must be: Material, Specification, Size, Unit, Qty, Rate'); return; }
      setRows([...rows.filter((r) => r.material?.trim()), ...imported]);
      setNotice(`${imported.length} item(s) imported — tap Save BOM.`);
    } catch (e) { setError('Could not read that file. Use .xlsx, .xls or .csv.'); }
  }
  function addBulk() {
    const lines = bulkText.split('\n').map((l) => l.trim()).filter(Boolean);
    const imported = lines.map((line) => {
      const [material, specification = '', size = '', unit = 'Nos', qty = 1, rate = 0] = line.split(',').map((x) => x.trim());
      return { id: uid(), material, specification, size, unit: unit || 'Nos', qty: Number(qty) || 1, rate: Number(rate) || 0 };
    }).filter((r) => r.material);
    if (!imported.length) { setError('Type one item per line: Material, Specification, Size, Unit, Qty, Rate'); return; }
    setRows([...rows.filter((r) => r.material?.trim()), ...imported]);
    setBulkText(''); setBulkOpen(false);
    setNotice(`${imported.length} item(s) added — tap Save BOM.`);
  }
  function exportBomPdf(rec, returnBlob = false) {
    const doc = new jsPDF();
    const rowsPdf = rec.rows || [];
    doc.setFillColor(20, 16, 12); doc.rect(0, 0, 210, 42, 'F');
    doc.setTextColor(201, 162, 75); doc.setFontSize(17); doc.text('JOGUR INTERIOR', 14, 17);
    doc.setTextColor(255, 255, 255); doc.setFontSize(13); doc.text('Bill of Materials', 14, 27);
    doc.setFontSize(10); doc.text(`${rec.code}  |  Rev ${rec.version || '1.0'}  |  ${rec.type}  |  ${rec.kind}`, 14, 35);
    doc.setTextColor(30, 30, 30); doc.setFontSize(11);
    let y = 54;
    const line = (label, value) => { doc.setFont(undefined, 'bold'); doc.text(label, 14, y); doc.setFont(undefined, 'normal'); doc.text(String(value || '-'), 62, y); y += 7; };
    line('Project', rec.proj.client_name);
    line('Project number', rec.proj.quotation_no);
    line('Assignee', rec.assignee || rec.created_by);
    line('Required date', rec.required_date ? fmtDate(rec.required_date) : '-');
    line('Approval', statusOf(rec));
    if (rec.kind === 'Additional') { line('Reason for additional BOM', rec.additional_reason); if (rec.additional_note) line('Note', rec.additional_note); if (rec.root_cause) line('Root cause', rec.root_cause); }
    y += 4;
    doc.setFillColor(38, 34, 29); doc.rect(14, y - 6, 182, 9, 'F');
    doc.setTextColor(255, 255, 255); doc.setFontSize(9);
    doc.text('Material', 16, y); doc.text('Size', 92, y); doc.text('Unit', 116, y); doc.text('Qty', 134, y); doc.text('Rate', 150, y); doc.text('Amount', 172, y);
    y += 8; doc.setTextColor(30, 30, 30);
    rowsPdf.forEach((r) => {
      if (y > 272) { doc.addPage(); y = 20; }
      const amt = (Number(r.qty) || 0) * (Number(r.rate) || 0);
      doc.text(String(r.material || '').slice(0, 42), 16, y);
      doc.text(String(r.size || '-').slice(0, 14), 92, y);
      doc.text(String(r.unit || 'Nos'), 116, y);
      doc.text(String(r.qty ?? ''), 134, y);
      doc.text('Rs. ' + (Number(r.rate) || 0).toLocaleString('en-IN'), 150, y);
      doc.text('Rs. ' + amt.toLocaleString('en-IN'), 172, y);
      if (r.specification) { y += 5; doc.setTextColor(110, 110, 110); doc.text(String(r.specification).slice(0, 80), 16, y); doc.setTextColor(30, 30, 30); }
      y += 8;
    });
    const total = rowsPdf.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
    y += 4; doc.setFont(undefined, 'bold'); doc.setFontSize(12);
    doc.text('Estimated cost: Rs. ' + total.toLocaleString('en-IN'), 14, y);
    if (returnBlob) return doc.output('blob');
    doc.save(`${rec.code}-${rec.proj.client_name}.pdf`);
    setNotice('BOM PDF downloaded.');
  }
  function requireSetup() {
    if (!editorProj || !bomType) { setError('Select a project and choose a BOM type first.'); window.scrollTo({ top: 0, behavior: 'smooth' }); return false; }
    return true;
  }

  const chipBtn = (key, label, count) => (
    <button key={key} onClick={() => setChip(key)} style={{
      border: '1px solid var(--border)', borderRadius: 99, padding: '9px 16px', fontWeight: 700, fontSize: 14,
      background: chip === key ? 'linear-gradient(90deg,#e91e63,#f44336)' : 'var(--card2)',
      color: chip === key ? '#fff' : 'var(--text)', cursor: 'pointer',
    }}>{label} {count}</button>
  );
  const typeChip = (t) => (
    <span className="chip" style={{ margin: 0, background: t === 'Hardware' ? 'rgba(255,152,0,.18)' : t === 'Non-Modular' ? 'rgba(233,30,99,.18)' : 'rgba(244,67,54,.18)', color: t === 'Hardware' ? '#ffb74d' : '#ff80ab', border: 'none' }}>{t}</span>
  );
  const approvalChip = (rec) => {
    const st = statusOf(rec);
    const label = st === 'approved' ? 'Approved' : st === 'pending' ? 'Pending' : st === 'rejected' ? 'Rejected' : 'Not Submitted';
    const color = st === 'approved' ? '#00c9a7' : st === 'pending' ? '#ffb74d' : st === 'rejected' ? '#ff7b72' : 'var(--muted)';
    return <span className="chip" style={{ margin: 0, color, borderColor: color, background: 'transparent' }}>{label}</span>;
  };
  const overdueChip = (rec) => {
    const late = daysLate(rec.required_date);
    if (statusOf(rec) === 'approved' && rec.workflow === 'in_procurement') return late > 0 ? <span className="chip" style={{ margin: 0, color: '#ff7b72', border: 'none', background: 'rgba(244,67,54,.15)' }}>⚠ Overdue</span> : null;
    if (late > 0) return <span className="chip" style={{ margin: 0, color: '#ff7b72', border: 'none', background: 'rgba(244,67,54,.15)' }}>⚠ Overdue</span>;
    if (rec.required_date && late >= -2) return <span className="chip" style={{ margin: 0, color: '#ffb74d', border: 'none', background: 'rgba(255,152,0,.15)' }}>◷ Urgent</span>;
    return null;
  };

  const assignees = [...new Set(records.map((r) => r.assignee || r.created_by).filter(Boolean))];
  const filtered = (() => {
    let list = chip === 'archived' ? archivedRecords : records;
    if (chip === 'mine') list = list.filter(isMine);
    if (chip === 'drafts') list = list.filter((r) => statusOf(r) === 'draft');
    if (chip === 'pending') list = list.filter((r) => statusOf(r) === 'pending');
    if (chip === 'awaiting') list = list.filter((r) => statusOf(r) === 'pending' && canApprove);
    if (chip === 'ready') list = list.filter((r) => statusOf(r) === 'approved' && r.workflow !== 'in_procurement');
    if (chip === 'inproc') list = list.filter((r) => statusOf(r) === 'approved' && r.workflow === 'in_procurement');
    if (chip === 'action') list = list.filter((r) => (canApprove && statusOf(r) === 'pending') || (isMine(r) && ['draft', 'rejected'].includes(statusOf(r))));
    if (assignedMe) list = list.filter(isMine);
    if (fProject) list = list.filter((r) => r.proj.id === fProject);
    if (fType) list = list.filter((r) => r.type === fType);
    if (fKind) list = list.filter((r) => r.kind === fKind);
    if (fAssignee) list = list.filter((r) => (r.assignee || r.created_by) === fAssignee);
    if (fCreated) {
      const now = Date.now();
      const span = fCreated === 'today' ? 864e5 : fCreated === 'week' ? 7 * 864e5 : 30 * 864e5;
      list = list.filter((r) => now - new Date(r.created_at) < span);
    }
    const needle = q.trim().toLowerCase();
    if (needle) list = list.filter((r) => [r.code, r.proj.client_name, r.proj.quotation_no, r.assignee, r.created_by, r.type].join(' ').toLowerCase().includes(needle));
    return [...list].sort((a, b) => sort === 'new' ? new Date(b.created_at) - new Date(a.created_at) : new Date(a.created_at) - new Date(b.created_at));
  })();

  const modalWrap = (children) => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)', zIndex: 120, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => { setAddOpen(false); setBulkOpen(false); }}>
      <div className="card" style={{ width: 'min(920px,100%)', maxHeight: '90vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );

  // ---------- BOM setup / editor page (like reference video) ----------
  if (editor) {
    const projOptions = projects.filter((p) => !projSearch || (p.client_name + ' ' + p.quotation_no + ' ' + p.project_type).toLowerCase().includes(projSearch.toLowerCase()));
    return (<>
      <div className="spread" style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>BOM: {editor.isNew ? 'New BOM' : editor.original?.code || 'BOM'}</h1>
        <span className="row">
          <button className="btn" onClick={closeEditor}>← Back</button>
          <span data-popup style={{ position: 'relative' }}>
            <button className="btn" style={{ borderRadius: 99, padding: '12px 22px' }} onClick={() => setActionsOpen(!actionsOpen)}>Actions ⌄</button>
            {actionsOpen && (() => {
              const itemCount = rows.filter((r) => r.material?.trim()).length;
              const cleanRows = rows.filter((r) => r.material?.trim());
              const dirty = editor.isNew || !editor.original
                || JSON.stringify(editor.original.rows || []) !== JSON.stringify(cleanRows)
                || (editor.original.type || '') !== bomType
                || (editor.original.required_date || '') !== requiredDate
                || (editor.original.root_cause || '') !== rootCause
                || (editor.original.additional_reason || '') !== additionalReason
                || (editor.original.additional_note || '') !== additionalNote;
              const canSaveDraft = Boolean(editorProj && bomType && itemCount > 0 && !saving);
              const canSend = Boolean(canSaveDraft && requiredDate && editorStatus !== 'approved' && (editorStatus !== 'pending' || dirty) && (editorKind !== 'Additional' || additionalReason));
              const helper = itemCount === 0 ? '0 items added — add at least one item to send for approval'
                : !requiredDate ? `${itemCount} item${itemCount === 1 ? '' : 's'} added — pick the required date to send for approval`
                : editorKind === 'Additional' && !additionalReason ? `${itemCount} item${itemCount === 1 ? '' : 's'} added — pick the reason for the additional BOM`
                : editorStatus === 'pending' ? 'This BOM is already sent for approval'
                : editorStatus === 'approved' ? 'This BOM is approved'
                : `${itemCount} item${itemCount === 1 ? '' : 's'} added — ready to save or send for approval`;
              const opt = (enabled) => ({ display: 'block', width: '100%', textAlign: 'left', padding: '14px 18px', fontSize: 16,
                background: 'transparent', border: 'none', color: enabled ? 'var(--text)' : '#8a8a8a', cursor: enabled ? 'pointer' : 'not-allowed' });
              return (<span className="card-menu-list" style={{ top: 54, right: 0, minWidth: 330, maxWidth: '88vw', padding: 0, overflow: 'hidden', borderRadius: 16 }}>
                {itemCount === 0 && <span style={{ display: 'block', padding: '16px 18px 14px', borderBottom: '1px solid var(--border)' }}>
                  <b style={{ display: 'block', fontSize: 17 }}>{dirty ? 'Unsaved changes' : 'Saved'}</b>
                  <small className="muted" style={{ display: 'block', marginTop: 5, lineHeight: 1.45 }}>{helper}</small>
                </span>}
                <button disabled={!canSaveDraft} style={opt(canSaveDraft)}
                  onClick={() => { setActionsOpen(false); saveEditor(false); }}>Save draft</button>
                <button disabled={!canSend} style={opt(canSend)}
                  onClick={() => { setActionsOpen(false); saveEditor(true); }}>{editorStatus === 'pending' ? 'Resubmit for Approval' : 'Send for Approval'}</button>
              </span>);
            })()}
          </span>
        </span>
      </div>

      {editorStatus === 'pending' && <div className="card" style={{ borderColor: '#ff9800', marginBottom: 16 }}>
        <small className="muted">Approval Status</small>
        <div className="spread" style={{ marginTop: 6 }}>
          <span><b style={{ fontSize: 20, color: '#ffb74d' }}>Pending Approval</b>
            <p className="muted" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>
              Submitted by {editor.original?.approval?.by || editor.original?.created_by || '—'}
              {editor.original?.approval?.when ? ` · ${fmtDate(editor.original.approval.when)}` : ''}<br />
              You can edit items while awaiting approval. Use Resubmit for Approval after making changes.</p></span>
          {canApprove && editor.original && <span className="row">
            <button className="btn primary" style={{ borderRadius: 99 }} onClick={() => decide(editor.original, 'approved')}>✓ Approve</button>
            <button className="btn" style={{ borderRadius: 99, color: '#ff7b72' }} onClick={() => decide(editor.original, 'rejected')}>✕ Reject</button>
          </span>}
        </div>
      </div>}
      <div className="card">
        <div className="spread"><h2 style={{ margin: 0 }}>BOM setup</h2>
          <small className="muted"><i>Assigned on save · Version {editor.original?.version || '1.0'} · {editorStatus === 'draft' ? 'Draft' : editorStatus[0].toUpperCase() + editorStatus.slice(1)}</i></small></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 18, marginTop: 16 }}>
          <div style={{ position: 'relative' }}>
            <label>Project *</label>
            <button className="btn" style={{ width: '100%', textAlign: 'left', borderRadius: 99, padding: '13px 18px' }}
              data-popup disabled={!editor.isNew} onClick={() => setProjOpen(!projOpen)}>
              {editorProj ? `${editorProj.quotation_no} — ${editorProj.client_name} (${editorProj.project_type})` : 'Select a project'} <span style={{ float: 'right' }}>⌄</span>
            </button>
            {projOpen && editor.isNew && <div data-popup className="card" style={{ position: 'absolute', zIndex: 90, left: 0, right: 0, top: 78, padding: 10, boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
              <input autoFocus placeholder="🔍 Search projects…" value={projSearch} onChange={(e) => setProjSearch(e.target.value)} />
              <div style={{ maxHeight: 280, overflow: 'auto', marginTop: 8 }}>
                {projOptions.length === 0 ? <p className="muted" style={{ padding: 10 }}>No projects found. Create a quotation first.</p> :
                  projOptions.map((p) => <button key={p.id} className="btn" style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, border: 'none', background: 'transparent' }}
                    onClick={() => { setEditor({ ...editor, projectId: p.id }); setProjOpen(false); setProjSearch(''); }}>
                    {p.quotation_no} — {p.client_name} ({p.project_type})</button>)}
              </div>
            </div>}
          </div>
          <div>
            <label>Assignee</label>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} style={{ borderRadius: 99 }}>
              {[...new Set([actor, assignee, ...(data.profiles || []).map((p) => p.full_name || p.email), ...projects.map((p) => p.data?.owner)].filter(Boolean))].map((name) =>
                <option key={name} value={name}>{name}</option>)}
            </select>
            <small className="muted">Created by {editor.original?.created_by || actor}</small>
          </div>
        </div>

        {editorProj && (() => {
          const folder = (data.folders || []).find((f) => f.project_id === editorProj.id);
          const finalFile = folder ? (data.files || []).find((f) => f.folder_id === folder.id && /-FINAL\.pdf$/i.test(f.name || '')) : null;
          return (<div className="card" style={{ marginTop: 18, border: '1px solid #2e7d32', background: 'rgba(46,125,50,.10)' }}>
            <b>✅ Final Quotation</b>
            <p style={{ margin: '8px 0 0' }}>
              {finalFile ? finalFile.name : 'Not marked final yet — tick Final Quotation in Documents Quotation Revisions'}
              {'  •  '}₹{Number(editorProj.grand_total || 0).toLocaleString('en-IN')}
            </p>
            <small className="muted">Make this BOM as per this final quotation only. Old revisions are in Documents → Quotation Revisions.</small>
          </div>);
        })()}

        <label style={{ marginTop: 20 }}>BOM type *</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12 }}>
          {TYPES.map(([t, desc]) => (
            <button key={t} onClick={() => setBomType(t)} className="card" style={{
              textAlign: 'left', cursor: 'pointer', color: 'var(--text)',
              border: bomType === t ? '2px solid #e53935' : '1px solid var(--border)',
              background: bomType === t ? 'rgba(229,57,53,.08)' : 'var(--card2)',
            }}><b>{t}</b><br /><small className="muted">{desc}</small></button>
          ))}
        </div>
        <p className="muted">Choose a BOM type to start adding items. You can save the setup before adding items.</p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 18 }}>
          <div>
            <label>Required date *</label>
            <input type="date" value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} style={{ maxWidth: 260 }} />
            <br /><small className="muted">Pick the required date before you send this BOM for approval.</small>
          </div>
          <div>
            <label>Main or additional BOM</label>
            <p style={{ margin: '6px 0' }}>{!editorProj || !bomType ? 'Not decided yet' : editorKind === 'Main' ? 'This will be the main BOM' : 'This will be an additional BOM'}</p>
            <small className="muted">{!editorProj || !bomType ? 'Pick a project and a BOM type to see this.' : 'It is decided when you send the BOM for approval.'}</small>
          </div>
        </div>
        {editorKind === 'Additional' && editorProj && bomType && <div style={{ marginTop: 20 }}>
          <div style={{ maxWidth: 640 }}>
            <label style={{ fontSize: 15, color: 'var(--text)', fontWeight: 700 }}>Reason for the additional BOM *</label>
            <select value={additionalReason} onChange={(e) => setAdditionalReason(e.target.value)}
              style={{ borderRadius: 12, padding: '14px 16px', fontSize: 16 }}>
              <option value="">Pick a reason</option>
              {['Client added a room or more work', 'Design revision', 'Site measurement change', 'Damaged or missing material', 'Client change', 'Site change', 'Material shortage', 'Other'].map((x) => <option key={x}>{x}</option>)}
            </select>
            <small className="muted" style={{ display: 'block', marginTop: 8 }}>This is an additional BOM. Pick the reason before you send it for approval.</small>
          </div>
          <div style={{ marginTop: 18 }}>
            <label style={{ fontSize: 15, color: 'var(--text)', fontWeight: 700 }}>Note (optional)</label>
            <textarea value={additionalNote} onChange={(e) => setAdditionalNote(e.target.value)} rows={3}
              placeholder="Anything the approver should know about this reason"
              style={{ borderRadius: 12, padding: '14px 16px', fontSize: 16, resize: 'vertical' }} />
          </div>
        </div>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginTop: 16 }}>
        <div className="card"><small className="muted">BOM lines</small><div className="big">{rows.filter((r) => r.material?.trim()).length}</div></div>
        <div className="card"><small className="muted">Quantities by unit</small>
          <p style={{ margin: '8px 0 0' }}>{Object.keys(qtyByUnit).length ? Object.entries(qtyByUnit).map(([u, n]) => `${n} ${u}`).join(' · ') : <b>No quantities yet</b>}</p></div>
        <div className="card"><small className="muted">Needs attention</small><div className="big">{needsAttention}</div></div>
        <div className="card"><small className="muted">Approval status</small><p style={{ margin: '10px 0 0' }}>{approvalChip(editor.original || {})}</p></div>
      </div>

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn primary" onClick={() => { if (requireSetup()) setAddOpen(true); }}>+ Add Items</button>
        <button className="btn" onClick={() => { if (requireSetup()) fileRef.current?.click(); }}>⬆ Import Excel / CSV</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }}
          onChange={(e) => { if (e.target.files[0]) importExcel(e.target.files[0]); e.target.value = ''; }} />
        <button className="btn" onClick={exportExcel}>⬇ Export</button>
        <button className="btn gold" disabled={saving} onClick={() => saveEditor(false)}>{saving ? 'Saving…' : '💾 Save draft'}</button>
        {editorStatus !== 'approved' &&
          <button className="btn" disabled={saving} onClick={() => saveEditor(true)}>📤 {editorStatus === 'pending' ? 'Resubmit for Approval' : 'Send for Approval'}</button>}
        {canApprove && editorStatus === 'pending' && editor.original && <>
          <button className="btn" style={{ color: '#ff7b72' }} onClick={() => decide(editor.original, 'rejected')}>⊗ Reject</button>
          <button className="btn primary" style={{ background: '#00c9a7' }} onClick={() => decide(editor.original, 'approved')}>✓ Approve</button>
        </>}
        <small className="muted">Save your changes before exporting. Submitted item changes require resubmission.</small>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginTop: 0 }}>BOM Items</h2>
        {rows.filter((r) => r.material?.trim()).length === 0 && rows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '38px 16px' }}>
            <div style={{ fontSize: 54, opacity: .5 }}>⬡</div>
            <h3>No items in this BOM</h3>
            <p className="muted">Add items from your catalog to build the Bill of Materials for this project.</p>
            {!bomType
              ? <button className="btn primary" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Choose BOM type</button>
              : <span className="row" style={{ justifyContent: 'center' }}>
                  <button className="btn primary" onClick={() => { if (requireSetup()) setAddOpen(true); }}>+ Add Items</button>
                  <button className="btn" onClick={() => { if (requireSetup()) setBulkOpen(true); }}>▦ Add Items in Bulk</button>
                </span>}
          </div>
        ) : (<>
          <div style={{ overflowX: 'auto' }}><table><thead><tr>
            <th>Material / Item</th><th>Specification</th><th>Size</th><th>Unit</th><th>Qty</th><th>Rate ₹</th><th>Amount</th><th></th>
          </tr></thead><tbody>
            {rows.map((r, i) => <tr key={r.id}>
              {['material', 'specification', 'size', 'unit'].map((k) => <td key={k} style={{ minWidth: k === 'material' ? 190 : 110 }}>
                <input value={r[k] || ''} placeholder={k === 'material' ? 'Item name' : ''} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x))} /></td>)}
              <td><input type="number" value={r.qty} style={{ width: 76 }} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, qty: Number(e.target.value) } : x))} /></td>
              <td><input type="number" value={r.rate} style={{ width: 96 }} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, rate: Number(e.target.value) } : x))} /></td>
              <td><b>{inr((Number(r.qty) || 0) * (Number(r.rate) || 0))}</b></td>
              <td><button className="btn" title="Delete item" onClick={async () => { if (await askDelete({ title: 'Delete Item', message: `Delete item "${r.material || 'this item'}"? This cannot be undone.`, confirmLabel: 'Delete Item' })) setRows(rows.filter((_, j) => j !== i)); }}>✕</button></td>
            </tr>)}
          </tbody></table></div>
          <div className="spread" style={{ marginTop: 14 }}>
            <span className="row">
              <button className="btn" onClick={() => setRows([...rows, blankRow()])}>+ Add Material</button>
              <button className="btn" onClick={() => setBulkOpen(true)}>▦ Add Items in Bulk</button>
            </span>
            <b>Total {inr(editorTotal)}</b>
          </div>
        </>)}
      </div>
      <p className="muted">BOM approval is only for Admin and Technical Department Head.</p>

      {addOpen && modalWrap(<>
        <div className="spread"><h2 style={{ margin: 0 }}>Add Items</h2><button className="btn" onClick={() => setAddOpen(false)}>✕</button></div>
        <p className="muted">Search active catalog items, select them, then review quantities before adding.</p>
        <label>Search catalog</label>
        <input placeholder="🔍 Name, SKU, article number, brand…" value={bomCatSearch}
          onChange={(e) => setBomCatSearch(e.target.value)} />
        <div className="row" style={{ marginTop: 12 }}>
          <select value={bomAddCategory} onChange={(e) => setBomAddCategory(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
            <option value="">Category: All</option>
            {categories.map((c) => <option key={c.code} value={c.name}>Category: {c.name}</option>)}
          </select>
          <select value={bomAddMaterial} onChange={(e) => setBomAddMaterial(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
            <option value="">Material type: All</option>
            {materialTypes.filter((m) => !bomAddCategory || m.category === bomAddCategory)
              .map((m) => <option key={m.code} value={m.name}>Material type: {m.name}</option>)}
          </select>
          <select value={bomAddBrand} onChange={(e) => setBomAddBrand(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
            <option value="">Brand: All</option>
            {[...new Set(allBrands)].map((b) => <option key={b} value={b}>Brand: {b}</option>)}
          </select>
          <select value={bomAddStandard} onChange={(e) => setBomAddStandard(e.target.value)} style={{ width: 'auto', borderRadius: 99 }}>
            <option>All items</option><option>Standard only</option>
          </select>
        </div>
        {(() => {
          const found = catalogItems.filter((it) => itemMatches(it, bomCatSearch, 'Everything', 'All words'))
            .filter((it) => (!bomAddCategory || it.category === bomAddCategory)
              && (!bomAddMaterial || it.materialType === bomAddMaterial)
              && (!bomAddBrand || it.brand === bomAddBrand)
              && (bomAddStandard !== 'Standard only' || it.standard));
          const selectedItems = catalogItems.filter((it) => bomSelected[it.id] !== undefined);
          return <>
            <p className="muted">{found.length} of {catalogItems.length} active items · {selectedItems.length} selected</p>
            {catalogItems.length === 0
              ? <div style={{ textAlign: 'center', padding: '26px 12px', border: '1px dashed var(--border)', borderRadius: 14 }}>
                  <div style={{ fontSize: 40, opacity: .5 }}>⬡</div>
                  <b>No items in catalog yet.</b>
                  <p className="muted">Catalog is empty, so add this BOM item manually below.</p>
                </div>
              : <div style={{ maxHeight: 300, overflow: 'auto' }}>
                  <div className="spread" style={{ padding: '8px 4px', borderBottom: '1px solid var(--border)' }}>
                    <small className="muted">Select&nbsp;&nbsp;Item</small><small className="muted">Details&nbsp;&nbsp;&nbsp;UOM</small>
                  </div>
                  {found.map((it) => {
                    const checked = bomSelected[it.id] !== undefined;
                    return (<div key={it.id} className="spread" style={{ padding: '12px 4px', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
                      <span className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                        <button type="button" aria-label={checked ? 'Deselect item' : 'Select item'}
                          style={{ width: 24, height: 24, borderRadius: '50%', flex: '0 0 auto', cursor: 'pointer',
                            border: checked ? 'none' : '2px solid #e91e63', background: checked ? '#e91e63' : 'transparent', color: '#fff', fontSize: 13 }}
                          onClick={() => { const next = { ...bomSelected };
                            if (checked) delete next[it.id]; else next[it.id] = 1;
                            setBomSelected(next); }}>{checked ? '✓' : ''}</button>
                        <span><b>{it.name}</b>
                          <small className="muted" style={{ display: 'block', marginTop: 3 }}>{it.sku || ''}{it.dimensions ? ` · ${it.dimensions}` : ''}</small></span>
                      </span>
                      <span style={{ textAlign: 'right' }}><small>{it.materialType || it.category || ''}</small>
                        {it.article && <small className="muted" style={{ display: 'block' }}>Article: {it.article}</small>}
                        {it.brand && <small className="muted" style={{ display: 'block' }}>{it.brand}</small>}</span>
                      <b style={{ minWidth: 44, textAlign: 'right' }}>{it.uom || 'Nos'}</b>
                    </div>);
                  })}
                </div>}
            {selectedItems.length > 0 && <div style={{ background: 'var(--card2)', borderRadius: 14, padding: '14px 16px', marginTop: 16 }}>
              <div className="spread"><b>Selected items ({selectedItems.length})</b>
                <button className="btn" style={{ border: 'none', background: 'transparent' }} onClick={() => setBomSelected({})}>Clear selection</button></div>
              {selectedItems.map((it) => (
                <div key={it.id} className="spread" style={{ padding: '10px 0', borderBottom: '1px dashed var(--border)' }}>
                  <span><b>{it.name}</b><small className="muted" style={{ display: 'block' }}>{it.sku || ''} · {it.uom || 'Nos'}</small></span>
                  <span className="row" style={{ flexWrap: 'nowrap' }}>
                    <input type="number" min="0" value={bomSelected[it.id]} style={{ width: 90 }}
                      onChange={(e) => setBomSelected({ ...bomSelected, [it.id]: e.target.value })} />
                    <button className="btn" title="Remove" onClick={() => { const next = { ...bomSelected }; delete next[it.id]; setBomSelected(next); }}>✕</button>
                  </span>
                </div>))}
            </div>}
            <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={() => setAddOpen(false)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} disabled={selectedItems.length === 0}
                onClick={() => {
                  setRows([...rows.filter((r) => r.material?.trim()),
                    ...selectedItems.map((it) => ({ id: uid(), material: it.name,
                      specification: [it.brand, it.materialType].filter(Boolean).join(' · '),
                      size: it.dimensions || '', unit: it.uom || 'Nos',
                      qty: Number(bomSelected[it.id]) || 1, rate: it.rate || 0 }))]);
                  setBomSelected({}); setAddOpen(false);
                  setNotice(`${selectedItems.length} item${selectedItems.length === 1 ? '' : 's'} added — tap Actions → Save draft or Send for Approval.`);
                }}>Add {selectedItems.length || ''} item{selectedItems.length === 1 ? '' : 's'}</button>
            </div>
          </>;
        })()}
        <h3 style={{ marginTop: 20 }}>Add manual item</h3>
        <div className="form-grid">
          <span><label>Item name *</label><input value={manual.material} onChange={(e) => setManual({ ...manual, material: e.target.value })} placeholder="e.g. Plywood 18mm" /></span>
          <span><label>Specification</label><input value={manual.specification} onChange={(e) => setManual({ ...manual, specification: e.target.value })} /></span>
          <span><label>Size</label><input value={manual.size} onChange={(e) => setManual({ ...manual, size: e.target.value })} placeholder="8 x 4" /></span>
          <span><label>Unit</label><select value={manual.unit} onChange={(e) => setManual({ ...manual, unit: e.target.value })}>
            {['Nos', 'Sq.ft', 'R.ft', 'M', 'Kg', 'Litre', 'Set', 'Lump sum'].map((u) => <option key={u}>{u}</option>)}</select></span>
          <span><label>Qty</label><input type="number" value={manual.qty} onChange={(e) => setManual({ ...manual, qty: Number(e.target.value) })} /></span>
          <span><label>Price per UOM (₹) (Optional)</label><input type="number" value={manual.rate} onChange={(e) => setManual({ ...manual, rate: Number(e.target.value) })} /></span>
        </div>
        <div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
          <button className="btn primary" onClick={() => {
            if (!manual.material.trim()) { setError('Type the item name first.'); return; }
            setRows([...rows.filter((r) => r.material?.trim()), { id: uid(), ...manual }]);
            setManual({ material: '', specification: '', size: '', unit: 'Nos', qty: 1, rate: 0 });
            setNotice('Item added — tap Actions → Save draft or Send for Approval.');
          }}>Add item</button>
        </div>
      </>)}
      {bulkOpen && modalWrap(<>
        <div className="spread"><h2 style={{ margin: 0 }}>Add Items in Bulk</h2><button className="btn" onClick={() => setBulkOpen(false)}>✕</button></div>
        <p className="muted">Type or paste one item per line:<br /><b>Material, Specification, Size, Unit, Qty, Rate</b></p>
        <textarea rows={9} value={bulkText} onChange={(e) => setBulkText(e.target.value)}
          placeholder={'Plywood 18mm, BWP, 8 x 4, Nos, 12, 3200\nLaminate, Matte finish, 8 x 4, Nos, 12, 1450'} />
        <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => setBulkOpen(false)}>Cancel</button>
          <button className="btn primary" onClick={addBulk}>Add items</button>
        </div>
      </>)}
    </>);
  }

  // ---------- Technical Design home ----------
  const typeCounts = TYPES.map(([t, desc]) => ({ t, desc, n: records.filter((r) => r.type === t).length }));
  const myProjects = projects.filter((p) => p.data?.owner === actor || p.data?.owner === profile?.email);
  const units = [...new Set(records.flatMap((r) => (r.rows || []).map((x) => x.unit).filter(Boolean)))];

  return (<>
    <div className="row" style={{ marginBottom: 18, borderBottom: '1px solid var(--border)', paddingBottom: 0, gap: 26 }}>
      {[['dashboard', '▦ Dashboard'], ['boms', '▤ BOMs'], ['catalog', '⬡ Item Catalog'], ['master', '▦ Master Data']].map(([k, label]) => (
        <button key={k} onClick={() => setSub(k)} style={{
          background: 'none', border: 'none', cursor: 'pointer', padding: '10px 2px', fontSize: 15,
          fontWeight: sub === k ? 800 : 600, color: sub === k ? '#ff5c8a' : 'var(--muted)',
          borderBottom: sub === k ? '3px solid #e53935' : '3px solid transparent',
        }}>{label}{k === 'boms' && pending.length > 0 && <span style={{ background: '#ff9800', color: '#111', borderRadius: 99, padding: '1px 8px', marginLeft: 7, fontSize: 12, fontWeight: 800 }}>{pending.length}</span>}</button>
      ))}
    </div>

    {sub === 'catalog' && <div className="card">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <span style={{ flex: 2, minWidth: 240 }}><label>Search catalog</label>
          <input placeholder="🔍 Name, SKU, article number, brand, dimensions…" value={catSearch}
            onChange={(e) => { setCatSearch(e.target.value); setCatPage(1); }} /></span>
        <span style={{ flex: 1, minWidth: 150 }}><label>Search in</label>
          <select value={catSearchIn} onChange={(e) => setCatSearchIn(e.target.value)}>
            {['Everything', 'SKU / article number', 'Item name', 'Brand', 'Manufacturer', 'Vendor', 'Description', 'Material type', 'Dimensions', 'HSN code'].map((o) => <option key={o}>{o}</option>)}
          </select></span>
        <span style={{ flex: 1, minWidth: 150 }}><label>Match</label>
          <select value={catMatch} onChange={(e) => setCatMatch(e.target.value)}>
            {['All words', 'Any words', 'Exact phrase', 'Exact field value'].map((o) => <option key={o}>{o}</option>)}
          </select></span>
        <label className="btn" style={{ borderRadius: 99, padding: '13px 22px', cursor: 'pointer' }}>⬆ Import Items
          <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }}
            onChange={(e) => { if (e.target.files[0]) importCatalogItems(e.target.files[0]); e.target.value = ''; }} /></label>
        <button className="btn primary" style={{ borderRadius: 99, padding: '13px 24px' }}
          onClick={() => openItemModal('add', null)}>+ Add Item</button>
        {isAdmin && catalogItems.length > 0 && (
          <button className="btn" style={{ borderRadius: 99, padding: '13px 22px', color: '#ff5c8a', borderColor: '#ff5c8a' }}
            onClick={deleteAllItems}>🗑 Delete all items</button>)}
      </div>
      <div className="row" style={{ marginTop: 18, alignItems: 'flex-end' }}>
        {[['category', 'Category', catFilterCategory, setCatFilterCategory,
            categories.map((c) => [c.name, c.name, catalogItems.filter((it) => it.category === c.name).length])],
          ['material', 'Material type', catFilterMaterial, setCatFilterMaterial,
            materialTypes.map((m) => [m.code, m.name, catalogItems.filter((it) => it.materialType === m.name).length])],
          ['brand', 'Brand', catFilterBrand, setCatFilterBrand,
            [...new Set(allBrands)].map((b) => [b, b, catalogItems.filter((it) => it.brand === b).length])],
        ].map(([key, label, value, setter, options]) => (
          <span key={key} data-popup style={{ position: 'relative' }}>
            <button className="btn" style={{ borderRadius: 99, padding: '12px 20px', fontWeight: 700 }}
              onClick={() => { setOpenFilter(openFilter === key ? null : key); setFilterSearch(''); }}>
              {label}: {value || 'All'} ▾</button>
            {openFilter === key && <>
              <span className="card-menu-list" style={{ position: 'absolute', left: 0, top: 'calc(100% + 8px)', zIndex: 121, width: 280, display: 'block', padding: 12 }}>
                <input autoFocus placeholder={`Search ${label.toLowerCase()}…`} value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)} />
                <span style={{ display: 'block', maxHeight: 300, overflow: 'auto', marginTop: 8 }}>
                  {options.filter(([display, val]) => `${display} ${val}`.toLowerCase().includes(filterSearch.toLowerCase()))
                    .map(([display, val, count]) => (
                      <button key={val} onClick={() => { setter(val); setOpenFilter(null); }}
                        style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 10, background: 'none', border: 'none',
                          color: value === val ? '#ff5c8a' : 'var(--text)', cursor: 'pointer', padding: '8px 6px', fontSize: 14, textAlign: 'left' }}>
                        <span>○ {display}</span><span className="muted">{count}</span>
                      </button>))}
                </span>
                <button style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: '8px 6px', fontSize: 13 }}
                  onClick={() => { setter(''); setOpenFilter(null); }}>Clear {label.toLowerCase()}</button>
              </span>
            </>}
          </span>))}
        <span><label>Standard</label>
          <select value={catStandard} onChange={(e) => setCatStandard(e.target.value)}>
            {['All items', 'Standard items', 'Custom items'].map((o) => <option key={o}>{o}</option>)}
          </select></span>
        <button className="btn" style={{ borderRadius: 99, padding: '12px 20px', fontWeight: 700 }}
          onClick={() => setCatMoreOpen(!catMoreOpen)}>More filters ▾</button>
      </div>
      {catMoreOpen && <div style={{ marginTop: 16 }}>
        <div className="row">
          <select style={{ width: 'auto', borderRadius: 99, padding: '12px 18px', fontWeight: 700 }} value={catFilterVendor}
            onChange={(e) => setCatFilterVendor(e.target.value)}>
            <option value="">Vendor: All</option>
            {vendors.map((v) => <option key={v.code} value={v.name}>Vendor: {v.name}</option>)}
          </select>
          <select style={{ width: 'auto', borderRadius: 99, padding: '12px 18px', fontWeight: 700 }} value={catFilterManufacturer}
            onChange={(e) => setCatFilterManufacturer(e.target.value)}>
            <option value="">Manufacturer: All</option>
            {manufacturers.map((m) => <option key={m.code} value={m.name}>Manufacturer: {m.name}</option>)}
          </select>
          <select style={{ width: 'auto', borderRadius: 99, padding: '12px 18px', fontWeight: 700 }} value={catFilterUom}
            onChange={(e) => setCatFilterUom(e.target.value)}>
            <option value="">Base UOM: All</option>
            {uoms.map((u) => <option key={u.code} value={u.code}>Base UOM: {u.code}</option>)}
          </select>
          <span><label>Status</label>
            <select value={catFilterStatus} onChange={(e) => setCatFilterStatus(e.target.value)}>
              {['All items', 'Active', 'Inactive'].map((o) => <option key={o}>{o}</option>)}
            </select></span>
          <span><label>Duplicates</label>
            <select value={catFilterDuplicates} onChange={(e) => setCatFilterDuplicates(e.target.value)}>
              {['All items', 'Duplicates only', 'No duplicates'].map((o) => <option key={o}>{o}</option>)}
            </select></span>
          <span><label>Companions</label>
            <select value={catFilterCompanions} onChange={(e) => setCatFilterCompanions(e.target.value)}>
              {['All items', 'With companions'].map((o) => <option key={o}>{o}</option>)}
            </select></span>
          <span><label>Missing fields</label>
            <select value={catFilterMissing} onChange={(e) => setCatFilterMissing(e.target.value)}>
              {['All', 'Missing SKU', 'Missing Brand', 'Missing Vendor', 'Missing Dimensions', 'Missing Rate', 'Missing HSN code']
                .map((o) => <option key={o}>{o}</option>)}
            </select></span>
        </div>
        <div className="grid" style={{ marginTop: 16 }}>
          {[['length', 'Length'], ['width', 'Width'], ['thickness', 'Thickness']].map(([key, label]) => (
            <span key={key} style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 14 }}>
              <b>{label}</b>
              <span className="row" style={{ marginTop: 10, flexWrap: 'nowrap' }}>
                <span style={{ flex: 1 }}><label>{label.toLowerCase()} match</label>
                  <select value={dimFilters[key].match}
                    onChange={(e) => setDimFilters({ ...dimFilters, [key]: { ...dimFilters[key], match: e.target.value } })}>
                    {['Exactly', 'At least', 'At most'].map((o) => <option key={o}>{o}</option>)}
                  </select></span>
                <span style={{ flex: 1 }}><label>{label.toLowerCase()} unit</label>
                  <select value={dimFilters[key].unit}
                    onChange={(e) => setDimFilters({ ...dimFilters, [key]: { ...dimFilters[key], unit: e.target.value } })}>
                    {['mm', 'ft', 'm'].map((o) => <option key={o}>{o}</option>)}
                  </select></span>
              </span>
              <input style={{ marginTop: 10 }} placeholder="Any value" value={dimFilters[key].value}
                onChange={(e) => setDimFilters({ ...dimFilters, [key]: { ...dimFilters[key], value: e.target.value } })} />
            </span>))}
        </div>
        <p className="muted" style={{ marginTop: 10 }}>Dimensions convert between units. Unless catalog values use mm; missing or unrecognized dimensions do not match. Selecting several missing fields requires all of them to be missing.</p>
      </div>}
      <div className="spread" style={{ marginTop: 20, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
        <span>
          <b>{visibleItems.length} of {catalogItems.length} items</b> <span className="muted">· Showing {visibleItems.length ? (catPageSafe - 1) * CAT_PAGE_SIZE + 1 : 0}–{Math.min(visibleItems.length, catPageSafe * CAT_PAGE_SIZE)} · Page {catPageSafe} of {catPageCount}</span>
          {(() => {
            const chips = [
              catSearch.trim() && ['Search', catSearch, () => setCatSearch('')],
              catFilterCategory && ['Category', catFilterCategory, () => setCatFilterCategory('')],
              catFilterMaterial && ['Material type', catFilterMaterial, () => setCatFilterMaterial('')],
              catFilterBrand && ['Brand', catFilterBrand, () => setCatFilterBrand('')],
              catStandard !== 'All items' && ['Standard', catStandard, () => setCatStandard('All items')],
              catFilterManufacturer && ['Manufacturer', catFilterManufacturer, () => setCatFilterManufacturer('')],
              catFilterUom && ['UOM', catFilterUom, () => setCatFilterUom('')],
              catFilterVendor && ['Vendor', catFilterVendor, () => setCatFilterVendor('')],
              catFilterStatus !== 'All items' && ['Status', catFilterStatus, () => setCatFilterStatus('All items')],
              catFilterDuplicates !== 'All items' && ['Duplicates', catFilterDuplicates, () => setCatFilterDuplicates('All items')],
              catFilterCompanions !== 'All items' && ['Companions', catFilterCompanions, () => setCatFilterCompanions('All items')],
              catFilterMissing !== 'All' && ['Missing', catFilterMissing, () => setCatFilterMissing('All')],
            ].filter(Boolean);
            if (!chips.length) return null;
            const clearAll = () => { setCatSearch(''); setCatFilterCategory(''); setCatFilterMaterial(''); setCatFilterBrand('');
              setCatStandard('All items'); setCatFilterManufacturer(''); setCatFilterUom(''); setCatFilterVendor('');
              setCatFilterStatus('All items'); setCatFilterDuplicates('All items'); setCatFilterCompanions('All items');
              setCatFilterMissing('All'); setCatPage(1);
              setDimFilters({ length: { match: 'Exactly', unit: 'mm', value: '' },
                width: { match: 'Exactly', unit: 'mm', value: '' }, thickness: { match: 'Exactly', unit: 'mm', value: '' } }); };
            return (<span className="row" style={{ marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
              {chips.map(([label, value, clear]) => (
                <span key={label} className="chip" style={{ margin: 0, padding: '8px 14px', fontWeight: 600 }}>
                  {label}: {value}
                  <button title={`Clear ${label}`} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', marginLeft: 8, fontWeight: 800 }}
                    onClick={() => { clear(); setCatPage(1); }}>✕</button>
                </span>))}
              <button style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontWeight: 700 }}
                onClick={clearAll}>Clear all</button>
            </span>);
          })()}
        </span>
        <span className="row" style={{ alignItems: 'flex-end' }}>
          <span><label>Sort</label>
            <select value={catSort} onChange={(e) => setCatSort(e.target.value)}>
              {['Newest first (default)', 'Best match', 'Oldest first', 'Name A–Z', 'Name Z–A', 'Rate: Low to High', 'Rate: High to Low']
                .map((o) => <option key={o}>{o}</option>)}
            </select></span>
          <span data-popup style={{ position: 'relative' }}>
            <button className="btn" style={{ borderRadius: 99, padding: '12px 20px', fontWeight: 700 }}
              onClick={() => { setCatColsOpen(!catColsOpen); setViewsOpen(false); }}>
              ▥ Columns <span className="chip" style={{ margin: '0 0 0 6px', color: '#fff', background: '#e91e63', border: 'none', fontWeight: 800 }}>{catCols.length}</span>
            </button>
            {catColsOpen && <>
              <span className="card-menu-list" style={{ position: 'absolute', right: 0, bottom: 'calc(100% + 8px)', zIndex: 121, minWidth: 230, display: 'block', padding: '10px 14px' }}>
                <small className="muted" style={{ display: 'block', marginBottom: 8 }}>Show catalog columns</small>
                {CATALOG_COLUMNS.map(([key, label]) => (
                  <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', cursor: 'pointer', fontSize: 14 }}>
                    <input type="checkbox" style={{ width: 'auto' }} checked={catCols.includes(key)}
                      onChange={(e) => setCatCols(e.target.checked ? [...catCols, key] : catCols.filter((c) => c !== key))} />
                    {label}
                  </label>))}
              </span>
            </>}
          </span>
          <span data-popup style={{ position: 'relative' }}>
            <button className="btn" style={{ borderRadius: 99, padding: '12px 20px', fontWeight: 700 }}
              onClick={() => { setViewsOpen(!viewsOpen); setCatColsOpen(false); }}>Saved views ({savedViews.length})</button>
            {viewsOpen && <>
              <span className="card-menu-list" style={{ position: 'absolute', right: 0, bottom: 'calc(100% + 8px)', zIndex: 121, minWidth: 240, display: 'block', padding: '10px 14px' }}>
                {savedViews.length === 0 && <small className="muted" style={{ display: 'block', marginBottom: 8 }}>No saved views yet.</small>}
                {savedViews.map((view) => (
                  <span key={view.name} className="spread" style={{ padding: '6px 0' }}>
                    <button style={{ background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', fontSize: 14, padding: 0 }}
                      onClick={() => applyCatalogView(view)}>{view.name}</button>
                    <button title="Delete view" style={{ background: 'none', border: 'none', color: '#ff5c8a', cursor: 'pointer' }}
                      onClick={async () => { if (!(await askDelete({ title: 'Delete View', message: `Delete saved view "${view.name}"? This cannot be undone.`, confirmLabel: 'Delete View' }))) return; const next = savedViews.filter((v) => v.name !== view.name);
                        setSavedViews(next); localStorage.setItem('ji-catalog-views', JSON.stringify(next)); }}>🗑</button>
                  </span>))}
                <button className="btn primary" style={{ width: '100%', marginTop: 10 }} onClick={saveCatalogView}>+ Save current view</button>
              </span>
            </>}
          </span>
        </span>
      </div>
      <div style={{ overflowX: 'auto', marginTop: 14 }}><table><thead><tr>
        {CATALOG_COLUMNS.filter(([key]) => catCols.includes(key)).map(([key, label]) => <th key={key}>{label}</th>)}
        <th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
        <tbody>{visibleItems.length === 0
          ? <tr><td colSpan={catCols.length + 1} className="muted" style={{ textAlign: 'center', padding: 28 }}>
              {catalogItems.length === 0
                ? <>No items in catalog yet. Tap + Add Item or Import Items.</>
                : <span style={{ display: 'block', padding: '18px 0' }}>
                    <span style={{ display: 'block', fontSize: 42, opacity: .5 }}>⬡</span>
                    <b style={{ color: 'var(--text)', fontSize: 17 }}>No items found</b>
                    <span style={{ display: 'block', margin: '6px 0 14px' }}>Try adjusting your search or filters</span>
                    <button className="btn" style={{ borderRadius: 99, padding: '10px 22px' }}
                      onClick={() => { setCatSearch(''); setCatFilterCategory(''); setCatFilterMaterial(''); setCatFilterBrand(''); }}>
                      Clear filters</button>
                  </span>}</td></tr>
          : pagedItems.map((item) => <tr key={item.id}>
              {CATALOG_COLUMNS.filter(([key]) => catCols.includes(key)).map(([key]) => (
                <td key={key}>{key === 'image' ? '⬡'
                  : key === 'sku' ? <span style={{ color: '#ff5c8a', fontWeight: 600 }}>{item.sku || '-'}</span>
                  : key === 'article' ? <span style={{ color: '#ff9800', fontWeight: 600 }}>{item.article || '-'}</span>
                  : key === 'status' ? <span className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                      <button title={(item.status || 'Active') === 'Active' ? 'Make Inactive' : 'Make Active'}
                        onClick={() => toggleItemField(item, 'status', (item.status || 'Active') === 'Active' ? 'Inactive' : 'Active',
                          `${item.name} is now ${(item.status || 'Active') === 'Active' ? 'Inactive' : 'Active'}.`)}
                        style={{ width: 44, height: 24, borderRadius: 99, border: 'none', cursor: 'pointer', position: 'relative',
                          background: (item.status || 'Active') === 'Active' ? '#e53935' : 'var(--card2)' }}>
                        <span style={{ position: 'absolute', top: 3, width: 18, height: 18, borderRadius: '50%', background: '#fff',
                          left: (item.status || 'Active') === 'Active' ? 23 : 3 }} />
                      </button>
                      <span style={{ color: (item.status || 'Active') === 'Active' ? '#00c9a7' : 'var(--muted)', fontWeight: 600 }}>
                        {item.status || 'Active'}</span>
                    </span>
                  : key === 'rate' ? (item.rate ? inr(item.rate) : <span className="muted">-</span>)
                  : (item[key] || <span className="muted">-</span>)}</td>))}
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                <button title="View item" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 16, cursor: 'pointer', padding: '4px 6px' }}
                  onClick={() => setItemDetail(item)}>👁</button>
                <button title="Edit item" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 6px' }}
                  onClick={() => openItemModal('edit', item)}>✎</button>
                <button title={item.favourite ? 'Remove favourite' : 'Mark favourite'}
                  style={{ background: 'none', border: 'none', color: item.favourite ? '#ffc107' : 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 6px' }}
                  onClick={() => toggleItemField(item, 'favourite', !item.favourite,
                    item.favourite ? `${item.name} removed from favourites.` : `${item.name} marked favourite ⭐`)}>☆</button>
                <button title="Delete item" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                  onClick={() => deleteItem(item)}>🗑</button>
              </td></tr>)}
        </tbody></table></div>
      {visibleItems.length > CAT_PAGE_SIZE && (
        <div className="spread" style={{ marginTop: 16, flexWrap: 'wrap', gap: 10 }}>
          <span className="muted">Showing {(catPageSafe - 1) * CAT_PAGE_SIZE + 1}–{Math.min(visibleItems.length, catPageSafe * CAT_PAGE_SIZE)} of {visibleItems.length} items · 50 per page</span>
          <span className="row">
            <button className="btn" disabled={catPageSafe <= 1} onClick={() => setCatPage(catPageSafe - 1)}>← Previous</button>
            {Array.from({ length: catPageCount }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === catPageCount || Math.abs(n - catPageSafe) <= 2)
              .map((n) => (
                <button key={n} className={n === catPageSafe ? 'btn primary' : 'btn'} onClick={() => setCatPage(n)}>{n}</button>))}
            <button className="btn" disabled={catPageSafe >= catPageCount} onClick={() => setCatPage(catPageSafe + 1)}>Next →</button>
          </span>
        </div>)}
      {itemModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)', zIndex: 130 }} onClick={() => setItemModal(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 'min(560px,100vw)', background: 'var(--card)', borderLeft: '1px solid var(--border)', overflowY: 'auto', boxShadow: '-30px 0 80px rgba(0,0,0,.55)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '24px 26px 10px' }}>
              <div className="spread" style={{ alignItems: 'flex-start' }}>
                <span><h2 style={{ margin: 0, fontSize: 22 }}>{itemModal.mode === 'add' ? 'Create New Catalog Item' : 'Edit Catalog Item'}</h2>
                  <p className="muted" style={{ margin: '8px 0 0', lineHeight: 1.5 }}>Add a new item to your Technical Design catalog. The SKU will be auto-generated based on the category, material type, and size.</p></span>
                <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setItemModal(null)}>✕</button>
              </div>

              {itemModal.mode === 'add' && itemDraftRestored && (
                <div className="spread" style={{ marginTop: 16, padding: '12px 16px', borderRadius: 12, border: '1px solid #00c9a7', background: 'rgba(0,201,167,.10)' }}>
                  <small>Draft restored from your last session. Re-attach the image if needed.</small>
                  <button type="button" className="btn" style={{ border: 'none', background: 'transparent', color: '#00c9a7', fontWeight: 700 }}
                    onClick={() => { setItemForm(blankItem); setItemDraftRestored(false);
                      try { localStorage.removeItem('ji-catalog-item-draft'); } catch { /* ignore */ } }}>Start fresh</button>
                </div>)}
              <div style={{ display: 'grid', gap: 18, marginTop: 22 }}>
                <span style={{ position: 'relative' }} data-popup>
                  <label>SKU Category <span style={{ color: '#e91e63' }}>*</span></label>
                  <button type="button" className="btn" style={{ width: '100%', textAlign: 'left', borderRadius: 12, padding: '13px 14px', fontWeight: 400 }}
                    onClick={() => { setSkuCatOpen(!skuCatOpen); setMatTypeOpen(false); setSkuCatSearch(''); }}>
                    {itemForm.category ? `${itemForm.category} (${categories.find((c) => c.name === itemForm.category)?.code || ''})` : 'Select SKU category'}
                    <span style={{ float: 'right' }}>⌄</span>
                  </button>
                  {skuCatOpen && (
                    <span className="card" style={{ position: 'absolute', zIndex: 96, left: 0, right: 0, top: '100%', marginTop: 6, padding: 0, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.55)', display: 'block' }}>
                      <span style={{ display: 'block', padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                        <input autoFocus value={skuCatSearch} placeholder="🔍 Search..." style={{ border: 'none', background: 'transparent', padding: '6px 2px', fontSize: 15 }}
                          onChange={(e) => setSkuCatSearch(e.target.value)} />
                      </span>
                      <span style={{ display: 'block', maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}>
                        {categories.filter((c) => !skuCatSearch || `${c.name} ${c.code}`.toLowerCase().includes(skuCatSearch.toLowerCase()))
                          .map((c) => (
                            <button key={c.code} type="button"
                              style={{ display: 'block', width: '100%', textAlign: 'left', background: itemForm.category === c.name ? 'rgba(233,30,99,.14)' : 'transparent', border: 'none', color: 'var(--text)', padding: '12px 18px', fontSize: 15, cursor: 'pointer' }}
                              onClick={() => { const stillValid = materialTypes.some((m) => m.name === itemForm.materialType && m.category === c.name);
                                setItemForm({ ...itemForm, category: c.name, materialType: stillValid ? itemForm.materialType : '' });
                                setSkuCatOpen(false); setMatTypeSearch(''); }}>
                              {itemForm.category === c.name ? '✓ ' : ''}{c.name} ({c.code})
                            </button>))}
                      </span>
                    </span>)}
                </span>

                <span style={{ position: 'relative' }} data-popup>
                  <label>Material Type <span style={{ color: '#e91e63' }}>*</span></label>
                  <button type="button" className="btn" disabled={!itemForm.category}
                    style={{ width: '100%', textAlign: 'left', borderRadius: 12, padding: '13px 14px', fontWeight: 400 }}
                    onClick={() => { setMatTypeOpen(!matTypeOpen); setSkuCatOpen(false); setMatTypeSearch(''); }}>
                    {itemForm.materialType
                      ? `${itemForm.materialType} (${materialTypes.find((m) => m.name === itemForm.materialType)?.code || ''})`
                      : !itemForm.category ? 'Select SKU Category first'
                      : materialTypes.some((m) => m.category === itemForm.category) ? 'Select material type'
                      : `No Material Type for ${itemForm.category} — item can be created directly`}
                    <span style={{ float: 'right' }}>⌄</span>
                  </button>
                  {matTypeOpen && itemForm.category && (() => {
                    const options = materialTypes.filter((m) => m.category === itemForm.category)
                      .filter((m) => !matTypeSearch || `${m.name} ${m.code}`.toLowerCase().includes(matTypeSearch.toLowerCase()));
                    return (<span className="card" style={{ position: 'absolute', zIndex: 95, left: 0, right: 0, top: '100%', marginTop: 6, padding: 0, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.55)', display: 'block' }}>
                      <span style={{ display: 'block', padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                        <input autoFocus value={matTypeSearch} placeholder="🔍 Search..." style={{ border: 'none', background: 'transparent', padding: '6px 2px', fontSize: 15 }}
                          onChange={(e) => setMatTypeSearch(e.target.value)} />
                      </span>
                      <span style={{ display: 'block', maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}>
                        {options.length === 0
                          ? <small className="muted" style={{ display: 'block', padding: '10px 18px' }}>No material types for {itemForm.category}. Add in Master Data → Material Types.</small>
                          : options.map((m) => (
                            <button key={m.code} type="button"
                              style={{ display: 'block', width: '100%', textAlign: 'left', background: itemForm.materialType === m.name ? 'rgba(233,30,99,.14)' : 'transparent', border: 'none', color: 'var(--text)', padding: '12px 18px', fontSize: 15, cursor: 'pointer' }}
                              onClick={() => { setItemForm({ ...itemForm, materialType: m.name }); setMatTypeOpen(false); }}>
                              {itemForm.materialType === m.name ? '✓ ' : ''}{m.name} ({m.code})
                            </button>))}
                      </span>
                    </span>);
                  })()}
                </span>

                <span><label>UOM <span style={{ color: '#e91e63' }}>*</span></label>
                  <select value={itemForm.uom} style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, uom: e.target.value })}>
                    <option value="">Select UOM</option>
                    {uoms.map((u) => <option key={u.code} value={u.code}>{u.code} — {u.name}</option>)}
                  </select></span>

                <div>
                  <label style={{ fontWeight: 700, color: 'var(--text)' }}>Vendor Packaging (Optional)</label>
                  <p className="muted" style={{ margin: '4px 0 12px', lineHeight: 1.5 }}>Set this when the vendor sells in packs (e.g. a box of 500 screws). Stock stays in the base UOM — order quantities are rounded up to whole packs.</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    <span><label>Purchase UOM</label>
                      <input value={itemForm.purchaseUom || ''} placeholder="e.g. Box"
                        onChange={(e) => setItemForm({ ...itemForm, purchaseUom: e.target.value })} /></span>
                    <span><label>Units per Pack</label>
                      <input type="number" value={itemForm.unitsPerPack || ''} placeholder="e.g. 500"
                        onChange={(e) => setItemForm({ ...itemForm, unitsPerPack: e.target.value })} /></span>
                    <span><label>Min Order Qty</label>
                      <input type="number" value={itemForm.minOrderQty || ''} placeholder="In base units"
                        onChange={(e) => setItemForm({ ...itemForm, minOrderQty: e.target.value })} /></span>
                  </div>
                </div>

                <span style={{ position: 'relative' }} data-popup><label>Dimension</label>
                  <button type="button" className="btn" style={{ width: '100%', textAlign: 'left', borderRadius: 12, padding: '13px 14px', fontWeight: 400 }}
                    onClick={() => { setItemFieldOpen(itemFieldOpen === 'dimension' ? '' : 'dimension'); setItemFieldSearch(''); }}>
                    {itemForm.dimensions || 'Select dimension (optional)'}<span style={{ float: 'right' }}>⌄</span>
                  </button>
                  {itemFieldOpen === 'dimension' && (
                    <span className="card" style={{ position: 'absolute', zIndex: 95, left: 0, right: 0, top: '100%', marginTop: 6, padding: 0, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.55)', display: 'block' }}>
                      <span style={{ display: 'block', padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                        <input autoFocus value={itemFieldSearch} placeholder="🔍 Search dimension..." style={{ border: 'none', background: 'transparent', padding: '6px 2px', fontSize: 15 }}
                          onChange={(e) => setItemFieldSearch(e.target.value)} />
                      </span>
                      <span style={{ display: 'block', maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}>
                        {dimensions.filter((d) => !itemFieldSearch || d.name.toLowerCase().includes(itemFieldSearch.toLowerCase()))
                          .map((d) => (
                            <button key={d.name} type="button"
                              style={{ display: 'block', width: '100%', textAlign: 'left', background: itemForm.dimensions === d.name ? 'rgba(233,30,99,.14)' : 'transparent', border: 'none', color: 'var(--text)', padding: '10px 18px', fontSize: 15, cursor: 'pointer' }}
                              onClick={() => { setItemForm({ ...itemForm, dimensions: d.name, thickness: d.thickness || itemForm.thickness }); setItemFieldOpen(''); }}>
                              {itemForm.dimensions === d.name ? '✓ ' : ''}{d.name}
                              {(d.length || d.width || d.thickness) && <small className="muted" style={{ display: 'block', marginTop: 2 }}>
                                {[d.length && `L ${d.length}`, d.width && `W ${d.width}`, d.thickness && `T ${d.thickness}`].filter(Boolean).join(' · ')}</small>}
                            </button>))}
                      </span>
                    </span>)}
                </span>

                <span><label>Item Name <span style={{ color: '#e91e63' }}>*</span></label>
                  <input value={itemForm.name} placeholder="Enter item name" style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} /></span>

                <span><label>Article No</label>
                  <input value={itemForm.article} placeholder="Enter article/part number (optional)" style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, article: e.target.value })} /></span>

                {itemModal.mode === 'edit' && <span><label>SKU</label>
                  <input value={itemForm.sku} placeholder="Auto-generated" style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} /></span>}

                <span style={{ position: 'relative' }} data-popup><label>Manufacturer</label>
                  <button type="button" className="btn" style={{ width: '100%', textAlign: 'left', borderRadius: 12, padding: '13px 14px', fontWeight: 400 }}
                    onClick={() => { setItemFieldOpen(itemFieldOpen === 'manufacturer' ? '' : 'manufacturer'); setItemFieldSearch(''); }}>
                    {itemForm.manufacturer || 'Select manufacturer'}<span style={{ float: 'right' }}>⌄</span>
                  </button>
                  {itemFieldOpen === 'manufacturer' && (
                    <span className="card" style={{ position: 'absolute', zIndex: 95, left: 0, right: 0, top: '100%', marginTop: 6, padding: 0, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.55)', display: 'block' }}>
                      <span style={{ display: 'block', padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                        <input autoFocus value={itemFieldSearch} placeholder="🔍 Search manufacturer..." style={{ border: 'none', background: 'transparent', padding: '6px 2px', fontSize: 15 }}
                          onChange={(e) => setItemFieldSearch(e.target.value)} />
                      </span>
                      <span style={{ display: 'block', maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}>
                        {manufacturers.filter((m) => !itemFieldSearch || m.name.toLowerCase().includes(itemFieldSearch.toLowerCase()))
                          .map((m) => (
                            <button key={m.code} type="button"
                              style={{ display: 'block', width: '100%', textAlign: 'left', background: itemForm.manufacturer === m.name ? 'rgba(233,30,99,.14)' : 'transparent', border: 'none', color: 'var(--text)', padding: '12px 18px', fontSize: 15, cursor: 'pointer' }}
                              onClick={() => { setItemForm({ ...itemForm, manufacturer: m.name, brand: '' }); setItemFieldOpen(''); }}>
                              {itemForm.manufacturer === m.name ? '✓ ' : ''}{m.name}
                            </button>))}
                      </span>
                    </span>)}
                </span>

                <span style={{ position: 'relative' }} data-popup><label>Brand</label>
                  <button type="button" className="btn" style={{ width: '100%', textAlign: 'left', borderRadius: 12, padding: '13px 14px', fontWeight: 400 }}
                    onClick={() => { setItemFieldOpen(itemFieldOpen === 'brand' ? '' : 'brand'); setItemFieldSearch(''); }}>
                    {itemForm.brand || 'Select brand'}<span style={{ float: 'right' }}>⌄</span>
                  </button>
                  {itemFieldOpen === 'brand' && (
                    <span className="card" style={{ position: 'absolute', zIndex: 95, left: 0, right: 0, top: '100%', marginTop: 6, padding: 0, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.55)', display: 'block' }}>
                      <span style={{ display: 'block', padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                        <input autoFocus value={itemFieldSearch} placeholder="🔍 Search brand..." style={{ border: 'none', background: 'transparent', padding: '6px 2px', fontSize: 15 }}
                          onChange={(e) => setItemFieldSearch(e.target.value)} />
                      </span>
                      <span style={{ display: 'block', maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}>
                        {(itemForm.manufacturer
                          ? (manufacturers.find((m) => m.name === itemForm.manufacturer)?.brands || []).map((b) => b.name)
                          : [...new Set(allBrands)])
                          .filter((b) => !itemFieldSearch || b.toLowerCase().includes(itemFieldSearch.toLowerCase()))
                          .map((b) => (
                            <button key={b} type="button"
                              style={{ display: 'block', width: '100%', textAlign: 'left', background: itemForm.brand === b ? 'rgba(233,30,99,.14)' : 'transparent', border: 'none', color: 'var(--text)', padding: '12px 18px', fontSize: 15, cursor: 'pointer' }}
                              onClick={() => { setItemForm({ ...itemForm, brand: b }); setItemFieldOpen(''); }}>
                              {itemForm.brand === b ? '✓ ' : ''}{b}
                            </button>))}
                      </span>
                    </span>)}
                </span>

                <div>
                  <label>Companion Items</label>
                  <p className="muted" style={{ margin: '4px 0 10px', lineHeight: 1.5 }}>Items that are usually ordered together with this item.</p>
                  {(itemForm.companions || []).length > 0 && <div className="row" style={{ marginBottom: 10 }}>
                    {(itemForm.companions || []).map((name) => (
                      <span key={name} className="chip" style={{ margin: 0 }}>{name}
                        <button type="button" title="Remove companion" style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', marginLeft: 6 }}
                          onClick={() => setItemForm({ ...itemForm, companions: itemForm.companions.filter((x) => x !== name) })}>✕</button>
                      </span>))}
                  </div>}
                  <select value="" style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => { if (e.target.value) setItemForm({ ...itemForm, companions: [...new Set([...(itemForm.companions || []), e.target.value])] }); }}>
                    <option value="">{catalogItems.filter((it) => it.id !== itemModal.originalId).length ? '+ Add companion item' : 'No other catalog items yet'}</option>
                    {catalogItems.filter((it) => it.id !== itemModal.originalId && !(itemForm.companions || []).includes(it.name))
                      .map((it) => <option key={it.id} value={it.name}>{it.name}{it.sku ? ` (${it.sku})` : ''}</option>)}
                  </select>
                </div>

                <div>
                  <label>Preferred Vendors (Optional)</label>
                  {(itemForm.preferredVendors || []).map((name, vi) => (
                    <div key={vi} className="row" style={{ marginBottom: 10, flexWrap: 'nowrap' }}>
                      <select value={name} style={{ borderRadius: 12, padding: '13px 14px', flex: 1 }}
                        onChange={(e) => setItemForm({ ...itemForm, preferredVendors: itemForm.preferredVendors.map((x, i) => i === vi ? e.target.value : x) })}>
                        <option value="">Select vendor</option>
                        {vendors.map((v) => <option key={v.code} value={v.name}>{v.name}</option>)}
                      </select>
                      <button type="button" className="btn danger" title="Remove vendor"
                        onClick={() => setItemForm({ ...itemForm, preferredVendors: itemForm.preferredVendors.filter((_, i) => i !== vi) })}>✕</button>
                    </div>))}
                  <button type="button" className="btn" style={{ borderRadius: 99 }}
                    onClick={() => setItemForm({ ...itemForm, preferredVendors: [...(itemForm.preferredVendors || []), ''] })}>+ Add vendor</button>
                  {vendors.length === 0 && <small className="muted" style={{ display: 'block', marginTop: 8 }}>No vendors yet — add in Master Data → Vendors.</small>}
                </div>

                <span><label>Vendor</label>
                  <select value={itemForm.vendor} style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, vendor: e.target.value })}>
                    <option value="">Select vendor (optional)</option>
                    {vendors.map((v) => <option key={v.code} value={v.name}>{v.name}</option>)}
                  </select></span>

                <span><label>GST Rate (%) <span style={{ color: '#e91e63' }}>*</span></label>
                  <select value={itemForm.gstRate ?? ''} style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, gstRate: e.target.value })}>
                    <option value="">Select GST rate</option>
                    {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                  </select>
                  <small className="muted" style={{ display: 'block', marginTop: 6 }}>Indian GST rate applicable to this item</small></span>

                <span><label>HSN/SAC Code</label>
                  <input value={itemForm.hsn || ''} placeholder="e.g. 9403 or 996511" style={{ borderRadius: 12, padding: '13px 14px' }}
                    onChange={(e) => setItemForm({ ...itemForm, hsn: e.target.value })} />
                  <small className="muted" style={{ display: 'block', marginTop: 6 }}>4–8 digit code for GST classification</small></span>

                <span><label>Description</label>
                  <textarea rows={3} value={itemForm.description} placeholder="Enter description (optional)"
                    onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} /></span>

                <div>
                  <label>Item Image</label>
                  <div style={{ border: '1px dashed var(--border)', borderRadius: 14, padding: '26px 16px', textAlign: 'center' }}>
                    {itemForm.image
                      ? <><img src={itemForm.image} alt="Item" style={{ maxWidth: 180, maxHeight: 140, borderRadius: 10, display: 'block', margin: '0 auto 12px' }} />
                          <button type="button" className="btn" style={{ borderRadius: 99 }}
                            onClick={() => setItemForm({ ...itemForm, image: '' })}>Remove Image</button></>
                      : <><div style={{ fontSize: 34, opacity: .6 }}>🖼</div>
                          <label className="btn" style={{ borderRadius: 99, display: 'inline-block', marginTop: 10, cursor: 'pointer' }}>
                            ⬆ Upload Image
                            <input type="file" accept="image/png,image/jpeg,image/gif" style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files[0]; e.target.value = '';
                                if (!file) return;
                                if (file.size > 5 * 1024 * 1024) { setError('Image is more than 5MB. Pick a smaller image.'); return; }
                                const img = new Image();
                                img.onload = () => {
                                  const scale = Math.min(1, 480 / Math.max(img.width, img.height));
                                  const canvas = document.createElement('canvas');
                                  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
                                  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                                  setItemForm((f) => ({ ...f, image: canvas.toDataURL('image/jpeg', 0.82) }));
                                  URL.revokeObjectURL(img.src);
                                };
                                img.src = URL.createObjectURL(file);
                              }} />
                          </label>
                          <small className="muted" style={{ display: 'block', marginTop: 10 }}>PNG, JPG, GIF up to 5MB</small></>}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <span><label>Thickness</label>
                    <input value={itemForm.thickness} placeholder="e.g. 18 Mm"
                      onChange={(e) => setItemForm({ ...itemForm, thickness: e.target.value })} /></span>
                  <span><label>Rate ₹</label>
                    <input type="number" value={itemForm.rate} placeholder="0"
                      onChange={(e) => setItemForm({ ...itemForm, rate: e.target.value })} /></span>
                </div>

                <div>
                  <div className="spread">
                    <span><b>Standard Item</b>
                      <small className="muted" style={{ display: 'block', marginTop: 4 }}>Mark this item as a standard item for your catalog.</small></span>
                    <button type="button" aria-label="Standard Item" aria-pressed={Boolean(itemForm.standard)}
                      onClick={() => setItemForm({ ...itemForm, standard: !itemForm.standard })}
                      style={{ width: 56, height: 32, borderRadius: 99, border: 'none', cursor: 'pointer', flex: '0 0 auto', position: 'relative',
                        background: itemForm.standard ? '#e91e63' : '#555', transition: 'background .2s' }}>
                      <span style={{ position: 'absolute', top: 4, left: itemForm.standard ? 28 : 4, width: 24, height: 24, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
                    </button>
                  </div>
                  {itemForm.standard && <span style={{ display: 'block', marginTop: 14 }}>
                    <label>Standard Item Description</label>
                    <textarea rows={2} value={itemForm.standardDescription || ''} placeholder="Describe the standard specification"
                      onChange={(e) => setItemForm({ ...itemForm, standardDescription: e.target.value })} />
                  </span>}
                </div>
              </div>
            </div>
            <div className="row" style={{ position: 'sticky', bottom: 0, marginTop: 'auto', background: 'var(--card)', borderTop: '1px solid var(--border)', padding: '16px 26px', justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 30px' }} onClick={() => setItemModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 30px' }} onClick={submitItem}>
                {itemModal.mode === 'add' ? 'Create Item' : 'Update Item'}</button>
            </div>
          </div>
        </div>)}
      {itemDetail && !itemModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setItemDetail(null)}>
          <div className="card" style={{ width: 'min(680px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{itemDetail.name}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{itemDetail.sku || 'No SKU'} · {itemDetail.status || 'Active'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setItemDetail(null)}>✕</button>
            </div>
            <div className="grid" style={{ marginTop: 18 }}>
              {[['Article No', itemDetail.article], ['Category', itemDetail.category], ['Material Type', itemDetail.materialType],
                ['Brand', itemDetail.brand], ['Manufacturer', itemDetail.manufacturer], ['Vendor', itemDetail.vendor],
                ['Dimensions', itemDetail.dimensions], ['Thickness', itemDetail.thickness], ['UOM', itemDetail.uom],
                ['Rate', itemDetail.rate ? inr(itemDetail.rate) : ''], ['HSN Code', itemDetail.hsn],
                ['Standard item', itemDetail.standard ? 'Yes' : 'No'], ['Description', itemDetail.description],
              ].map(([label, value]) => (
                <span key={label} style={{ border: '1px dashed var(--border)', borderRadius: 12, padding: '12px 14px' }}>
                  <small className="muted">{label}</small>
                  <div style={{ marginTop: 4, fontWeight: 600 }}>{value || '—'}</div>
                </span>))}
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setItemDetail(null)}>Close</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 26px' }}
                onClick={() => openItemModal('edit', itemDetail)}>✎ Edit</button>
            </div>
          </div>
        </div>)}
    </div>}

    {sub === 'master' && <div className="card">
      <div className="row" style={{ justifyContent: 'center' }}>
        <span className="row" style={{ background: 'var(--card2)', border: '1px solid var(--border)', borderRadius: 14, padding: 6, gap: 4 }}>
          {[['Categories','🏷'],['Material Types','▤'],['Manufacturers','🏭'],['Vendors','👥'],['UOMs','📐'],['Dimensions','⬡']].map(([t, icon]) =>
            <button key={t} onClick={() => setMasterSub(t)} style={{
              border: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 700, fontSize: 14.5, cursor: 'pointer',
              background: masterSub === t ? 'rgba(229,57,53,.16)' : 'transparent',
              color: masterSub === t ? '#ff5c8a' : 'var(--muted)',
            }}>{icon} {t}</button>)}
        </span>
      </div>
      {masterSub === 'Categories' ? <>
        <div className="spread" style={{ marginTop: 20 }}>
          <p className="muted" style={{ margin: 0 }}>Manage SKU categories for inventory items</p>
          <button className="btn primary" style={{ borderRadius: 99, padding: '12px 22px' }}
            onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete categories.'); return; }
              setCatForm({ code: '', name: '', description: '', scope: '' }); setCatModal({ mode: 'add', originalCode: null }); }}>+ Add Category</button>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table><thead><tr>
          <th>Code</th><th>Name</th><th>Description</th><th>Request Scope</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{categories.map((cat) => <tr key={cat.code}>
            <td>{cat.code}</td><td>{cat.name}</td><td className="muted">{cat.description || '-'}</td>
            <td>{cat.scope ? <span className="chip" style={{ margin: 0, background: 'var(--card2)', border: 'none' }}>{cat.scope}</span> : <span className="muted">-</span>}</td>
            <td><span className="chip" style={{ margin: 0, color: '#00c9a7', background: 'rgba(0,201,167,.14)', border: 'none', fontWeight: 700 }}>{cat.status || 'Active'}</span></td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button title="Edit category" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete categories.'); return; }
                  setCatForm({ code: cat.code, name: cat.name, description: cat.description || '', scope: cat.scope || '' });
                  setCatModal({ mode: 'edit', originalCode: cat.code }); }}>✎</button>
              <button title="Delete category" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => deleteCategory(cat)}>🗑</button>
            </td></tr>)}</tbody></table></div>
        <p className="muted">{categories.length} categories</p>
      </> : masterSub === 'Material Types' ? <>
        <div className="spread" style={{ marginTop: 20 }}>
          <p className="muted" style={{ margin: 0 }}>Manage material types within categories</p>
          <button className="btn primary" style={{ borderRadius: 99, padding: '12px 22px' }}
            onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
              setMatForm({ code: '', name: '', description: '', category: '' }); setMatModal({ mode: 'add', originalCode: null }); }}>+ Add Material Type</button>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table><thead><tr>
          <th>Code</th><th>Name</th><th>Category</th><th>Description</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{materialTypes.map((mat) => <tr key={mat.code}>
            <td>{mat.code}</td><td>{mat.name}</td><td>{mat.category}</td><td className="muted">{mat.description || '-'}</td>
            <td><span className="chip" style={{ margin: 0, color: '#00c9a7', background: 'rgba(0,201,167,.14)', border: 'none', fontWeight: 700 }}>{mat.status || 'Active'}</span></td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button title="Edit material type" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
                  setMatForm({ code: mat.code, name: mat.name, description: mat.description || '', category: mat.category || '' });
                  setMatModal({ mode: 'edit', originalCode: mat.code }); }}>✎</button>
              <button title="Delete material type" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => deleteMaterialType(mat)}>🗑</button>
            </td></tr>)}</tbody></table></div>
        <p className="muted">{materialTypes.length} material types</p>
      </> : masterSub === 'Manufacturers' ? <>
        <div className="spread" style={{ marginTop: 20 }}>
          <p className="muted" style={{ margin: 0 }}>Manage manufacturers and their brands</p>
          <span className="row">
            <button className="btn" style={{ borderRadius: 99, padding: '12px 22px' }}
              onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
                setBrandForm({ code: '', name: '', description: '', manufacturer: '' });
                setBrandModal({ mode: 'add', fromCode: null, originalName: null }); }}>+ Add Brand</button>
            <button className="btn primary" style={{ borderRadius: 99, padding: '12px 22px' }}
              onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
                setMfrForm({ code: '', name: '', description: '', country: '', website: '' });
                setMfrModal({ mode: 'add', originalCode: null }); }}>+ Add Manufacturer</button>
          </span>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table><thead><tr>
          <th>Code</th><th>Manufacturer</th><th>Brands</th><th>Country</th><th>Website</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{manufacturers.map((mfr) => <tr key={mfr.code}>
            <td>{mfr.code}</td><td>{mfr.name}</td>
            <td>{(mfr.brands || []).length ? <span className="row" style={{ gap: 6 }}>
              {mfr.brands.map((b) => <span key={b.name} className="chip" style={{ margin: 0, color: '#ff5c8a', background: 'rgba(229,57,53,.14)', border: 'none' }}>
                {b.name}
                <button title="Edit brand" style={{ background: 'none', border: 'none', color: '#ff5c8a', cursor: 'pointer', padding: '0 2px' }}
                  onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
                    setBrandForm({ code: b.code || b.name, name: b.name, description: b.description || '', manufacturer: mfr.code });
                    setBrandModal({ mode: 'edit', fromCode: mfr.code, originalName: b.name }); }}>✎</button>
                <button title="Delete brand" style={{ background: 'none', border: 'none', color: '#ff5c8a', cursor: 'pointer', padding: '0 2px' }}
                  onClick={() => deleteBrand(mfr, b)}>🗑</button>
              </span>)}
            </span> : <span className="muted">No brands</span>}</td>
            <td>{mfr.country || '-'}</td>
            <td>{mfr.website && (/^https?:\/\//i.test(mfr.website.trim()) || /^[\w-]+(\.[\w-]+)+/.test(mfr.website.trim())) ? <a href={/^https?:\/\//i.test(mfr.website.trim()) ? mfr.website.trim() : `https://${mfr.website.trim()}`} target="_blank" rel="noreferrer">{mfr.website}</a> : <span className="muted">{mfr.website || '-'}</span>}</td>
            <td><span className="chip" style={{ margin: 0, color: '#00c9a7', background: 'rgba(0,201,167,.14)', border: 'none', fontWeight: 700 }}>{mfr.status || 'Active'}</span></td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button title="Edit manufacturer" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => { if (!isAdmin) { setError('Only Admin can add, edit or delete master data.'); return; }
                  setMfrForm({ code: mfr.code, name: mfr.name, description: mfr.description || '', country: mfr.country || '', website: mfr.website || '' });
                  setMfrModal({ mode: 'edit', originalCode: mfr.code }); }}>✎</button>
              <button title="Delete manufacturer" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => deleteManufacturer(mfr)}>🗑</button>
            </td></tr>)}</tbody></table></div>
        <p className="muted">{manufacturers.length} manufacturers · {manufacturers.reduce((a, m) => a + (m.brands || []).length, 0)} brands</p>
      </> : masterSub === 'Vendors' ? <>
        <div className="spread" style={{ marginTop: 20 }}>
          <p className="muted" style={{ margin: 0 }}>Manage your vendors. Click any row for full details.</p>
          <span className="row">
            <span data-popup style={{ position: 'relative' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 20px' }} onClick={() => setVenColsOpen(!venColsOpen)}>
                ▥ Columns <span className="chip" style={{ margin: '0 0 0 6px', color: '#fff', background: '#e91e63', border: 'none', fontWeight: 800 }}>{venCols.length}</span>
              </button>
              {venColsOpen && <>
                <span className="card-menu-list" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', zIndex: 121, minWidth: 230, display: 'block', padding: '10px 14px' }}>
                  <small className="muted" style={{ display: 'block', marginBottom: 8 }}>Show vendor columns</small>
                  {VENDOR_COLUMNS.map(([key, label]) => (
                    <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', cursor: 'pointer', fontSize: 14 }}>
                      <input type="checkbox" style={{ width: 'auto' }} checked={venCols.includes(key)}
                        onChange={(e) => setVenCols(e.target.checked ? [...venCols, key] : venCols.filter((c) => c !== key))} />
                      {label}
                    </label>))}
                </span>
              </>}
            </span>
            <button className="btn primary" style={{ borderRadius: 99, padding: '12px 22px' }}
              onClick={() => openVendorModal('add', null)}>+ Add Vendor</button>
          </span>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table><thead><tr>
          {VENDOR_COLUMNS.filter(([key]) => venCols.includes(key)).map(([key, label]) => <th key={key}>{label}</th>)}
          <th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{vendors.map((ven) => <tr key={ven.code} onClick={() => setVenDetail(ven)} style={{ cursor: 'pointer' }}>
            {VENDOR_COLUMNS.filter(([key]) => venCols.includes(key)).map(([key]) =>
              <td key={key}>{ven[key] || <span className="muted">—</span>}</td>)}
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button title="Edit vendor" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={(e) => { e.stopPropagation(); openVendorModal('edit', ven); }}>✎</button>
              <button title="Delete vendor" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={(e) => { e.stopPropagation(); deleteVendor(ven); }}>🗑</button>
            </td></tr>)}</tbody></table></div>
        {vendors.length === 0
          ? <div style={{ textAlign: 'center', padding: '38px 16px' }}>
              <div style={{ fontSize: 44, opacity: .5 }}>👥</div>
              <h3>No vendors yet</h3>
              <p className="muted">Tap + Add Vendor to add your first vendor.</p>
            </div>
          : <p className="muted">{vendors.length} vendors</p>}
      </> : masterSub === 'UOMs' ? <>
        <div className="spread" style={{ marginTop: 20 }}>
          <p className="muted" style={{ margin: 0 }}>Manage units of measurement</p>
          <button className="btn primary" style={{ borderRadius: 99, padding: '12px 22px' }}
            onClick={() => openUomModal('add', null)}>+ Add UOM</button>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table><thead><tr>
          <th>Code</th><th>Name</th><th>Description</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{uoms.map((uom) => <tr key={uom.code}>
            <td>{uom.code}</td><td>{uom.name}</td><td className="muted">{uom.description || '-'}</td>
            <td><span className="chip" style={{ margin: 0, color: '#00c9a7', background: 'rgba(0,201,167,.14)', border: 'none', fontWeight: 700 }}>{uom.status || 'Active'}</span></td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button title="Edit UOM" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => openUomModal('edit', uom)}>✎</button>
              <button title="Delete UOM" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => deleteUom(uom)}>🗑</button>
            </td></tr>)}</tbody></table></div>
        <p className="muted">{uoms.length} units of measurement</p>
      </> : masterSub === 'Dimensions' ? <>
        <div className="spread" style={{ marginTop: 20 }}>
          <p className="muted" style={{ margin: 0 }}>Manage standard dimensions with length, width, and thickness (include unit in value, e.g. "18 mm", "8 ft")</p>
          <button className="btn primary" style={{ borderRadius: 99, padding: '12px 22px' }}
            onClick={() => openDimModal('add', null)}>+ Add Dimension</button>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table><thead><tr>
          <th>Name</th><th>Length</th><th>Width</th><th>Thickness</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>{dimensions.map((dim) => <tr key={dim.name}>
            <td>{dim.name}</td><td>{dim.length || <span className="muted">-</span>}</td>
            <td>{dim.width || <span className="muted">-</span>}</td>
            <td>{dim.thickness || <span className="muted">-</span>}</td>
            <td><span className="chip" style={{ margin: 0, color: '#00c9a7', background: 'rgba(0,201,167,.14)', border: 'none', fontWeight: 700 }}>{dim.status || 'Active'}</span></td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button title="Edit dimension" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => openDimModal('edit', dim)}>✎</button>
              <button title="Delete dimension" style={{ background: 'none', border: 'none', color: '#ff5c8a', fontSize: 17, cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => deleteDimension(dim)}>🗑</button>
            </td></tr>)}</tbody></table></div>
        <p className="muted">{dimensions.length} dimensions</p>
      </> : <div style={{ textAlign: 'center', padding: '42px 16px' }}>
        <div style={{ fontSize: 44, opacity: .5 }}>▦</div>
        <h3>No {masterSub.toLowerCase()} yet</h3>
        <p className="muted">Records will show here when they are added.</p>
        <button className="btn primary" onClick={() => setNotice(`Tell me the ${masterSub} details, I will add them.`)}>+ Add {masterSub.replace(/s$/, '')}</button>
      </div>}
      {catModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setCatModal(null)}>
          <div className="card" style={{ width: 'min(560px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{catModal.mode === 'add' ? 'Add Category' : 'Edit Category'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{catModal.mode === 'add' ? 'Add a new item to your master data.' : 'Update the details of this item.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setCatModal(null)}>✕</button>
            </div>
            <div style={{ marginTop: 18 }}>
              <label>Code</label>
              <input autoFocus value={catForm.code} placeholder="Enter code (e.g., WD, MDF)"
                onChange={(e) => setCatForm({ ...catForm, code: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Name</label>
              <input value={catForm.name} placeholder="Enter name"
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Description</label>
              <textarea rows={3} value={catForm.description} placeholder="Enter description (optional)"
                onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Request Scope</label>
              <select value={catForm.scope} onChange={(e) => setCatForm({ ...catForm, scope: e.target.value })}>
                <option value="">None</option><option>Maintenance</option><option>Consumable</option><option>Shop Floor</option>
              </select>
              <small className="muted">Items in this category appear in the item picker of shop floor requests with the matching scope.</small>
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setCatModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitCategory}>
                {catModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
      {matModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setMatModal(null)}>
          <div className="card" style={{ width: 'min(560px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{matModal.mode === 'add' ? 'Add Material Type' : 'Edit Material Type'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{matModal.mode === 'add' ? 'Add a new item to your master data.' : 'Update the details of this item.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setMatModal(null)}>✕</button>
            </div>
            <div style={{ marginTop: 18 }}>
              <label>Code</label>
              <input autoFocus value={matForm.code} placeholder="Enter code (e.g., WD, MDF)"
                onChange={(e) => setMatForm({ ...matForm, code: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Name</label>
              <input value={matForm.name} placeholder="Enter name"
                onChange={(e) => setMatForm({ ...matForm, name: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Description</label>
              <textarea rows={3} value={matForm.description} placeholder="Enter description (optional)"
                onChange={(e) => setMatForm({ ...matForm, description: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Category</label>
              <select value={matForm.category} onChange={(e) => setMatForm({ ...matForm, category: e.target.value })}>
                <option value="">Select category</option>
                {categories.map((c) => <option key={c.code} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setMatModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitMaterialType}>
                {matModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
      {mfrModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setMfrModal(null)}>
          <div className="card" style={{ width: 'min(560px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{mfrModal.mode === 'add' ? 'Add Manufacturer' : 'Edit Manufacturer'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{mfrModal.mode === 'add' ? 'Add a new item to your master data.' : 'Update the details of this item.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setMfrModal(null)}>✕</button>
            </div>
            <div style={{ marginTop: 18 }}>
              <label>Code</label>
              <input autoFocus value={mfrForm.code} placeholder="Enter code (e.g., WD, MDF)"
                onChange={(e) => setMfrForm({ ...mfrForm, code: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Name</label>
              <input value={mfrForm.name} placeholder="Enter name"
                onChange={(e) => setMfrForm({ ...mfrForm, name: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Description</label>
              <textarea rows={3} value={mfrForm.description} placeholder="Enter description (optional)"
                onChange={(e) => setMfrForm({ ...mfrForm, description: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Country</label>
              <input value={mfrForm.country} placeholder="Enter country (e.g., India, Germany)"
                onChange={(e) => setMfrForm({ ...mfrForm, country: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Website</label>
              <input value={mfrForm.website} placeholder="Enter website URL (e.g., https://example.com)"
                onChange={(e) => setMfrForm({ ...mfrForm, website: e.target.value })} />
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setMfrModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitManufacturer}>
                {mfrModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
      {brandModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setBrandModal(null)}>
          <div className="card" style={{ width: 'min(560px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{brandModal.mode === 'add' ? 'Add Brand' : 'Edit Brand'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{brandModal.mode === 'add' ? 'Add a new item to your master data.' : 'Update the details of this item.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setBrandModal(null)}>✕</button>
            </div>
            <div style={{ marginTop: 18 }}>
              <label>Code</label>
              <input autoFocus value={brandForm.code} placeholder="Enter code (e.g., WD, MDF)"
                onChange={(e) => setBrandForm({ ...brandForm, code: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Name</label>
              <input value={brandForm.name} placeholder="Enter name"
                onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Description</label>
              <textarea rows={3} value={brandForm.description} placeholder="Enter description (optional)"
                onChange={(e) => setBrandForm({ ...brandForm, description: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Manufacturer</label>
              <select value={brandForm.manufacturer} onChange={(e) => setBrandForm({ ...brandForm, manufacturer: e.target.value })}>
                <option value="">Select manufacturer</option>
                {manufacturers.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
              </select>
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setBrandModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitBrand}>
                {brandModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
      {venModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setVenModal(null)}>
          <div className="card" style={{ width: 'min(620px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{venModal.mode === 'add' ? 'Add Vendor' : 'Edit Vendor'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{venModal.mode === 'add' ? 'Add a new vendor to your master data.' : 'Update the details of this vendor.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setVenModal(null)}>✕</button>
            </div>
            <div className="grid" style={{ marginTop: 18 }}>
              <span><label>Code</label>
                <input value={venForm.code} placeholder="Leave blank for auto code (VEN-001)"
                  onChange={(e) => setVenForm({ ...venForm, code: e.target.value })} /></span>
              <span><label>Name *</label>
                <input autoFocus value={venForm.name} placeholder="Enter vendor name"
                  onChange={(e) => setVenForm({ ...venForm, name: e.target.value })} /></span>
              <span><label>GST Number</label>
                <input value={venForm.gst} placeholder="Enter GST number"
                  onChange={(e) => setVenForm({ ...venForm, gst: e.target.value })} /></span>
              <span><label>PAN Number</label>
                <input value={venForm.pan} placeholder="Enter PAN number"
                  onChange={(e) => setVenForm({ ...venForm, pan: e.target.value })} /></span>
              <span><label>Contact Person</label>
                <input value={venForm.contact} placeholder="Enter contact person"
                  onChange={(e) => setVenForm({ ...venForm, contact: e.target.value })} /></span>
              <span><label>Phone</label>
                <input value={venForm.phone} placeholder="Enter phone number"
                  onChange={(e) => setVenForm({ ...venForm, phone: e.target.value })} /></span>
              <span><label>Email</label>
                <input value={venForm.email} placeholder="Enter email"
                  onChange={(e) => setVenForm({ ...venForm, email: e.target.value })} /></span>
              <span><label>City</label>
                <input value={venForm.city} placeholder="Enter city"
                  onChange={(e) => setVenForm({ ...venForm, city: e.target.value })} /></span>
              <span><label>State</label>
                <input value={venForm.state} placeholder="Enter state"
                  onChange={(e) => setVenForm({ ...venForm, state: e.target.value })} /></span>
              <span><label>Payment Terms</label>
                <select value={venForm.paymentTerms} onChange={(e) => setVenForm({ ...venForm, paymentTerms: e.target.value })}>
                  <option>Due on Receipt</option><option>Net 15</option><option>Net 30</option><option>Net 45</option><option>Advance</option>
                </select></span>
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Address</label>
              <textarea rows={2} value={venForm.address} placeholder="Enter address (optional)"
                onChange={(e) => setVenForm({ ...venForm, address: e.target.value })} />
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setVenModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitVendor}>
                {venModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
      {venDetail && !venModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setVenDetail(null)}>
          <div className="card" style={{ width: 'min(620px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{venDetail.name}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{venDetail.code}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setVenDetail(null)}>✕</button>
            </div>
            <div className="grid" style={{ marginTop: 18 }}>
              {VENDOR_COLUMNS.filter(([key]) => key !== 'code' && key !== 'name').map(([key, label]) => (
                <span key={key} style={{ border: '1px dashed var(--border)', borderRadius: 12, padding: '12px 14px' }}>
                  <small className="muted">{label}</small>
                  <div style={{ marginTop: 4, fontWeight: 600 }}>{venDetail[key] || '—'}</div>
                </span>))}
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setVenDetail(null)}>Close</button>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => openVendorModal('edit', venDetail)}>✎ Edit</button>
              {isAdmin && <button className="btn" style={{ borderRadius: 99, padding: '12px 26px', color: '#ff5c8a' }}
                onClick={() => deleteVendor(venDetail)}>🗑 Delete</button>}
            </div>
          </div>
        </div>)}
      {uomModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setUomModal(null)}>
          <div className="card" style={{ width: 'min(560px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{uomModal.mode === 'add' ? 'Add Unit of Measurement' : 'Edit Unit of Measurement'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{uomModal.mode === 'add' ? 'Add a new item to your master data.' : 'Update the details of this item.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setUomModal(null)}>✕</button>
            </div>
            <div style={{ marginTop: 18 }}>
              <label>Code</label>
              <input autoFocus value={uomForm.code} placeholder="Enter code (e.g., WD, MDF)"
                onChange={(e) => setUomForm({ ...uomForm, code: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Name</label>
              <input value={uomForm.name} placeholder="Enter name"
                onChange={(e) => setUomForm({ ...uomForm, name: e.target.value })} />
            </div>
            <div style={{ marginTop: 14 }}>
              <label>Description</label>
              <textarea rows={3} value={uomForm.description} placeholder="Enter description (optional)"
                onChange={(e) => setUomForm({ ...uomForm, description: e.target.value })} />
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setUomModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitUom}>
                {uomModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
      {dimModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setDimModal(null)}>
          <div className="card" style={{ width: 'min(560px,100%)', maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <span><h2 style={{ margin: 0 }}>{dimModal.mode === 'add' ? 'Add Dimension' : 'Edit Dimension'}</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>{dimModal.mode === 'add' ? 'Add a new item to your master data.' : 'Update the details of this item.'}</p></span>
              <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 18 }} onClick={() => setDimModal(null)}>✕</button>
            </div>
            {[['Length', 'lengthValue', 'lengthUnit'], ['Width', 'widthValue', 'widthUnit'], ['Thickness', 'thicknessValue', 'thicknessUnit']].map(([label, valueKey, unitKey]) => (
              <div key={label} style={{ marginTop: 16 }}>
                <label>{label}</label>
                <span className="row" style={{ flexWrap: 'nowrap' }}>
                  <input value={dimForm[valueKey]} placeholder="Value" style={{ flex: 1 }}
                    onChange={(e) => setDimForm({ ...dimForm, [valueKey]: e.target.value })} />
                  <select value={dimForm[unitKey]} style={{ width: 130 }}
                    onChange={(e) => setDimForm({ ...dimForm, [unitKey]: e.target.value })}>
                    <option value="">Unit</option>
                    {uoms.map((u) => <option key={u.code} value={u.code}>{u.code}</option>)}
                    {!uoms.some((u) => u.code === dimForm[unitKey]) && dimForm[unitKey] &&
                      <option value={dimForm[unitKey]}>{dimForm[unitKey]}</option>}
                  </select>
                </span>
              </div>))}
            <div style={{ marginTop: 16 }}>
              <label>Description</label>
              <textarea rows={3} value={dimForm.description} placeholder="Enter description (optional)"
                onChange={(e) => setDimForm({ ...dimForm, description: e.target.value })} />
            </div>
            <div className="row" style={{ marginTop: 22, justifyContent: 'flex-end' }}>
              <button className="btn" style={{ borderRadius: 99, padding: '12px 26px' }} onClick={() => setDimModal(null)}>Cancel</button>
              <button className="btn primary" style={{ borderRadius: 99, padding: '12px 28px' }} onClick={submitDimension}>
                {dimModal.mode === 'add' ? 'Create' : 'Update'}</button>
            </div>
          </div>
        </div>)}
    </div>}

    {sub === 'boms' && <div>
      <div className="spread"><span><h1 style={{ margin: 0 }}>Bills of Materials</h1>
        <p className="muted">Find a BOM, review its approval, or continue its handoff.</p></span>
        <button className="btn primary" style={{ borderRadius: 99, padding: '13px 22px' }} onClick={openNew}>+ Create BOM</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 14 }}>
        {[['Drafts', draftRecs.length, '▤'], ['Pending approval', pending.length, '◷'], ['Ready for procurement', readyRecs.length, '⬡'], ['In procurement', inProcRecs.length, '⬡']].map(([label, n, icon]) => (
          <div key={label} className="card spread"><span><span className="muted">{label}</span><div className="big">{n}</div></span><span style={{ fontSize: 26, color: '#ff5c8a' }}>{icon}</span></div>
        ))}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="row">
          {chipBtn('all', 'All BOMs', records.length)}
          {chipBtn('mine', 'My BOMs', records.filter(isMine).length)}
          {chipBtn('drafts', 'Drafts', draftRecs.length)}
          {chipBtn('pending', 'Pending approval', pending.length)}
          {chipBtn('awaiting', 'Awaiting my approval', canApprove ? pending.length : 0)}
          {chipBtn('ready', 'Ready for procurement', readyRecs.length)}
          {chipBtn('inproc', 'In procurement', inProcRecs.length)}
          {chipBtn('archived', 'Archived / voided', archivedRecords.length)}
          {chipBtn('action', 'Needs my action', records.filter((r) => (canApprove && statusOf(r) === 'pending') || (isMine(r) && ['draft', 'rejected'].includes(statusOf(r)))).length)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14, marginTop: 18 }}>
          <span><label>Search</label><input placeholder="BOM ID, project name / code, or assignee…" value={q} onChange={(e) => setQ(e.target.value)} /></span>
          <span><label>Sort</label><select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="new">Created newest</option><option value="old">Created oldest</option></select></span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14, marginTop: 12 }}>
          <span><label>Project</label><select value={fProject} onChange={(e) => setFProject(e.target.value)}>
            <option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.client_name}</option>)}</select></span>
          <span><label>BOM type</label><select value={fType} onChange={(e) => setFType(e.target.value)}>
            <option value="">All types</option>{TYPES.map(([t]) => <option key={t}>{t}</option>)}</select></span>
          <span><label>Main or additional</label><select value={fKind} onChange={(e) => setFKind(e.target.value)}>
            <option value="">Main and additional</option><option>Main</option><option>Additional</option></select></span>
          <span><label>Assignee</label><select value={fAssignee} onChange={(e) => setFAssignee(e.target.value)}>
            <option value="">All assignees</option>{assignees.map((a) => <option key={a}>{a}</option>)}</select></span>
          <span><label>Created</label><select value={fCreated} onChange={(e) => setFCreated(e.target.value)}>
            <option value="">Any creation date</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option></select></span>
        </div>
        <div className="spread" style={{ marginTop: 16 }}>
          <button onClick={() => setAssignedMe(!assignedMe)} style={{
            border: '1px solid var(--border)', borderRadius: 99, padding: '9px 16px', fontWeight: 700, cursor: 'pointer',
            background: assignedMe ? 'linear-gradient(90deg,#e91e63,#f44336)' : 'var(--card2)', color: assignedMe ? '#fff' : 'var(--text)',
          }}>👤 Assigned to me <b>{records.filter(isMine).length}</b></button>
          <span className="row"><span className="muted">{Math.min(filtered.length, perPage)} of {filtered.length} BOMs · Showing 1–{Math.min(filtered.length, perPage)}</span>
            <label style={{ margin: 0 }}>Rows per page</label>
            <select value={perPage} onChange={(e) => setPerPage(Number(e.target.value))} style={{ width: 84 }}>
              {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}</select></span>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 8 }}><table><thead><tr>
          <th>BOM</th><th>PROJECT</th><th>TYPE</th><th>WORKFLOW / APPROVAL</th><th>REQUIRED ⇅</th><th>ITEMS</th><th>CREATED</th><th>ACTIONS</th>
        </tr></thead><tbody>
          {filtered.length === 0 ? <tr><td colSpan="8" className="muted" style={{ textAlign: 'center', padding: 30 }}>
            No BOMs here yet. Tap <b>+ Create BOM</b> and select a project.</td></tr> :
          filtered.slice(0, perPage).map((rec) => { const st = statusOf(rec); const late = daysLate(rec.required_date); return <tr key={rec.proj.id + rec.id} onClick={() => setDetail(rec)} style={{ cursor: 'pointer' }} title="Click to open BOM details">
            <td><b>{rec.code}</b><br /><PersonName profiles={data.profiles} name={rec.assignee || rec.created_by || '—'} size={24} /><small className="muted"> · Rev {rec.version || '1.0'}</small></td>
            <td><b>{rec.proj.client_name}</b><br /><small className="muted">{rec.proj.quotation_no} · {rec.proj.project_type}</small></td>
            <td>{typeChip(rec.type)}<br /><span className="chip" style={{ margin: '6px 0 0', background: 'rgba(255,152,0,.16)', color: '#ffb74d', border: 'none' }}>{rec.kind}</span></td>
            <td>{workflowOf(rec)}<br /><small className="muted">Approval: </small>{approvalChip(rec)}</td>
            <td>{rec.required_date ? fmtDate(rec.required_date) : '—'}
              {late > 0 && st !== 'draft' && <><br /><small style={{ color: '#ff7b72' }}>Overdue · {late} day{late === 1 ? '' : 's'} late</small></>}</td>
            <td>▤ {rec.rows?.length || 0}</td><td>{fmtDate(rec.created_at)}</td>
            <td><span className="row" style={{ flexWrap: 'nowrap' }}>
              <button className="btn" onClick={(e) => { e.stopPropagation(); setDetail(rec); }}>👁 Open full BOM</button>
              {(st !== 'approved' || isAdmin) && <button data-popup className="dots" title="More options" onClick={(e) => {
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                setRowMenu(rowMenu?.rec?.id === rec.id && rowMenu?.rec?.proj?.id === rec.proj.id ? null
                  : { rec, top: Math.min(r.bottom + 6, window.innerHeight - 140), left: Math.max(10, r.right - 190) });
              }}>⋮</button>}
              </span>
              {['draft', 'rejected'].includes(st) && <span className="row" style={{ marginTop: 6 }}>
                <button className="btn" onClick={(e) => { e.stopPropagation(); requestApproval(rec); }}>Request Approval</button></span>}
              {st === 'approved' && rec.workflow !== 'in_procurement' && <span className="row" style={{ marginTop: 6 }}>
                <button className="btn" onClick={(e) => { e.stopPropagation(); sendToProcurement(rec); }}>Send to procurement</button></span>}
            </td>
          </tr>; })}
        </tbody></table></div>
        <p className="muted">BOM approval is only for Admin and Technical Department Head.</p>
      </div>
    </div>}

    {sub === 'dashboard' && <>
      <div className="banner" style={{ background: 'linear-gradient(105deg,#4a3a14,#8a6a24 45%,#e53935)', color: '#fff' }}>
        <div className="spread">
          <small>✎ TECHNICAL DESIGN &nbsp;|&nbsp; {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</small>
          <button className="btn" style={{ background: '#fff', color: '#6f551d', border: 'none', borderRadius: 99, padding: '12px 22px' }} onClick={openNew}>+ New BOM</button>
        </div>
        <h1 style={{ fontFamily: 'inherit' }}>Design studio</h1>
        <p>BOMs, items, and master data at a glance</p>
        <p style={{ marginTop: 10 }}>● {pending.length} request{pending.length === 1 ? '' : 's'} wait on your approval.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 22, marginTop: 22, alignItems: 'center' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <span><b style={{ fontSize: 38 }}>{records.length}</b><br /><small>Total BOMs</small></span>
            <span><b style={{ fontSize: 38 }}>{pending.length}</b><br /><small>● Awaiting my approval</small>{pending.length > 0 && <><br /><span className="chip" style={{ marginTop: 6 }}>Action</span></>}</span>
            <span><b style={{ fontSize: 38 }}>{readyRecs.length}</b><br /><small>● Ready for Procurement</small></span>
            <span><b style={{ fontSize: 38 }}>{totalItems}</b><br /><small>Total Items</small></span>
          </div>
          <div style={{ background: 'rgba(20,10,16,.55)', borderRadius: 18, padding: 20, display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ width: 128, height: 128, borderRadius: '50%', display: 'grid', placeItems: 'center', flex: '0 0 auto',
              background: `conic-gradient(#f44336 0 ${records.length ? typeCounts[0].n / records.length * 360 : 0}deg, #ff9800 ${records.length ? typeCounts[0].n / records.length * 360 : 0}deg ${records.length ? (typeCounts[0].n + typeCounts[1].n) / records.length * 360 : 0}deg, #e91e63 ${records.length ? (typeCounts[0].n + typeCounts[1].n) / records.length * 360 : 0}deg 360deg)` }}>
              <div style={{ width: 96, height: 96, borderRadius: '50%', background: '#241016', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
                <span><b style={{ fontSize: 28 }}>{records.length}</b><br /><small>BOMs</small></span>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 190 }}>
              <small style={{ letterSpacing: 1 }}>BOM TYPE DISTRIBUTION</small>
              {typeCounts.map(({ t, desc, n }) => (
                <div key={t} className="spread" style={{ borderBottom: '1px solid rgba(255,255,255,.14)', padding: '9px 0' }}>
                  <span><b>{t === 'Modular' ? '▦' : t === 'Non-Modular' ? '▤' : '⬡'} {t}</b><br /><small style={{ opacity: .8 }}>{desc.split('→')[1]?.trim() ? 'To ' + desc.split('→')[1].trim() : desc}</small></span>
                  <span style={{ textAlign: 'right' }}><b style={{ fontSize: 20 }}>{n}</b><br /><small>{records.length ? Math.round(n / records.length * 100) : 0}%</small></span>
                </div>
              ))}
              <small style={{ opacity: .75 }}>By routing classification</small>
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h2 style={{ marginBottom: 4 }}>Approvals &amp; Procurement Handoff {pending.length > 0 && <span className="chip" style={{ margin: 0, background: 'rgba(255,152,0,.2)', color: '#ffb74d', border: 'none' }}>{pending.length} pending</span>}</h2>
        <p className="muted">Review pending BOMs and send approved BOMs to procurement</p>
        <h3>🕐 Pending Approvals</h3>
        {pending.length === 0 ? <p className="muted">No pending BOM approvals. Create a BOM above and tap Request Approval.</p> :
          pending.map((rec) => (
            <div key={rec.proj.id + rec.id} className="spread" style={{ padding: '14px 6px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 10 }}>
              <span><b>{rec.code}</b> <small className="muted">{rec.version || '1.0'}</small> {typeChip(rec.type)}{' '}
                <span className="chip" style={{ margin: 0, background: 'rgba(255,152,0,.16)', color: '#ffb74d', border: 'none' }}>{rec.kind}</span> {overdueChip(rec)}<br />
                <small className="muted">{rec.proj.client_name} · {rec.rows?.length || 0} items · Submitted by <b>{rec.approval?.by}</b> · {fmtDate(rec.approval?.when)}{rec.required_date ? ` · Required by ${fmtDate(rec.required_date)}` : ''}</small></span>
              <span className="row">
                <button className="btn" onClick={() => setDetail(rec)}>👁 View</button>
                {canApprove && <><button className="btn" style={{ color: '#ff7b72' }} onClick={() => decide(rec, 'rejected')}>⊗ Reject</button>
                <button className="btn primary" style={{ background: '#00c9a7' }} onClick={() => decide(rec, 'approved')}>✓ Approve</button></>}
              </span>
            </div>))}
        <div className="spread" style={{ marginTop: 22 }}>
          <h3 style={{ margin: 0 }}>🏭 Ready for Procurement {readyRecs.length > 0 &&
            <span className="chip" style={{ margin: 0, background: 'rgba(0,201,167,.18)', color: '#00c9a7', border: 'none' }}>{readyRecs.length} approved</span>}</h3>
          {readyRecs.length > 1 && <button className="btn primary" style={{ borderRadius: 99 }} onClick={sendAllToProcurement}>
            Send All {readyRecs.length} BOMs to Procurement</button>}
        </div>
        <p className="muted">Approved BOMs go to Procurement tab with project name. Same SKU category + same vendor items from all BOMs combine into one RFQ.</p>
        {readyRecs.length === 0 ? <p className="muted">No approved BOM waiting. When Head approves a BOM, Send to Procurement will show here.</p> :
          readyRecs.map((rec) => (
            <div key={rec.proj.id + rec.id} className="spread" style={{ padding: '14px 6px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 10 }}>
              <span><b>{rec.code}</b> {typeChip(rec.type)}{' '}
                <span className="chip" style={{ margin: 0, background: 'rgba(0,201,167,.16)', color: '#00c9a7', border: 'none' }}>Approved</span><br />
                <small className="muted"><b>{rec.proj.client_name}</b> · {rec.rows?.length || 0} items · Approved by <b>{rec.approval?.by}</b>
                  {rec.required_date ? ` · Required by ${fmtDate(rec.required_date)}` : ''}</small></span>
              <span className="row">
                <button className="btn" onClick={() => setDetail(rec)}>👁 View</button>
                <button className="btn primary" style={{ borderRadius: 99 }} onClick={() => sendToProcurement(rec)}>🏭 Send to Procurement</button>
              </span>
            </div>))}
        {inProcRecs.length > 0 && <p className="muted" style={{ marginTop: 12 }}>
          ✅ Already in Procurement: {inProcRecs.map((r) => `${r.code} (${r.proj.client_name})`).join(', ')}</p>}
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="spread"><span><small className="muted">WORKFLOW STAGES BREAKDOWN</small><h2 style={{ margin: '2px 0' }}>BOM Status Pipeline</h2></span>
          <button className="btn" onClick={() => setSub('boms')}>View All →</button></div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <div className="card" style={{ flex: 1, minWidth: 160 }}><small className="muted">Draft</small><div className="big">{draftRecs.length}</div></div><span>→</span>
          <div className="card" style={{ flex: 1, minWidth: 160, borderLeft: '4px solid #e53935' }}><small className="muted">Active</small><div className="big">{pending.length + approved.length}</div></div><span>→</span>
          <div className="card" style={{ flex: 1, minWidth: 160, borderLeft: '4px solid #00c9a7' }}><small className="muted">Approved</small><div className="big">{approved.length}</div></div>
          <div style={{ textAlign: 'center', minWidth: 170 }}>
            <div style={{ width: 104, height: 104, borderRadius: '50%', display: 'grid', placeItems: 'center', margin: 'auto',
              background: `conic-gradient(#00c9a7 ${rate * 3.6}deg, var(--card2) 0)` }}>
              <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'var(--card)', display: 'grid', placeItems: 'center' }}><b style={{ fontSize: 20 }}>{rate}%</b></div></div>
            <b>Approval Rate</b><br /><small className="muted">Share of decided BOMs that were approved.</small>
          </div>
        </div>
        <div className="spread" style={{ marginTop: 14 }}><small className="muted">STATUS SPLIT</small><small className="muted">{records.length} BOMs</small></div>
        <div style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', background: 'var(--card2)', margin: '8px 0' }}>
          <div style={{ width: (records.length ? draftRecs.length / records.length * 100 : 0) + '%', background: '#666' }} />
          <div style={{ width: (records.length ? (pending.length + approved.length) / records.length * 100 : 0) + '%', background: '#e53935' }} />
          <div style={{ width: (records.length ? rejected.length / records.length * 100 : 0) + '%', background: '#ff9800' }} />
        </div>
        <p className="muted">● {draftRecs.length} Draft &nbsp; ● {pending.length + approved.length} Active &nbsp; ● {archivedRecords.length} Archived &nbsp; ● {rejected.length} Rejected</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16, marginTop: 16 }}>
        <div className="card">
          <div className="spread"><span><small className="muted">LATEST BILLS OF MATERIALS</small><h2 style={{ margin: '2px 0' }}>Recent BOMs</h2></span>
            <button className="btn" onClick={() => setSub('boms')}>View All →</button></div>
          {records.length === 0 ? <p className="muted">No BOMs yet. Tap + New BOM.</p> :
            [...records].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)).slice(0, 5).map((rec) => (
              <div key={rec.proj.id + rec.id} className="spread clickable" onClick={() => setDetail(rec)}
                style={{ padding: '12px 6px', borderBottom: '1px solid var(--border)', borderRadius: 10 }}>
                <span><b>{rec.code}</b><br /><small className="muted">{rec.proj.client_name} · {fmtDate(rec.updated_at || rec.created_at)}</small></span>
                <span className="row">
                  <span className="chip" style={{ margin: 0, background: 'rgba(255,152,0,.16)', color: '#ffb74d', border: 'none' }}>{rec.kind}</span>
                  {overdueChip(rec)}
                  <span className="chip" style={{ margin: 0, color: '#69f0ae', background: 'rgba(0,200,83,.14)', border: 'none' }}>● Active</span>
                  {statusOf(rec) === 'approved' && <span className="chip" style={{ margin: 0, color: '#00c9a7', background: 'transparent' }}>● Approved</span>}
                  {statusOf(rec) === 'pending' && <span className="chip" style={{ margin: 0, color: '#ffb74d', background: 'transparent' }}>● Pending</span>}
                </span>
              </div>))}
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>📁 My projects <span className="chip" style={{ margin: 0 }}>{myProjects.length}</span></h2>
          {myProjects.length === 0
            ? <p className="muted">You're not on any project team yet. Your head assigns people to projects from the project's Team tab. Set Owner in Projects tab.</p>
            : myProjects.map((p) => <div key={p.id} className="spread" style={{ padding: '10px 2px', borderBottom: '1px solid var(--border)' }}>
                <span><b>{p.client_name}</b><br /><small className="muted">{p.quotation_no} · {p.project_type}</small></span>
                <button className="btn" onClick={() => setTab('savedProjects')}>Open</button></div>)}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread"><span><small className="muted">ACTIVE RECORDS BY TYPE</small><h2 style={{ margin: '2px 0' }}>Master Data Overview</h2></span>
          <button className="btn" onClick={() => setSub('master')}>Manage →</button></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 14, marginTop: 12 }}>
          {[['Categories', categories.length, '▦'], ['Material Types', materialTypes.length, '▤'], ['Manufacturers', manufacturers.length, '🏭'], ['Brands', manufacturers.reduce((a, m) => a + (m.brands || []).length, 0), '🏷'], ['Vendors', vendors.length, '🚚'], ['UOMs', uoms.length, '📐']].map(([label, n, icon]) => (
            <div key={label} className="card"><span style={{ float: 'right', opacity: .7 }}>{icon}</span><div className="big">{n}</div><span className="muted">{label}</span></div>
          ))}
        </div>
      </div>

      <h2 style={{ marginTop: 22, marginBottom: 2 }}>Quick Actions</h2><p className="muted">Shortcuts across Technical Design</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
        <button className="card clickable" style={{ textAlign: 'left', color: 'var(--text)' }} onClick={openNew}><b style={{ color: '#ff5c8a', fontSize: 20 }}>+ New BOM</b><br /><small className="muted">Start a new bill of materials</small></button>
        <button className="card clickable" style={{ textAlign: 'left', color: 'var(--text)' }} onClick={() => setSub('catalog')}><b style={{ fontSize: 18 }}>⬡ Item Catalog</b><br /><small className="muted">Browse the item catalog</small></button>
        <button className="card clickable" style={{ textAlign: 'left', color: 'var(--text)' }} onClick={() => setSub('master')}><b style={{ fontSize: 18 }}>▦ Master Data</b><br /><small className="muted">Categories, brands, vendors, UOMs and more</small></button>
      </div>
    </>}


    {rowMenu && <>
      <div data-popup className="card-menu-list" style={{ position: 'fixed', top: rowMenu.top, left: rowMenu.left, zIndex: 126, minWidth: 190 }}>
        {statusOf(rowMenu.rec) !== 'approved' &&
          <button onClick={() => { const rec = rowMenu.rec; setRowMenu(null); openRecord(rec); }}>✎ Edit BOM</button>}
        {isAdmin &&
          <button className="danger-text" onClick={() => deleteRecord(rowMenu.rec)}>🗑 Delete BOM</button>}
      </div>
    </>}
    {detail && (() => {
      const rec = detail; const st = statusOf(rec); const late = daysLate(rec.required_date);
      const dRows = rec.rows || [];
      const costed = dRows.filter((r) => Number(r.rate) > 0);
      const estCost = costed.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
      const qByUnit = dRows.reduce((m, r) => { m[r.unit || 'Nos'] = (m[r.unit || 'Nos'] || 0) + (Number(r.qty) || 0); return m; }, {});
      const field = (label, value) => (
        <div style={{ padding: '14px 4px', borderBottom: '1px dashed var(--border)' }}>
          <small className="muted" style={{ fontSize: 14 }}>{label}</small>
          <div style={{ fontWeight: 700, fontSize: 17, marginTop: 5 }}>{value}</div>
        </div>);
      const dChip = (text, color, bg) => <span className="chip" style={{ margin: 0, color, background: bg || 'transparent', borderColor: color, fontWeight: 700 }}>{text}</span>;
      return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)', zIndex: 130 }} onClick={() => setDetail(null)}>
          <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 'min(660px,100vw)', background: 'var(--card)', borderLeft: '1px solid var(--border)', overflowY: 'auto', boxShadow: '-30px 0 80px rgba(0,0,0,.55)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '24px 28px 8px' }}>
              <div className="spread" style={{ alignItems: 'flex-start' }}>
                <span><h1 style={{ margin: 0, fontSize: 30 }}>{rec.proj.client_name}</h1>
                  <p className="muted" style={{ margin: '8px 0 0' }}>{rec.code} &nbsp;·&nbsp; Rev {rec.version || '1.0'}</p></span>
                <button className="btn" style={{ border: 'none', background: 'transparent', fontSize: 20 }} onClick={() => setDetail(null)}>✕</button>
              </div>
              <div className="row" style={{ marginTop: 22 }}>
                {dChip('Approval: ' + (st === 'pending' ? 'Pending' : st === 'approved' ? 'Approved' : st === 'rejected' ? 'Rejected' : 'Not Submitted'),
                  st === 'approved' ? '#00c9a7' : st === 'rejected' ? '#ff7b72' : '#ffb74d', 'rgba(255,152,0,.12)')}
                {dChip('Type: ' + rec.type, '#ff5c8a', 'rgba(233,30,99,.12)')}
                {dChip(rec.kind, '#ffb74d', 'rgba(255,152,0,.12)')}
                {late > 0 && st !== 'approved' && <span className="chip" style={{ margin: 0, background: '#e91e63', color: '#fff', border: 'none', fontWeight: 800 }}>⚠ Overdue</span>}
                {late <= 0 && late >= -2 && rec.required_date && st === 'pending' && dChip('◷ Urgent', '#ffb74d', 'rgba(255,152,0,.12)')}
                {dChip('Lifecycle: ' + (isArchived(rec.proj) ? 'Archived' : 'Active'), 'var(--muted)')}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', columnGap: 44, marginTop: 10 }}>
                {field('Project name', rec.proj.client_name)}
                {field('Project number', rec.proj.quotation_no)}
                {field('Assignee', <PersonName profiles={data.profiles} name={rec.assignee || rec.created_by || '—'} size={28} />)}
                {field('Live lines', dRows.length)}
                {field('Quantities by unit', Object.keys(qByUnit).length ? Object.entries(qByUnit).map(([u, n]) => `${n} ${u}`).join(' · ') : 'No quantities yet')}
                {field('Created', fmtDate(rec.created_at))}
                {field('Required date', <span>{rec.required_date ? fmtDate(rec.required_date) : '—'} {late > 0 && st !== 'approved' && <span className="chip" style={{ margin: '0 0 0 8px', background: '#e91e63', color: '#fff', border: 'none', fontWeight: 800 }}>⚠ Overdue</span>}</span>)}
                {rec.kind === 'Additional' && field('Root cause', rec.root_cause || '—')}
                {rec.kind === 'Additional' && field('Reason for additional BOM', rec.additional_reason || '—')}
                {rec.kind === 'Additional' && rec.additional_note && field('Note', rec.additional_note)}
              </div>
              <div style={{ background: 'var(--card2)', borderRadius: 16, padding: '18px 20px', margin: '20px 0 24px' }}>
                <small className="muted" style={{ fontSize: 14 }}>Estimated cost{costed.length < dRows.length ? ' (partial)' : ''}</small>
                <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>₹{estCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <p className="muted" style={{ margin: '6px 0 0' }}>{costed.length} of {dRows.length} lines costed.{costed.length < dRows.length ? ` Cost unavailable for ${dRows.length - costed.length} line${dRows.length - costed.length === 1 ? '' : 's'}; excluded from estimate.` : ''}</p>
              </div>
            </div>
            <div style={{ padding: '0 28px 24px' }}>
              {(() => {
                const rowNames = dRows.map((r) => (r.material || '').toLowerCase());
                const missingCompanions = [...new Set(dRows.flatMap((r) => {
                  const cat = catalogItems.find((it) => it.name.toLowerCase() === (r.material || '').toLowerCase());
                  return (cat?.companions || []).filter((name) => !rowNames.includes(name.toLowerCase()));
                }))];
                const shownLines = dRows.filter((r) => !detailLineSearch
                  || `${r.material} ${r.specification || ''} ${r.size || ''}`.toLowerCase().includes(detailLineSearch.toLowerCase()));
                return (<>
                  <h3 style={{ margin: '4px 0 6px' }}>Companion readiness</h3>
                  <p className="muted" style={{ margin: 0 }}>{missingCompanions.length
                    ? `Missing companion items: ${missingCompanions.join(', ')}`
                    : 'No missing companion quantities found.'}</p>

                  <div className="spread" style={{ marginTop: 26 }}>
                    <h3 style={{ margin: 0 }}>Line items · {dRows.length}</h3>
                    {st !== 'approved' && <button className="btn" style={{ border: 'none', background: 'transparent', color: '#ff5c8a' }}
                      onClick={() => { openRecord(rec); setTimeout(() => setAddOpen(true), 50); }}>+ Add line</button>}
                  </div>
                  <input placeholder="🔍 Search these lines" value={detailLineSearch} style={{ marginTop: 12 }}
                    onChange={(e) => setDetailLineSearch(e.target.value)} />
                  <small className="muted" style={{ display: 'block', marginTop: 8 }}>Showing {shownLines.length} of {dRows.length} matching lines</small>
                  <div className="spread" style={{ padding: '12px 0 8px', borderBottom: '1px solid var(--border)' }}>
                    <small className="muted">Item</small>
                    <small className="muted">Material / Brand&nbsp;&nbsp;&nbsp;Quantity&nbsp;&nbsp;&nbsp;Est. cost</small>
                  </div>
                  {shownLines.map((r, i) => (
                    <div key={r.id || i} className="spread" style={{ padding: '14px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
                      <span style={{ maxWidth: '52%' }}><b>{r.material}</b>
                        {r.specification && <small className="muted" style={{ display: 'block', marginTop: 3 }}>{r.specification}</small>}
                        {r.size && <small className="muted" style={{ display: 'block' }}>Size: {r.size}</small>}</span>
                      <span style={{ textAlign: 'right' }}>
                        <b>{r.qty || 0} {r.unit || 'Nos'}</b>
                        <small className="muted" style={{ display: 'block', marginTop: 3 }}>
                          {Number(r.rate) > 0 ? `₹${((Number(r.qty) || 0) * Number(r.rate)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : 'Unavailable'}</small>
                      </span>
                    </div>))}
                  {shownLines.length === 0 && <p className="muted">No lines match your search.</p>}

                  <h3 style={{ margin: '28px 0 12px' }}>Downstream</h3>
                  <div className="card" style={{ marginBottom: 12 }}>
                    <b>📄 RFQs for this BOM</b>
                    <p className="muted" style={{ margin: '6px 0 0' }}>{(adminProfile?.permissions?.procurement_rfqs || []).filter((x) => (x.bomCodes || []).includes(rec.code)).length} RFQs</p>
                    <small style={{ color: '#ff5c8a' }}>View all RFQs ›</small>
                  </div>
                  <div className="card">
                    <b>🛒 Purchase orders for this BOM</b>
                    <p className="muted" style={{ margin: '6px 0 0' }}>{(adminProfile?.permissions?.procurement_pos || []).length} POs · all statuses</p>
                    <small style={{ color: '#ff5c8a' }}>View all purchase orders ›</small>
                  </div>
                  <div className="row" style={{ marginTop: 18 }}>
                    <button className="btn" style={{ border: 'none', background: 'transparent', color: '#ff5c8a', padding: 0 }}
                      onClick={() => openRecord(rec)}>Open full BOM ↗</button>
                    <button className="btn" style={{ border: 'none', background: 'transparent', color: '#ff5c8a', padding: 0 }}
                      onClick={() => { setDetail(null); setTab('savedProjects'); }}>Open project ↗</button>
                  </div>
                </>);
              })()}
            </div>
            <div className="row" style={{ position: 'sticky', bottom: 0, background: 'var(--card)', borderTop: '1px solid var(--border)', padding: '16px 24px', justifyContent: 'flex-end' }}>
              <button className="btn" style={{ border: 'none', background: 'transparent', borderRadius: 99, padding: '13px 24px' }} onClick={() => setDetail(null)}>Close</button>
              <button className="btn" style={{ borderRadius: 99, padding: '13px 24px' }} onClick={() => exportBomPdf(rec)}>⬇ Export PDF</button>
              {st !== 'approved' && <button className="btn" style={{ borderRadius: 99, padding: '13px 26px', background: '#fff', color: '#111', border: 'none' }} onClick={() => openRecord(rec)}>✎ Edit</button>}
              {canApprove && st === 'pending' && <>
                <button className="btn" style={{ borderRadius: 99, padding: '13px 26px' }} onClick={() => decide(rec, 'rejected')}>✕ Reject</button>
                <button className="btn primary" style={{ borderRadius: 99, padding: '13px 28px' }} onClick={() => decide(rec, 'approved')}>✓ Approve</button>
              </>}
            </div>
          </div>
        </div>);
    })()}
    </>);
}
