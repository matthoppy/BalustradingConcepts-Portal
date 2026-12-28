import type { BomLine } from "../designer/types";
import { factoryCut, siteCap, type FullLengths } from "./mitre-picture";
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
  lastHoleMm?: number;
  holeCount?: number;
  note: string;
  /** Pieces per run, when the quote has more than one. */
  runs?: Map<number, number>;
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
  const parts: string[] = [];
  if (line.wallEndCut) parts.push("Wall bracket end");
  if (line.clampsMm?.length) parts.push(`Clamp centres from the LEFT${line.endAngleDeg && /mitred in plan/.test(line.description) ? " long point" : ""}: ` + line.clampsMm.join(", ") + ". 60 below the top of the channel. Line the drilled holes up with them, or drill there");
  if (line.cutNote) parts.push(line.cutNote);
  if (line.firstCutMm != null) parts.push("First centre " + line.firstCutMm + " from LEFT");
  if (line.firstCutEndMm != null) parts.push("Last centre " + line.firstCutEndMm + " from RIGHT");
  if (line.holeSpacingMm != null || line.balusterQty != null) {
    const punched = /\bpunched\b/i.test(line.description) || /\sP(U)?$/.test(line.code);
    const qty = line.balusterQty != null ? line.balusterQty + (/holes a baluster/.test(line.description) ? " balusters" : /fin centre/.test(line.description) ? " fins" : " holes") : "Holes";
    parts.push((punched ? "Pre-punched · " : "") + qty + (line.holeSpacingMm != null ? " at " + line.holeSpacingMm + " c/c" : ""));
  }
  if (line.role === "infill" && line.code === "DTS3") {
    const [a, b] = [line.endAngleDeg ?? 0, line.endAngle2Deg ?? 0];
    if (a > 0.05 && Math.abs(a - b) < 0.05) parts.push("Measure along either edge, not tip to tip. Ends cut parallel");
    else if (a > 0.05 || b > 0.05) parts.push("Square foot to the long point at the top");
  }
  return parts.join(" · ");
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
export function cutGroups(lines: BomLine[], runOf?: Map<BomLine, number>): CutGroup[] {
  const groups = new Map<string, CutGroup>();
  // The same section can do two jobs in one quote (ARN is mouth down under balusters, mouth up under glass).
  const jobs = new Map<string, Set<string>>();
  for (const line of lines) {
    if (line.category !== "aluminium" || !line.lengthMm || line.qty <= 0) continue;
    const names = jobs.get(line.code) ?? new Set<string>();
    names.add(splitDescription(line.description).name);
    jobs.set(line.code, names);
  }
  for (const source of lines) {
    // Corner capping goes out in full lengths, and the inner rail's corner mitres are cut on site.
    if (siteCap(source)) continue;
    const line = factoryCut(source);
    if (line.category !== "aluminium" || !line.lengthMm || line.qty <= 0) continue;
    const split = splitDescription(line.description);
    const mixed = jobs.get(line.code)!.size > 1 && line.code === "ARN";
    const name = mixed ? "Lower rail" : split.name;
    const note = mixed ? [split.name.replace(/^Lower rail, /, "").replace(/^m/, "M"), split.note].filter(Boolean).join(" · ") : split.note;
    const run = runOf?.get(source);
    const group = groups.get(line.code) ?? { code: line.code, name, rows: [] };
    const row: CutRow = {
      mark: "",
      code: line.code,
      lengthMm: line.lengthMm,
      qty: line.qty,
      leftDeg: line.endAngleDeg ?? 0,
      rightDeg: line.endAngle2Deg ?? 0,
      holes: holesText(line),
      lastHoleMm: line.firstCutEndMm,
      holeCount: line.balusterQty,
      firstHoleMm: line.holeSpacingMm != null ? line.firstCutMm : undefined,
      note,
      ...(run != null ? { runs: new Map([[run, line.qty]]) } : {}),
    };
    const same = group.rows.find(
      (r) => r.lengthMm === row.lengthMm && r.leftDeg === row.leftDeg && r.rightDeg === row.rightDeg && r.holes === row.holes && r.note === row.note,
    );
    // Turned end for end it is the same piece: one mark, not two.
    const turned = same ? undefined : group.rows.find(
      (r) => r.lengthMm === row.lengthMm && !r.leftDeg && !r.rightDeg && !row.leftDeg && !row.rightDeg && r.note === row.note && r.holeCount === row.holeCount
        && r.firstHoleMm != null && r.firstHoleMm === row.lastHoleMm && r.lastHoleMm === row.firstHoleMm && r.holes.replace(/\d+ from (LEFT|RIGHT)/g, "") === row.holes.replace(/\d+ from (LEFT|RIGHT)/g, ""),
    );
    if (turned) {
      turned.qty += row.qty;
      if (run != null) turned.runs = new Map(turned.runs).set(run, (turned.runs?.get(run) ?? 0) + line.qty);
    } else if (same) {
      same.qty += row.qty;
      if (run != null) same.runs = new Map(same.runs).set(run, (same.runs?.get(run) ?? 0) + line.qty);
    } else group.rows.push(row);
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
  const pipes = `<circle cx="${w / 2 - 20}" cy="5" r="2.2" fill="none" stroke-width="1.2" /><circle cx="${w / 2 + 20}" cy="5" r="2.2" fill="none" stroke-width="1.2" />`;
  if (ellipse) {
    const ry = h * 0.6;
    const d = `M0,${h} V${ry} A${w / 2},${ry} 0 0 1 ${w},${ry} V${h} H${w - foot} V${h - t} H${w - t} V${ry} A${w / 2 - t},${ry - t} 0 0 0 ${t},${ry} V${h - t} H${foot} V${h} Z`;
    return { w, h, d, extra: pipes.replace(/cy="5"/g, `cy="${h * 0.3}"`) };
  }
  // The Extreme caps are slightly domed (EX-BA.01 p7).
  const dome = w >= 80 && h >= 44 ? 6 : 0;
  const d = `M0,${dome} Q${w / 2},${-dome} ${w},${dome} V${h} H${w - foot} V${h - t} H${w - t} V${dome + t} Q${w / 2},${t - dome} ${t},${dome + t} V${h - t} H${foot} V${h} H0 Z`;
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
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke-width="1.2" />`)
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

/** Extreme glazing post: a pocket in each side, glass running left to right, two webs up the middle (EX-BA.01 p5). */
function recessPost(w: number, h: number, depth: number): Shape {
  const t = 2.4;
  const mouth = 19.6;
  const a = (h - mouth) / 2;
  const web = w / 2 - depth;
  const side = (x: (v: number) => number) =>
    `M${x(0)},0 H${x(w / 2)} V${t} H${x(t)} V${a - t} H${x(9)} V${a} H${x(0)} Z M${x(0)},${h} H${x(w / 2)} V${h - t} H${x(t)} V${h - a + t} H${x(9)} V${h - a} H${x(0)} Z M${x(depth)},${t} H${x(depth + Math.min(t, web))} V${h - t} H${x(depth)} Z`;
  return { w, h, d: `${side((v) => v)} ${side((v) => w - v)}` };
}

/** Extreme inner top rail: glazing pocket facing down with a clip flange each side (EX-BA.01 p7). */
function hatRail(w: number, h: number): Shape {
  const t = 2.4;
  const a = (w - 19.6) / 2 - t;
  return { w, h, d: `M0,${h - 5} H${t} V${h - t} H${a} V0 H${w - a} V${h - t} H${w - t} V${h - 5} H${w} V${h} H${w - a - t} V${t} H${a + t} V${h} H0 Z` };
}

function shapeFor(code: string, name: string): Shape | null {
  const key = code.trim().toUpperCase().replace(/\s+(P|PU)$/, "").replace(/^DIAP$/, "DIA").trim();
  const cap = CAP_SIZES[key];
  if (cap?.shape === "round") return { w: cap.widthMm, h: cap.heightMm, d: "", extra: `<circle cx="${cap.widthMm/2}" cy="${cap.heightMm/2}" r="${cap.widthMm/2-1.5}" fill="none" stroke-width="3"/>` };
  // Slot size off other sellers of the same 25 x 21 rail, for the picture only.
  if (key === "S25") return { w: 25, h: 21, d: "M0,0 H25 V21 H19.5 V7 H5.5 V21 H0 Z" };
  if (cap && key !== "ARN") return capShape(cap.widthMm, cap.heightMm, cap.shape !== "rect");
  const inner = INNER_RAIL_SIZES[key];
  if (inner) {
    const { widthMm: w, heightMm: h } = inner;
    if (key === "PZT" || key === "DZT3") return { w, h, d: `M0,0 H3 V${h-3} H${w-3} V0 H${w} V${h} H0 Z` };
    const slot = key === "DRI2" ? `M${(w - 16) / 2},${h} V${h - 4} H${(w + 16) / 2} V${h}` : "";
    return { w, h, d: `${rectPath(0, 0, w, h)}`, extra: slot ? `<path d="${slot}" fill="#fff" />` : "" };
  }
  const lower = LOWER_RAIL_SIZES[key];
  if (lower) {
    const { widthMm: w, heightMm: h } = lower;
    const m = 19.6;
    const a = (w - m) / 2;
    const t = 2.4;
    if (/mouth down/i.test(name)) return { w, h, d: `M0,${h} H${a} V${h - t} H${t} V${t} H${w - t} V${h - t} H${w - a} V${h} H${w} V0 H0 Z` };
    return { w, h, d: `M0,0 H${a} V${t} H${t} V${h - t} H${w - t} V${t} H${w - a} V0 H${w} V${h} H0 Z` };
  }
  if (key === "DTS3") return { w: 19, h: 16, d: hollow(19, 16, 1.4) };
  if (key === "DTH") return { w: 19, h: 19, d: hollow(19, 19, 1.4) };
  if (key === "AIR" || key === "AIR2")
    return { w: 21.5, h: 9.5, d: "M0,0 H21.5 V1.6 H20.2 V9.5 H18.8 V1.6 H2.7 V9.5 H1.3 V1.6 H0 Z" };
  if (key === "AIA") return { w: 26, h: 7.5, d: rectPath(0, 0, 26, 7.5), extra: `<circle cx="13" cy="3.75" r="2.4" fill="#fff" />` };
  if (key === "DIA") return { w: 24, h: 4, d: "M0,1 H2.5 V0 H21.5 V1 H24 V3 H21.5 V4 H2.5 V3 H0 Z" };
  if (key === "VPE" || key === "VPH2" || key === "VPC") return postShape(50, 40, 0);
  if (key === "VPM2") return postShape(40, 50, 0);
  if (key === "APS" || key === "APS2") return postShape(50, 50, 1);
  if (key === "APE" || key === "APE2" || key === "API" || key === "API2") return postShape(60, 50, /API/.test(key) ? 2 : 1);
  if (key === "HPH") return postShape(50, 70, 0);
  if (key === "EPE") return postShape(60, 90, 0);
  if (key === "HPU" || key === "HPU2") return recessPost(60, 70, 22);
  if (key === "EPU" || key === "EPU2") return recessPost(60, 90, 22.3);
  if (key === "HRZ") return hatRail(74, 28);
  if (key === "ERZ") return hatRail(94, 28);
  if (key === "APQ2" || key === "APT") return postShape(50, 40, 1);
  return null;
}

/** Recognition only. Unverified wall thicknesses and pocket details are schematic. */
export function sectionSvg(code: string, name: string): string {
  const shape = shapeFor(code, name);
  if (!shape) return '<div class="section-na">No profile<br>picture</div>';
  const { w, h, d, extra } = shape;
  return `<svg class="section-id" viewBox="-3 -3 ${w+6} ${h+6}" role="img" aria-label="${esc(code)} schematic cross section">
    <g fill="#283e4f" stroke="#112331" stroke-width="0.5" fill-rule="evenodd" stroke-linejoin="round">
      <path d="${d}"/>${extra ?? ""}
    </g></svg>`;
}

export interface ProfilePlan {
  code: string;
  stock: number;
  assumed?: boolean;
  plan: CutPlan;
}

function barsHtml(bars: PlanBar[]): string {
  const batches = new Map<string, { bar: PlanBar; count: number }>();
  for (const bar of bars) {
    const key = JSON.stringify([bar.source, bar.offcutId, bar.stockMm, bar.pieces, bar.leftoverMm, bar.reusable]);
    const batch = batches.get(key);
    if (batch) batch.count++;
    else batches.set(key, { bar, count: 1 });
  }
  let index = 1;
  return Array.from(batches.values()).map(({bar,count}) => {
    const label = count === 1 ? "Bar " + index : "Bars " + index + "–" + (index+count-1) + " · ×" + count;
    index += count;
    const source = bar.source === "bar" ? "New" : "Offcut" + (bar.offcutId != null ? " #" + bar.offcutId : "");
    const sequence: { mark: string; qty: number; size: number }[] = [];
    for (const piece of bar.pieces) {
      const mark = piece.label ?? "?";
      const last = sequence[sequence.length-1];
      if (last && last.mark === mark) { last.qty++; last.size += piece.lengthMm; }
      else sequence.push({mark, qty:1, size:piece.lengthMm});
    }
    const marks = sequence.map(p => esc(p.mark) + (p.qty > 1 ? " × " + p.qty : ""));
    const strip = sequence.map((p,i) => `<span style="flex:${p.size}">${sequence.length <= 8 && p.size/bar.stockMm > .10 ? marks[i] : ""}</span>`).join("");
    const rest = bar.leftoverMm;
    return `<tr><td><div class="stock-row"><b>${label}</b> · ${source} ${bar.stockMm} mm
      <strong>${rest ? (bar.reusable ? "Keep " : "Waste ") + rest + " mm" : "No remainder"}</strong>
      <div class="strip" aria-hidden="true">${strip}${rest > 0 ? `<i style="flex:${rest}"></i>` : ""}</div>
      <div>Per bar &nbsp; ${marks.join(" &nbsp; → &nbsp; ")}</div></div></td></tr>`;
  }).join("");
}

function endDetail(row: CutRow): string {
  const {firstHoleMm:left,lastHoleMm:right,holeCount:n,lengthMm:len} = row;
  if (left == null || right == null || !n || n < 2 || n > 48 || !Number.isInteger(n) || left < 0 || right < 0 || len <= left+right) return "";
  const holes = Array.from({length:n},(_,i) => {
    const x = 5 + 290 * (left + (len-left-right)*i/(n-1))/len;
    return `<circle cx="${x}" cy="11" r="${i===0||i===n-1?3.6:2.4}" fill="${i===0||i===n-1?"#0d645d":"#546f7b"}"/>`;
  }).join("");
  return `<svg viewBox="0 0 300 22" style="display:block;width:100%;max-width:320px" role="img" aria-label="Schematic punch layout, end holes highlighted"><rect x="5" y="3" width="290" height="16" fill="#f2f6f6" stroke="#5d747d"/>${holes}</svg>`;
}

