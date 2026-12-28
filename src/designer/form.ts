import type { DesignInput, Fixing, SystemDef } from "./types";
import { EXTREME_POSTS, isExtreme } from "./extreme";
import { capsForSystem } from "./unex";

export const SUBSTRATES: Array<[string, string]> = [
  ["concrete", "Concrete"],
  ["steel", "Steel"],
  ["masonry", "Brick or block"],
  ["double_joist", "Double joist"],
  ["single_joist", "Single joist"],
  ["timber", "Timber"],
  ["triple_joist", "Triple joist"],
];

/** Panorama has one Unex page for dry timber (p90) and one for wet (p91, 135 of joist). */
export const PANORAMA_SUBSTRATES: Array<[string, string]> = SUBSTRATES.map(([code, name]) =>
  [code, code === "timber" ? "Dry timber" : code === "triple_joist" ? "Wet timber (135 edge joist)" : name]);

export const FINISHES: Array<[string, string]> = [
  ["MILL", "Mill"],
  ["PC1", "Powder coat P1 (standard)"],
  ["PC2", "Powder coat P2"],
  ["PC3", "Powder coat P3"],
  ["ANO1", "Anodised A1 (12 mic natural)"],
  ["ANO2", "Anodised A2 (20/25 mic natural, 12 mic bronze)"],
  ["ANO3", "Anodised A3 (20 mic bronze, 25 mic black or champagne)"],
];

export const CAPS = ["VRR", "VRE", "VRT", "CRT", "CRR", "PRR"];
export const POSTS = ["VPH2", "VPE", "VPM2", "APS", "APE", "APQ2"];

/** Posts offered for a style, code and label. */
export function postsFor(system: SystemDef): Array<[string, string]> {
  if (system.code === "extreme") return EXTREME_POSTS;
  if (system.code === "extreme-glass") return EXTREME_POSTS.filter(([code]) => code === "HPU2" || code === "EPU2");
  return POSTS.map((code) => [code, code]);
}

export interface StyleShape {
  /** The height is always overall, to the top of the rail. */
  overallHeight: boolean;
  fixings: Fixing[];
  substrates: boolean;
  posts: boolean;
  wallEnds: boolean;
  gap: "balusters" | "fins" | "slats" | null;
  cap: boolean;
  post: boolean;
  glass: boolean;
  slats: boolean;
  sideRail: boolean;
  laminate: boolean;
  bottomDeduct: boolean;
  innerDeduct: boolean;
  plate: boolean;
  pla: boolean;
  edgework: boolean;
}

/** Which inputs this style actually uses. Everything else stays in the saved design, hidden. */
export function styleShape(system: SystemDef): StyleShape {
  const code = system.code;
  const channel = code === "panorama";
  const topOnly = code === "topline";
  const finline = code === "finline";
  const glass = !!system.usesGlass;
  const slats = code === "safa-slat";
  const posted = !channel && !topOnly && (!system.postless || finline);
  const rules = system.rules ?? [];
  const usesCap = capsForSystem(system).length > 0;
  const usesPost = rules.some((rule) => rule.productFrom === "postProfile" || rule.role === "post") || !!system.defaults.postProfile;
  let gap: StyleShape["gap"] = null;
  if (slats) gap = "slats";
  else if (finline || topOnly || code === "keston") gap = "fins";
  else if (!glass && (system.defaults.gapMm > 0 || code === "ascot" || code === "windsor")) gap = "balusters";
  return {
    overallHeight: isExtreme(code) || topOnly || code === "windsor" || channel,
    fixings: channel ? ["face"] : topOnly ? ["top"] : ["top", "face"],
    substrates: true,
    posts: posted,
    wallEnds: finline,
    gap,
    cap: code !== "vetro" && !isExtreme(code) && usesCap,
    post: posted && !finline && usesPost,
    glass,
    slats,
    sideRail: code === "vetro" || channel,
    laminate: code === "vetro",
    bottomDeduct: system.parameters?.bottomDeduct != null || system.parameters?.bottomDeductFace != null || system.parameters?.bottomDeductTop != null,
    innerDeduct: system.parameters?.innerDeduct != null,
    plate: (system.sharedBlocks ?? []).includes("base-plate-matrix") || code === "vetro",
    pla: posted && rules.length > 0,
    edgework: glass,
  };
}

