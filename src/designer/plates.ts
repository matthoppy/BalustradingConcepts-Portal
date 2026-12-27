import { isExtreme } from "./extreme";
import type { DesignInput } from "./types";

export interface PlateChoice {
  inline: string;
  corner: string;
}

/**
 * Proposed base-plate matrix (decision D3). Face fix uses no plate
 * (V6 phantom PHBP) except Vetro on a double joist, which uses BEMF.
 * Top fix follows the substrate. Concrete stairs use the offset plates.
 * Pending Matt's confirmation — override per run with basePlateOverride.
 */
export function resolvePlates(systemCode: string, input: DesignInput): PlateChoice {
  if (input.basePlateOverride && input.basePlateOverride !== "NONE") {
    return { inline: input.basePlateOverride, corner: input.basePlateOverride };
  }
  const pitched = input.sections.some(
    (s) => s.pitchEntry === "steps" || Math.abs(s.pitchDeg ?? 0) > 0.5,
  );
  const sub = input.substrate;
  if (systemCode === "vetro" && input.fixing === "face" && sub === "double_joist") {
    return { inline: "BEMF", corner: "BEMF" };
  }
  if (input.fixing === "face") return { inline: "NONE", corner: "NONE" };
  if (isExtreme(systemCode)) {
    // Unex EX-BA.01 p8.
    const plate = input.postProfile.startsWith("EP") ? "BUTV" : input.postProfile === "HPU2" ? "BISP" : "BHSP";
    return { inline: plate, corner: plate };
  }
  if (pitched && (sub === "concrete" || sub === "masonry")) {
    return { inline: "BSORG", corner: "BEORG" };
  }
  if (sub === "concrete" || sub === "steel" || sub === "masonry") {
    return { inline: "BSLR", corner: "BSLR" };
  }
  if (sub === "double_joist") return { inline: "BSMB", corner: "BSQB" };
  if (sub === "timber" || sub === "single_joist") return { inline: "BSQB", corner: "BSQB" };
  if (sub === "triple_joist") return { inline: "BSRB", corner: "BSRB" };
  return { inline: "BSLR", corner: "BSLR" };
}

const END_CAPS: Record<string, string> = {
  PRR: "PRCT",
  VRE: "VECT",
  VRR: "VRCT",
  VRT: "VCT",
  CRR: "PRCT",
  CRT: "CCT", // Unex NZBAL-E13.0 p17
  HRT: "HCG",
  ERT: "ECG",
  S25: "S25EC-SS", // Opus Section 2, p17
};

export function endCapFor(capProfile: string): string {
  return END_CAPS[capProfile] ?? "PRCT";
}

/**
 * Plan size of a top-fix plate. BSQB is 90 × 90. The 115 mm figure is the
 * narrow BSM / BSMB plate, and it is the wrong setback for a BSQB stringer.
 * Thickness is separate: 12 mm on timber, 16 mm on a pitched concrete stair.
 */
export function plateFootprintMm(code: string): { along: number; across: number } | null {
  switch (code) {
    case "BSQB":
      return { along: 90, across: 90 };
    case "BSMB":
    case "BEMF":
    case "BMMB":
    case "BSORG":
    case "BEORG":
      return { along: 115, across: 90 };
    case "BSLR":
    case "BSRR":
      return { along: 115, across: 105 };
    case "BHSP":
    case "BISP":
      return { along: 105, across: 130 };
    case "BUTV":
      return { along: 120, across: 150 };
    case "BSRB":
      return { along: 115, across: 115 };
    default:
      return null;
  }
}

/**
 * Chemset studs per base plate. Unex "R" plates (BSHR, BSMR, BSLR, BEHR, BEMR...)
 * have 2 anchors in line; the others (BSMF, BSRF, BSQF...) have 4.
 * Matt (12 Dec 2026): 2- or 4-hole plates are chosen per style and site.
 */
export function studsPerPlate(code: string | undefined): number {
  if (!code || code === "NONE") return 0;
  return /R$/.test(code) ? 2 : 4;
}
