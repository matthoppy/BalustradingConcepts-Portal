import type { ResolvedSegment } from "./stairs";
import type { DesignInput, DesignWarning, SystemDef } from "./types";

/**
 * Panorama AZS3, from Unex NZBAL-D13.0 (Matt's photos, 27 Dec 2026): style pages SS.61 (clamp centres and
 * glass), assembly AS.61, vertical dimensions VD.61, fixings pp90-93 and the installation guide pp172-176.
 */
export type PanoramaRail = "none" | "top" | "side";

const N07_SPEEDS = [50, 52, 54, 56, 58, 60, 62, 64];
const NPF_SPEEDS = [38, 40, 42, 44, 46, 48, 50, 52, 54, 56];
const SSE = null; // "Site specific engineering" on the page.

/** Maximum clamp centres by height, then wind speed. */
const N07: Record<number, Array<number | null>> = {
  1000: [400, 400, 400, 380, 360, 340, 320, 300],
  1100: [400, 400, 380, 360, 320, 300, SSE, SSE],
  1200: [400, 360, 340, 320, 300, SSE, SSE, SSE],
};
const NPF: Record<number, number[]> = {
  1000: [400, 400, 400, 400, 400, 400, 400, 400, 400, 380],
  1100: [400, 400, 400, 400, 400, 400, 400, 400, 380, 360],
  1200: [400, 400, 400, 400, 400, 400, 400, 360, 340, 320],
};
/** The closest centres on any page. Used to count clamps until the wind speed is known. */
export const PANORAMA_TIGHTEST_MM = 300;
/** Clamp centre to the end of the pane (guide 3.3). */
export const CLAMP_END_MM = 200;
export const PANORAMA_CHANNEL_MM = 150;

/**
 * Opus S25 stainless link rail, 25 x 21, slotted over the glass. Matt, 27 Dec 2026: "we usually use a stainless steel
 * link rail", "we use opus hardware for the link rail". Metro sold an S25 too, but its hardware side has shut.
 */
export function isLinkRail(input: Pick<DesignInput, "capProfile">): boolean {
  return input.capProfile === "S25";
}
/**
 * Top of the S25 down to the top of the glass. Opus does not publish it. Other sellers of a 25 x 21 rail give a
 * 14 deep slot, which leaves 7 of steel, plus about 1 of rubber. So the glass stays on HOLD.
 */
export const LINK_RAIL_DROP_MM = 8;

export function panoramaRail(input: DesignInput): PanoramaRail {
  return input.sideRail ? "side" : input.capProfile ? "top" : "none";
}

function cell(rail: PanoramaRail, input: DesignInput, height: number): number | null {
  if (input.loadingClass === "N03R") return 400;
  const npf = input.loadingClass === "NPF";
  const speeds = npf ? NPF_SPEEDS : N07_SPEEDS;
  // Round the wind speed up to the next column, which is the safe side.
  const column = speeds.findIndex((speed) => (input.windSpeedMs ?? 0) <= speed + 1e-9);
  if (column < 0) return null;
  // At 1200 with no rail the 52 m/s column is 380. With a rail it is 360.
  if (height === 1200 && rail === "none" && speeds[column] === 52) return 380;
  return (npf ? NPF : N07)[height]![column] ?? null;
}

export interface ClampLimit {
  /** What the clamps are counted at. */
  maxMm: number;
  known: boolean;
  reason?: string;
}

