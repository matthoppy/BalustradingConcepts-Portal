import type { GlassPane } from "../designer/types";

export interface GlassOrderDoc {
  jobNumber: string;
  orderDate: string;
  panes: GlassPane[];
}

/** A4 PDF. Summary page, then one pane per page. No customer name. */
export function glassOrderPdf(doc: GlassOrderDoc): Uint8Array {
  const pages: string[] = [summaryPage(doc), ...doc.panes.map((pane, index) => panePage(doc, pane, index))];
  return buildPdf(pages);
}

export function pdfFilename(jobNumber: string, orderDate: string): string {
  return `${jobNumber}_GlassOrder_${orderDate.replace(/-/g, "")}.pdf`;
}

function summaryPage(doc: GlassOrderDoc): string {
  const lines = [
    "Balustrading Concepts",
    "Glass order — Glasslines",
    `Job ${doc.jobNumber}    ${doc.orderDate}`,
    "Supplier copy. Customer name is not printed.",
    "",
    "Pane     Qty   Slope W x vertical H    Pitch   Glass                 Edgework",
  ];
  const groups = new Map<string, { pane: GlassPane; qty: number }>();
  for (const pane of doc.panes) {
    const key = `${pane.widthMm}|${pane.heightMm}|${pane.pitchDeg}|${pane.glassCode}|${pane.edgework}|${pane.hold ?? ""}`;
    const found = groups.get(key);
    if (found) found.qty += 1;
    else groups.set(key, { pane, qty: 1 });
  }
  let row = 0;
  for (const { pane, qty } of groups.values()) {
    const pitch = Math.abs(pane.pitchDeg) < 0.05 ? "level" : `${pane.pitchDeg.toFixed(2)} deg`;
    lines.push(
      `${pane.id.padEnd(8)} ${String(qty).padEnd(5)} ${Math.round(pane.widthMm)} x ${Math.round(pane.heightMm)} mm`.padEnd(42) +
        `${pitch.padEnd(8)}${pane.glassCode}  ${pane.thicknessMm} mm  ${pane.edgework}${pane.hold ? "  HOLD, DON'T ORDER" : ""}`,
    );
    row += 1;
    if (row > 28) break;
  }
  lines.push("");
  for (const note of new Set(doc.panes.flatMap((pane) => (pane.note ? [pane.note] : [])))) lines.push(...wrap(note));
  lines.push(`Panes ${doc.panes.length}. Default edgework is flat polish, editable per pane.`);
  lines.push("Raked panes are parallelograms: plumb ends, top and bottom along the pitch.");
  lines.push("Safety standard on each page. Dimensions are finished size, millimetres, 1:1 in the DXF.");
  return textOps(lines, 40, 800, 11);
}

