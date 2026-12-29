export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
export const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replaceAll('-', '') : Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
export const today = () => new Date().toISOString().slice(0, 10);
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
  const s = String(size).trim().toLowerCase().replace(/ft|feet/g, '').trim();
  const parts = s.split(/[x×*]/).map((p) => parseFloat(p.trim()));
  if (parts.some((p) => Number.isNaN(p))) return null;
  if (parts.length === 1) return parts[0];
  if (parts.length >= 2) return Math.round(parts.reduce((a, b) => a * b, 1) * 100) / 100;
  return null;
}

export function detectFileType(name = '') {
  const ext = name.split('.').pop()?.toLowerCase() || '';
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
