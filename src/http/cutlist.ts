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
  const pad = 3;
  const box = 84;
  const scale = Math.min((box - 2 * pad) / shape.w, (box * 0.62 - 2 * pad) / shape.h, 2.6);
  const vw = shape.w + (2 * pad) / scale;
  const vh = shape.h + (2 * pad) / scale;
  const sw = 1.1 / scale;
  return `<figure class="xsec"><svg viewBox="${-pad / scale} ${-pad / scale} ${vw} ${vh}" width="${n(vw * scale)}" height="${n(vh * scale)}" role="img" aria-label="${esc(code)} cross section">
    <g fill="${colour}" fill-opacity=".18" stroke="${colour}" stroke-width="${sw}" fill-rule="evenodd"><path d="${shape.d}" />${(shape.extra ?? "").replace(/<circle /g, `<circle fill="none" stroke-width="${sw}" `)}</g>
  </svg><figcaption>${n(shape.w)} × ${n(shape.h)}</figcaption></figure>`;
}

function n(value: number): string {
  return String(Math.round(value * 10) / 10);
}

// ---------------------------------------------------------------- bar plan

function barKey(bar: PlanBar): string {
  return `${bar.source}|${bar.stockMm}|${bar.pieces.map((p) => `${p.label ?? ""}:${p.lengthMm}`).join(",")}|${Math.round(bar.leftoverMm)}|${bar.reusable}`;
}

function barDiagram(bar: PlanBar, firstHole: Map<string, number>): string {
  const segs = bar.pieces
    .map((piece) => {
      const pct = (piece.lengthMm / bar.stockMm) * 100;
      const hole = firstHole.get(piece.label ?? "");
      const tick = hole != null ? `<i class="cl-hole" style="left:${((hole / piece.lengthMm) * 100).toFixed(2)}%"></i>` : "";
      const text = pct < 7 ? `<b>${esc(piece.label ?? "")}</b>` : `<b>${esc(piece.label ?? "")}</b> ${piece.lengthMm}`;
      return `<span class="cl-seg" style="width:${pct.toFixed(2)}%" title="${esc(piece.label ?? "")} ${piece.lengthMm}">${tick}${text}</span>`;
    })
    .join("");
  const left = Math.round(bar.leftoverMm);
  const leftPct = Math.max(0, (bar.leftoverMm / bar.stockMm) * 100);
  const leftSeg = left > 0 ? `<span class="cl-seg rest${bar.reusable ? " keep" : ""}" style="width:${leftPct.toFixed(2)}%">${leftPct < 7 ? left : `${left} ${bar.reusable ? "keep" : "waste"}`}</span>` : "";
  return `<div class="cl-bar">${segs}${leftSeg}</div>`;
}

function barPlanHtml(plan: CutPlan, firstHole: Map<string, number>): string {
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
      return `<div class="cl-bar-row"><div class="cl-bar-label"><b>${label}</b>${count > 1 ? ` <span class="times">× ${count}</span>` : ""}<br><span class="muted">${source}</span></div>${barDiagram(bar, firstHole)}</div>`;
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
        ${plan ? `<div class="cl-bars"><div class="cl-bars-head">Bar plan: cut these from each bar, left to right${group.rows.some((r) => r.firstHoleMm != null) ? '. <span class="cl-key"><i class="cl-hole-key"></i> red line = 1st hole centre, measured from the LEFT end of each piece</span>' : ""}</div>${barPlanHtml(plan.plan, new Map(group.rows.filter((r) => r.firstHoleMm != null).map((r) => [r.mark, r.firstHoleMm!])))}</div>` : ""}
        ${unplaced}
      </section>`;
    })
    .join("");
}

export const CUTLIST_CSS = `
  .profile { border:1px solid var(--line, #ddd); border-radius:10px; padding:.8rem 1rem; margin:0 0 1rem; break-inside:avoid; page-break-inside:avoid; background:#fff; }
  .profile-head { display:flex; gap:1rem; align-items:center; margin-bottom:.5rem; }
  .profile-title h2 { margin:0; font-size:1.35rem; letter-spacing:.02em; }
  .xsec { margin:0; width:96px; text-align:center; flex:none; }
  .xsec svg { display:block; margin:0 auto; }
  .xsec figcaption { font-size:.7rem; color:#666; }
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
  .cl-bar { flex:1; display:flex; height:1.7rem; border:1.5px solid #333; border-radius:3px; overflow:hidden; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .cl-bar .cl-seg { flex:none; box-sizing:border-box; border-right:1.5px solid #333; display:flex; align-items:center; justify-content:center; font-size:.72rem; white-space:nowrap; overflow:hidden; background:#eef3fb; min-width:0; }
  .cl-bar .cl-seg { position:relative; }
  .cl-bar .cl-seg b { margin-right:.2rem; }
  .cl-hole { position:absolute; top:0; bottom:0; width:0; border-left:2px solid #d32f2f; }
  .cl-key { text-transform:none; color:#444; }
  .cl-hole-key { display:inline-block; width:0; height:.8em; border-left:2px solid #d32f2f; vertical-align:middle; margin:0 .2rem; }
  .cl-bar .cl-seg.rest { background:repeating-linear-gradient(45deg,#f3f3f3 0 4px,#e2e2e2 4px 8px); color:#555; border-right:0; }
  .cl-bar .cl-seg.rest.keep { background:#e8f5e9; color:#2e7d32; }
  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    body { font-size: 10pt; }
    .profile { border-color:#999; }
    table.cuts thead { display: table-header-group; }
    span.print-only { display:inline; }
  }
`;
