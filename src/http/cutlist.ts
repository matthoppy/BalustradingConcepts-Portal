import type { BomLine } from "../designer/types";
import type { CutPlan, PlanBar } from "../cutting";
import { CAP_SIZES, INNER_RAIL_SIZES, LOWER_RAIL_SIZES } from "../designer/profiles";

/**
 * Workshop cutting list: one block per profile, each distinct cut gets a
 * letter (A, B, C, longest first), and the bar plan refers to those letters.
 */

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface CutRow {
  mark: string;
  code: string;
  lengthMm: number;
  qty: number;
  leftDeg: number;
  rightDeg: number;
  holes: string;
  /** From the LEFT end of the piece to the first hole centre. */
  firstHoleMm?: number;
  note: string;
}

export interface CutGroup {
  code: string;
  name: string;
  rows: CutRow[];
}

function splitDescription(description: string): { name: string; note: string } {
  const match = /^(.*?)\s*\((.*)\)\s*$/.exec(description);
  if (!match) return { name: description.trim(), note: "" };
  // The angle columns already say "top cut 37.5°", so keep only the rest of the note.
  const note = match[2]!.replace(/(^|,\s*)top cut [\d.]+°/i, "").replace(/^,\s*/, "").trim();
  return { name: match[1]!.trim(), note };
}

function holesText(line: BomLine): string {
  if (line.wallEndCut) return "Wall bracket end";
  if (line.holeSpacingMm == null) return "";
  const punched = /punched/i.test(line.description) && !/unpunched/i.test(line.description);
  const count = line.balusterQty != null ? `${line.balusterQty} holes` : "holes";
  const first = line.firstCutMm != null ? `1st hole centre ${line.firstCutMm} from the LEFT end` : "";
  return punched
    ? `${line.firstCutMm != null ? `Cut so the 1st hole centre is ${line.firstCutMm} from the LEFT end. ` : ""}Punched ${count} at ${line.holeSpacingMm} c/c.`
    : `Drill ${count} at ${line.holeSpacingMm} c/c${first ? `, ${first}` : ""}.`;
}

function markFor(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Aluminium cuts grouped by profile, identical cuts merged, lettered longest first. */
export function cutGroups(lines: BomLine[]): CutGroup[] {
  const groups = new Map<string, CutGroup>();
  for (const line of lines) {
    if (line.category !== "aluminium" || !line.lengthMm || line.qty <= 0) continue;
    const { name, note } = splitDescription(line.description);
    const group = groups.get(line.code) ?? { code: line.code, name, rows: [] };
    const row: CutRow = {
      mark: "",
      code: line.code,
      lengthMm: line.lengthMm,
      qty: line.qty,
      leftDeg: line.endAngleDeg ?? 0,
      rightDeg: line.endAngle2Deg ?? 0,
      holes: holesText(line),
      firstHoleMm: line.holeSpacingMm != null ? line.firstCutMm : undefined,
      note,
    };
    const same = group.rows.find(
      (r) => r.lengthMm === row.lengthMm && r.leftDeg === row.leftDeg && r.rightDeg === row.rightDeg && r.holes === row.holes && r.note === row.note,
    );
    if (same) same.qty += row.qty;
    else group.rows.push(row);
    groups.set(line.code, group);
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => b.lengthMm - a.lengthMm);
    group.rows.forEach((row, index) => (row.mark = markFor(index)));
  }
  return [...groups.values()];
}

export function angleWord(deg: number): string {
  if (!deg || Math.abs(deg) < 0.05) return "Square";
  return `${Number(deg.toFixed(2))}°`;
}

// ---------------------------------------------------------------- sections

type Shape = { w: number; h: number; d: string; extra?: string };