function same<T>(current: T, previous: T, next: T): T {
  return current === previous ? next : current;
}

/** When the style changes, fields that were still on the old style's defaults move to the new ones. */
export function applyStyleDefaults(input: DesignInput, system: SystemDef, previous: SystemDef | null): DesignInput {
  if (!previous || previous.code === system.code) return input;
  const next: DesignInput = {
    ...input,
    heightMm: same(input.heightMm, previous.defaults.heightMm, system.defaults.heightMm),
    fixing: same(input.fixing, previous.defaults.fixing, system.defaults.fixing),
    substrate: same(input.substrate, previous.defaults.substrate, system.defaults.substrate),
    posts: same(input.posts, previous.defaults.posts, system.defaults.posts),
    wallEnds: same(input.wallEnds, previous.defaults.wallEnds, system.defaults.wallEnds),
    gapMm: same(input.gapMm, previous.defaults.gapMm, system.defaults.gapMm),
    plaMm: same(input.plaMm, previous.defaults.plaMm, system.defaults.plaMm),
    capProfile: same(input.capProfile, previous.defaults.capProfile, system.defaults.capProfile),
    postProfile: same(input.postProfile, previous.defaults.postProfile, system.defaults.postProfile),
    glassCode: same(input.glassCode, previous.defaults.glassCode, system.defaults.glassCode),
    glassThicknessMm: same(input.glassThicknessMm, previous.defaults.glassThicknessMm, system.defaults.glassThicknessMm),
    finishGroup: same(input.finishGroup, previous.defaults.finishGroup, system.defaults.finishGroup),
  };
  // The form posts these even when they were only showing the old style's default.
  // Cleared, the new style uses its own: 88 under the glass styles, not Ascot's 68.
  const shown = (key: string, fallback: number) => previous.parameters?.[key] ?? fallback;
  if (next.underspaceMm === shown("underspace", 68)) delete next.underspaceMm;
  if (next.deckingMm === shown("deckingMm", 20)) delete next.deckingMm;
  if (next.joistMm === shown("joistMm", 190)) delete next.joistMm;
  // Extreme has its own posts and rails, so neither carries across in either direction.
  if (isExtreme(system.code) || isExtreme(previous.code)) {
    if (!postsFor(system).some(([code]) => code === next.postProfile)) next.postProfile = system.defaults.postProfile;
    next.capProfile = system.defaults.capProfile;
    next.fixingSpec = undefined;
    next.fixingDetail = undefined;
    if (isExtreme(system.code) || system.code === "windsor" || system.code === "panorama") next.heightDatum = "cap";
    else {
      if (next.heightDatum === "cap") next.heightDatum = "post";
      if (next.loadingClass === "N15" || next.loadingClass === "N20" || next.loadingClass === "N30") next.loadingClass = undefined;
    }
  }
  const shape = styleShape(system);
  if (!shape.fixings.includes(next.fixing)) next.fixing = system.defaults.fixing;
  if (!shape.glass) {
    next.glassCode = "";
    next.glassThicknessMm = 0;
    next.glassLaminated = false;
    next.sideRail = false;
  }
  if (shape.slats) {
    next.slatCode = next.slatCode || "SAF";
    next.slatAxis = next.slatAxis || "horizontal";
  }
  if (shape.laminate) {
    next.glassLaminated = true;
    if (!next.glassInterlayer || next.glassInterlayer === "none") next.glassInterlayer = "SGP";
  }
  return next;
}
