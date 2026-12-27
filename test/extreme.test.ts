import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { renderElevation } from "../src/designer/svg";
import { extremeSpan } from "../src/designer/extreme";
import { applyStyleDefaults, postsFor, styleShape } from "../src/designer/form";
import type { DesignInput, DesignResult } from "../src/designer/types";
import { mergeStoredSystem } from "../src/http/calc";
import { cutGroups } from "../src/http/cutlist";

const run = (code: string, extra: Partial<DesignInput> = {}): DesignResult => {
  const system = getSystem(code)!;
  return design(system, { ...system.defaults, sections: [{ lengthMm: 2400, bays: 2 }], ...extra } as unknown as DesignInput);
};
const line = (result: DesignResult, id: string) => result.lines.filter((l) => l.ruleId === id);
const len = (result: DesignResult, id: string) => line(result, id)[0]!.lengthMm;
const qty = (result: DesignResult, code: string) => result.lines.filter((l) => l.code === code).reduce((sum, l) => sum + l.qty, 0);

describe("Extreme (Unex EX-BA.01)", () => {
  // The "typical values" printed on p46 and p49.
  it.each([
    ["HPH", 1100, 1042, 940],
    ["HPH", 1200, 1142, 1040],
    ["EPE", 1100, 1034, 934],
    ["EPE", 1200, 1134, 1034],
  ])("baluster on %s at %i: post %i, baluster %i", (postProfile, heightMm, post, baluster) => {
    const result = run("extreme", { postProfile, heightMm });
    expect(len(result, "ext-post")).toBe(post);
    expect(len(result, "ext-dth")).toBe(baluster);
  });

  // The "typical values" printed on p47 and p50.
  it.each([
    ["HPU2", 1100, 1042, 95, 958],
    ["HPU2", 1200, 1142, 95, 1058],
    ["EPU2", 1100, 1034, 93, 952],
    ["EPU2", 1200, 1134, 93, 1052],
  ])("4 edge glass on %s at %i: post %i, AIA %i, glass %i", (postProfile, heightMm, post, aia, glass) => {
    const result = run("extreme-glass", { postProfile, heightMm });
    expect(len(result, "ext-post")).toBe(post);
    expect(len(result, "exg-aia")).toBe(aia);
    expect(line(result, "exg-glass")[0]!.heightMm).toBe(glass);
  });

  it("stacks up to the overall height, the second way", () => {
    for (const [postProfile, rail, plate] of [["HPH", 44, 14], ["EPE", 50, 16]] as const) {
      const r = run("extreme", { postProfile });
      expect(plate + len(r, "ext-post")! + rail).toBe(1100);
      // Gap, 30 lower rail, baluster (2 of it up inside the top rail), rail.
      expect(88 + 30 + len(r, "ext-dth")! - 2 + rail).toBe(1100);
    }
    for (const [postProfile, rail, plate] of [["HPU2", 44, 14], ["EPU2", 50, 16]] as const) {
      const r = run("extreme-glass", { postProfile });
      // Gap, 30 lower rail, opening (glass less 7 below and 13 above), rail.
      expect(88 + 30 + (line(r, "exg-glass")[0]!.heightMm! - 20) + rail).toBe(1100);
      // The AIA stops 2 under the glass, 21 up the lower rail.
      expect(plate + len(r, "exg-aia")!).toBe(88 + 21);
    }
  });

  it("adds up along the rail: lower rails and posts, glass in the recesses, balusters 98 apart at the most", () => {
    const b = run("extreme"); // 2 x 1200, HPH is 50 along the rail
    expect(len(b, "ext-arn")).toBe(1150);
    expect(2 * 1150 + 2 * 50).toBe(2400);
    // The DIA runs the length of the inner rail: 25 half post + 25 past it at the end, 25 less the 3 joint at the middle post.
    expect(len(b, "ext-dia")).toBe(1150 + 75 + 22);
    expect(len(b, "ext-dia")).toBe(len(b, "ext-hrz"));
    const n = b.drawing.sections[0]!.bays[0]!.infill.length;
    const gap = (1150 - n * 19) / (n + 1);
    expect(gap).toBeLessThanOrEqual(98);
    expect((1150 - (n - 1) * 19) / n).toBeGreaterThan(98); // one fewer would be too wide
    expect(qty(b, "DTH")).toBe(2 * n);
    expect(line(b, "ext-arn")[0]).toMatchObject({ firstCutMm: Math.round(gap + 9.5), holeSpacingMm: Math.round((gap + 19) * 10) / 10, balusterQty: n });
    const [dia, arn] = [line(b, "ext-dia")[0]!, line(b, "ext-arn")[0]!];
    // Its first hole lines up with the lower rail's, 75 further in. Holes and ends close on the piece.
    expect(dia.firstCutMm).toBe(arn.firstCutMm! + 75);
    for (const l of [dia, arn]) expect(Math.abs(l.firstCutMm! + (l.balusterQty! - 1) * l.holeSpacingMm! + l.firstCutEndMm! - l.lengthMm!)).toBeLessThanOrEqual(1);
    expect(line(b, "ext-hrz").every((l) => l.firstCutMm == null)).toBe(true);
    const marks = b.drawing.sections[0]!.bays[0]!.infill;
    expect(marks[0]!.xMm).toBeCloseTo(25 + gap + 9.5, 0);
    expect(1200 - marks.at(-1)!.xMm).toBeCloseTo(25 + gap + 9.5, 0);
    const g = run("extreme-glass"); // HPU is 60 along the rail
    expect(len(g, "exg-arn")).toBe(1140);
    expect(line(g, "exg-glass")[0]!.widthMm).toBe(1180);
    expect(line(g, "exg-arn")[0]!.firstCutMm).toBeUndefined();
  });

  it("side fixed, the post and AIA run to the bottom of the fascia plate", () => {
    const small = run("extreme-glass", { fixing: "face", substrate: "triple_joist", deckingMm: 20, joistMm: 190 });
    expect(len(small, "ext-post")).toBe(1100 - 44 + 20 + 240);
    expect(len(small, "exg-aia")).toBe(88 + 21 + 260);
    expect(qty(small, "EKT-024")).toBe(3);
    expect(qty(small, "FC8-165")).toBe(18);
    expect(qty(small, "FM10-90S")).toBe(9);
    expect(qty(small, "HAESS")).toBe(3);
    expect(qty(small, "BISP")).toBe(0);
    const big = run("extreme", { fixing: "face", substrate: "triple_joist", postProfile: "EPU2", deckingMm: 20, joistMm: 190 });
    expect(len(big, "ext-post")).toBe(1100 - 50 + 20 + 290);
    expect(line(big, "ext-aia")[0]).toMatchObject({ qty: 6, lengthMm: 1360 });
    expect(big.drawing).toMatchObject({ faceDownMm: 310, postTopMm: 1050, capTopMm: 1100 });
  });

  it("picks the plate, rail and rods for the series", () => {
    const small = run("extreme");
    expect([qty(small, "BHSP"), qty(small, "FE10-120"), qty(small, "HCG"), qty(small, "FV10-19.T1")]).toEqual([3, 12, 2, 24]);
    expect(small.lines.some((l) => l.code === "HRT")).toBe(true);
    const big = run("extreme-glass", { postProfile: "EPU2", capProfile: "HRT" });
    expect([qty(big, "BUTV"), qty(big, "FE12-150"), qty(big, "ECG")]).toEqual([3, 12, 2]);
    expect(big.lines.some((l) => l.code === "HRT" || l.code === "HRZ")).toBe(false);
    expect(line(big, "exg-air")[0]).toMatchObject({ qty: 2, lengthMm: 1034 });
  });

  it("spaces posts and warns from the Extreme tables", () => {
    const at = (code: string, extra: Partial<DesignInput>) => extremeSpan(code, { ...getSystem(code)!.defaults, sections: [], ...extra } as unknown as DesignInput);
    expect(at("extreme", { loadingClass: "N15" })).toMatchObject({ ok: true, maxMm: 950 });
    expect(at("extreme", { loadingClass: "N07", heightMm: 1200 })).toMatchObject({ ok: true, maxMm: 1750 });
    expect(at("extreme", { loadingClass: "N15", heightMm: 1150 })).toMatchObject({ ok: true, maxMm: 910 });
    expect(at("extreme", { loadingClass: "N30" }).ok).toBe(false);
    expect(at("extreme-glass", { postProfile: "EPU2" })).toMatchObject({ ok: true, maxMm: 1120, loading: "N30" });
    expect(at("extreme", { fixing: "face" }).ok).toBe(false); // HPH is top fix only
    expect(at("extreme-glass", { windSpeedMs: 52 }).ok).toBe(false);
    const auto = run("extreme", { sections: [{ lengthMm: 2400 }] });
    expect(auto.meta.bays).toBe(3); // 800 each, inside 950
    expect(auto.warnings.filter((w) => w.code === "post-centres").map((w) => w.severity)).toEqual(["info"]);
    expect(run("extreme").warnings.find((w) => w.code === "post-centres")!.severity).toBe("warning"); // 1200 typed
    expect(run("extreme", { substrate: "timber" }).warnings.find((w) => w.code === "extreme-fixing")!.severity).toBe("warning");
  });

  it("on a slope, cuts the lower rail to fit between the plumb posts and holds what stands between the rails", () => {
    const sections = [{ lengthMm: 2400, bays: 3, pitchDeg: 30 }];
    const cos = Math.cos(Math.PI / 6);
    const glass = run("extreme-glass", { sections });
    // 800 along the slope is 692.8 level, less a 60 post is 632.8 level: 730.7 back along the slope.
    expect(len(glass, "exg-arn")).toBe(Math.round((800 * cos - 60) / cos));
    // Level, the pane goes 20 into each post.
    expect(Math.abs(line(glass, "exg-glass")[0]!.widthMm! * cos - (800 * cos - 60 + 40))).toBeLessThan(1);
    const held = (r: DesignResult) => [...new Set(r.lines.filter((l) => /HOLD, DON'T CUT/.test(l.description)).map((l) => l.ruleId))].sort();
    expect(held(glass)).toEqual(["exg-aia", "exg-glass"]);
    expect(held(run("extreme", { sections }))).toEqual(["ext-dth"]);
    expect(glass.warnings.map((w) => w.code)).toContain("extreme-slope");
    expect(held(run("extreme-glass"))).toEqual([]);
    expect(len(run("extreme-glass", { sections: [{ lengthMm: 2400, bays: 3 }] }), "exg-arn")).toBe(740);
  });

  it("on a slope, counts and spaces the balusters by the level gap", () => {
    const r = run("extreme", { sections: [{ lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280 }] });
    // 2520 going in 4 bays is 630 level, less a 50 post is 580: 5 balusters leave 6 gaps of 80.8.
    const level = (580 - 5 * 19) / 6;
    const cos = 280 / Math.hypot(280, 175);
    const bays = r.drawing.sections[0]!.bays;
    expect(bays.map((b) => b.infill.length)).toEqual([5, 5, 5, 5]);
    expect(line(r, "ext-dth").reduce((n, l) => n + l.qty, 0)).toBe(20);
    const at = bays[0]!.infill.map((b) => b.xMm * cos);
    const edges = [25, ...at.flatMap((x) => [x - 9.5, x + 9.5]), 605];
    for (let i = 0; i < edges.length; i += 2) expect(Math.abs(edges[i + 1]! - edges[i]! - level)).toBeLessThan(1);
  });

  it("face fixed on a stair, drops the 115 wide plate onto the stringer", () => {
    const r = run("extreme", { fixing: "face", postProfile: "HPU2", substrate: "triple_joist", deckingMm: 20, sections: [{ lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280 }] });
    // Half of 115 at 175 in 280 is 35.9, so the low top corner lands on the stringer at 36 down. Foot at 36 + 240.
    expect(r.drawing.fasciaPlate).toMatchObject({ wideMm: 115, deepMm: 240, topDownMm: 36 });
    // To the long point: the 60 post is 30 past its centre, 30 x 175 / 280 = 18.75 higher.
    expect(len(r, "ext-post")).toBe(1100 - 44 + 36 + 240 + 19);
    expect(line(r, "ext-post")[0]!.description).not.toContain("HOLD");
    // 240 cos 32 + 115 sin 32 = 203.5 + 61.0.
    expect(r.warnings.find((w) => w.code === "extreme-stringer")!.message).toContain("at least 265 deep");
    expect(renderElevation(r.drawing).match(/class="plate fascia-plate"/g)).toHaveLength(4);
    const level = run("extreme", { fixing: "face", postProfile: "HPU2", substrate: "triple_joist", deckingMm: 20 });
    expect(level.drawing.fasciaPlate!.topDownMm).toBe(20);
    expect(level.warnings.some((w) => w.code === "extreme-stringer")).toBe(false);
  });

  it("leaves the fascia plate off a post with its fixing switched, and says to check the timber", () => {
    const r = run("extreme", { fixing: "face", postProfile: "HPU2", substrate: "triple_joist", deckingMm: 20, turnedPosts: [1] });
    const posts = r.lines.filter((l) => l.role === "post").reduce((sum, l) => sum + l.qty, 0);
    expect(renderElevation(r.drawing).match(/class="plate fascia-plate"/g)).toHaveLength(posts - 1);
    expect(r.warnings.some((w) => w.code === "turned-plate")).toBe(true);
    expect(line(r, "ext-post").map((l) => l.qty).sort()).toEqual([1, posts - 1].sort());
  });

  it("keeps the baluster gap at a bend with no post", () => {
    const r = run("extreme", { sections: [{ lengthMm: 700, bays: 1, transitionAfter: "mitre" }, { lengthMm: 700, bays: 1, pitchDeg: 30, lengthKind: "slope" }] });
    const [a, b] = r.drawing.sections.map((s) => s.bays[0]!);
    expect(a!.postAtEnd).toBe(false);
    const cos = Math.cos(Math.PI / 6);
    const across = a!.widthMm - a!.infill.at(-1)!.xMm + b!.infill[0]!.xMm * cos - 19;
    expect(across).toBeLessThanOrEqual(98.5);
  });

  it("form: own posts, overall height, and a clean change of style", () => {
    expect(postsFor(getSystem("extreme-glass")!).map(([code]) => code)).toEqual(["HPU2", "EPU2"]);
    expect(styleShape(getSystem("extreme")!)).toMatchObject({ overallHeight: true, cap: false, post: true });
    const ascot = getSystem("ascot")!;
    const from = { ...ascot.defaults, underspaceMm: 68, joistMm: 190, deckingMm: 20, heightDatum: "post", postProfile: "VPE", sections: [{ lengthMm: 2400 }] } as unknown as DesignInput;
    const to = applyStyleDefaults(from, getSystem("extreme")!, ascot);
    expect(to).toMatchObject({ postProfile: "HPH", capProfile: "HRT", heightDatum: "cap" });
    expect(to.underspaceMm).toBeUndefined();
    const back = applyStyleDefaults({ ...to, loadingClass: "N15" }, ascot, getSystem("extreme")!);
    expect(back).toMatchObject({ postProfile: "VPH2", capProfile: "VRR", heightDatum: "post" });
    expect(back.loadingClass).toBeUndefined();
  });

  it("does not take an empty stored row as an edit", () => {
    const known = getSystem("extreme")!;
    expect(mergeStoredSystem({ ...known, parameterEdits: {} }, known).parameters).toEqual(known.parameters);
  });

  it("does not ask for baluster holes on the glass style", () => {
    expect(run("extreme-glass").warnings.some((w) => w.code === "rail-holes")).toBe(false);
  });

  it("lists mirrored inserts as one mark, and says which way up each lower rail goes", () => {
    const lines = [...run("extreme").lines, ...run("extreme-glass").lines];
    const groups = cutGroups(lines);
    const dia = groups.find((g) => g.code === "DIA")!;
    expect(dia.rows.map((r) => r.qty)).toEqual([2]);
    const arn = groups.find((g) => g.code === "ARN")!;
    expect(arn.rows.map((r) => r.note.split(" · ")[0]).sort()).toEqual(["Mouth down", "Mouth up"]);
    expect(arn.rows.reduce((sum, r) => sum + r.qty, 0)).toBe(4);
  });

  it("ranks the workshop minutes a metre the way Matt does: Topline least, Extreme a bit over its sister style", () => {
    const perMetre = (code: string, bay: number) => {
      const system = getSystem(code)!;
      const r = design(system, { ...system.defaults, heightMm: 1000, sections: [{ lengthMm: 6000, bays: 6000 / bay }] } as unknown as DesignInput);
      return qty(r, "FAB") / 6;
    };
    const ascot = perMetre("ascot", 1000);
    expect(perMetre("extreme", 1000) / ascot).toBeGreaterThan(1.05);
    expect(perMetre("extreme", 1000) / ascot).toBeLessThan(1.4);
    expect(perMetre("extreme-glass", 1000) / perMetre("avon", 1000)).toBeCloseTo(1.15, 1);
    for (const code of ["ascot", "avon", "finline", "windsor", "extreme", "extreme-glass"]) expect(perMetre("topline", 1000)).toBeLessThan(perMetre(code, 1000));
  });
});
