/**
 * Corners on the postless fin styles (Matt, 27 Dec 2026): the last fin on each leg always sits as
 * close to the corner as it can. The top rails are mitred. Finline's bottom channels are not:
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
  /** Corner to the centre of the nearest fin. */
  finMm: number;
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
  if (system.code === "topline") {
    const railMm = mountingRailMm(input.substrate);
    const leg = { finMm: touching + (system.parameters.cornerFinClearMm ?? 2), bottomShortMm: -(railMm / 2) * t };
    return { kind: "topline", deg, before: leg, after: { ...leg }, railMm, settled: true };
  }
  const settled = Math.abs(deg - 90) < 0.01;
  const rad = (deg * Math.PI) / 180;
  // Through: channel plus end cap finish flush with the face of the other one, and the fin sits at the very
  // end of the channel. Butting: it stops on the back line of the through one, so its first fin can't
  // start until past the end cap.
  const throughEnd = FIN_ACROSS_MM / 2 + CHANNEL_CAP_MM;
  const throughLeg = settled
    ? { finMm: Math.max(touching, throughEnd + half), bottomShortMm: throughEnd, capMm: CHANNEL_CAP_MM }
    : { finMm: touching, bottomShortMm: 0 };
  const buttAt = settled ? FIN_LINE_OFF_BACK_MM : (FIN_LINE_OFF_BACK_MM - (FIN_ACROSS_MM / 2) * Math.cos(rad)) / Math.sin(rad);
  const buttLeg = { finMm: buttAt + half, bottomShortMm: settled ? FIN_LINE_OFF_BACK_MM : FIN_LINE_OFF_BACK_MM * t };
  const through = section.cornerThrough === "next" ? "next" : "this";
  return { kind: "finline", deg, through, before: through === "this" ? throughLeg : buttLeg, after: through === "this" ? buttLeg : throughLeg, settled };
}

/**
 * Fin centres along a leg with a corner at one or both ends. The corner fins are fixed and the rest
 * share what is left evenly, never wider than the maximum centres. An end that is not a corner keeps
 * one full space, as on a straight run.
 */
export function finCentres(legMm: number, startMm: number | undefined, endMm: number | undefined, maxCentresMm: number): number[] {
  const from = startMm ?? 0;
  const to = legMm - (endMm ?? 0);
  const span = to - from;
  if (startMm != null && endMm != null) {
    // Too short for two fins: one in the middle.
    if (span < FIN_WIDTH_MM + 1) return legMm > 0 ? [legMm / 2] : [];
    const spaces = Math.max(1, Math.ceil(span / maxCentresMm - 1e-6));
    return Array.from({ length: spaces + 1 }, (_, i) => from + (span * i) / spaces);
  }
  if (span <= 0) return [];
  const spaces = Math.max(1, Math.ceil(span / maxCentresMm - 1e-6));
  return startMm != null
    ? Array.from({ length: spaces }, (_, i) => from + (span * i) / spaces)
    : Array.from({ length: spaces }, (_, i) => from + (span * (i + 1)) / spaces);
}
