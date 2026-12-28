/**
 * Unex Extreme Barriers, catalogue EX-BA.01 (Matt's scans, 27 Dec 2026).
 * The post decides the series: HPH and HPU2 are X1500, EPE and EPU2 are X3000. The
 * manual calls the recess posts HPU and EPU; the price list sells them as HPU2 and EPU2.
 */
import type { DesignInput, DesignWarning, DrawingModel, LoadingClass, SystemDef } from "./types";

export const EXTREME_POSTS: Array<[string, string]> = [
  ["HPH", "HPH 50 x 70 hollow (X1500)"],
  ["HPU2", "HPU 60 x 70 recess (X1500)"],
  ["EPE", "EPE 60 x 90 hollow (X3000)"],
  ["EPU2", "EPU 60 x 90 recess (X3000)"],
];

export function isExtreme(code: string): boolean {
  return code === "extreme" || code === "extreme-glass";
}

export function extremeSeries(post: string): 1500 | 3000 {
  return post.startsWith("EP") ? 3000 : 1500;
}

const recess = (post: string) => post === "HPU2" || post === "EPU2";
const TIMBER = ["timber", "single_joist", "double_joist", "triple_joist"];

/** Depth the post foot needs below the top of the substrate: EKT-024 or EKT-029 on timber, else pp29, 31, 35 and 37. */
function sideDepthMm(post: string, substrate: string): number {
  const big = extremeSeries(post) === 3000;
  if (TIMBER.includes(substrate)) return big ? 290 : 240;
  return big ? 300 : 250;
}

/** EKT-024 and EKT-029, Unex EX-BA.01 p8: 115 wide, 12 thick, screws at 91 centres each side of the post. */
export function fasciaPlate(system: SystemDef, input: DesignInput): NonNullable<DrawingModel["fasciaPlate"]> | undefined {
  if (!isExtreme(system.code) || input.fixing !== "face" || !TIMBER.includes(input.substrate)) return undefined;
  const deepMm = extremeSeries(input.postProfile) === 3000 ? 290 : 240;
  return { wideMm: 115, deepMm, thickMm: 12, topDownMm: input.deckingMm ?? 20, holeWideMm: 91, holesDownMm: [30, 70, deepMm - 30] };
}

/** On a stair the plate stands plumb with the post, so it drops until its low top corner is on the stringer. */
export function plateDropMm(system: SystemDef, input: DesignInput, pitches: number[]): DesignInput {
  const plate = fasciaPlate(system, input);
  if (!plate) return input;
  const steepest = Math.max(0, ...pitches.map((deg) => Math.abs(Math.tan((deg * Math.PI) / 180))));
  return { ...input, deckingMm: Math.max(plate.topDownMm, Math.ceil((plate.wideMm / 2) * steepest)) };
}

/** The manual's H is the overall height to the top of the rail, and the top rail follows the post. */
export function prepareExtreme(system: SystemDef, input: DesignInput): DesignInput {
  if (!isExtreme(system.code)) return input;
  const next: DesignInput = { ...input, heightDatum: "cap" };
  if (!EXTREME_POSTS.some(([code]) => code === next.postProfile)) next.postProfile = system.defaults.postProfile;
  next.capProfile = extremeSeries(next.postProfile) === 3000 ? "ERT" : "HRT";
  next.deckingMm = next.deckingMm ?? 20;
  next.joistMm = Math.max(next.joistMm ?? 0, sideDepthMm(next.postProfile, next.substrate));
  return next;
}

/** Rail height and base plate thickness for the series: 44 and 14, or 50 and 16. */
export function extremeSystem(system: SystemDef, input: DesignInput): SystemDef {
  if (!isExtreme(system.code)) return system;
  const big = extremeSeries(input.postProfile) === 3000;
  return {
    ...system,
    parameters: {
      ...system.parameters,
      series: big ? 3000 : 1500,
      sideDepthMm: sideDepthMm(input.postProfile, input.substrate),
      postCapDeductMm: big ? 50 : 44,
      basePlateMm: big ? 16 : 14,
      stairPlateMm: big ? 16 : 14,
    },
  };
}

