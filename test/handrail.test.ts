import { describe, expect, it } from "vitest";
import { designHandrail, HANDRAIL_FIXED_SELL, TUBE_BEND_CODE, tubeBendCostEach, withTubeBendCost, pitchToRun, postPositions, railLengthMm, splitRail, stepsToRun, supportsFor, HANDRAIL_DEFAULTS, type HandrailInput } from "../src/handrail/engine";
import { parseHandrailQuery } from "../src/http/handrail";
import { runSvg } from "../src/handrail/svg";
import { applyFixedSell, priceBom } from "../src/pricing";

const flat = { lengthMm: 3000, riseMm: 0, startEnd: "return", endEnd: "return", extensions: true } as const;
const stair = { lengthMm: 2800, riseMm: 2100, startEnd: "cap", endEnd: "wall", extensions: true } as const;

function job(family: HandrailInput["family"], runs: HandrailInput["runs"], install = false): HandrailInput {
  return { family, finishGroup: "PC1", heightMm: 950, runs: [...runs], install };
}

const qty = (r: ReturnType<typeof designHandrail>, code: string) =>
  r.lines.filter((l) => l.code === code).reduce((s, l) => s + l.qty, 0);

describe("handrail geometry", () => {
  it("measures along the slope and adds 300 mm extensions on stairs only", () => {
    expect(railLengthMm({ ...flat })).toBe(3000);
    expect(railLengthMm({ ...stair })).toBe(3500 + 600);
    expect(railLengthMm({ ...stair, extensions: false })).toBe(3500);
  });
  it("splits long rails into equal pieces off 6 m bars", () => {
    expect(splitRail(5000, 6000, 5)).toEqual([5000]);
    expect(splitRail(9000, 6000, 5)).toEqual([4500, 4500]);
    expect(splitRail(12001, 6000, 5)).toEqual([4001, 4001, 3999]);
  });
  it("puts supports at no more than the max centres, both ends included", () => {
    expect(supportsFor(3000, 1000)).toBe(4);
    expect(supportsFor(3001, 1000)).toBe(5);
    expect(supportsFor(0, 1000)).toBe(0);
  });
});

describe("wall rail", () => {
  it("lists tube, brackets, ends and coating", () => {
    const r = designHandrail(job("wall", [flat, stair]));
    expect(r.railMm).toBe(3000 + 4100);
    expect(qty(r, "TU8620")).toBe(2);
    expect(r.brackets).toBe(4 + 6);
    expect(qty(r, "HR-BRKT-WALL")).toBe(10);
    expect(qty(r, "LRWC.P1")).toBe(1); // one wall end
    expect(qty(r, "HR-ELBOW-90")).toBe(2); // two returns to the wall
    expect(qty(r, "HR-ELBOW-ANG")).toBe(2); // two level extensions on the stair
    expect(qty(r, TUBE_BEND_CODE)).toBe(0); // fitted joints, so nothing goes to the bender
    expect(r.lines.some((l) => l.code.startsWith("LRR-B"))).toBe(false); // and no Unex bends on our own tube
    expect(qty(r, "LCS")).toBe(3); // two returns + one cap
    expect(qty(r, "HR-COAT-M")).toBe(8);
    expect(r.warnings).toEqual([]);
  });
  it("joins a run longer than a bar", () => {
    const r = designHandrail(job("wall", [{ ...flat, lengthMm: 9000 }]));
    expect(qty(r, "TU8620")).toBe(2);
    expect(qty(r, "LJS-015")).toBe(1);
  });
});

describe("Unex post rails", () => {
  it("VRE: posts at 1.5 m max on baseplates with DRH under the rail", () => {
    const r = designHandrail(job("post-vre", [{ ...flat, startEnd: "cap", endEnd: "wall" }]));
    expect(r.posts).toBe(3);
    expect(r.lines.find((l) => l.code === "APS2")).toMatchObject({ qty: 3, lengthMm: 950 - 33 });
    expect(qty(r, "BSHR")).toBe(3);
    expect(qty(r, "VRE")).toBe(1);
    expect(qty(r, "DRH")).toBe(1);
    expect(qty(r, "VECT")).toBe(1);
    expect(qty(r, "VEWC")).toBe(1);
  });
  it("round top: sloping connectors on stairs, flat ones on landings", () => {
    const r = designHandrail(job("post-round", [flat, stair]));
    expect(qty(r, "LRTT.P1")).toBe(3);
    expect(qty(r, "LSST2.P1")).toBe(3);
    expect(qty(r, "LRR")).toBe(2);
  });
});