function panePage(doc: GlassOrderDoc, pane: GlassPane, index: number): string {
  const ops: string[] = [];
  ops.push(textOps([
    pane.hold ? "HOLD, DON'T ORDER. This size is not settled." : "Balustrading Concepts",
    `Job ${doc.jobNumber}   ${doc.orderDate}   Glasslines`,
    `${pane.id} of ${doc.panes.length}    ${pane.shape}    pitch ${Math.abs(pane.pitchDeg) < 0.05 ? "level" : pane.pitchDeg.toFixed(2) + " deg"}`,
  ], 40, 810, 11));

  const maxW = 460;
  const maxH = 460;
  const bounds = boundsOf(pane.outline);
  const scale = Math.min(maxW / Math.max(bounds.width, 1), maxH / Math.max(bounds.height, 1));
  const ox = 70;
  const oy = 250;
  const map = (x: number, y: number) => [ox + (x - bounds.minX) * scale, oy + (y - bounds.minY) * scale] as const;
  const outline = pane.outline.length >= 4 ? pane.outline : [
    { x: 0, y: 0 },
    { x: pane.widthMm, y: 0 },
    { x: pane.widthMm, y: pane.heightMm },
    { x: 0, y: pane.heightMm },
  ];
  ops.push("0.8 w");
  outline.forEach((point, i) => {
    const [x, y] = map(point.x, point.y);
    ops.push(`${i === 0 ? `${fmt(x)} ${fmt(y)} m` : `${fmt(x)} ${fmt(y)} l`}`);
  });
  ops.push("s");

  for (const hole of pane.holes) {
    const [x, y] = map(hole.xMm, hole.yMm);
    const r = (hole.diameterMm / 2) * scale;
    ops.push(`${fmt(x)} ${fmt(y)} ${fmt(r)} 0 360 arc s`);
  }

  const [x0, y0] = map(0, 0);
  const slope = outline[1] ?? { x: pane.widthMm, y: 0 };
  const [x1, y1] = map(slope.x, slope.y);
  ops.push(`0.4 w ${fmt(x0)} ${fmt(y0 - 14)} m ${fmt(x1)} ${fmt(y1 - 14)} l S`);
  ops.push(textAt(`slope ${Math.round(pane.widthMm)} mm`, (x0 + x1) / 2 - 40, Math.min(y0, y1) - 28, 10));
  ops.push(textAt(`vertical ${Math.round(pane.heightMm)} mm`, x0 - 8, (y0 + map(0, pane.heightMm)[1]) / 2, 10));

  const block = [
    `Glass ${pane.glassCode}   ${pane.thicknessMm} mm   ${pane.laminated ? "laminated" : "toughened"}`,
    pane.standard,
    `Edgework: ${pane.edgework}`,
    pane.interlayer !== "NONE" ? `Interlayer: ${pane.interlayer}` : "",
    `Holes ${pane.holes.length}   Cutouts ${pane.cutouts.length}`,
    ...wrap(pane.note ?? ""),
    "Finished size. Flat polish unless this page says otherwise.",
  ].filter(Boolean);
  ops.push(textOps(block, 40, Math.max(120, 30 + 15 * (block.length - 1)), 11));
  void index;
  return ops.join("\n");
}

function boundsOf(points: Array<{ x: number; y: number }>): { minX: number; minY: number; width: number; height: number } {
  if (points.length === 0) return { minX: 0, minY: 0, width: 1, height: 1 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { minX, minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

/** Break a long note so it stays on the A4 page. */
function wrap(text: string, max = 88): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const last = out[out.length - 1];
    if (last != null && last.length + 1 + word.length <= max) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

function textOps(lines: string[], x: number, y: number, size: number): string {
  return lines.map((line, i) => textAt(line, x, y - i * (size + 4), size)).join("\n");
}

function textAt(text: string, x: number, y: number, size: number): string {
  return `BT /F1 ${size} Tf ${fmt(x)} ${fmt(y)} Td (${escapePdf(text)}) Tj ET`;
}

function escapePdf(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

function buildPdf(contents: string[]): Uint8Array {
  const encoder = new TextEncoder();
  const objects: string[] = [];
  const pageIds: number[] = [];
  const contentIds: number[] = [];
  // 1 catalog, 2 pages, 3 font, then pairs of content + page
  let next = 4;
  for (const content of contents) {
    contentIds.push(next);
    objects[next] = `<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`;
    next += 1;
    pageIds.push(next);
    objects[next] = ""; // filled after we know the id
    next += 1;
  }
  const fontId = 3;
  objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pageIds.forEach((pageId, i) => {
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`;
  });
  objects[2] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`;
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let length = 0;
  const push = (text: string) => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    length += bytes.length;
  };
  push("%PDF-1.4\n");
  for (let id = 1; id < objects.length; id += 1) {
    if (!objects[id]) continue;
    offsets[id] = length;
    push(`${id} 0 obj\n${objects[id]}\nendobj\n`);
  }
  const xref = length;
  let xrefBody = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    xrefBody += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  push(xrefBody);
  push(`trailer << /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(length);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}
