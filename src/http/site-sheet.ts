import type { BomLine, DesignResult } from "../designer/types";
import { INNER_RAIL_SIZES } from "../designer/profiles";
import { paperElevation, renderPlan } from "../designer/svg";
import { sectionSvg } from "./cutlist";
import { installHtml, postLengths } from "./install-steps";
import { whereToStart } from "./set-out";
import { mitrePicture, mitreText, siteCapLengths, siteMitre } from "./mitre-picture";

/** What the installers need: where to start, how it goes up, and the corner mitres they cut on site. */

function esc(value: unknown): string {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** The inner rail comes punched, so the holes say which end to mitre. */
function holes(line: BomLine): string {
  const mitre = siteMitre(line);
  if (line.role === "cap" || !mitre || line.balusterQty == null) return "";
  const ends = [mitre.start ? line.firstCutMm : undefined, mitre.finish ? line.firstCutEndMm : undefined].filter((v) => v != null);
  if (!ends.length) return "";
  // Continuous punching leaves an empty hole nearer the long point whenever there is room for one. The holes are down the
  // middle of the rail, so one closer than the mitre reaches there is cut away with the corner.
  const gone = ((INNER_RAIL_SIZES[line.code.split(" ")[0]!]?.widthMm ?? 0) / 2) * Math.tan((Math.max(line.endAngleDeg ?? 0, line.endAngle2Deg ?? 0) * Math.PI) / 180);
  const spare = [...new Set(ends.map((v) => (line.holeSpacingMm && v! > line.holeSpacingMm ? Math.round((v! % line.holeSpacingMm) * 10) / 10 : 0)).filter((v) => v > gone))];
  return `First baluster hole is ${ends.join(" and ")} from the long point.${spare.length ? ` Ignore the empty one at ${spare.join(" and ")}.` : ""}`;
}

const partName = (line: BomLine) => (line.role === "cap" ? "Capping" : "Inner top rail");
const isTop = (line: BomLine) => line.role === "cap" || line.role === "topInner" || line.ruleId === "wind-drh";

export function siteSheet(result: DesignResult, ref: string, title: string, run: number): string {
  const drawing = result.drawing;
  if (!drawing?.sections?.length) return "";
  const lines = result.lines.filter((l) => l.qty > 0 && l.lengthMm && isTop(l));
  const mitred = lines.filter((l) => siteMitre(l)).sort((a, b) => Number(b.role === "cap") - Number(a.role === "cap"));
  const held = lines.filter((l) => /HOLD, DON'T CUT[^)]*corner/.test(l.description));
  const madeUp = lines.filter((l) => /corner made up on site/.test(l.description));
  const corners = drawing.sections.filter((s) => s.cornerAfter);
  // A height typed to the post has the cap taken off the post when it is cut, so the finished rail is what lands on it.
  const elevation = drawing.postless || !drawing.capAboveMm ? paperElevation(drawing) : paperElevation(drawing).replace(/ mm to top of post/g, " mm to top of rail");
  const plan = corners.length > 0 && corners.every((s) => s.cornerTurn) ? renderPlan(drawing).replace(/data-edit=/g, "data-reference=") : "";
  const full = siteCapLengths(result.lines).map((f) => `${f.bars} × ${f.stockMm} ${esc(f.code)}`).join(", ");
  const rows = mitred.map((l) => `<tr><td class="site-part">${sectionSvg(l.code, l.description)}<b>${partName(l)}</b><br>${esc(l.code)}</td>
    <td class="site-posts"><b>${esc(siteMitre(l)!.posts ?? "")}</b><br>Cut ${l.qty}</td>
    <td><div class="site-pics">${mitrePicture(l)}</div>${/tip to tip/.test(mitreText(l)) ? `${esc(mitreText(l).replace(/^.*?(?=Length is)/, ""))}. ` : ""}${esc(holes(l))}</td></tr>`).join("");
  return `<section class="site-page">
    <header><img src="/brand/logo.png" alt="Balustrading Concepts"><div><strong>Site install · ${esc(title)}</strong><br>${esc(ref)} · ${esc(drawing.systemName)}${drawing.colourName ? ` · ${esc(drawing.colourName)}` : ""}</div><b>Run ${run}<br>All sizes in mm</b></header>
    <div class="site-draw${plan ? " two" : ""}${drawing.sections.some((s) => Math.abs(s.pitchDeg) > 0.5) ? " stair" : ""}"><div>${elevation}</div>${plan ? `<div>${plan}</div>` : ""}</div>
    ${whereToStart(drawing, postLengths(result.lines))}
    ${installHtml(result)}
    ${corners.length ? `<h3>Corners to mitre on site <small>${esc(ref)} · Run ${run}</small></h3>` : ""}
    ${rows ? `<p>${full ? `Capping comes in full lengths (${full}), cut on site. ` : ""}${mitred.some((l) => l.role !== "cap") ? "The inner top rail comes cut square at the length shown, so only the angle is left to cut. " : ""}Lengths are to the long point, the orange dot. Each picture looks straight down on the piece, top face up, with the end nearest P1 on the left.${mitred.some((l) => [siteMitre(l)!.start, siteMitre(l)!.finish].includes("either")) ? " <b>Cut only the one that matches the way the corner turns, walking from P1.</b>" : ""}</p>
    <table><thead><tr><th>Piece</th><th>Posts</th><th>Which way the angle goes</th></tr></thead><tbody>${rows}</tbody></table>` : `${held.length ? (full ? `<p>Capping comes in full lengths (${full}).</p>` : "") : ""}`}
    ${madeUp.map((l) => `<p><b>Inner top rail at the corner posts</b> · ${l.qty} × ${esc(l.code)}, ${l.lengthMm} long. Make up the corner piece from it and cut both legs to fit.</p>`).join("")}
    ${held.map((l) => `<p class="site-hold"><b>${partName(l)} · ${esc(/HOLD, DON'T CUT[^)]*/.exec(l.description)![0])}</b></p>`).join("")}
  </section>`;
}

export const SITE_CSS = `.site-page{font:15px/1.4 Arial,sans-serif;color:#182c40;background:#fff;padding:12px;margin:12px auto;max-width:900px}
.site-page header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px;border-bottom:2px solid #076cb1;padding-bottom:9px;margin-bottom:10px}
.site-page header img{width:155px;max-height:48px;object-fit:contain}
.site-page header strong{font-size:21px}
.site-page header>b{margin-left:auto;text-align:right}
.site-page h3{font:bold 18px Arial;color:#0667a8;margin:14px 0 4px}
.site-page p{margin:6px 0}
.site-draw svg{display:block;width:100%;max-height:330px;pointer-events:none}
.site-draw.two{display:grid;grid-template-columns:2fr 1fr;gap:12px;align-items:center}
.site-page table{display:table!important;width:100%;border-collapse:collapse;overflow:visible!important;font-size:inherit}
.site-page td,.site-page th{font:inherit;text-align:left;vertical-align:middle;padding:8px 6px;border-bottom:1px solid #b8c9d8;white-space:normal}
.site-page th{background:#006bb0;color:#fff;font-weight:bold}
.site-page tr{break-inside:avoid}
.site-part svg{display:block;width:80px;height:44px;margin-bottom:4px}
.site-posts{white-space:nowrap!important}
.site-pics{display:flex;flex-wrap:wrap;gap:4px 14px}
.site-pics .mitre{width:255px;max-width:100%;height:auto}
.site-leg{margin:10px 0;break-inside:avoid}
.site-start{color:#c2410c}
.set-out{display:block;width:100%;max-width:700px;height:auto}
.site-marks{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:4px}
.site-marks span{border:1px solid #b8c9d8;border-radius:5px;padding:4px 9px}
.site-steps{margin:6px 0;padding-left:24px}
.site-steps li{margin:6px 0;break-inside:avoid}
.site-hold{background:#fff3ed;color:#952e17;padding:10px 12px}
@media screen and (max-width:700px){.site-page{padding:8px 0}.site-draw.two{display:block}.site-page thead{display:none}.site-page tr{display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #b8c9d8;padding:8px 0}.site-page td{border:0;padding:4px}.site-page td:last-child{grid-column:1/-1}.site-pics .mitre{width:100%}}
@media print{@page{size:A4 portrait;margin:10mm}main{padding:0!important;margin:0!important;max-width:none!important}.site-page{max-width:none;margin:0;padding:0;font-size:13px;line-height:1.3;print-color-adjust:exact;-webkit-print-color-adjust:exact}.site-page h3{break-after:avoid}.site-marks{display:none}.set-out{max-width:520px;margin:auto}.site-leg{margin:6px 0}.site-page+.site-page{break-before:page}.site-page h3 small{font:12px Arial;color:#182c40}.site-draw svg{max-height:215px}.site-draw.stair svg{max-height:330px}.site-page td,.site-page th{padding:4px 6px}.site-pics .mitre{width:238px}.site-part svg{height:36px;margin-bottom:2px}}`;
