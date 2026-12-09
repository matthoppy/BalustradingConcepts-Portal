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
  VRT: "VRCT",
  CRR: "PRCT",
  CRT: "CCL",
};

export function endCapFor(capProfile: string): string {
  return END_CAPS[capProfile] ?? "PRCT";
}