function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${x},${y} H${x + w} V${y + h} H${x} Z`;
}

function hollow(w: number, h: number, t: number): string {
  return `${rectPath(0, 0, w, h)} ${rectPath(t, t, w - 2 * t, h - 2 * t)}`;
}

function capShape(w: number, h: number, ellipse: boolean): Shape {
  const t = 2.2;
  const foot = 11;
  const pipes = `<circle cx="${w / 2 - 20}" cy="5" r="2.2" /><circle cx="${w / 2 + 20}" cy="5" r="2.2" />`;
  if (ellipse) {
    const ry = h * 0.6;
    const d = `M0,${h} V${ry} A${w / 2},${ry} 0 0 1 ${w},${ry} V${h} H${w - foot} V${h - t} H${w - t} V${ry} A${w / 2 - t},${ry - t} 0 0 0 ${t},${ry} V${h - t} H${foot} V${h} Z`;
    return { w, h, d, extra: pipes.replace(/cy="5"/g, `cy="${h * 0.3}"`) };
  }
  const d = `M0,0 H${w} V${h} H${w - foot} V${h - t} H${w - t} V${t} H${t} V${h - t} H${foot} V${h} H0 Z`;
  return { w, h, d, extra: pipes };
}

function postShape(w: number, h: number, pockets: number): Shape {
  const t = 2;
  if (!pockets) {
    const r = 2.4;
    const pipes = [
      [t + r + 1, t + r + 1],
      [w - t - r - 1, t + r + 1],
      [t + r + 1, h - t - r - 1],
      [w - t - r - 1, h - t - r - 1],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" />`)
      .join("");
    return { w, h, d: hollow(w, h, t), extra: pipes };
  }
  const p = 19.6;
  const depth = 18;
  const x0 = (w - p) / 2;
  const right = pockets === 2 ? `H${w} V${h} H${x0 + p} V${h - depth} H${x0} V${h} H0` : `H${w} V${h} H0`;
  const d = `M0,0 H${x0} V${depth} H${x0 + p} V0 ${right} Z`;
  return { w, h, d };
}

function shapeFor(code: string, name: string): Shape | null {
  const key = code.replace(/\s+(P|PU)$/, "").trim();
  const cap = CAP_SIZES[key];
  if (cap) return capShape(cap.widthMm, cap.heightMm, cap.shape !== "rect");
  const inner = INNER_RAIL_SIZES[key];
  if (inner) {
    const { widthMm: w, heightMm: h } = inner;
    const slot = key === "DRI2" ? `M${(w - 16) / 2},${h} V${h - 4} H${(w + 16) / 2} V${h}` : "";
    return { w, h, d: `${rectPath(0, 0, w, h)}`, extra: slot ? `<path d="${slot}" fill="#fff" />` : "" };
  }
  const lower = LOWER_RAIL_SIZES[key];
  if (lower) {
    const { widthMm: w, heightMm: h } = lower;
    const m = 19.6;
    const a = (w - m) / 2;
    const t = 2.4;
    return { w, h, d: `M0,0 H${a} V${t} H${t} V${h - t} H${w - t} V${t} H${w - a} V0 H${w} V${h} H0 Z` };
  }
  if (key === "DTS3") return { w: 16, h: 19, d: hollow(16, 19, 1.4) };
  if (key === "DTH") return { w: 19, h: 19, d: hollow(19, 19, 1.4) };
  if (key === "AIR" || key === "AIR2")
    return { w: 21.5, h: 9.5, d: "M0,0 H21.5 V1.6 H20.2 V9.5 H18.8 V1.6 H2.7 V9.5 H1.3 V1.6 H0 Z" };
  if (key === "AIA") return { w: 26, h: 7.5, d: rectPath(0, 0, 26, 7.5), extra: `<circle cx="13" cy="3.75" r="2.4" fill="#fff" />` };
  if (key === "DIA") return { w: 24, h: 4, d: "M0,1 H2.5 V0 H21.5 V1 H24 V3 H21.5 V4 H2.5 V3 H0 Z" };
  if (key === "VPE" || key === "VPH2" || key === "VPC") return postShape(50, 40, 0);
  if (key === "VPM2") return postShape(40, 50, 0);
  if (key === "APS" || key === "APS2") return postShape(50, 50, 1);
  if (key === "APE" || key === "APE2" || key === "API" || key === "API2") return postShape(60, 50, /API/.test(key) ? 2 : 1);
  if (key === "APQ2" || key === "APT") return postShape(50, 40, 1);
  const size = /(\d{2,3})\s*[x×]\s*(\d{1,3})/i.exec(name);
  if (size) return { w: Number(size[1]), h: Number(size[2]), d: rectPath(0, 0, Number(size[1]), Number(size[2])) };
  return null;
}