export function clampLimit(input: DesignInput): ClampLimit {
  const unknown = (reason: string): ClampLimit => ({ maxMm: PANORAMA_TIGHTEST_MM, known: false, reason });
  const cls = input.loadingClass;
  if (!cls) return unknown("Add the loading class and wind speed to set the clamp centres.");
  if (cls === "N15" || cls === "N20" || cls === "N30") return unknown(`${cls} is a crowd loading, which the Unex Panorama pages do not cover.`);
  if (cls !== "N03R" && !(Number(input.windSpeedMs) > 0)) return unknown("Add the design wind speed to set the clamp centres.");
  const h = input.heightMm;
  if (h > 1200) return unknown("The Unex Panorama pages stop at 1200 high.");
  const rail = panoramaRail(input);
  const lo = h <= 1000 ? 1000 : h <= 1100 ? 1000 : 1100;
  const hi = h <= 1000 ? 1000 : h <= 1100 ? 1100 : 1200;
  const a = cell(rail, input, lo);
  const b = cell(rail, input, hi);
  if (a == null || b == null) return unknown(`Unex wants site specific engineering at ${input.windSpeedMs} m/s and ${h} high.`);
  return { maxMm: hi === lo ? b : Math.floor(a + ((b - a) * (h - lo)) / (hi - lo)), known: true };
}

/** Clamp centres along a pane, from its left edge: 200 in from each end, then even. */
export function clampCentres(paneMm: number, maxMm: number): number[] {
  const between = paneMm - 2 * CLAMP_END_MM;
  if (between <= 0) return [paneMm / 2];
  const spaces = Math.max(1, Math.ceil(between / maxMm - 1e-9));
  return Array.from({ length: spaces + 1 }, (_, i) => CLAMP_END_MM + (between * i) / spaces);
}

/** Glass the style page asks for at this height. */
export function panoramaGlass(input: DesignInput): { thicknessMm: number; label: string } {
  const h = input.heightMm;
  if (panoramaRail(input) !== "none") return h <= 1100 ? { thicknessMm: 12, label: "12 mm toughened" } : { thicknessMm: 15, label: "15 mm toughened" };
  if (h <= 1000) return { thicknessMm: 13.52, label: "13.52 mm SentryGlas" };
  if (h <= 1100) return { thicknessMm: 14.28, label: "14.28 mm SentryGlas" };
  return { thicknessMm: 16.28, label: "16.28 mm SentryGlas" };
}

export function panoramaPaneLimits(input: DesignInput): { minMm: number; maxMm: number } {
  const rail = panoramaRail(input);
  if (rail === "none") return { minMm: 1200, maxMm: 2000 };
  if (isLinkRail(input)) return { minMm: 800, maxMm: 1900 };
  return rail === "side" ? { minMm: 800, maxMm: 1610 } : { minMm: 800, maxMm: 2000 };
}

/** Clear gap between panes and at a corner (Matt, 27 Dec 2026: 20, "between and at the corner"). */
export const PANE_GAP_MM = 20;
/** Glass stops this far short of a wall or a free end. Ours, not Unex. */
export const PANE_END_MM = 3;
/** Glass centreline from the back of the channel, Unex VD.61. */
export const GLASS_LINE_MM = 34;

/** Width of the channel with its cover on, and how far each piece reaches out from its back. Unex D13.0 pp21-22. */
export const CHANNEL_WIDE_MM = 70;
export const CHANNEL_REACH_MM: Record<string, number> = { "ABS150-13R": 36, "AVS150-13": CHANNEL_WIDE_MM };

/** Panorama only: three joists (135) is the Unex wet timber fixing, p91. */
export function isWetTimber(substrate: string | undefined): boolean {
  return substrate === "triple_joist";
}

/**
 * What is between the face and the back of the channel. Matt, 27 Dec 2026: dry timber "probably nothing", wet
 * timber EPDM, "2mm i think". Concrete is Unex p92: the SG120-12 gasket (12) and a PK050 spacer (0.5).
 */
export function channelPackingMm(input: Pick<DesignInput, "substrate" | "channelPackingMm">): number {
  if (input.channelPackingMm != null) return input.channelPackingMm;
  if (isWetTimber(input.substrate)) return 2;
  if (input.substrate === "concrete" || input.substrate === "masonry") return 12.5;
  return 0;
}

