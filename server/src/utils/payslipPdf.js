function pdfText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/[\\()]/g, '\\$&');
}

function wrap(text, width = 88) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!word) continue;
    if (current && `${current} ${word}`.length > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function inr(value) {
  return `INR ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))}`;
}

function textCommand(text, y, { font = 'F1', size = 11, x = 48 } = {}) {
  return `BT /${font} ${size} Tf ${x} ${y} Td (${pdfText(text)}) Tj ET`;
}

export function createPayslipPdf(slip) {
  const period = new Date(`${slip.periodStart.toISOString().slice(0, 10)}T00:00:00.000Z`)
    .toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const employeeName = `${slip.employee.firstName} ${slip.employee.lastName}`.trim();
  const rows = [
    { text: 'WORKLANCE - PAYSLIP', font: 'F2', size: 19, gap: 28 },
    { text: `${period} | ${slip.branch.name}`, font: 'F1', size: 11, gap: 24 },
    { text: `Employee: ${employeeName}`, font: 'F2', size: 12, gap: 19 },
    { text: `Employee code: ${slip.employee.employeeCode || 'Not assigned'}`, gap: 17 },
    { text: `Email: ${slip.employee.email}`, gap: 17 },
    { text: `Pay period: ${slip.periodStart.toISOString().slice(0, 10)} to ${slip.periodEnd.toISOString().slice(0, 10)}`, gap: 17 },
    { text: `Status: ${slip.status === 'PAID' ? 'Paid' : 'Finalized'}`, gap: 25 },
    { text: 'PAY COMPONENTS', font: 'F2', size: 12, gap: 19 },
    { text: 'Component | Type | Amount (INR)', font: 'F2', size: 10, gap: 16 },
  ];

  for (const item of slip.items) {
    const type = item.kind === 'EARNING' ? 'Earning' : 'Deduction';
    for (const part of wrap(`${item.name} | ${type} | INR ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(item.amount))}`, 88)) {
      rows.push({ text: part, gap: 15 });
    }
  }

  rows.push(
    { text: `Gross earnings: ${inr(slip.grossEarnings)}`, font: 'F2', gap: 18 },
    { text: `Total deductions: ${inr(slip.totalDeductions)}`, gap: 18 },
    { text: `NET PAY: ${inr(slip.netPay)}`, font: 'F2', size: 14, gap: 27 },
  );
  for (const line of wrap('Payroll figures are based on records maintained in Worklance. Verify applicable tax and statutory calculations separately.', 88)) {
    rows.push({ text: line, size: 9, gap: 13 });
  }

  const pages = [];
  let page = [];
  let y = 748;
  for (const row of rows) {
    if (y - row.gap < 50 && page.length) {
      pages.push(page);
      page = [textCommand('WORKLANCE - PAYSLIP (CONTINUED)', 748, { font: 'F2', size: 13 })];
      y = 718;
    }
    y -= row.gap;
    page.push(textCommand(row.text, y, row));
  }
  if (page.length) pages.push(page);

  const fontRegularId = 3 + pages.length * 2;
  const fontBoldId = fontRegularId + 1;
  const objects = new Array(fontBoldId + 1);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const pageRefs = pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  objects[2] = `<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`;

  pages.forEach((commands, index) => {
    const pageId = 3 + index * 2;
    const streamId = pageId + 1;
    const stream = `${commands.join('\n')}\n`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}endstream`;
  });
  objects[fontRegularId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[fontBoldId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(document, 'ascii');
    document += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document, 'ascii');
  document += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) document += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  document += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(document, 'ascii');
}
