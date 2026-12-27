import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { finRunCentres } from "../src/designer/finCorners";
import { parseDesignForm } from "../src/http/calc";
import { cutGroups } from "../src/http/cutlist";
import type { DesignInput, SectionInput } from "../src/designer/types";

function run(code: string, sections: SectionInput[], over: Partial<DesignInput> = {}) {
  const system = getSystem(code)!;
  // Ends shared with another run keep the typed length, so the arithmetic below is only about the corner.
  return design(system, { ...system.defaults, startEnd: "open", finishEnd: "open", sections, ...over } as DesignInput);
}

const leg = (lengthMm: number, more: Partial<SectionInput> = {}): SectionInput => ({ lengthMm, measure: "centres", ...more });
const marks = (r: ReturnType<typeof run>, i: number) => r.drawing.sections[i]!.bays[0]!.infill.map((m) => m.xMm);
const cuts = (r: ReturnType<typeof run>, code: string) => r.lines.filter((l) => l.code === code).map((l) => [l.lengthMm, l.endAngleDeg, l.endAngle2Deg]);
const qty = (r: ReturnType<typeof run>, code: string) => r.lines.filter((l) => l.code === code).reduce((s, l) => s + l.qty, 0);

/** Fin on a leg as a box in plan: x towards the corner on the first leg, y down the second. */
function clearAcross(d1: number, d2: number) {
  const a = { x0: -d1 - 6, x1: -d1 + 6, y0: -20, y1: 20 };
  const b = { x0: -20, x1: 20, y0: d2 - 6, y1: d2 + 6 };
  return Math.hypot(Math.max(b.x0 - a.x1, 0), Math.max(b.y0 - a.y1, 0));
}