describe("checks and pricing", () => {
  it("warns on height outside 900 to 1000 and missing stair extensions", () => {
    const r = designHandrail({ ...job("wall", [{ ...stair, extensions: false }]), heightMm: 1050 });
    expect(r.warnings.map((w) => w.code).sort()).toEqual(["extensions", "height"]);
  });
  it("adds install time only when asked", () => {
    expect(qty(designHandrail(job("wall", [flat])), "INSTALL")).toBe(0);
    expect(qty(designHandrail(job("wall", [flat], true)), "INSTALL")).toBe(Math.ceil(3 * HANDRAIL_DEFAULTS.installMinutesPerM));
  });
  it("prices through the normal price book and flags placeholders", () => {
    const r = designHandrail(job("wall", [flat]));
    const priced = priceBom(
      r.lines,
      withTubeBendCost(
        {
          extrusionPerM: (code) => (code === "TU8620" ? 12 : null),
          componentEach: (code) => ({ "HR-BRKT-WALL": 10, "HR-ELBOW-90": 7.7, "LRWC.P1": 35, LCS: 8.96 } as Record<string, number>)[code] ?? null,
          glassPerM2: () => null,
          labourPerHour: () => 60,
        },
        r.lines,
      ),
      { aluminium: 1.5, hardware: 1.5, glass: 1, labour: 1, gst: 0.15, maxDiscount: 0.2, edgePolishPerM: 0 },
      0,
      "PC1",
    );
    expect(priced.lines.filter((l) => l.missingPrice).map((l) => l.line.code).sort()).toEqual(["HR-COAT-M", "HR-FIX-WALL"]);
    expect(priced.total).toBeGreaterThan(0);
  });
});

describe("stair entry and tube choice", () => {
  it("the pitch line runs down to the bottom floor: one going and one rise per riser", () => {
    expect(stepsToRun({ risers: 13, riseMm: 175, goingMm: 280 })).toEqual({ lengthMm: 3640, riseMm: 2275 });
  });
  it("a stringer length and pitch give the same run", () => {
    expect(pitchToRun(4000, 30)).toEqual({ lengthMm: 3464, riseMm: 2000 });
  });
  it("reads each entry mode from the form", () => {
    const input = parseHandrailQuery({
      family: "wall", tube: "38", height: "950",
      mode0: "flat", len0: "2000",
      mode1: "steps", n1: "13", rise1: "175", going1: "280", ext1: "1",
      mode2: "pitch", len2: "4000", ang2: "30",
      mode3: "steps", n3: "13",
    });
    expect(input.tube).toBe("38");
    expect(input.runs.map((r) => [r.lengthMm, r.riseMm])).toEqual([[2000, 0], [3640, 2275], [3464, 2000]]);
    expect(input.runs[1].steps?.risers).toBe(13);
  });
  it("prices the chosen tube on a wall rail and keeps 44.5 on Unex post tops", () => {
    const wall = designHandrail({ ...job("wall", [flat, stair]), tube: "38" });
    expect(qty(wall, "HR-SS38-M")).toBe(2);
    expect(qty(wall, "HR-COAT-M")).toBe(0); // stainless is not powder coated
    expect(qty(wall, "HR-ELBOW-90") + qty(wall, "HR-ELBOW-ANG")).toBe(2 + 2); // two returns, two extensions
    expect(qty({ ...designHandrail({ ...job("wall", [flat, stair]), tube: "38", corners: "bend" }) }, "HR-BEND-SS")).toBe(2 + 2);
    const straight = designHandrail({ ...job("wall", [{ ...stair, extensions: false }]), tube: "44" });
    expect(straight.lines.some((l) => l.code.startsWith("LRR-B"))).toBe(false);
    const big = designHandrail({ ...job("wall", [flat]), tube: "51" });
    expect(big.warnings.map((w) => w.code)).toContain("grasp");
    const post = designHandrail({ ...job("post-round", [flat]), tube: "38" });
    expect(qty(post, "LRR")).toBe(1);
    expect(post.warnings.map((w) => w.code)).toContain("post-tube");
  });
  it("draws every run", () => {
    const r = designHandrail(job("post-vre", [{ ...stepsToRun({ risers: 13, riseMm: 175, goingMm: 280 }), startEnd: "cap", endEnd: "cap", extensions: true, steps: { risers: 13, riseMm: 175, goingMm: 280 } }]));
    expect(r.runs).toHaveLength(1);
    expect(runSvg(r.runs[0], "post-vre", 950, "Run 1")).toContain("<svg");
  });
});