/** A small to-scale-ish cross section of the profile, for the cutter to recognise the material. */
export function sectionSvg(code: string, name: string, colour = "#1d1d1d"): string {
  const shape = shapeFor(code, name);
  if (!shape) return `<div class="xsec xsec-none">${esc(code)}</div>`;
  const maxW = 96;
  const maxH = 54;
  const s = Math.min(maxW / shape.w, maxH / shape.h, 3.2);
  const w = shape.w * s;
  const h = shape.h * s;
  const ox = 4;
  const oy = 16;
  const W = ox + w + 22;
  const H = oy + h + 4;
  const sw = 1.2 / s;
  const dim = "#c0392b";
  return `<figure class="xsec"><svg viewBox="0 0 ${n(W)} ${n(H)}" width="${n(W)}" height="${n(H)}" role="img" aria-label="${esc(code)} cross section">
    <g stroke="${dim}" stroke-width=".8" fill="none">
      <line x1="${ox}" y1="8" x2="${n(ox + w)}" y2="8" /><line x1="${ox}" y1="4" x2="${ox}" y2="12" /><line x1="${n(ox + w)}" y1="4" x2="${n(ox + w)}" y2="12" />
      <line x1="${n(ox + w + 9)}" y1="${oy}" x2="${n(ox + w + 9)}" y2="${n(oy + h)}" /><line x1="${n(ox + w + 5)}" y1="${oy}" x2="${n(ox + w + 13)}" y2="${oy}" /><line x1="${n(ox + w + 5)}" y1="${n(oy + h)}" x2="${n(ox + w + 13)}" y2="${n(oy + h)}" />
    </g>
    <g font-size="8" fill="${dim}" font-family="system-ui, sans-serif">
      <text x="${n(ox + w / 2)}" y="6" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="3">${n(shape.w)}</text>
      <text x="${n(ox + w + 12)}" y="${n(oy + h / 2 + 3)}" paint-order="stroke" stroke="#fff" stroke-width="3">${n(shape.h)}</text>
    </g>
    <g transform="translate(${ox} ${oy}) scale(${n4(s)})" fill="${colour}" fill-opacity=".3" stroke="${colour}" stroke-width="${n4(sw)}" fill-rule="evenodd" stroke-linejoin="round"><path d="${shape.d}" />${(shape.extra ?? "").replace(/<circle /g, `<circle fill="#fff" fill-opacity="1" stroke-width="${n4(sw)}" `)}</g>
  </svg><figcaption>${esc(code)}</figcaption></figure>`;
}

