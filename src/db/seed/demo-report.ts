// Builds a small, valid one-page PDF lab report with invented values (no library needed).
// Used for the demo patient so the AI summarizer can be shown without any real person's data.

const LINES: [string, number?][] = [
  ["Shapla Specialized Hospital - Laboratory (fictional)", 15],
  ["Patient: Rahima Begum    Age/Sex: 58 F    Sample: Blood", 10],
  ["Report date: 01 Dec 2026    Ref. by: Dr. Farhan Kabir", 10],
  ["", 10],
  ["COMPLETE BLOOD COUNT", 12],
  ["Test                     Result      Unit        Reference range", 10],
  ["Haemoglobin              10.4        g/dL        12.0 - 15.5", 10],
  ["WBC count                7.8         x10^9/L     4.0 - 11.0", 10],
  ["Platelet count           260         x10^9/L     150 - 400", 10],
  ["ESR                      32          mm/1st hr   0 - 20", 10],
  ["", 10],
  ["BLOOD SUGAR & KIDNEY", 12],
  ["Fasting blood glucose    7.9         mmol/L      3.9 - 6.1", 10],
  ["HbA1c                    7.4         %           4.0 - 5.6", 10],
  ["Serum creatinine         0.9         mg/dL       0.6 - 1.1", 10],
  ["", 10],
  ["This is an invented sample report for software demonstration only.", 9],
];

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

export function demoLabReportPdf(): Uint8Array {
  let y = 800;
  const text = LINES.map(([t, size = 10]) => {
    const line = `BT /F1 ${size} Tf 50 ${y} Td (${esc(t)}) Tj ET`;
    y -= size + 10;
    return line;
  }).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(text, "latin1")} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, "latin1"));
}