describe("post positions on a stair", () => {
  const steps = { risers: 13, riseMm: 175, goingMm: 280 };
  const run = { ...stepsToRun(steps), startEnd: "cap", endEnd: "cap", extensions: false, steps } as const;
  it("centres each post on a tread, with the end posts the same distance in", () => {
    const xs = postPositions(run);
    expect(xs.every((x) => (x / 280) % 1 === 0.5)).toBe(true);
    expect(xs[0]).toBe(420);
    expect(run.lengthMm - xs[xs.length - 1]).toBe(420);
    expect(Math.max(...xs.slice(1).map((x, i) => x - xs[i]))).toBeLessThanOrEqual(1500);
  });
  it("cuts stair posts half a rise longer than the rail height allowance", () => {
    const r = designHandrail(job("post-vre", [run]));
    expect(r.lines.find((l) => l.code === "APS2")?.lengthMm).toBe(950 + 88 - 33);
  });
});

describe("VRE on wall brackets", () => {
  it("uses VRE on a DRH inner rail with Unex flat wall connectors and no posts", () => {
    const r = designHandrail(job("wall-vre", [{ ...flat, startEnd: "cap", endEnd: "wall" }]));
    expect(r.posts).toBe(0);
    expect(r.brackets).toBe(4);
    expect(qty(r, "LBWC.P1")).toBe(4);
    expect(qty(r, "HR-FIX-WALL")).toBe(4);
    expect(r.lines.some((l) => l.code === "VRE" && l.lengthMm === 3000)).toBe(true);
    expect(r.lines.some((l) => l.code === "DRH" && l.lengthMm === 3000)).toBe(true);
    expect(qty(r, "VECT")).toBe(1);
    expect(qty(r, "VEWC")).toBe(1);
    expect(qty(r, "APS2")).toBe(0);
    expect(qty(r, "HR-BRKT-WALL")).toBe(0);
    expect(runSvg(r.runs[0], "wall-vre", 950, "Run 1")).toContain("4 brackets");
  });
  it("is offered on the staff form", () => {
    expect(parseHandrailQuery({ family: "wall-vre", len1: "3000" }).family).toBe("wall-vre");
  });
});

describe("wall bracket sell price", () => {
  it("sells the China bracket at a set price each, whatever it costs", () => {
    const r = designHandrail(job("wall", [{ ...flat, startEnd: "cap", endEnd: "cap" }])); // no elbows, so the bracket is the only set price
    const markups = { aluminium: 1.5, hardware: 2, glass: 1, labour: 1, gst: 0.15, maxDiscount: 0.2, edgePolishPerM: 0 };
    const base = priceBom(
      r.lines,
      { extrusionPerM: () => 12, componentEach: (code) => (code === "HR-BRKT-WALL" ? 5 : 1), glassPerM2: () => null, labourPerHour: () => 60 },
      markups,
      0,
      "PC1",
    );
    const priced = applyFixedSell(base, HANDRAIL_FIXED_SELL, markups.gst);
    const bracket = priced.lines.find((l) => l.line.code === "HR-BRKT-WALL")!;
    expect(bracket.cost).toBe(4 * 5);
    expect(bracket.sell).toBe(4 * 32);
    expect(priced.gross).toBeCloseTo(base.gross - 4 * 5 * 2 + 4 * 32, 2);
    expect(priced.total).toBeCloseTo(priced.nett * 1.15, 2);
  });
});