function n4(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

function n(value: number): string {
  return String(Math.round(value * 10) / 10);
}

// ---------------------------------------------------------------- bar plan

function barKey(bar: PlanBar): string {
  return `${bar.source}|${bar.stockMm}|${bar.pieces.map((p) => `${p.label ?? ""}:${p.lengthMm}`).join(",")}|${Math.round(bar.leftoverMm)}|${bar.reusable}`;
}

function barDiagram(bar: PlanBar, rows: Map<string, CutRow>, kerfMm: number): string {
  const W = 1000;
  const top = 24;
  const h = 40;
  const k = W / bar.stockMm;
  const out: string[] = [];
  const gap = Math.max(kerfMm * k, 2.5);
  // Very short pieces are drawn at a readable minimum width; shrink everything if that overruns the bar.
  const drawn = bar.pieces.map((piece) => Math.max(piece.lengthMm * k, 56));
  const used = drawn.reduce((sum, w) => sum + w + gap, 0);
  const fit = used > W ? W / used : 1;
  let x = 0;
  for (const [index, piece] of bar.pieces.entries()) {
    const row = rows.get(piece.label ?? "");
    const len = drawn[index]! * fit;
    const slant = (deg: number) => Math.min(h * Math.tan((Math.abs(deg) * Math.PI) / 180), len * 0.3);
    const dl = slant(row?.leftDeg ?? 0);
    const dr = slant(row?.rightDeg ?? 0);
    const x0 = x;
    const x1 = x + len;
    out.push(`<polygon class="pc" points="${n(x0)},${top + h} ${n(x0 + dl)},${top} ${n(x1)},${top} ${n(x1 - dr)},${top + h}" />`);
    const mid = (x0 + x1) / 2;
    const wide = len > 70;
    out.push(`<text class="mk" x="${n(mid)}" y="${top + h / 2 + 8}" text-anchor="middle">${esc(piece.label ?? "")}</text>`);
    out.push(`<text class="ln" x="${n(mid)}" y="${top + h + 22}" text-anchor="middle">${len > 48 ? piece.lengthMm : ""}</text>`);
    if (row?.firstHoleMm != null) {
      const hx = x0 + (row.firstHoleMm / piece.lengthMm) * len;
      out.push(`<line class="hole" x1="${n(hx)}" y1="${top - 5}" x2="${n(hx)}" y2="${top + h + 5}" />`);
      if (wide) out.push(`<text class="hd" x="${n(hx + 4)}" y="${top - 7}">${row.firstHoleMm}</text>`);
    }
    x = x1 + gap * fit;
  }
  const left = Math.round(bar.leftoverMm);
  if (x < W - 1) {
    const rest = W - x;
    out.push(`<rect class="rest${bar.reusable ? " keep" : ""}" x="${n(x)}" y="${top}" width="${n(rest)}" height="${h}" />`);
    if (rest > 34) out.push(`<text class="rt" x="${n(x + rest / 2)}" y="${top + h / 2 + 7}" text-anchor="middle">${left}${rest > 120 ? ` ${bar.reusable ? "keep" : "waste"}` : ""}</text>`);
  }
  return `<svg class="cl-bar" viewBox="-4 0 1008 ${top + h + 28}" role="img" aria-label="Bar plan">
    <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#bbb" stroke-width="2" /></pattern></defs>
    ${out.join("")}
  </svg>`;
}

function barPlanHtml(plan: CutPlan, rows: Map<string, CutRow>, kerfMm: number): string {
  const groups: Array<{ bar: PlanBar; count: number }> = [];
  for (const bar of plan.bars) {
    const key = barKey(bar);
    const found = groups.find((g) => barKey(g.bar) === key);
    if (found) found.count += 1;
    else groups.push({ bar, count: 1 });
  }
  let index = 1;
  return groups
    .map(({ bar, count }) => {
      const label = count > 1 ? `Bars ${index}–${index + count - 1}` : `Bar ${index}`;
      index += count;
      const source = bar.source === "offcut" ? `offcut ${bar.stockMm}` : `new ${bar.stockMm}`;
      return `<div class="cl-bar-row"><div class="cl-bar-label"><b>${label}</b>${count > 1 ? ` <span class="times">× ${count}</span>` : ""}<br><span class="muted">${source}</span></div>${barDiagram(bar, rows, kerfMm)}</div>`;
    })
    .join("");
}

export interface ProfilePlan {
  code: string;
  description: string;
  stock: number;
  plan: CutPlan;
}

export function cutListHtml(groups: CutGroup[], plans: ProfilePlan[], colour: string, kerfMm: number): string {
  if (!groups.length) return "<p>No extrusion cuts on this quote.</p>";
  return groups
    .map((group) => {
      const plan = plans.find((p) => p.code === group.code);
      const pieces = group.rows.reduce((sum, row) => sum + row.qty, 0);
      const newBars = plan ? plan.plan.bars.filter((bar) => bar.source === "bar").length : 0;
      const offcutBars = plan ? plan.plan.bars.filter((bar) => bar.source === "offcut").length : 0;
      const rows = group.rows
        .map(
          (row) => `<tr>
            <td class="mark">${row.mark}</td>
            <td class="len">${row.lengthMm}</td>
            <td class="qty">× ${row.qty}</td>
            <td class="end">${angleWord(row.leftDeg)}</td>
            <td class="end">${angleWord(row.rightDeg)}</td>
            <td class="holes">${esc(row.holes) || '<span class="muted">–</span>'}${row.note ? `<div class="note">${esc(row.note)}</div>` : ""}</td>
          </tr>`,
        )
        .join("");
      const unplaced = plan?.plan.unplaced.length ? `<div class="warn">${plan.plan.unplaced.length} pieces are longer than the stock bar and the offcuts.</div>` : "";
      return `<section class="profile">
        <header class="profile-head">
          ${sectionSvg(group.code, group.name, colour)}
          <div class="profile-title"><h2>${esc(group.code)}</h2><div>${esc(group.name)}</div>
            <div class="muted">${pieces} pieces · ${newBars} new bar${newBars === 1 ? "" : "s"} of ${plan?.stock ?? "?"}${offcutBars ? ` + ${offcutBars} offcut${offcutBars === 1 ? "" : "s"}` : ""} · kerf ${kerfMm}</div>
          </div>
        </header>
        <table class="cuts"><thead><tr><th>Cut</th><th>Length mm</th><th>Qty</th><th>LEFT end</th><th>RIGHT end</th><th>Holes / notes</th></tr></thead><tbody>${rows}</tbody></table>
        ${plan ? `<div class="cl-bars"><div class="cl-bars-head">Bar plan: cut these from each bar, left to right${group.rows.some((r) => r.firstHoleMm != null) ? '. <span class="cl-key"><i class="cl-hole-key"></i> red line = 1st hole centre, measured from the LEFT end of the piece</span>' : ""}</div>${barPlanHtml(plan.plan, new Map(group.rows.map((r) => [r.mark, r])), kerfMm)}</div>` : ""}
        ${unplaced}
      </section>`;
    })
    .join("");
}

export const CUTLIST_CSS = `
  .profile { border:1px solid var(--line, #ddd); border-radius:10px; padding:.8rem 1rem; margin:0 0 1rem; break-inside:avoid; page-break-inside:avoid; background:#fff; }
  .profile-head { display:flex; gap:1rem; align-items:center; margin-bottom:.5rem; }
  .profile-title h2 { margin:0; font-size:1.35rem; letter-spacing:.02em; }
  .xsec { margin:0; min-width:110px; text-align:center; flex:none; }
  .xsec svg { display:block; margin:0 auto; }
  .xsec figcaption { font-size:.7rem; color:#666; font-weight:700; }
  .xsec-none { width:96px; height:50px; border:1px dashed #bbb; border-radius:6px; display:flex; align-items:center; justify-content:center; font-size:.75rem; color:#888; }
  table.cuts { width:100%; border-collapse:collapse; display:table; }
  table.cuts th { text-align:left; font-size:.72rem; text-transform:uppercase; color:#666; border-bottom:2px solid #333; padding:.25rem .4rem; }
  table.cuts td { border-bottom:1px solid #ddd; padding:.35rem .4rem; vertical-align:top; }
  table.cuts td.mark { font-weight:800; font-size:1.15rem; width:2.2rem; }
  table.cuts td.len { font-weight:800; font-size:1.25rem; width:6rem; font-variant-numeric:tabular-nums; }
  table.cuts td.qty { font-weight:700; font-size:1.05rem; width:4rem; }
  table.cuts td.end { width:5.2rem; white-space:nowrap; }
  table.cuts td.holes { font-size:.88rem; }
  table.cuts .note { color:#666; font-size:.8rem; margin-top:.1rem; }
  .cl-bars { margin-top:.6rem; }
  .cl-bars-head { font-size:.72rem; text-transform:uppercase; color:#666; margin-bottom:.25rem; }
  .cl-bar-row { display:flex; align-items:center; gap:.6rem; margin:.25rem 0; }
  .cl-bar-label { width:6.5rem; flex:none; font-size:.8rem; line-height:1.15; }
  .cl-bar-label .times { font-weight:800; }
  .cl-bar { flex:1; width:100%; min-width:0; height:auto; display:block; font-family:system-ui, sans-serif; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .cl-bar .pc { fill:#e9eff9; stroke:#222; stroke-width:1.4; vector-effect:non-scaling-stroke; }
  .cl-bar .mk { font-size:22px; font-weight:800; fill:#111; }
  .cl-bar .ln { font-size:19px; fill:#333; }
  .cl-bar .hole { stroke:#d32f2f; stroke-width:2; vector-effect:non-scaling-stroke; }
  .cl-bar .hd { font-size:17px; font-weight:700; fill:#d32f2f; }
  .cl-bar .rest { fill:url(#hatch); stroke:#999; stroke-width:1; stroke-dasharray:4 3; vector-effect:non-scaling-stroke; }
  .cl-bar .rest.keep { fill:#e8f5e9; stroke:#2e7d32; }
  .cl-bar .rt { font-size:19px; fill:#555; }
  .cl-bar-row { align-items:center; }
  .cl-key { text-transform:none; color:#444; }
  .cl-hole-key { display:inline-block; width:0; height:.8em; border-left:2px solid #d32f2f; vertical-align:middle; margin:0 .2rem; }
  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    body { font-size: 10pt; }
    .profile { border-color:#999; }
    table.cuts thead { display: table-header-group; }
    span.print-only { display:inline; }
  }
`;