/** What to say about the packing, on the job and on the glass order. */
export function packingNote(input: DesignInput): string {
  const mm = channelPackingMm(input);
  const what = input.channelPackingMm != null ? "" : isWetTimber(input.substrate) ? ` for the EPDM ${input.channelEpdm === "washer" ? "washers" : "strip"}` : mm > 0 ? " for the gasket and spacer" : "";
  return mm > 0 ? `The back of the channel is ${mm} off the face${what}.` : "The channel is hard against the face, with nothing behind it.";
}

export interface GlassCorner {
  /** Which section's pane runs past the other. */
  through: "this" | "next";
  /** Deck edge to the glass centreline. */
  lineMm: number;
  glassMm: number;
  gapMm: number;
  /** Measured deck corner to the end of the pane, for the section before the corner and the one after. */
  beforeMm: number;
  afterMm: number;
}

/** A square outside corner: one pane runs flush with the outside of the other, which stops the gap short of it. */
export function glassCornerAt(input: DesignInput, segments: ResolvedSegment[], index: number, gapMm = PANE_GAP_MM): GlassCorner | undefined {
  const section = segments[index];
  const next = segments[index + 1];
  if (!section?.cornerAfter || !next || Math.abs((section.source.cornerDeg ?? 90) - 90) > 0.01) return undefined;
  if (Math.abs(section.pitchDeg) > 0.5 || Math.abs(next.pitchDeg) > 0.5) return undefined;
  const lineMm = GLASS_LINE_MM + channelPackingMm(input);
  const glassMm = input.glassThicknessMm || 0;
  const over = lineMm + glassMm / 2;
  const short = lineMm - glassMm / 2 - gapMm;
  const through = section.source.cornerThrough === "next" ? "next" : "this";
  return { through, lineMm, glassMm, gapMm, beforeMm: through === "this" ? over : short, afterMm: through === "this" ? short : over };
}

/** How far a mitred channel piece runs past the measured deck corner to its long point. Zero where the corner is not worked out. */
export function channelCornerMm(input: DesignInput, code: string): number {
  return channelPackingMm(input) + (CHANNEL_REACH_MM[code] ?? 0);
}

/** How far the glass line runs past each end of a section. Negative stops short. */
export function glassEnds(input: DesignInput, segments: ResolvedSegment[], index: number, gapMm = PANE_GAP_MM): { startMm: number; endMm: number } {
  const start = index === 0 ? -PANE_END_MM : glassCornerAt(input, segments, index - 1, gapMm)?.afterMm ?? -gapMm / 2;
  const end = index === segments.length - 1 ? -PANE_END_MM : glassCornerAt(input, segments, index, gapMm)?.beforeMm ?? -gapMm / 2;
  return { startMm: start, endMm: end };
}

export interface PaneSpan {
  /** From the measured start of the section to the left edge of the pane. */
  fromMm: number;
  widthMm: number;
}

/** The panes along a section. Equal panels give equal panes, whatever happens at the ends. */
export function paneSpans(panelsMm: number[], ends: { startMm: number; endMm: number }, gapMm = PANE_GAP_MM): PaneSpan[] {
  const length = panelsMm.reduce((sum, mm) => sum + mm, 0);
  const n = panelsMm.length;
  const from = -ends.startMm;
  const to = length + ends.endMm;
  if (panelsMm.every((mm) => Math.abs(mm - panelsMm[0]!) < 0.5)) {
    const widthMm = (to - from - gapMm * (n - 1)) / n;
    return panelsMm.map((_, i) => ({ fromMm: from + i * (widthMm + gapMm), widthMm }));
  }
  let at = 0;
  return panelsMm.map((mm, i) => {
    const a = i === 0 ? from : at + gapMm / 2;
    at += mm;
    const b = i === n - 1 ? to : at - gapMm / 2;
    return { fromMm: a, widthMm: b - a };
  });
}

/** Panes in a straight section when nobody has typed a count. */
export function panoramaPanes(input: DesignInput, segments: ResolvedSegment[], index: number, gapMm = PANE_GAP_MM): number {
  const ends = glassEnds(input, segments, index, gapMm);
  const glassMm = segments[index]!.slopeMm + ends.startMm + ends.endMm;
  return Math.max(1, Math.ceil((glassMm + gapMm) / (panoramaPaneLimits(input).maxMm + gapMm) - 1e-9));
}