type Span = { spec: string; at11: number; at12: number };
const s = (spec: string, at11: number, at12: number): Span => ({ spec, at11, at12 });

/** S max in mm at 1.1 and 1.2 high, from the style pages 14 to 25. Key: style, fixing, post, class. */
const SPANS: Record<string, Span> = {
  "extreme/top/HPH/N15": s("ST.01.31", 950, 870),
  "extreme/top/HPH/N07": s("ST.01.31", 1910, 1750),
  "extreme/face/HPU2/N15": s("SS.01.31", 1310, 1210),
  "extreme/face/HPU2/N07": s("SS.01.31", 2050, 2050),
  "extreme/top/EPE/N30": s("ST.01.51", 1100, 1010),
  "extreme/top/EPE/N20": s("ST.01.51", 1370, 1370),
  "extreme/top/EPE/N15": s("ST.01.51", 1370, 1370),
  "extreme/face/EPU2/N30": s("SS.01.51", 1130, 1040),
  "extreme/face/EPU2/N20": s("SS.01.51", 1370, 1370),
  "extreme/face/EPU2/N15": s("SS.01.51", 1370, 1370),
  "extreme-glass/top/HPU2/N15": s("ST.26.31", 1050, 960),
  "extreme-glass/top/HPU2/N07": s("ST.26.31", 2030, 1930),
  "extreme-glass/face/HPU2/N15": s("SS.26.31", 1310, 1210),
  "extreme-glass/face/HPU2/N07": s("SS.26.31", 2050, 2050),
  "extreme-glass/top/EPU2/N30": s("ST.26.51", 1120, 1020),
  "extreme-glass/top/EPU2/N20": s("ST.26.51", 1370, 1370),
  "extreme-glass/top/EPU2/N15": s("ST.26.51", 1370, 1370),
  "extreme-glass/face/EPU2/N30": s("SS.26.51", 1130, 1040),
  "extreme-glass/face/EPU2/N20": s("SS.26.51", 1370, 1370),
  "extreme-glass/face/EPU2/N15": s("SS.26.51", 1370, 1370),
};

export type ExtremeSpan = { ok: true; maxMm: number; spec: string; loading: LoadingClass } | { ok: false; reason: string };

/** With no class chosen, the heaviest class the series is made for. */
export function extremeLoading(input: DesignInput): LoadingClass {
  return input.loadingClass ?? (extremeSeries(input.postProfile) === 3000 ? "N30" : "N15");
}

export function extremeSpan(code: string, input: DesignInput): ExtremeSpan {
  const series = extremeSeries(input.postProfile);
  const asked = extremeLoading(input);
  if (series === 1500 && (asked === "N20" || asked === "N30")) return { ok: false, reason: `X1500 does not allow ${asked}. Use the X3000 posts (EPE or EPU).` };
  // The lighter classes are not in the X3000 tables, and N03R and NPF are in neither, so take the lightest class that is.
  const loading: LoadingClass = asked === "N07" || asked === "N03R" || asked === "NPF" ? (series === 3000 ? "N15" : "N07") : asked;
  const row = SPANS[`${code}/${input.fixing}/${input.postProfile}/${loading}`];
  if (!row) {
    const posts = code === "extreme-glass" ? "HPU or EPU" : input.fixing === "top" ? "HPH or EPE" : "HPU or EPU";
    return { ok: false, reason: `Extreme has no post centres for this post on a ${input.fixing === "top" ? "top" : "side"} fix. The catalogue uses ${posts}.` };
  }
  if (input.heightMm > 1200.5) return { ok: false, reason: `Unex ${row.spec} stops at 1.2 m high.` };
  if (code === "extreme-glass" && (input.windSpeedMs ?? 0) > 50) return { ok: false, reason: `Unex ${row.spec} stops at 50 m/s.` };
  const over = Math.max(0, input.heightMm - 1100) / 100;
  return { ok: true, maxMm: Math.floor(row.at11 + (row.at12 - row.at11) * over + 1e-6), spec: row.spec, loading };
}