describe("tube bends", () => {
  const markups = { aluminium: 1.5, hardware: 2, glass: 1, labour: 1, gst: 0.15, maxDiscount: 0.2, edgePolishPerM: 0 };
  const base = { extrusionPerM: () => 12, componentEach: () => 1, glassPerM2: () => null, labourPerHour: () => 60 };
  it("follows the bender's rate sheet: less per bend the more there are", () => {
    expect([1, 2, 4, 25, 27, 30, 60].map(tubeBendCostEach)).toEqual([150, 95, 64.5, 33.5, 33.5, 32.25, 30]);
  });
  it("costs every bend in the job at the rate for the job's total", () => {
    const r = designHandrail({ ...job("wall", [flat, stair]), corners: "bend" }); // four bends
    const priced = priceBom(r.lines, withTubeBendCost(base, r.lines), markups, 0, "PC1");
    const bends = priced.lines.filter((l) => l.line.code === TUBE_BEND_CODE);
    expect(bends.reduce((s, l) => s + l.cost, 0)).toBe(4 * 64.5);
    expect(bends.every((l) => !l.missingPrice)).toBe(true);
    const one = designHandrail({ ...job("wall", [{ ...flat, endEnd: "cap" }]), corners: "bend" });
    const pricedOne = priceBom(one.lines, withTubeBendCost(base, one.lines), markups, 0, "PC1");
    expect(pricedOne.lines.find((l) => l.line.code === TUBE_BEND_CODE)?.cost).toBe(150);
  });
  it("adds one drive to the bender and back when our tube has bends, and none otherwise", () => {
    expect(qty(designHandrail({ ...job("wall", [flat, stair]), corners: "bend" }), "DELIVER")).toBe(HANDRAIL_DEFAULTS.bendRunMinutes);
    expect(qty(designHandrail({ ...job("wall", [flat]), tube: "38", corners: "bend" }), "DELIVER")).toBe(HANDRAIL_DEFAULTS.bendRunMinutes);
    expect(qty(designHandrail(job("wall", [flat, stair])), "DELIVER")).toBe(0); // fitted elbows stay in the workshop
    expect(qty(designHandrail(job("wall", [{ ...flat, startEnd: "cap", endEnd: "cap" }])), "DELIVER")).toBe(0);
    expect(qty(designHandrail(job("post-round", [stair, flat])), "DELIVER")).toBe(0);
  });
  it("keeps Unex stock bends on the round rail on posts", () => {
    const r = designHandrail(job("post-round", [stair, flat]));
    expect(qty(r, TUBE_BEND_CODE)).toBe(0);
    expect(r.lines.some((l) => l.code.startsWith("LRR-B"))).toBe(true);
  });
});

describe("elbows and angle joints", () => {
  const markups = { aluminium: 1.5, hardware: 2, glass: 1, labour: 1, gst: 0.15, maxDiscount: 0.2, edgePolishPerM: 0 };
  const lookup = { extrusionPerM: () => 12, componentEach: (code: string) => (code === "HR-ELBOW-90" ? 7.7 : code === "HR-ELBOW-ANG" ? null : 1), glassPerM2: () => null, labourPerHour: () => 60 };
  it("is how a wall rail in tube turns a corner unless bending is asked for", () => {
    for (const tube of ["38", "44", "51"] as const) {
      const r = designHandrail({ ...job("wall", [flat, stair]), tube });
      expect([qty(r, "HR-ELBOW-90"), qty(r, "HR-ELBOW-ANG")]).toEqual([2, 2]);
      expect(r.lines.some((l) => /BEND|LRR-B/.test(l.code))).toBe(false);
    }
  });
  it("allows fitting time for each joint and none on a straight capped rail", () => {
    expect(qty(designHandrail(job("wall", [flat, stair])), "FAB")).toBe(4 * HANDRAIL_DEFAULTS.fitMinutesPerJoint);
    expect(qty(designHandrail(job("wall", [{ ...flat, startEnd: "cap", endEnd: "cap" }])), "FAB")).toBe(0);
    expect(qty(designHandrail({ ...job("wall", [flat, stair]), corners: "bend" }), "FAB")).toBe(0);
  });
  it("costs two returns at the elbow price, not two bends", () => {
    const r = designHandrail(job("wall", [{ ...flat, startEnd: "return", endEnd: "return" }]));
    const priced = applyFixedSell(priceBom(r.lines, withTubeBendCost(lookup, r.lines), markups, 0, "PC1"), HANDRAIL_FIXED_SELL, markups.gst);
    const elbows = priced.lines.find((l) => l.line.code === "HR-ELBOW-90");
    expect(elbows?.cost).toBeCloseTo(2 * 7.7, 2);
    expect(elbows?.sell).toBe(2 * 25);
  });
  it("flags the angle joint as having no supplier price yet", () => {
    const r = designHandrail(job("wall", [stair]));
    const priced = priceBom(r.lines, lookup, markups, 0, "PC1");
    expect(priced.lines.find((l) => l.line.code === "HR-ELBOW-ANG")?.missingPrice).toBe(true);
  });
  it("leaves the Unex rail on posts and the VRE rail alone", () => {
    expect(qty(designHandrail(job("post-round", [stair, flat])), "HR-ELBOW-90")).toBe(0);
    expect(qty(designHandrail(job("wall-vre", [stair, flat])), "HR-ELBOW-ANG")).toBe(0);
  });
});