describe("corners on Topline and Finline (Matt, 27 Dec 2026)", () => {
  it("shares one Topline corner fin, keeps every gap even and mitres every rail", () => {
    const r = run("topline", [leg(3000, { cornerAfter: true }), leg(2000)]);
    const a = marks(r, 0);
    const b = marks(r, 1);
    expect(3000 - a[a.length - 1]!).toBeCloseTo(28);
    const step = a[1]! - a[0]!;
    expect(step).toBeLessThanOrEqual(100);
    expect(b[1]! - b[0]!).toBeCloseTo(step);
    // Round the corner the clear gap is the same as everywhere else.
    expect(Math.abs(clearAcross(28, b[0]!) - (step - 12))).toBeLessThan(0.5);
    // Second way: far end, spaces and corner add up to each leg.
    expect(a[0]! + step * (a.length - 1) + 28).toBeCloseTo(3000);
    expect(a[0]).toBeGreaterThanOrEqual(55);
    expect(2000 - b[b.length - 1]!).toBeGreaterThanOrEqual(55);
    expect(qty(r, "CTL")).toBe(a.length + b.length);
    const ends = r.lines.find((l) => l.code === "CRT")!;
    expect(ends.endAngle2Deg).toBe(45);
    // CRT 50 wide, CRH 44 wide, mounting rail 75 wide: half of each past the corner to the long point.
    const [crt, crh, cbb] = ["CRT", "CRHP", "CBBN75"].map((c) => cuts(r, c)[0]![0]!);
    expect(crt! - crh!).toBe(3);
    expect(cuts(r, "CBBN75").map((c) => [c[1], c[2]])).toEqual([[0, 45], [45, 0]]);
    expect(cbb).toBe(Math.round(3000 - 12.5 + 37.5));
  });

  it("butts one Finline channel up to the other, and swaps when asked", () => {
    const at = (through: "this" | "next") => run("finline", [leg(3000, { cornerAfter: true, cornerThrough: through }), leg(2000)]);
    const one = at("this");
    // Channels are square. Through: 26 short of the rail corner (20 to the other face, 6 end cap). Butt: 59 short. 25 a run end comes off both ways already.
    expect(cuts(one, "CBC")).toEqual([[2949, 0, 0], [1916, 0, 0]]);
    expect(cuts(one, "CFC")).toEqual(cuts(one, "CBC"));
    const two = at("next");
    expect(cuts(two, "CBC")).toEqual([[2916, 0, 0], [1949, 0, 0]]);
    // Swapping moves one channel depth less the end cap, 39 - 6, from one leg to the other.
    expect(2949 + 1916).toBe(2916 + 1949);
    expect(2949 - 2916).toBe(39 - 6);
    // Channel end plus cap lands on the face of the other front channel, 20 inside the rail line.
    const { bottomShortMm, capMm } = one.drawing.sections[0]!.finCorner!.before;
    expect(bottomShortMm - capMm!).toBe(20);
    expect(one.drawing.sections[0]!.finCorner!.after.capMm).toBeUndefined();
    expect(qty(one, "CCC")).toBe(1);
    expect(qty(one, "FV8-19")).toBe(2);
    expect(cuts(one, "CRT").map((c) => [c[1], c[2]])).toEqual([[0, 45], [45, 0]]);
    for (const [r, through] of [[one, 0], [two, 1]] as const) {
      const a = marks(r, 0);
      const b = marks(r, 1);
      const near = [3000 - a[a.length - 1]!, b[0]!];
      const gap = a[1]! - a[0]! - 12;
      // The one corner fin is at the end of the through channel, and the gap round the corner matches both legs.
      expect(near[through]).toBeCloseTo(32);
      expect(b[1]! - b[0]! - 12).toBeCloseTo(gap);
      expect(Math.abs(clearAcross(near[0]!, near[1]!) - gap)).toBeLessThan(0.5);
      expect(gap).toBeLessThan(100);
      expect(qty(r, "CTL")).toBe(a.length + marks(r, 1).length);
    }
    expect(qty(one, "DNP90")).toBe(1);
    expect(qty(one, "FS5-10")).toBe(4);
  });

  it("puts every corner fin fully on its own channel", () => {
    const r = run("finline", [leg(3000, { cornerAfter: true }), leg(2000)]);
    const cfc = r.lines.filter((l) => l.code === "CFC");
    expect(cfc[0]!.firstCutEndMm).toBe(6);
    // No fin at the butting end: 32 + 99.8 spacing puts it well up the channel.
    expect(cfc[1]!.firstCutMm).toBeGreaterThan(40);
    for (const line of cfc) {
      const sum = line.firstCutMm! + (line.balusterQty! - 1) * line.holeSpacingMm! + line.firstCutEndMm!;
      expect(Math.abs(sum - line.lengthMm!)).toBeLessThan(3);
    }
    const holes = cutGroups(r.lines).find((g) => g.code === "CFC")!.rows.map((row) => row.holes);
    expect(holes[0]).toContain("fins at");
    expect(holes[0]).toContain("Last centre 6 from RIGHT");
  });

  it("works from the deck edge on an outside corner", () => {
    const deck = (length: number, more: Partial<SectionInput> = {}) => leg(length, { measure: "deck_edge", ...more });
    const r = run("finline", [deck(3000, { cornerAfter: true }), deck(2000, { cornerAfter: true }), deck(3000)]);
    // Middle leg: butts the first channel at the deck corner, runs 33 past the other corner over the third, then the 6 cap.
    expect(cuts(r, "CBC")[1]).toEqual([2033, 0, 0]);
    // Its rail line is 59 out from the deck at each end.
    expect(r.drawing.sections[1]!.lengthMm).toBeCloseTo(2118);
    expect(cuts(r, "CRT")[1]).toEqual([2168, 45, 45]);
  });

  it("keeps to the maximum centres for the height", () => {
    const r = run("topline", [leg(3000, { cornerAfter: true }), leg(2000)], { heightMm: 1200 });
    const a = marks(r, 0);
    expect(a[1]! - a[0]!).toBeLessThanOrEqual(75);
    expect(qty(r, "CTL") + qty(r, "CSL")).toBe(a.length + marks(r, 1).length);
  });

  it("holds a Finline corner that is not square", () => {
    const r = run("finline", [leg(3000, { cornerAfter: true, cornerDeg: 45 }), leg(2000)]);
    expect(r.warnings.find((w) => w.code === "fin-corner")).toMatchObject({ severity: "warning" });
    expect(r.lines.find((l) => l.code === "CFC")!.description).toContain("HOLD");
    expect(qty(r, "DNP135")).toBe(1);
  });

  it("spaces a leg with a corner at both ends", () => {
    const own = { atMm: 28, shared: false };
    const other = { atMm: 14, shared: true };
    const mid = finRunCentres([{ legMm: 500, start: own, end: own }], 100)[0]!;
    expect(mid).toHaveLength(6);
    expect(mid[5]).toBeCloseTo(472);
    // Shared at one end: same spaces, one fin fewer.
    const shared = finRunCentres([{ legMm: 486, start: other, end: own }], 100)[0]!;
    expect(shared).toHaveLength(5);
    expect(shared[0]).toBeCloseTo(14 + 444 / 5);
    expect(finRunCentres([{ legMm: 60, start: own, end: own }], 100)[0]).toEqual([30]);
  });

  it("takes the choice from the form", () => {
    const body = { system: "finline", height: "1100", gap: "100", fixing: "face", posts: "2", s0_kind: "flat", s0_length: "3000", s0_corner: "1", s0_corner_through: "next", s1_kind: "flat", s1_length: "2000" };
    const parsed = parseDesignForm(body);
    expect(parsed.error).toBeFalsy();
    expect(parsed.input.sections[0]!.cornerThrough).toBe("next");
  });

  it("leaves a straight run as it was", () => {
    const r = run("finline", [leg(3000)]);
    expect(qty(r, "CTL")).toBe(29);
    expect(r.lines.some((l) => l.code === "DNP90" || l.code === "CCC")).toBe(false);
  });
});
