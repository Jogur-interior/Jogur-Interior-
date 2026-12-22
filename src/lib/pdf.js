import { jsPDF } from 'jspdf';
import { projectTotals } from './data';

const rs = (n) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-IN');

export function downloadQuotationPdf(p) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const t = projectTotals(p);
  let y = 0;
  const page = () => { doc.addPage(); y = 18; };
  const need = (h) => { if (y + h > 282) page(); };

  // Cover
  doc.setFillColor(20, 20, 20); doc.rect(0, 0, 210, 297, 'F');
  doc.setTextColor(201, 162, 75); doc.setFontSize(13); doc.text('JOGUR INTERIOR', 105, 70, { align: 'center' });
  doc.setTextColor(255, 255, 255); doc.setFontSize(28); doc.text('Project Quotation', 105, 92, { align: 'center' });
  doc.setFontSize(13); doc.setTextColor(220, 220, 220);
  doc.text('Prepared exclusively for', 105, 112, { align: 'center' });
  doc.setFontSize(20); doc.setTextColor(255, 255, 255);
  doc.text(p.client_name || 'Client', 105, 124, { align: 'center' });
  doc.setFontSize(12);
  doc.text(`${p.project_type || ''}  ${p.location || ''}`, 105, 138, { align: 'center' });
  doc.text(`Quotation No: ${p.quotation_no || ''}`, 105, 148, { align: 'center' });
  doc.text(new Date().toLocaleDateString('en-IN'), 105, 158, { align: 'center' });
  doc.setTextColor(201, 162, 75);
  doc.text('Call / WhatsApp: +91 96066 57028', 105, 250, { align: 'center' });
  doc.text('@jogur_interior', 105, 260, { align: 'center' });

  page();
  doc.setTextColor(20, 20, 20); doc.setFontSize(16); doc.text('Room-wise Quotation', 14, y); y += 8;
  (p.rooms || []).forEach((room) => {
    need(16);
    doc.setFillColor(245, 240, 230); doc.rect(14, y - 5, 182, 8, 'F');
    doc.setFontSize(12); doc.setTextColor(20, 20, 20);
    doc.text(room.name, 16, y); doc.text(rs(t.roomTotals[room.id]), 194, y, { align: 'right' }); y += 7;
    doc.setFontSize(9); doc.setTextColor(90, 90, 90);
    doc.text('Item', 16, y); doc.text('Size', 78, y); doc.text('Qty', 112, y); doc.text('Rate', 140, y); doc.text('Amount', 194, y, { align: 'right' }); y += 5;
    doc.setTextColor(30, 30, 30);
    (room.items || []).forEach((it) => {
      need(10);
      doc.text(String(it.name || '').slice(0, 34), 16, y);
      doc.text(String(it.size || ''), 78, y);
      doc.text(`${it.qty || 0} ${it.unit || ''}`, 112, y);
      doc.text(rs(it.rate), 140, y);
      doc.text(rs((Number(it.qty) || 0) * (Number(it.rate) || 0)), 194, y, { align: 'right' });
      y += 4;
      if (it.specification) { doc.setTextColor(120, 120, 120); doc.text(String(it.specification).slice(0, 90), 16, y); doc.setTextColor(30, 30, 30); y += 5; }
      y += 1;
    });
    y += 4;
  });

  need(70);
  doc.setFontSize(16); doc.text('Summary', 14, y); y += 9; doc.setFontSize(11);
  const line = (label, val, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.text(label, 14, y); doc.text(rs(val), 194, y, { align: 'right' }); y += 7; };
  line('Execution subtotal', t.subtotal);
  if (Number(p.design_fee)) line('Professional / design fees', p.design_fee);
  if (t.discount) line(`Discount (${p.discount_pct}%)`, -t.discount);
  line(`GST (${p.gst_pct}%)`, t.gst);
  line('Grand Total', t.grand, true);
  y += 4;
  doc.setFontSize(14); doc.setFont('helvetica', 'bold'); doc.text('Payment Stages', 14, y); y += 8; doc.setFontSize(11);
  (p.payment_stages || []).forEach((s) => line(`${s.label} (${s.pct}%)`, (t.grand * (Number(s.pct) || 0)) / 100));
  y += 4;
  doc.setFontSize(14); doc.setFont('helvetica', 'bold'); doc.text('Project Timeline', 14, y); y += 8; doc.setFontSize(11); doc.setFont('helvetica', 'normal');
  (p.timeline || []).forEach((s) => { need(8); doc.text(s.label, 14, y); doc.text(s.when, 194, y, { align: 'right' }); y += 7; });
  y += 6; need(24);
  doc.setFontSize(10); doc.setTextColor(90, 90, 90);
  doc.text('Terms: Quotation valid for 15 days. Work starts after advance payment and design finalisation.', 14, y); y += 6;
  doc.text('Jogur Interior, Bengaluru | +91 96066 57028 | @jogur_interior', 14, y);

  doc.save(`Jogur-Interior-Quotation-${(p.client_name || 'Client').replace(/\s+/g, '-')}.pdf`);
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