/** Dry timber with the channel at FFL. Matt, 27 Dec 2026: "i guess flush, wont be above". Unex p90 draws it 4 above. */
export function assumesFlush(input: DesignInput): boolean {
  return ["timber", "single_joist", "double_joist"].includes(input.substrate) && !input.baseAbovePitchMm;
}
export const FLUSH_NOTE = "The glass is cut for the channel flush with the deck. Unex p90 draws it 4 above on dry timber. Check FFL to the top of the channel before ordering.";

export function panoramaWarnings(system: SystemDef, input: DesignInput, segments: ResolvedSegment[], paneWidths: number[], gapMm = PANE_GAP_MM): DesignWarning[] {
  const out: DesignWarning[] = [];
  const warn = (code: string, message: string) => out.push({ severity: "warning", code, message });
  const rail = panoramaRail(input);
  const limit = clampLimit(input);
  const spacing = [...new Set(paneWidths.map((w) => {
    const at = clampCentres(w, limit.maxMm);
    return `${Math.round(w)} pane: ${at.length} clamps, ${at.length > 1 ? `${CLAMP_END_MM} in from each end then ${Math.round((at[1]! - at[0]!) * 10) / 10} centres` : "one in the middle"}`;
  }))].join(". ");
  if (limit.known) out.push({ severity: "info", code: "clamps", message: `Clamp centres are within the Unex maximum of ${limit.maxMm} mm. ${spacing}.` });
  else warn("clamps", `HOLD the clamp count. ${limit.reason} Clamps are counted at ${PANORAMA_TIGHTEST_MM} mm centres, the closest on the Unex pages. ${spacing}.`);

  const want = panoramaGlass(input);
  if (Math.abs(input.glassThicknessMm - want.thicknessMm) > 0.3) {
    warn("panorama-glass", `Unex asks for ${want.label} at ${input.heightMm} high ${rail === "none" ? "with no rail" : `with a ${rail} rail`}. This run has ${input.glassThicknessMm || "no"} mm.`);
  } else if (rail === "none" && !/SEN|SGP/i.test(input.glassCode)) {
    warn("panorama-glass", "With no rail Unex only allows SentryGlas laminated glass.");
  }
  const { minMm, maxMm } = panoramaPaneLimits(input);
  const bad = [...new Set(paneWidths.filter((w) => w < minMm - 0.5 || w > maxMm + 0.5).map(Math.round))];
  if (bad.length) warn("panorama-pane", `Panes of ${bad.join(", ")} mm are outside the ${isLinkRail(input) && rail === "top" ? "S25" : "Unex"} ${minMm} to ${maxMm} mm for this rail. Change the panel count.`);

  if (rail === "side") warn("panorama-height", "HOLD the glass height. There is no Unex height page for the side rail, so it is cut as if there was no rail. The top of the side rail must be at least the barrier height.");
  if (rail === "top" && isLinkRail(input)) {
    warn("panorama-height", `HOLD the glass height. Opus does not publish how far the glass goes up into the S25. It is worked out with the glass ${LINK_RAIL_DROP_MM} below the top of the rail. Measure that on an offcut with the rubber in.`);
    warn("panorama-link-cut", "HOLD the S25 lengths. The rail is listed at the measured deck length. At a corner the glass line runs further out than that, and the Opus wall brackets, corners and end caps take some off. Opus does not publish their sizes.");
    if (input.heightMm > 1100) warn("panorama-link-glass", "Don't use the S25 at this height. Above 1100 Unex asks for 15 mm glass with a top rail, and the S25 only takes 12 to 13.5.");
    else if (input.glassThicknessMm > 13.6 || input.glassThicknessMm < 12) warn("panorama-link-glass", "The S25 only takes 12 to 13.5 mm glass (Opus).");
    out.push({ severity: "info", code: "panorama-link", message: "Clamp centres and glass are off the Unex pages for its own top rails. Unex does not show the Opus S25, so check with them if the job needs their paperwork. Opus publishes no longest pane for it. 1900 is from Metro's sheet for its own 25 x 21 rail." });
  }
  if (rail === "top" && !isLinkRail(input) && input.capProfile !== "VRE") warn("panorama-height", `HOLD the glass height. The Unex height page is for VRE. ${input.capProfile} is worked out from it by the difference in rail height.`);
  const top = input.baseAbovePitchMm ?? 0;
  if (top) out.push({ severity: "info", code: "panorama-channel-top", message: `The top of the channel is ${Math.abs(top)} ${top > 0 ? "above" : "below"} FFL. Glass is ${input.heightMm} ${top > 0 ? "-" : "+"} ${Math.abs(top)} above the channel${rail === "top" ? ", less the rail," : ""} plus 98 in it.` });
  if (assumesFlush(input)) out.push({ severity: "info", code: "panorama-flush", message: FLUSH_NOTE });
  if (segments.some((s) => Math.abs(s.pitchDeg) > 0.5)) warn("panorama-slope", "HOLD everything on the slope. The Unex Panorama pages are for level runs.");
  segments.forEach((section, i) => {
    if (!section.cornerAfter || !segments[i + 1]) return;
    const corner = glassCornerAt(input, segments, i, gapMm);
    const at = `Corner between sections ${i + 1} and ${i + 2}`;
    if (!corner) {
      warn("panorama-corner", `HOLD the glass, channel and rail. ${at} is not a square corner on the level, so it is not worked out.`);
      return;
    }
    const [long, short] = corner.through === "this" ? [i + 1, i + 2] : [i + 2, i + 1];
    warn("panorama-corner", `${at}: section ${long}'s pane runs past, flush with the outside of section ${short}'s pane, which stops ${gapMm} clear of it. Outside corner, with the glass centreline ${corner.lineMm} out from the measured deck edge. The ${gapMm} gap is open, but Unex guide 4.2 says Panorama corners must be silicone filled (6 mm), so check with Unex before relying on their paperwork.`);
out.push({ severity: "info", code: "panorama-corner-channel", message: `${at}: the back channel and front cover are mitred 45°, cut to the long point on the outside. Past the measured deck corner the back runs ${channelCornerMm(input, "ABS150-13R")} and the cover ${channelCornerMm(input, "AVS150-13")}.` });
    if (rail !== "none") warn("panorama-corner-rail", `${at}: HOLD the rail lengths there. How the rail turns the corner is not settled.`);
  });
  if (rail !== "none" && (input.startEnd !== "wall" || input.finishEnd !== "wall")) {
    warn("panorama-ends", `This run has a free end. Unex wants each end of the ${rail} rail fixed to a wall or an end post (guide 1.3), and there is no end post in the parts.`);
  }
  if (input.startEnd !== "wall" || input.finishEnd !== "wall") out.push({ severity: "info", code: "panorama-caps", message: "The channel end caps add to the finished length at a free end. Their thickness is not on the Unex pages, so allow for it if the end is tight." });
  const corners = segments.some((_, i) => !!glassCornerAt(input, segments, i, gapMm));
  out.push({ severity: corners ? "warning" : "info", code: "panorama-packing", message: `${packingNote(input)}${corners ? " It moves the corner glass and the channel mitres, so check it before cutting or ordering." : ""}` });
  if (input.substrate === "concrete" || input.substrate === "masonry") out.push({ severity: "info", code: "panorama-gasket", message: "The SG120-12 gasket behind the channel (Unex p92) is not in the parts list yet. Add it by hand." });
  if (input.substrate === "masonry") warn("panorama-fixing", "There is no Unex Panorama fixing for brick or block. It is counted as concrete.");
  if (input.substrate === "single_joist") warn("panorama-fixing", "Panorama needs an edge joist at least 90 thick in dry timber, or 135 in wet timber.");
  void system;
  return out;
}
