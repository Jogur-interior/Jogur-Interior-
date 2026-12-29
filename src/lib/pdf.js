import { jsPDF } from 'jspdf';
import { projectTotals } from './data';
import { LOGO_COVER } from './logoCover';

const rs = (n) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const GOLD = [201, 162, 75], DARK = [22, 20, 18], CREAM = [250, 246, 238], MUTED = [120, 112, 100];

export function downloadQuotationPdf(p) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const t = projectTotals(p);
  let y = 0, pageNo = 1;
  const footer = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text('JOGUR INTERIOR  •  Interior Design & Construction  •  +91 96066 57028', 105, 290, { align: 'center' });
    doc.text(String(pageNo), 196, 290, { align: 'right' });
  };
  const page = () => { doc.addPage(); pageNo++; doc.setFillColor(...CREAM); doc.rect(0, 0, 210, 297, 'F'); y = 20; footer(); };
  const need = (h) => { if (y + h > 278) page(); };
  const goldRule = (x1, x2, yy) => { doc.setDrawColor(...GOLD); doc.setLineWidth(0.6); doc.line(x1, yy, x2, yy); };

  // ---------- Luxury cover ----------
  doc.setFillColor(43, 39, 34); doc.rect(0, 0, 210, 297, 'F');
  // 2D floor-plan + 3D home watermark (light gold, behind text)
  doc.setDrawColor(138, 112, 66); doc.setLineWidth(0.55);
  // 2D plan left-bottom
  doc.rect(18, 196, 52, 62); doc.line(18, 224, 48, 224); doc.line(48, 196, 48, 240); doc.line(48, 240, 70, 240);
  doc.rect(24, 202, 18, 14); doc.circle(58, 210, 7); doc.line(24, 248, 42, 248); doc.line(24, 252, 42, 252);
  doc.lines([[0, -10], [10, 0]], 48, 224);
  // 2D plan right-top
  doc.rect(146, 30, 46, 54); doc.line(146, 56, 170, 56); doc.line(170, 30, 170, 70); doc.line(170, 70, 192, 70);
  doc.rect(152, 36, 14, 12); doc.circle(181, 44, 6);
  // 3D home outline right-bottom
  doc.lines([[28, -14], [0, 34], [-28, 14], [0, -34]], 142, 214);
  doc.lines([[28, -14], [0, 34], [-28, 14], [0, -34]], 142, 200);
  doc.line(142, 214, 142, 200); doc.line(170, 200, 170, 186); doc.line(170, 234, 170, 220); doc.line(142, 248, 142, 234);
  doc.lines([[14, -20], [14, 6]], 142, 200); doc.rect(150, 218, 10, 14);
  // 3D cube left-top
  doc.rect(22, 42, 30, 30); doc.rect(32, 32, 30, 30);
  doc.line(22, 42, 32, 32); doc.line(52, 42, 62, 32); doc.line(52, 72, 62, 62); doc.line(22, 72, 32, 62);
  // extra watermark: centre floor plan, grid, dimension lines
  doc.setDrawColor(104, 86, 54); doc.setLineWidth(0.4);
  doc.rect(66, 118, 78, 104); doc.line(66, 156, 104, 156); doc.line(104, 118, 104, 188); doc.line(104, 188, 144, 188);
  doc.rect(74, 126, 22, 20); doc.circle(124, 138, 10); doc.rect(74, 196, 22, 16); doc.rect(114, 196, 22, 16);
  for (let gx = 20; gx <= 190; gx += 17) doc.line(gx, 14, gx, 30);
  for (let gy = 240; gy <= 282; gy += 14) doc.line(14, gy, 34, gy);
  doc.line(66, 230, 144, 230); doc.line(66, 226, 66, 234); doc.line(144, 226, 144, 234);
  doc.line(156, 118, 156, 222); doc.line(152, 118, 160, 118); doc.line(152, 222, 160, 222);
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.8); doc.rect(10, 10, 190, 277);
  doc.setLineWidth(0.25); doc.rect(13, 13, 184, 271);
  // Luxury logo (gold JI in a circle, living room + house drawing),
  // feathered into the cover background so no image box shows.
  try { doc.addImage(LOGO_COVER, 'JPEG', 63, 17, 84, 93.3); } catch (e) { /* cover still renders without logo */ }
  doc.setDrawColor(150, 120, 62); doc.setLineWidth(0.45); doc.roundedRect(60, 14, 90, 99.3, 3, 3);
  doc.setDrawColor(96, 78, 44); doc.setLineWidth(0.25); doc.roundedRect(62.5, 16.5, 85, 94.3, 2.5, 2.5);
  // corner ornaments
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.7);
  [[16,16,1,1],[194,16,-1,1],[16,281,1,-1],[194,281,-1,-1]].forEach(([x,y,dx,dy]) => {
    doc.line(x, y, x + 16 * dx, y); doc.line(x, y, x, y + 16 * dy);
    doc.circle(x + 5 * dx, y + 5 * dy, 1.4);
  });
  // fine gold dust dots
  doc.setFillColor(170, 138, 72);
  [[34,70],[176,70],[28,150],[182,150],[36,214],[174,214],[58,34],[152,34]].forEach(([x,y]) => doc.circle(x, y, 0.8, 'F'));
  doc.setFont('times', 'italic'); doc.setFontSize(15); doc.setTextColor(232, 224, 208);
  doc.text('Your dream home, designed to be lived in.', 105, 124, { align: 'center' });
  doc.setFont('times', 'bold'); doc.setFontSize(34); doc.setTextColor(255, 255, 255);
  doc.text('Project Quotation', 105, 142, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GOLD);
  doc.text('P R E P A R E D   E X C L U S I V E L Y   F O R', 105, 156, { align: 'center' });
  doc.setFont('times', 'bold'); doc.setFontSize(24); doc.setTextColor(255, 255, 255);
  doc.text(p.client_name || 'Client', 105, 168, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(222, 214, 198);
  doc.text([p.project_type, p.location].filter(Boolean).join('  •  '), 105, 178, { align: 'center' });
  // Investment card
  doc.setFillColor(56, 51, 44); doc.roundedRect(45, 190, 120, 34, 3, 3, 'F');
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.4); doc.roundedRect(45, 190, 120, 34, 3, 3);
  doc.setFontSize(9); doc.setTextColor(...GOLD); doc.text('T O T A L   I N V E S T M E N T', 105, 201, { align: 'center' });
  doc.setFont('times', 'bold'); doc.setFontSize(24); doc.setTextColor(255, 255, 255);
  doc.text(rs(t.grand), 105, 215, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(205, 198, 182);
  doc.text(`Quotation No: ${p.quotation_no || ''}    •    ${new Date().toLocaleDateString('en-IN')}`, 105, 238, { align: 'center' });
  doc.setTextColor(...GOLD); doc.setFontSize(11);
  doc.text('Call / WhatsApp: +91 96066 57028', 105, 262, { align: 'center' });
  doc.text('@jogur_interior', 105, 270, { align: 'center' });

  // ---------- Rooms ----------
  page();
  doc.setFont('times', 'bold'); doc.setFontSize(24); doc.setTextColor(...DARK);
  doc.text('Room-wise Quotation', 14, y); y += 4; goldRule(14, 70, y); y += 8;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUTED);
  doc.text('Every space, thoughtfully designed and transparently priced.', 14, y); y += 10;

  (p.rooms || []).forEach((room) => {
    const items = (room.items || []).filter((it) => (Number(it.qty) || 0) * (Number(it.rate) || 0) > 0);
    if (!items.length) return;
    need(24);
    doc.setFillColor(...DARK); doc.roundedRect(14, y - 6, 182, 11, 2, 2, 'F');
    doc.setFont('times', 'bold'); doc.setFontSize(14); doc.setTextColor(...GOLD);
    doc.text(room.name, 19, y + 1.5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255);
    doc.text(rs(t.roomTotals[room.id]), 191, y + 1.5, { align: 'right' }); y += 11;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text('ITEM', 19, y); doc.text('SIZE', 84, y); doc.text('QTY', 112, y); doc.text('RATE', 140, y); doc.text('AMOUNT', 191, y, { align: 'right' }); y += 3;
    goldRule(14, 196, y); y += 6;
    items.forEach((it, i) => {
      need(12);
      if (i % 2 === 0) { doc.setFillColor(243, 236, 222); doc.rect(14, y - 4.5, 182, 11, 'F'); }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...DARK);
      doc.text(String(it.name || '').slice(0, 32), 19, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
      doc.text(String(it.size || '—'), 84, y);
      doc.text(`${it.qty || 0} ${it.unit || ''}`, 112, y);
      doc.text(rs(it.rate), 140, y);
      doc.setFont('helvetica', 'bold');
      doc.text(rs((Number(it.qty) || 0) * (Number(it.rate) || 0)), 191, y, { align: 'right' });
      y += 4.5;
      if (it.specification) { doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(String(it.specification).slice(0, 92), 19, y); y += 4; }
      y += 3;
    });
    y += 6;
  });

  // ---------- Summary ----------
  need(95);
  doc.setFont('times', 'bold'); doc.setFontSize(22); doc.setTextColor(...DARK);
  doc.text('Investment Summary', 14, y); y += 4; goldRule(14, 64, y); y += 10;
  doc.setFontSize(11);
  const line = (label, val, bold) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setTextColor(...DARK);
    doc.text(label, 19, y); doc.text(rs(val), 191, y, { align: 'right' }); y += 7.5;
  };
  (p.rooms || []).forEach((room, i) => {
    need(14);
    doc.setFillColor(...(i % 2 ? [243, 236, 221] : [232, 220, 196]));
    doc.roundedRect(14, y - 5.5, 182, 10, 2, 2, 'F');
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.25); doc.roundedRect(14, y - 5.5, 182, 10, 2, 2);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...DARK);
    doc.text(`${room.name} overall amount`, 19, y + 1.2);
    doc.text(rs(t.roomTotals[room.id] || 0), 191, y + 1.2, { align: 'right' });
    y += 12.5;
  });
  doc.setFontSize(11);
  line('Execution subtotal', t.subtotal, true);
  if (Number(p.design_fee)) line('Professional / design fees', p.design_fee);
  if (t.discount) line(`Special discount (${p.discount_pct}%)`, -t.discount);
  line(`GST (${p.gst_pct}%)`, t.gst);
  y += 2;
  doc.setFillColor(...DARK); doc.roundedRect(14, y - 7, 182, 18, 3, 3, 'F');
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.4); doc.roundedRect(14, y - 7, 182, 18, 3, 3);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GOLD);
  doc.text('G R A N D   T O T A L', 19, y + 4);
  doc.setFont('times', 'bold'); doc.setFontSize(20); doc.setTextColor(255, 255, 255);
  doc.text(rs(t.grand), 191, y + 4.5, { align: 'right' }); y += 22;

  // Payment stages
  need(50);
  doc.setFont('times', 'bold'); doc.setFontSize(18); doc.setTextColor(...DARK);
  doc.text('Payment Stages', 14, y); y += 9;
  (p.payment_stages || []).forEach((s, i) => {
    need(11);
    doc.setFillColor(...GOLD); doc.circle(19, y - 1.5, 3.6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
    doc.text(String(i + 1), 19, y - 0.3, { align: 'center' });
    doc.setFontSize(11); doc.setTextColor(...DARK);
    doc.text(`${s.label}  (${s.pct}%)`, 27, y);
    doc.text(rs((t.grand * (Number(s.pct) || 0)) / 100), 191, y, { align: 'right' }); y += 9;
  });
  y += 4;

  // Timeline
  need(50);
  doc.setFont('times', 'bold'); doc.setFontSize(18); doc.setTextColor(...DARK);
  doc.text('Project Timeline', 14, y); y += 9;
  doc.setFontSize(11);
  (p.timeline || []).forEach((s) => {
    need(9);
    doc.setFillColor(...GOLD); doc.circle(17, y - 1.5, 1.4, 'F');
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK); doc.text(s.label, 22, y);
    doc.setFont('helvetica', 'bold'); doc.text(s.when, 191, y, { align: 'right' }); y += 8;
  });
  y += 4; need(42);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...MUTED);
  doc.text('Terms:', 14, y); y += 6;
  doc.text('1. Quotation valid for 15 days. Work starts after advance payment and design finalisation.', 14, y); y += 6;
  doc.text(doc.splitTextToSize('2. Handles are considered up to Rs. 200 in this quotation only. Handles above Rs. 200 will be charged separately.', 182), 14, y); y += 16;
  // Thank-you panel
  doc.setFillColor(...DARK); doc.roundedRect(14, y, 182, 30, 3, 3, 'F');
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.4); doc.roundedRect(14, y, 182, 30, 3, 3);
  doc.setFont('times', 'italic'); doc.setFontSize(15); doc.setTextColor(...GOLD);
  doc.text('Thank you for trusting Jogur Interior.', 105, y + 12, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(255, 255, 255);
  doc.text('Jogur Interior, Bengaluru  •  +91 96066 57028  •  @jogur_interior', 105, y + 21, { align: 'center' });

  doc.save(`Jogur-Interior-Quotation-${(p.client_name || 'Client').replace(/\s+/g, '-')}.pdf`);
}

