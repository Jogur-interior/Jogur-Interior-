export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
export const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replaceAll('-', '') : Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const fmtDate = (d) => { if (!d) return '—'; const dt = new Date(d); return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
export const fmtSize = (b) => {
  if (!b && b !== 0) return '';
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(1) + ' MB';
};

// Size -> Qty: "10 x 6" = 60, "10.5 x 7" = 73.5, "12" = 12, text = null (manual)
export function qtyFromSize(size) {
  if (!size) return null;
  const raw = String(size).trim().toLowerCase();
  const feetInch = raw.match(/^(\d+(?:\.\d+)?)\s*(?:ft|feet|')\s*(\d+(?:\.\d+)?)\s*(?:in|inch|inches|")?$/);
  if (feetInch) return Math.round((Number(feetInch[1]) + Number(feetInch[2]) / 12) * 100) / 100;
  const inchOnly = raw.match(/^(\d+(?:\.\d+)?)\s*(?:in|inch|inches|")$/);
  if (inchOnly) return Math.round((Number(inchOnly[1]) / 12) * 100) / 100;
  const s = raw.replace(/ft|feet/g, '').trim();
  const rawParts = s.split(/[x×*]/).map((p) => p.trim());
  if (rawParts.some((p) => !/^\d+(?:\.\d+)?$/.test(p))) return null;
  const parts = rawParts.map((p) => Number(p));
  if (parts.some((p) => Number.isNaN(p) || p < 0)) return null;
  if (parts.length === 1) return parts[0];
  if (parts.length >= 2) return Math.round(parts.reduce((a, b) => a * b, 1) * 100) / 100;
  return null;
}

export function detectFileType(name = '') {
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() || '' : '';
  if (['dwg', 'dxf'].includes(ext)) return '2D Drawing';
  if (ext === 'pdf') return 'PDF';
  if (['skp', 'max', 'blend', 'obj', 'fbx', '3ds', 'rvt'].includes(ext)) return '3D Design';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'Image';
  if (['xlsx', 'xls', 'csv'].includes(ext)) return 'Excel Sheet';
  if (['zip', 'rar', '7z'].includes(ext)) return 'ZIP';
  if (['doc', 'docx'].includes(ext)) return 'Document';
  return 'Other';
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