/** A length that is not settled yet. */
function held(row: CutRow): boolean {
  return /HOLD, DON'T CUT/.test(row.note);
}

export function cutListHtml(groups: CutGroup[], plans: ProfilePlan[], reference: string, finish: string, kerf: number, full: FullLengths[] = []): string {
  const site = full.map((f) => `<section class="cut-profile"><div class="full-lengths">${sectionSvg(f.code, "")}<div><div class="sheet-ref">${esc(reference)} · Send with the job</div><h2>${esc(f.code)} &nbsp; ${f.bars} × ${f.stockMm} full length${f.bars === 1 ? "" : "s"}</h2><div>${esc(f.code === "S25" ? "Satin stainless, not coated" : finish)} · <b>Don't cut.</b> Corner capping, cut on site.</div></div><span class="tick" style="margin-left:auto"></span></div></section>`).join("");
  if (!groups.length && site) return site;
  if (!groups.length) return "<p>No aluminium cuts on this revision.</p>";
  return groups.map((group,index) => {
    const plan = plans.find(p => p.code === group.code);
    const pieces = group.rows.reduce((sum,row) => sum + row.qty,0);
    const trim = /\sP(U)?$|^DIAP$/.test(group.code) || group.rows.some(r => r.holes.includes("Pre-punched") || r.leftDeg || r.rightDeg);
    const newBars = plan?.plan.bars.filter(b => b.source === "bar").length ?? 0;
    const offcuts = (plan?.plan.bars.length ?? 0) - newBars;
    const missing = new Set(plan?.plan.unplaced.map(p => p.label));
    const rows = group.rows.map(r => `<tr>
      <td><b>${r.mark}</b></td><td class="mm">${held(r) ? `<b class="held">HOLD</b>${r.lengthMm}` : r.lengthMm}</td><td class="qty">${r.qty}</td>
      <td>${angleWord(r.leftDeg)}</td><td>${angleWord(r.rightDeg)}</td>
      <td class="detail">${missing.has(r.mark) ? "<b>HOLD · Longer than the stock bar</b><br>" : ""}${endDetail(r)}${esc(r.holes)}${r.holes && r.note ? "<br>" : ""}${esc(r.note) || (r.holes || r.runs ? "" : "—")}${r.runs ? `${r.holes || r.note ? "<br>" : ""}<b>${[...r.runs].map(([run, qty]) => `Run ${run}${r.runs!.size > 1 ? ` × ${qty}` : ""}`).join(" · ")}</b>` : ""}</td>
      <td><span class="tick"></span></td></tr>`).join("");
    return `<section class="cut-profile"><table class="work-cuts"><thead><tr><th colspan="7">
      <div class="profile-id">${sectionSvg(group.code,group.name)}
        <div><div class="sheet-ref">${esc(reference)} · Profile ${index+1} of ${groups.length}</div>
        <h2>${esc(group.code)} <span>${esc(group.name)}</span></h2>
        <div>${esc(group.code === "S25" ? "Satin stainless, not coated" : finish)} · ${pieces} pcs · ${trim ? "Allow for trim" : `${newBars} new bar${newBars===1?"":"s"} · ${offcuts} offcut${offcuts===1?"":"s"}`} · Kerf ${kerf} mm</div>
        ${plan?.assumed ? `<b>${plan.stock} mm bars assumed</b>` : ""}
        ${missing.size ? "<b>HOLD · Some cuts do not fit stock</b>" : ""}</div>
      </div></th></tr><tr><th>Mark</th><th>Length mm</th><th>Qty</th><th>Left</th><th>Right</th><th>Holes &amp; notes · mm</th><th>Done</th></tr></thead>
      <tbody>${rows}</tbody></table>
      ${trim ? `<p><b>Manual layout</b> · Allow for each end cut. On punched stock, start each piece from its first hole.</p>` : plan?.plan.bars.length ? `<table class="stock-plan"><thead><tr><th>${esc(group.code)} · Bar plan &nbsp; / &nbsp; ${esc(reference)} · ${esc(finish)}</th></tr></thead>
      <tbody>${group.rows.some(held) ? '<tr><td><b class="held">HOLD</b> Some of these lengths are not settled. Use the plan for buying only.</td></tr>' : ""}${barsHtml(plan.plan.bars)}</tbody></table>` : ""}</section>`;
  }).join("") + site;
}

