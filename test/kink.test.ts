import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { renderElevation } from "../src/designer/svg";

// Landing into a stair with a mitre and no post at the kink (the Suntory stair).
const input: any = {
  wallEnds: 0, gapMm: 115, plaMm: 200, glassLaminated: false, glassInterlayer: "none", finishGroup: "PC1", occupancy: "housing",
  childrenPresent: true, edgework: "flat polish", posts: 3, glassCode: "", glassThicknessMm: 0,
  heightMm: 950, heightDatum: "cap", baseAbovePitchMm: 70, fixing: "top", substrate: "timber", capProfile: "VRE", postProfile: "VPH2",
  colourName: "Black", startEnd: "post", finishEnd: "edge", plateClearanceMm: 0,
  sections: [
    { lengthMm: 275, lengthKind: "horizontal", pitchDeg: 0, transitionAfter: "mitre", measure: "centres" },
    { lengthMm: 4535, lengthKind: "slope", pitchDeg: -37.5, measure: "centres" },
  ],
};

describe("mitre kink", () => {
  const result = design(getSystem("ascot")!, input);
  it("keeps balusters at the punch pitch across the kink", () => {
    const [landing, stair] = result.drawing.sections;
    const lastBay = landing!.bays[landing!.bays.length - 1]!;
    const before = lastBay.widthMm - lastBay.infill[lastBay.infill.length - 1]!.xMm;
    const after = stair!.bays[0]!.infill[0]!.xMm;
    expect(before + after).toBeLessThanOrEqual(115.5);
    expect(Math.min(before, after)).toBeGreaterThanOrEqual(23);
  });
  it("cuts the rail pieces to match the drawing", () => {
    const pieces = result.lines.filter((line) => line.code.startsWith("DRI2"));
    const landingPiece = pieces.find((line) => line.lengthMm === 325)!;
    expect(landingPiece.balusterQty).toBe(result.drawing.sections[0]!.bays[0]!.infill.length);
  });
  it("cuts raked post feet to sit flush on the stringer plate", () => {
    const svg = renderElevation(result.drawing);
    expect(svg).toContain('data-kind="raked-foot"');
    expect(svg).not.toContain('data-kind="shelf"');
  });
});