export function downloadRfqPdf(rfq, vendor) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 0, pageNo = 1;
  const fmt = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const footer = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text('JOGUR INTERIOR  •  Interior Design & Construction  •  +91 96066 57028', 105, 290, { align: 'center' });
    doc.text(String(pageNo), 196, 290, { align: 'right' });
  };
  const header = () => {
    doc.setFillColor(...CREAM); doc.rect(0, 0, 210, 297, 'F');
    doc.setFillColor(...DARK); doc.rect(0, 0, 210, 34, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(255, 255, 255);
    doc.text('JOGUR INTERIOR', 14, 15);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GOLD);
    doc.text('Interior Design & Construction  •  Bengaluru', 14, 22);
    doc.text('Call / WhatsApp: +91 96066 57028', 14, 28);
    doc.setFont('times', 'bold'); doc.setFontSize(20); doc.setTextColor(255, 255, 255);
    doc.text('Request for Quotation', 196, 17, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GOLD);
    doc.text(rfq.code || 'RFQ', 196, 25, { align: 'right' });
    footer();
    y = 44;
  };
  const itemsHeader = () => {
    doc.setFillColor(...DARK); doc.roundedRect(14, y - 6, 182, 11, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...GOLD);
    doc.text('NO.', 18, y + 1);
    doc.text('ITEM & QUANTITY', 30, y + 1);
    doc.text('RATE', 151, y + 1, { align: 'right' });
    doc.text('AMOUNT', 191, y + 1, { align: 'right' });
    y += 11;
  };
  const newPage = () => { doc.addPage(); pageNo++; header(); itemsHeader(); };

  header();
  doc.setFont('times', 'bold'); doc.setFontSize(18); doc.setTextColor(...DARK);
  const titleLines = doc.splitTextToSize(rfq.title || 'Material quotation request', 182);
  doc.text(titleLines, 14, y); y += titleLines.length * 7 + 3;

  const vendorName = vendor?.name || rfq.vendor || '—';
  const vendorLines = [
    vendor?.contact ? `Contact: ${vendor.contact}` : '',
    vendor?.phone ? `Phone: ${vendor.phone}` : '',
    vendor?.email ? `Email: ${vendor.email}` : '',
    [vendor?.address, vendor?.city, vendor?.state].filter(Boolean).join(', '),
  ].filter(Boolean);
  const projects = (rfq.projects || []).filter(Boolean).join(', ');
  const details = [
    ['Vendor', vendorName],
    ['RFQ date', fmt(rfq.when || new Date())],
    ['Required date', fmt(rfq.requiredDate)],
    projects ? ['Project', projects] : null,
    rfq.category ? ['Category', rfq.category] : null,
    (rfq.bomCodes || []).length ? ['BOM', rfq.bomCodes.join(', ')] : null,
  ].filter(Boolean);

  doc.setFillColor(243, 236, 222); doc.roundedRect(14, y, 182, 10 + details.length * 6.5 + vendorLines.length * 5, 2, 2, 'F');
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.3); doc.roundedRect(14, y, 182, 10 + details.length * 6.5 + vendorLines.length * 5, 2, 2);
  y += 8;
  details.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...MUTED);
    doc.text(label, 19, y);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK);
    doc.text(doc.splitTextToSize(String(value), 128), 58, y);
    y += 6.5;
  });
  vendorLines.forEach((line) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED);
    doc.text(doc.splitTextToSize(line, 168), 19, y); y += 5;
  });
  y += 12;

  itemsHeader();
  const items = String(rfq.items || '').split('\n').map((line) => line.trim()).filter(Boolean);
  (items.length ? items : ['—']).forEach((item, i) => {
    const lines = doc.splitTextToSize(item, 104);
    const rowH = Math.max(11, lines.length * 5 + 5);
    if (y + rowH > 274) newPage();
    if (i % 2 === 0) { doc.setFillColor(243, 236, 222); doc.rect(14, y - 5, 182, rowH, 'F'); }
    doc.setDrawColor(220, 210, 190); doc.setLineWidth(0.2); doc.line(14, y - 5 + rowH, 196, y - 5 + rowH);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...DARK);
    doc.text(String(i + 1), 18, y + 1);
    doc.text(lines, 30, y + 1);
    y += rowH;
  });

  y += 8;
  if (y > 252) { doc.addPage(); pageNo++; header(); }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...DARK);
  doc.text('Please share:', 14, y); y += 7;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  ['Rate and total amount for each item', 'GST included or extra', 'Delivery time and delivery charges', 'Payment terms'].forEach((line) => {
    doc.setFillColor(...GOLD); doc.circle(17, y - 1.2, 1.2, 'F');
    doc.text(line, 22, y); y += 6;
  });
  y += 5;
  doc.setFont('times', 'italic'); doc.setFontSize(12); doc.setTextColor(...DARK);
  doc.text('Thank you,', 14, y); y += 6;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text('Jogur Interior', 14, y); y += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUTED);
  doc.text('+91 96066 57028  •  @jogur_interior', 14, y);

  const safeCode = String(rfq.code || 'RFQ').replace(/[^a-zA-Z0-9-]+/g, '-');
  doc.save(`Jogur-Interior-${safeCode}.pdf`);
}

