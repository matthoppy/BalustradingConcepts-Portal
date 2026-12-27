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
  return rail === "side" ? { minMm: 800, maxMm: 1610 } : { minMm: 800, maxMm: 2000 };
}

/** Panes in a straight section when nobody has typed a count. */
export function panoramaPanes(sectionMm: number, input: DesignInput): number {
  return Math.max(1, Math.ceil(sectionMm / panoramaPaneLimits(input).maxMm - 1e-9));
}

/**
 * Top of the channel above the deck. The dry timber page (FS.1S.04.61) draws it 4 up. The wet timber,
 * concrete and steel pages draw it level.
 */
export function channelUpMm(input: DesignInput): number {
  return ["timber", "single_joist", "double_joist"].includes(input.substrate) ? 4 : 0;
}

export function panoramaWarnings(system: SystemDef, input: DesignInput, segments: ResolvedSegment[], paneWidths: number[]): DesignWarning[] {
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
  if (bad.length) warn("panorama-pane", `Panes of ${bad.join(", ")} mm are outside the Unex ${minMm} to ${maxMm} mm for this rail. Change the panel count.`);

  if (rail === "side") warn("panorama-height", "HOLD the glass height. There is no Unex height page for the side rail, so it is cut as if there was no rail. The top of the side rail must be at least the barrier height.");
  if (rail === "top" && input.capProfile !== "VRE") warn("panorama-height", `HOLD the glass height. The Unex height page is for VRE. ${input.capProfile} is worked out from it by the difference in rail height.`);
  if (channelUpMm(input) > 0) warn("panorama-height", "HOLD the glass height. The Unex dry timber page draws the channel 4 above the deck, so the glass is cut 4 shorter to keep the overall height.");
  if (segments.some((s) => Math.abs(s.pitchDeg) > 0.5)) warn("panorama-slope", "HOLD everything on the slope. The Unex Panorama pages are for level runs.");
  if (segments.some((s) => s.cornerAfter)) warn("panorama-corner", "HOLD the glass, channel and rail at each corner. The lengths here stop at the measured corner. The glass line is 34 out from the back of the channel, plus any packers, so the corner pieces are longer. Corner glass is overlapped or mitred, with a 6 mm silicone joint.");
  if (rail !== "none" && (input.startEnd !== "wall" || input.finishEnd !== "wall")) {
    warn("panorama-ends", `This run has a free end. Unex wants each end of the ${rail} rail fixed to a wall or an end post (guide 1.3), and there is no end post in the parts.`);
  }
  if (input.startEnd !== "wall" || input.finishEnd !== "wall") out.push({ severity: "info", code: "panorama-caps", message: "The channel end caps add to the finished length at a free end. Their thickness is not on the Unex pages, so allow for it if the end is tight." });
  if (input.substrate !== "steel") out.push({ severity: "info", code: "panorama-gasket", message: "The SG120-12 gasket behind the channel (Unex pp90-92) is not in the parts list yet. Add it by hand." });
  if (input.substrate === "masonry") warn("panorama-fixing", "There is no Unex Panorama fixing for brick or block. It is counted as concrete.");
  if (input.substrate === "single_joist") warn("panorama-fixing", "Panorama needs an edge joist at least 90 thick in dry timber, or 135 in wet timber.");
  void system;
  return out;
}