/** Post centres used to space the posts. Falls back to the tightest figure for the series. */
export function extremeSpanLimitMm(code: string, input: DesignInput): number {
  const span = extremeSpan(code, input);
  if (span.ok) return span.maxMm;
  return extremeSeries(input.postProfile) === 3000 ? 1010 : 870;
}

export function extremeWarnings(system: SystemDef, input: DesignInput, widestMm: number): DesignWarning[] {
  if (!isExtreme(system.code)) return [];
  const out: DesignWarning[] = [];
  const add = (severity: DesignWarning["severity"], code: string, message: string) => out.push({ severity, code, message });
  const glass = system.code === "extreme-glass";
  const big = extremeSeries(input.postProfile) === 3000;
  const timber = TIMBER.includes(input.substrate);

  const span = extremeSpan(system.code, input);
  if (!span.ok) add("warning", "post-centres", span.reason);
  else {
    const chosen = input.loadingClass ? "" : ` No loading class is chosen, so this uses ${span.loading}, the heaviest for this post.`;
    const over = widestMm > span.maxMm + 0.5;
    add(over ? "warning" : "info", "post-centres", `Post centres ${over ? `up to ${Math.round(widestMm)} mm exceed` : "are within"} the Unex ${span.spec} maximum of ${span.maxMm} mm (${span.loading}, ${input.heightMm} high).${chosen}`);
  }

  if (glass && !recess(input.postProfile)) add("warning", "extreme-post", "4 edge glass needs a recess post, HPU or EPU. This hollow post has nowhere for the glass to sit.");
  if (glass && input.glassThicknessMm < 7.9) add("warning", "glass-thickness", "Extreme 4 edge glass is 8 mm toughened at the least.");

  const plate = big ? "EKT-029" : "EKT-024";
  if (input.fixing === "top") {
    if (timber) add("warning", "extreme-fixing", `The Extreme catalogue has no top fix into timber. Side fix it with the ${plate} fascia plate, or ask Unex.`);
    else if (input.substrate === "masonry") add("warning", "extreme-fixing", "The Extreme catalogue has no fixing into brick or block. Ask Unex.");
    else if (input.substrate === "steel") add("info", "extreme-fixing", big ? "Unex F.53.51: 4 x M12 bolts at 114 centres, 310UB40.4 or heavier." : "Unex F.53.31: 4 x M10 bolts at 100 centres, 200UB22.3 or heavier.");
    else add("info", "extreme-fixing", big ? "Unex F.33.51: 4 x M12 rods at 114 centres, 120 deep, 50 minimum to the concrete edge." : "Unex F.33.31: 4 x M10 rods at 100 centres, 90 deep, 40 minimum to the concrete edge.");
  } else if (timber) {
    const depth = big ? 290 : 240;
    add(input.substrate === "triple_joist" ? "info" : "warning", "extreme-fixing", `Unex ${big ? "F.18.51" : "F.18.31"}: the ${plate} plate needs ${depth} x 135 of solid timber (3 joists) behind it.`);
    if ((input.deckingMm ?? 20) > 40) add("warning", "extreme-fixing", "Unex allows no more than 40 mm from the deck surface to the top of the fascia plate.");
  } else if (input.substrate === "masonry") add("warning", "extreme-fixing", "The Extreme catalogue has no fixing into brick or block. Ask Unex.");
  else if (input.substrate === "steel") add("info", "extreme-fixing", big ? "Unex F.54.51: 3 x M10 bolts into a 300PFC." : "Unex F.54.31: 3 x M10 bolts into a 250PFC.");
  else add("info", "extreme-fixing", big ? "Unex F.34.51: 3 x M10 rods over 300 of concrete depth." : "Unex F.34.31: 3 x M10 rods over 250 of concrete depth.");

  if (input.startEnd === "wall" || input.finishEnd === "wall") add("warning", "extreme-wall", "The Extreme catalogue has no wall plate. End on a post beside the wall.");
  return out;
}
