/**
 * Corners on the postless fin styles (Matt, 27 Dec 2026): one fin sits as close to the corner as it can
 * and does both legs, so the last fin of one section is the first fin of the next and every gap is even
 * round the corner. The top rails are mitred. Finline's bottom channels are not:
 * one runs through over the end of the other, picked per corner when the run is measured. The through
 * channel's open end takes an end cap, and both its pieces stop short by the cap so that the cap
 * finishes flush with the face of the other front channel.
 *
 * Everything here is measured along the leg from the point where the two top rail centrelines meet.
 * Sizes are from Unex NZBAL-E13.0: fin 12 x 40, CRT 50 wide, CRH 44 wide, CBC 37 deep inside CFC 39
 * deep, fins on the CFC face. So the fin centreline is 39 + 20 = 59 off the back of the channel.
 */
import type { DesignInput, SectionInput, SystemDef } from "./types";

export const FIN_WIDTH_MM = 12;
export const FIN_ACROSS_MM = 40;
export const FIN_CHANNEL_DEEP_MM = 39;
/** Channel end cap CCC, Unex NZBAL-E13.0 p17: 6 thick, screwed to the end of the CFC. */
export const CHANNEL_CAP_MM = 6;
/** Backing channel CBC depth. The CFC face stands 2 in front of it. */
export const FIN_BACKING_DEEP_MM = 37;
export const FIN_LINE_OFF_BACK_MM = FIN_CHANNEL_DEEP_MM + FIN_ACROSS_MM / 2;
export const CRT_WIDE_MM = 50;
export const CRH_WIDE_MM = 44;

export interface FinCornerLeg {
  /** Corner to the centre of the nearest fin on this leg. */
  finMm: number;
  /**
   * Set on the leg that has no corner fin of its own: where its spacing counts from so that the clear gap
   * round the corner is the same as the rest.
   */
  shareMm?: number;
  /** Corner back to the end of the bottom rail or channel. Negative runs past the corner. */
  bottomShortMm: number;
  /** End cap on the open end of a through channel. */
  capMm?: number;
}

export interface FinCorner {
  kind: "finline" | "topline";
  deg: number;
  /** Which leg's channel runs through (Finline only). */
  through?: "this" | "next";
  /** The leg before the corner, then the leg after it. */
  before: FinCornerLeg;
  after: FinCornerLeg;
  /** Topline mounting rail width. */
  railMm?: number;
  /** False where the channel join is not worked out (Finline at any angle but square). */
  settled: boolean;
}

export function cornerTan(section: SectionInput | undefined): number {
  return Math.tan((((section?.cornerDeg ?? 90) / 2) * Math.PI) / 180);
}

export function isFinStyle(system: SystemDef): boolean {
  return system.code === "finline" || system.code === "topline";
}

/** Finline rail line, measured out from the deck face. */
export function finDeckLineMm(system: SystemDef): number {
  return FIN_LINE_OFF_BACK_MM + (system.parameters.channelPackerMm ?? 0);
}

/** The mounting rail is 90 wide on timber and 75 on anything else. */
export function mountingRailMm(substrate: string | undefined): number {
  return /^(timber|(single|double|triple)_joist)$/.test(substrate ?? "") ? 90 : 75;
}

export function finCornerAt(system: SystemDef, input: DesignInput, section: SectionInput): FinCorner | undefined {
  if (!isFinStyle(system)) return undefined;
  const deg = section.cornerDeg ?? 90;
  const t = cornerTan(section);
  const half = FIN_WIDTH_MM / 2;
  // Any closer and the inside corners of the two fins would run into each other.
  const touching = half + (FIN_ACROSS_MM / 2) * t;
  const rad = (deg * Math.PI) / 180;
  // The next fin, on the other leg, starts one clear gap from the corner fin. Taken between the nearest
  // corners of the two fins, which comes out within half a millimetre of the gap itself.
  const share = (finMm: number) => touching - FIN_WIDTH_MM - (finMm - touching) * Math.cos(rad);
  if (system.code === "topline") {
    const railMm = mountingRailMm(input.substrate);
    const bottomShortMm = -(railMm / 2) * t;
    const finMm = touching + (system.parameters.cornerFinClearMm ?? 2);
    const shareMm = share(finMm);
    return { kind: "topline", deg, before: { finMm, bottomShortMm }, after: { finMm: shareMm, shareMm, bottomShortMm }, railMm, settled: true };
  }
  const settled = Math.abs(deg - 90) < 0.01;
  // Through: channel plus end cap finish flush with the face of the other one, and the corner fin sits at
  // the very end of the channel. Butting: it stops on the back line of the through one.
  const throughEnd = FIN_ACROSS_MM / 2 + CHANNEL_CAP_MM;
  const throughLeg = settled
    ? { finMm: throughEnd + half, bottomShortMm: throughEnd, capMm: CHANNEL_CAP_MM }
    : { finMm: touching, bottomShortMm: 0 };
  const shareMm = share(throughLeg.finMm);
  const buttLeg = { finMm: shareMm, shareMm, bottomShortMm: settled ? FIN_LINE_OFF_BACK_MM : FIN_LINE_OFF_BACK_MM * t };
  const through = section.cornerThrough === "next" ? "next" : "this";
  return { kind: "finline", deg, through, before: through === "this" ? throughLeg : buttLeg, after: through === "this" ? buttLeg : throughLeg, settled };
}

