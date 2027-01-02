import { uid } from './utils';

// Starter rates — placeholders, owner edits them in My Rate Library.
export const STARTER_RATES = [
  ['Foyer', 'Shoe unit', 'Laminate finish with soft-close shutters', 'Sq.ft', 1400, 1700, 2200],
  ['Foyer', 'Entryway partition', 'Decorative partition with panelling', 'Sq.ft', 1300, 1600, 2100],
  ['Living Room', 'TV unit', 'Wall-mounted TV unit with storage', 'Sq.ft', 1500, 1800, 2400],
  ['Living Room', 'TV wall panelling', 'Designer wall panelling', 'Sq.ft', 1100, 1400, 1900],
  ['Dining', 'Crockery unit', 'Crockery unit with glass shutters', 'Sq.ft', 1600, 1900, 2500],
  ['Kitchen', 'Kitchen base units', 'Modular base units, soft-close', 'R.ft', 2600, 3200, 4200],
  ['Kitchen', 'Kitchen wall units', 'Modular wall units', 'R.ft', 1800, 2200, 3000],
  ['Kitchen', 'Countertop', 'Granite/quartz countertop', 'Sq.ft', 350, 450, 650],
  ['Bedroom', 'Wardrobe', 'Sliding/hinged wardrobe with loft', 'Sq.ft', 1350, 1650, 2200],
  ['Bedroom', 'Bed back panelling', 'Cushioned/laminate bed back panel', 'Sq.ft', 900, 1200, 1700],
  ['Bedroom', 'Dressing unit', 'Dressing unit with mirror', 'Sq.ft', 1400, 1700, 2300],
  ['Study', 'Study unit', 'Study table with storage', 'Sq.ft', 1300, 1600, 2100],
  ['Pooja', 'Pooja unit', 'Pooja unit with jaali/back panel', 'Sq.ft', 1500, 1800, 2400],
  ['Whole Home', 'False ceiling', 'Gypsum false ceiling with cove', 'Sq.ft', 75, 95, 130],
  ['Whole Home', 'Painting', 'Premium emulsion painting', 'Sq.ft', 24, 32, 45],
  ['Whole Home', 'Electrical & lighting', 'Points, wiring and light fittings', 'Lump sum', 45000, 65000, 95000],
  ['Accessories', 'Curtains & blinds', 'Curtains / blinds with fittings', 'Sq.ft', 250, 350, 500],
  ['Accessories', 'Wallpaper', 'Designer wallpaper with installation', 'Sq.ft', 120, 180, 280],
  ['Accessories', 'Decorative lights', 'Decorative light fittings', 'Nos', 2500, 4000, 7000],
  ['Accessories', 'Mirrors & decor', 'Mirrors and wall decor', 'Lump sum', 15000, 25000, 45000],
  ['Whole Home', 'Deep cleaning', 'Full home deep cleaning before handover', 'Lump sum', 8000, 12000, 18000],
].map(([room, item, specification, unit, standard, premium, luxury], i) => ({
  id: 'rate-' + i, room, item, specification, unit, standard, premium, luxury, sort_order: i,
}));

const PRESET_ITEMS = {
  '2BHK': ['Shoe unit', 'TV unit', 'TV wall panelling', 'Kitchen base units', 'Kitchen wall units', 'Countertop', 'Wardrobe', 'Bed back panelling', 'Dressing unit', 'False ceiling', 'Painting', 'Electrical & lighting', 'Curtains & blinds', 'Decorative lights'],
  '3BHK': ['Shoe unit', 'Entryway partition', 'TV unit', 'TV wall panelling', 'Crockery unit', 'Kitchen base units', 'Kitchen wall units', 'Countertop', 'Wardrobe', 'Bed back panelling', 'Dressing unit', 'Study unit', 'Pooja unit', 'False ceiling', 'Painting', 'Electrical & lighting', 'Deep cleaning', 'Curtains & blinds', 'Wallpaper', 'Decorative lights', 'Mirrors & decor'],
};

export function roomsFromPackage(pkg, tier, rates) {
  const names = PRESET_ITEMS[pkg] || [];
  const byRoom = {};
  names.forEach((name) => {
    const r = rates.find((x) => x.item === name);
    if (!r) return;
    if (!byRoom[r.room]) byRoom[r.room] = { id: uid(), name: r.room, items: [] };
    byRoom[r.room].items.push({
      id: uid(), name: r.item, size: '', specification: r.specification, unit: r.unit,
      qty: r.unit === 'Lump sum' ? 1 : 0, rate: Number(r[String(tier || 'Premium').toLowerCase()]) || 0, libraryItem: r.item,
    });
  });
  return Object.values(byRoom);
}

export function blankProject(rates = STARTER_RATES) {
  return {
    client_name: '', client_phone: '', project_type: '2BHK', location: '',
    quotation_no: 'JI-' + new Date().getFullYear() + '-' + String(Math.floor(100 + Math.random() * 900)),
    package: '2BHK', tier: 'Premium',
    rooms: roomsFromPackage('2BHK', 'Premium', rates),
    design_fee: 0, discount_pct: 0, gst_pct: 18,
    payment_stages: [
      { label: 'Booking & design finalisation', pct: 10 },
      { label: 'Production & material order', pct: 40 },
      { label: 'Before dispatch', pct: 40 },
      { label: 'Completion & handover', pct: 10 },
    ],
    timeline: [
      { label: 'Design finalisation', when: 'Week 1–2' },
      { label: 'Material selection & production', when: 'Week 2–5' },
      { label: 'Site work', when: 'Week 4–7' },
      { label: 'Modular installation', when: 'Week 6–8' },
      { label: 'Finishing, cleaning & handover', when: 'Week 8–9' },
    ],
    notes: '',
  };
}