export const CUTLIST_CSS = `
.sheet {color:#132635; font:14px/1.32 Arial,sans-serif;font-variant-numeric:tabular-nums}
.sheet-head {border-top:5px solid #183c55; border-bottom:2px solid #183c55;padding:12px 0;margin-bottom:14px}
.sheet-head h1 {font-size:25px;margin:4px 0}
.sheet .held {display:inline-block;background:#b42318;color:#fff;font-size:12px;letter-spacing:.06em;padding:1px 6px;margin-right:6px}
.sheet .mm .held {display:table;margin:0 0 3px}
.sheet-ref,.sheet-head small {font-size:12px;letter-spacing:.06em;font-weight:bold;color:#37546b;text-transform:uppercase}
.cut-profile,.setup {margin:0 0 22px;break-inside:avoid;border:1px solid #8397a4;background:white}
.profile-id {display:flex;align-items:center;gap:15px;text-transform:none;font-size:13px;font-weight:normal;letter-spacing:0;color:#142734}
.full-lengths {display:flex;align-items:center;gap:15px;padding:10px 0}
.full-lengths h2 {font-size:22px;margin:4px 0}
.section-id,.section-na {width:95px;height:60px;flex:none;text-align:center}
.profile-id h2,.setup h2 {font-size:22px;margin:4px 0;letter-spacing:.01em}
.profile-id h2 span {font-size:16px;font-weight:normal;margin-left:6px}
.sheet table {border-collapse:collapse;width:100%;border-radius:0;border:0;overflow:visible;display:table}
.sheet th,.sheet td {text-align:left;padding:7px 8px;border:0;border-bottom:1px solid #aab5be;vertical-align:middle;white-space:normal}
.sheet th {font-size:12px;color:#1b374d;background:#eef3f6;font-weight:bold}
.sheet tr,.sheet thead {break-inside:avoid}
.sheet thead {display:table-header-group;break-after:avoid}
.sheet .work-cuts thead tr:first-child th {background:white;border-bottom:2px solid #183c55}
.sheet .work-cuts td:not(.detail) {white-space:nowrap;font-size:15px}
.sheet .work-cuts td.mm,.sheet .work-cuts td.qty {font-size:20px;font-weight:bold}
.sheet .detail {font-size:13px;min-width:130px}
.tick {width:15px;height:15px;display:inline-block;border:1.5px solid #435665}
.stock-row {font-size:13px}
.stock-row strong {float:right}
.strip {display:flex;height:18px;border:1px solid #12344c;margin:4px 0;font-size:12px;font-weight:bold}
.strip span {background:#dfeaf1;text-align:center;overflow:hidden;white-space:nowrap;border-right:1px solid #254058}
.strip i {background:repeating-linear-gradient(135deg,#fff 0 4px,#a2afba 4px 5px)}
.setup {padding:14px}
.setup svg {display:block;width:100%;height:auto}
.setup p {margin:6px 0}
.setup .decision,.sheet .hold {border:2px solid #714014;padding:9px;font-weight:bold;color:#5b320d;margin:10px 0}
.sheet .sign {border-top:1px solid #8496a3;padding-top:12px;break-inside:avoid}
.sheet {color:#162f40;max-width:880px;margin:auto}
.sheet-head,.setup {border:0;border-top:6px solid #17384a;padding:14px 0 0}
.sheet-head p{margin:4px 0}
.sheet-head h1,.sheet .setup h2{font-size:30px;letter-spacing:-.025em;margin:6px 0 10px}
.sheet-ref,.sheet-head small {color:#10675f;letter-spacing:.09em;font-size:11px}
.cut-profile{border:0;border-top:3px solid #16394b}
.sheet .work-cuts thead tr:first-child th{border:0;padding:10px 0}
.section-id{background:#f1f6f6;padding:6px;box-sizing:border-box;border-left:4px solid #18766d}
.sheet .work-cuts thead tr:last-child th,.sheet .setup th{background:#17394a;color:white;white-space:nowrap}
.sheet .work-cuts td.mm,.sheet .work-cuts td.qty {font-size:21px;color:#0a615a;background:#eef7f5}
.sheet .work-cuts td.qty,.sheet .work-cuts th:nth-child(3){text-align:center}
.sheet .work-cuts td.detail{line-height:1.5}
.sheet .stock-plan th{color:#34515f;background:#edf3f5;font-size:11px}
.sheet .cut-profile p{margin:0;background:#f5f7f7;padding:8px 10px;font-size:13px}
.strip span{background:#b6dcd6}
.setup .decision{border:0;border-left:5px solid #13756b;background:#e9f4f1;color:#143b40;font-size:15px;padding:14px;display:flex;gap:18px;align-items:center}
.setup .decision strong{font-size:30px;white-space:nowrap}
.setup svg{margin:16px 0;border-block:1px solid #bacbd1;padding:12px 0}
.setup p{line-height:1.45;margin:9px 0}
.setup p b{color:#085d58}
.setup .sign{margin-top:20px}
.setup h3{margin:15px 0 6px}
@media screen and (max-width:850px){.cut-profile{overflow:auto}.sheet table{min-width:655px}}
@media print{
 @page{size:A4 portrait;margin:12mm 10mm 13mm;@bottom-right{content:counter(page) " / " counter(pages);font:9pt Arial}}
 main {padding:0!important;max-width:none}
 .sheet {font-size:10pt;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .sheet table{display:table!important;overflow:visible!important}
 .sheet th,.sheet td{padding:4px 6px}
 .sheet-head{break-after:avoid}
 .sheet .setup{break-before:page}
 .sheet .cut-profile{margin-bottom:5mm}
}`;