export function downloadBomPdf(clientName, rows) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 18;
  doc.setFontSize(18); doc.text('Jogur Interior — BOM', 14, y); y += 8;
  doc.setFontSize(11);
  doc.text(`Client / Project: ${clientName || ''}`, 14, y); y += 6;
  doc.text(`Date: ${new Date().toLocaleDateString('en-IN')}`, 14, y); y += 10;
  doc.setFontSize(9); doc.setTextColor(90, 90, 90);
  doc.text('Material', 14, y); doc.text('Specification', 70, y); doc.text('Size', 112, y); doc.text('Qty', 136, y); doc.text('Rate', 158, y); doc.text('Amount', 196, y, { align: 'right' }); y += 6;
  doc.setTextColor(30, 30, 30); doc.setFontSize(10);
  let total = 0;
  rows.forEach((r) => {
    if (y > 280) { doc.addPage(); y = 18; }
    const amt = (Number(r.qty) || 0) * (Number(r.rate) || 0); total += amt;
    doc.text(String(r.material || '').slice(0, 30), 14, y);
    doc.text(String(r.specification || '').slice(0, 24), 70, y);
    doc.text(String(r.size || ''), 112, y);
    doc.text(`${r.qty || 0} ${r.unit || ''}`, 136, y);
    doc.text(rs(r.rate), 158, y);
    doc.text(rs(amt), 196, y, { align: 'right' });
    y += 7;
  });
  y += 4; doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
  doc.text('Grand Total', 14, y); doc.text(rs(total), 196, y, { align: 'right' });
  doc.save(`Jogur-Interior-BOM-${(clientName || 'Project').replace(/\s+/g, '-')}.pdf`);
}