export function projectTotals(p) {
  if (!p) return { subtotal: 0, discount: 0, gst: 0, grand: 0, roomTotals: {} };
  const roomTotals = {};
  let subtotal = 0;
  (p.rooms || []).forEach((room) => {
    let t = 0;
    (room.items || []).forEach((it) => { t += (Number(it.qty) || 0) * (Number(it.rate) || 0); });
    roomTotals[room.id] = t;
    subtotal += t;
  });
  const base = subtotal + (Number(p.design_fee) || 0);
  const discount = base * (Math.min(100, Math.max(0, Number(p.discount_pct) || 0)) / 100);
  const taxable = base - discount;
  const gst = taxable * ((Number(p.gst_pct) || 0) / 100);
  return { subtotal, discount, gst, grand: taxable + gst, roomTotals };
}

export const QUICK_MATERIALS = [
  ['Plywood 18mm BWP', 'Sheets'], ['Plywood 12mm', 'Sheets'], ['Laminate', 'Sheets'],
  ['Hinges (soft-close)', 'Nos'], ['Drawer channels', 'Set'], ['Handles', 'Nos'],
  ['Screws & fittings', 'Set'], ['Adhesive (Fevicol)', 'Litre'], ['Paint', 'Litre'],
  ['Edge banding', 'R.ft'], ['Mirror', 'Sq.ft'], ['Glass', 'Sq.ft'],
];

export const DEFAULT_PERMISSIONS = {
  tabs: { dashboard: true, savedProjects: true, quotation: true, documents: true, technical: true, procurement: false, purchase: false, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false },
  actions: { viewQuotation: true, editQuotation: false, createClientLink: false, download: true, upload: true, delete: false, editPayments: false, editRates: false, approveBom: false, editBom: false, viewBom: false, manageTeam: false, archiveProjects: false, editTasks: true, whatsappClient: false },
};

export const ROLE_PRESETS = {
  Admin: { tabs: { dashboard: true, savedProjects: true, quotation: true, documents: true, technical: true, procurement: true, purchase: true, payments: true, tasks: true, phases: true, issues: true, rateLibrary: true, team: true }, actions: { viewQuotation: true, editQuotation: true, createClientLink: true, download: true, upload: true, delete: true, editPayments: true, editRates: true, approveBom: true, editBom: true, viewBom: true, manageTeam: true, archiveProjects: true, editTasks: true, whatsappClient: true } },
  'Sales Executive': { tabs: { dashboard: true, savedProjects: true, quotation: true, documents: false, technical: false, procurement: false, purchase: false, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false }, actions: { viewQuotation: true, editQuotation: true, createClientLink: false, download: true, upload: true, delete: false, editPayments: false, editRates: false, approveBom: false, editBom: false, viewBom: false, manageTeam: false, archiveProjects: false, editTasks: true, whatsappClient: false } },
  Designer: { tabs: { dashboard: true, savedProjects: true, quotation: true, documents: true, technical: false, procurement: false, purchase: false, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false }, actions: { viewQuotation: true, editQuotation: false, createClientLink: false, download: true, upload: true, delete: false, editPayments: false, editRates: false, approveBom: false, editBom: false, viewBom: false, manageTeam: false, archiveProjects: false, editTasks: true, whatsappClient: false } },
  'Technical Designer': { tabs: { dashboard: true, savedProjects: true, quotation: true, documents: true, technical: true, procurement: false, purchase: false, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false }, actions: { viewQuotation: true, editQuotation: false, createClientLink: false, download: true, upload: true, delete: false, editPayments: false, editRates: false, approveBom: true, editBom: true, viewBom: true, manageTeam: false, archiveProjects: false, editTasks: true, whatsappClient: false } },
  'Procurement Executive': { tabs: { dashboard: true, savedProjects: true, quotation: false, documents: false, technical: true, procurement: true, purchase: true, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false }, actions: { viewQuotation: false, editQuotation: false, createClientLink: false, download: false, upload: false, delete: false, editPayments: false, editRates: false, approveBom: false, editBom: false, viewBom: true, manageTeam: false, archiveProjects: false, editTasks: true, whatsappClient: false } },
  'Production Supervisor': { tabs: { dashboard: true, savedProjects: true, quotation: false, documents: true, technical: false, procurement: false, purchase: false, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false }, actions: { viewQuotation: false, editQuotation: false, createClientLink: false, download: true, upload: false, delete: false, editPayments: false, editRates: false, approveBom: false, editBom: false, viewBom: false, manageTeam: false, archiveProjects: false, editTasks: true, whatsappClient: false } },
  'Execution Supervisor': { tabs: { dashboard: true, savedProjects: true, quotation: false, documents: true, technical: false, procurement: false, purchase: false, payments: false, tasks: true, phases: true, issues: true, rateLibrary: false, team: false }, actions: { viewQuotation: false, editQuotation: false, createClientLink: false, download: true, upload: true, delete: false, editPayments: false, editRates: false, approveBom: false, editBom: false, viewBom: true, manageTeam: false, archiveProjects: true, editTasks: true, whatsappClient: false } },
};