/** One end of a leg that stops at a corner. */
export interface FinLegEnd {
  /** The corner fin on this leg, or on a sharing leg the point its spacing counts from. */
  atMm: number;
  /** The corner fin is on the other leg. */
  shared: boolean;
}

export interface FinLeg {
  legMm: number;
  start?: FinLegEnd;
  end?: FinLegEnd;
}

/** Closest a fin centre comes to the end of the rail at an end that is not a corner. */
const FREE_END_MIN_MM = 55;

export function finLegEnd(leg: FinCornerLeg | undefined): FinLegEnd | undefined {
  return leg && { atMm: leg.shareMm ?? leg.finMm, shared: leg.shareMm != null };
}

/**
 * Fin centres for the legs of a run with corners. Every gap is even, round the corner too, because the one
 * corner fin counts for both legs. Where the lengths allow, all legs get the same spacing and what is left
 * over goes to the far ends of the run. Never wider than the maximum centres.
 */
export function finRunCentres(legs: FinLeg[], maxCentresMm: number): number[][] {
  const span = (leg: FinLeg) => leg.legMm - (leg.start?.atMm ?? 0) - (leg.end?.atMm ?? 0);
  const spacesFor = (leg: FinLeg) => Math.max(1, Math.ceil(span(leg) / maxCentresMm - 1e-6));
  const free = legs.filter((leg) => !(leg.start && leg.end));
  const between = legs.filter((leg) => leg.start && leg.end);
  const suits = (step: number) => free.every((leg) => {
    const spaces = Math.floor((span(leg) - FREE_END_MIN_MM) / step + 1e-9);
    const left = span(leg) - spaces * step;
    return spaces >= 1 && left <= step + 1e-6;
  });
  // A leg with a corner at both ends has no far end to take up the slack, so it sets the spacing.
  const tries = between.length === 1
    ? [0, 1, 2].map((more) => span(between[0]!) / (spacesFor(between[0]!) + more))
    : between.length === 0
      ? Array.from({ length: 400 }, (_, i) => Math.round(maxCentresMm * 10 - i) / 10).filter((step) => step >= maxCentresMm * 0.6)
      : [];
  const same = tries.find((step) => step <= maxCentresMm + 1e-6 && suits(step));
  return legs.map((leg) => {
    const length = span(leg);
    if (length <= 0) return [];
    const from = leg.start?.atMm ?? 0;
    const to = leg.legMm - (leg.end?.atMm ?? 0);
    if (leg.start && leg.end) {
      // Too short for two fins: one in the middle.
      if (length < FIN_WIDTH_MM + 1) return leg.start.shared && leg.end.shared ? [] : [leg.legMm / 2];
      const spaces = same ? Math.round(length / same) : spacesFor(leg);
      const all = Array.from({ length: spaces + 1 }, (_, i) => from + (length * i) / spaces);
      return all.slice(leg.start.shared ? 1 : 0, leg.end.shared ? -1 : undefined);
    }
    const step = same ?? length / spacesFor(leg);
    const spaces = same ? Math.floor((length - FREE_END_MIN_MM) / same + 1e-9) : spacesFor(leg) - 1;
    const out = Array.from({ length: spaces + 1 }, (_, i) => i * step);
    if ((leg.start ?? leg.end)?.shared) out.shift();
    return leg.start ? out.map((mm) => from + mm) : out.map((mm) => to - mm).reverse();
  });
}
