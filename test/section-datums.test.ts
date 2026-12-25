import { describe, expect, it } from "vitest";
import { datumAtPost, solveDatumElevation } from "../src/designer/section-datums";

const up = { horizontalMm: 1000, pitchDeg: 30, capHeightMm: 950, fixingAboveDatumMm: 40, bottomGapMm: 65 };
const flat = { horizontalMm: 1400, pitchDeg: 0, capHeightMm: 1050, fixingAboveDatumMm: 80, bottomGapMm: 65 };
describe("independent section datums", () => {
  it("solves the cap and lower rail breaks independently of the fixing break", () => {
    const d = solveDatumElevation([up, flat]);
    expect(d.fixing[0]!.end.x).toBe(1000);
    expect(d.cap[0]!.end.x).toBeCloseTo(1000 + 60 / Math.tan(Math.PI / 6), 8);
    expect(d.cap[0]!.end.y).toBeCloseTo(d.cap[1]!.start.y, 8);
    expect(d.bottom[0]!.end.x).toBeCloseTo(1000, 8);
    expect(datumAtPost(d, 1300).heightToCapMm).toBeCloseTo(970, 8);
    expect(datumAtPost(d, 300).heightToCapMm).toBeCloseTo(910, 8);
  });
  it("keeps the same set-out when walking the run in the opposite direction", () => {
    const d = solveDatumElevation([flat, {...up, pitchDeg: -30}]);
    expect(d.cap[0]!.end.x).toBeCloseTo(1400 - 60 / Math.tan(Math.PI / 6), 8);
    expect(datumAtPost(d, 100).heightToCapMm).toBeCloseTo(970, 8);
  });
  it("allows equal levels and rejects a parallel step in a continuous rail", () => {
    expect(solveDatumElevation([flat, flat]).cap[0]!.end.x).toBe(1400);
    expect(() => solveDatumElevation([flat, {...flat, capHeightMm: 1100}])).toThrow(/Parallel/);
  });
  it("rejects impossible dimensions and out-of-run posts", () => {
    expect(() => solveDatumElevation([{...up, capHeightMm: 30}])).toThrow();
    expect(() => datumAtPost(solveDatumElevation([up]), -1)).toThrow();
    expect(() => solveDatumElevation([up, {...flat, capHeightMm: 3000}])).toThrow(/outside/);
  });
});
