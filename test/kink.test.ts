import { complianceWarnings } from "../src/designer/checks";
import { workshopSheet } from "../src/http/workshop";
import { cutGroups } from "../src/http/cutlist";
import { siteCapLengths } from "../src/http/mitre-picture";
import { siteSheet } from "../src/http/site-sheet";
import { parseDesignForm } from "../src/http/calc";
import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { renderElevation, renderPlan } from "../src/designer/svg";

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
  it("spaces the unpunched landing horizontally up to the first stair baluster", () => {
    const [landing, stair] = result.drawing.sections;
    const lastBay = landing!.bays[landing!.bays.length - 1]!;
    const before = lastBay.widthMm - lastBay.infill[lastBay.infill.length - 1]!.xMm;
    const after = stair!.bays[0]!.infill[0]!.xMm;
    const lastGap = before + after * Math.cos(37.5*Math.PI/180) - 16;
    const firstGap=lastBay.infill[0]!.xMm - 25 - 8;
    expect(Math.abs(lastGap-firstGap)).toBeLessThan(1);
    expect(result.lines.find(l=>l.code==="VRL3")?.landingCentres).toEqual([101,210]);
    expect(Math.min(before, after)).toBeGreaterThanOrEqual(23);
  });
  it("cuts the rail pieces to match the drawing", () => {
    const pieces = result.lines.filter((line) => line.code.startsWith("DRI2"));
    const landingPiece = pieces.find((line) => line.bendMm === 335)!;
    expect(landingPiece).toMatchObject({lengthMm:1248,balusterQty:9,landingCentres:[186,295],endAngleDeg:0,endAngle2Deg:0});
  });
  it("cuts raked post feet to sit flush on the stringer plate", () => {
    const svg = renderElevation(result.drawing);
    expect(svg).toContain('data-kind="raked-foot"');
    expect(svg).not.toContain('data-kind="shelf"');
  });
});

describe("landing top follows the stair rake", () => {
  const raked = design(getSystem("ascot")!, {
    ...input,
    heightMm: 915,
    sections: [{ ...input.sections[0], topRake: true }, input.sections[1]],
  });
  const cut = (code: string) => raked.lines.filter((line) => line.code === code);
  it("raises the landing post by the landing going times the rake and cuts its top", () => {
    const posts = cut("VPH2");
    const stair = posts.find((line) => line.qty === 4)!;
    const landing = posts.find((line) => line.description.includes("landing post"))!;
    expect(landing.qty).toBe(1);
    expect(landing.lengthMm! - stair.lengthMm!).toBe(Math.round(275 * Math.tan((37.5 * Math.PI) / 180)));
    expect(landing.endAngle2Deg).toBeCloseTo(37.5, 1);
  });
  it("runs one cap over the landing and the stair", () => {
    const caps = cut("VRE");
    expect(caps).toHaveLength(1);
    expect(caps[0]!.lengthMm).toBe(4557 + Math.round(335 / Math.cos((37.5 * Math.PI) / 180)));
  });
  it("lengthens each landing baluster to the rake and keeps the bottom rail level", () => {
    const landingBalusters = cut("DTS3").filter((line) => line.description.includes("top cut"));
    expect(landingBalusters).toHaveLength(3);
    const lengths = landingBalusters.map((line) => line.lengthMm!).sort((a, b) => a - b);
    const level = 115 * Math.cos((37.5 * Math.PI) / 180);
    expect(Math.abs(lengths[1]! - lengths[0]! - level * Math.tan((37.5 * Math.PI) / 180))).toBeLessThanOrEqual(1);
    expect(cut("VRL3").find((line) => line.lengthMm === 250)?.endAngleDeg).toBe(0);
  });
  it("lists landing balusters to the long point and cuts every stair baluster to the pitch at both ends", () => {
    const tan = Math.tan((37.5 * Math.PI) / 180);
    const stair = cut("DTS3").filter((line) => !line.description.includes("top cut"));
    expect(stair.every((line) => line.endAngleDeg === 37.5 && line.endAngle2Deg === 37.5)).toBe(true);
    // Hole centres 44, 135 and 227 along the 250 rail, which starts 25 in from P1. The kink is at 275.
    const rail = cut("VRL3").find((line) => line.lengthMm === 250)!;
    const longest = Math.max(...cut("DTS3").filter((line) => line.description.includes("top cut")).map((line) => line.lengthMm!));
    // High edge of the first baluster: half its 16 width nearer P1 than the hole.
    expect(Math.abs(longest - (stair[0]!.lengthMm! + (275 - 25 - rail.firstCutMm! + 8) * tan))).toBeLessThanOrEqual(1);
  });
  it("sets the top panel so the balusters sit evenly either side of P2", () => {
    const cos = Math.cos((37.5 * Math.PI) / 180);
    const top = cut("VRL3 PU").find((line) => line.lengthMm === 885)!;
    const next = cut("VRL3 PU").find((line) => line.lengthMm === 1128)!;
    const left = top.firstCutEndMm! * cos - 8;
    const right = next.firstCutMm! * cos - 8;
    expect(Math.abs(left - right)).toBeLessThan(10);
    const landing = cut("VRL3").find((line) => line.lengthMm === 250)!;
    expect(landing.firstCutMm! - 8).toBeLessThan(100);
  });
  it("drills the landing bottom rail at the stair's level spacing and keeps the standard punch on top", () => {
    const bottom = cut("VRL3").find((line) => line.lengthMm === 250)!;
    expect(bottom.holeSpacingMm).toBe(Math.round(115 * Math.cos((37.5 * Math.PI) / 180)));
    expect(bottom.description).toContain("unpunched");
    const top = cut("DRI2 P").find((line) => line.description.includes("over the landing"))!;
    expect(top.holeSpacingMm).toBe(115);
    expect(top.notes).toContain("one piece");
  });
  it("runs the inner top rail as one length from the landing post over the bend to the next stair post", () => {
    const top = cut("DRI2 P").find((line) => line.description.includes("over the landing"))!;
    expect(top.description).toContain("one length over the landing and the first stair bay");
    expect(top.firstCutMm! + (top.balusterQty! - 1) * top.holeSpacingMm! + top.firstCutEndMm!).toBe(top.lengthMm);
    expect(cut("DRI2 P").filter((line) => line.description.includes("landing"))).toHaveLength(1);
  });
  it("draws a tappable switch on the landing top", () => {
    const svg = renderElevation(raked.drawing);
    expect(svg).toContain('data-edit="top_rake"');
    expect(svg).toContain("Top follows stair");
    expect(svg).toContain("at P1 above FFL");
    const level = renderElevation(design(getSystem("ascot")!, input).drawing);
    expect(level).toContain("Level top");
  });
});

describe("both sides of the stair", () => {
  it("doubles every quantity and says so on the drawing", () => {
    const base: any = { wallEnds: 0, gapMm: 115, plaMm: 200, glassLaminated: false, glassInterlayer: "none", finishGroup: "PC1", occupancy: "housing", childrenPresent: true, edgework: "flat polish", posts: 3, glassCode: "", glassThicknessMm: 0,
      heightMm: 985, heightDatum: "cap", baseAbovePitchMm: 70, fixing: "top", substrate: "timber", capProfile: "VRE", postProfile: "VPH2", colourName: "Black", startEnd: "post", finishEnd: "edge", plateClearanceMm: 0,
      sections: [{ lengthMm: 4535, lengthKind: "slope", pitchDeg: -37.5, measure: "centres" }] };
    const one = design(getSystem("ascot")!, base);
    const two = design(getSystem("ascot")!, { ...base, sides: 2 });
    expect(two.lines.map((l) => l.qty)).toEqual(one.lines.map((l) => l.qty * 2));
    expect(two.meta.sides).toBe(2);
    expect(renderElevation(two.drawing)).toContain("x 2, one each side of the stair");
    expect(renderElevation(one.drawing)).toContain("One side");
  });
});

describe("3D view", () => {
  it("draws a run with returns in 3D, and skips a straight run", async () => {
    const { render3d } = await import("../src/designer/svg");
    const siena = getSystem("siena")!;
    const base: any = { ...siena.defaults, wallEnds: 0, plaMm: 0, glassLaminated: false, glassInterlayer: "none", occupancy: "housing", childrenPresent: true, edgework: "flat polish",
      heightMm: 1000, fixing: "face", substrate: "timber", colourName: "Black", startEnd: "post", finishEnd: "post", posts: 11,
      sections: [{ lengthMm: 1000, pitchDeg: 0, cornerAfter: true, bays: 1 }, { lengthMm: 3600, pitchDeg: 0, cornerAfter: true, bays: 4 }, { lengthMm: 2500, pitchDeg: 0, bays: 3 }] };
    const svg = render3d(design(siena, base).drawing);
    expect(svg).toContain('class="iso"');
    expect((svg.match(/class="glass3d"/g) ?? []).length).toBe(8);
    expect(svg).not.toContain("NaN");
    expect(render3d(design(siena, { ...base, posts: 3, sections: [{ lengthMm: 2000, pitchDeg: 0, bays: 2 }] }).drawing)).toBe("");
  });
  it("turns corners the same way as the plan", async () => {
    const { render3d, renderPlan } = await import("../src/designer/svg");
    const siena = getSystem("siena")!;
    // Down the page is positive, so a turn back to the house, which is left, is a negative cross product.
    const turns = (points: string) => {
      const p = points.split(" ").map((pair) => pair.split(",").map(Number));
      return p.slice(2).map((c, i) => Math.sign((p[i + 1]![0]! - p[i]![0]!) * (c[1]! - p[i + 1]![1]!) - (p[i + 1]![1]! - p[i]![1]!) * (c[0]! - p[i + 1]![0]!)));
    };
    for (const lengths of [[3600, 1800], [1800, 3600], [1000, 3600, 2500]]) {
      const sections = lengths.map((lengthMm, i) => ({ lengthMm, ...(i < lengths.length - 1 ? { cornerAfter: true } : {}) }));
      const drawing = design(siena, { ...siena.defaults, sections } as any).drawing;
      const plan = turns(/<polyline points="([^"]+)"/.exec(renderPlan(drawing))![1]!);
      expect(plan).toEqual(lengths.slice(1).map(() => -1));
      for (const turn of [0, 1, 3]) expect(turns(/<polygon class="deck" points="([^"]+)"/.exec(render3d(drawing, { turn }))![1]!.split(" ").slice(0, lengths.length + 1).join(" "))).toEqual(plan);
    }
  });
});

describe("deck edge, face fix", () => {
  it("splits each corner into two posts 50 mm in from the corner, and sets the house post 50 mm off", () => {
    const siena = getSystem("siena")!;
    const input: any = { ...siena.defaults, wallEnds: 0, plaMm: 0, glassLaminated: false, glassInterlayer: "none", occupancy: "housing", childrenPresent: true, edgework: "flat polish",
      heightMm: 1000, fixing: "face", substrate: "timber", colourName: "Appliance White", startEnd: "building", finishEnd: "post", posts: 11,
      sections: [{ lengthMm: 1000, pitchDeg: 0, cornerAfter: true, bays: 1, measure: "deck_edge" }, { lengthMm: 3600, pitchDeg: 0, cornerAfter: true, bays: 4, measure: "deck_edge" }, { lengthMm: 2500, pitchDeg: 0, bays: 3, measure: "deck_edge" }] };
    const result = design(siena, input);
    const [a, b, c] = result.drawing.sections;
    expect(a!.insetStartMm).toBe(75);
    expect(a!.insetEndMm).toBe(75);
    expect(a!.horizontalMm).toBeCloseTo(850, 0);
    expect(b!.horizontalMm).toBeCloseTo(3450, 0);
    expect(c!.horizontalMm).toBeCloseTo(2350, 0);
    const svg = renderElevation(result.drawing);
    expect((svg.match(/class="post-tag/g) ?? []).length).toBe(11);
  });
  it("stops the capping 20 and the inner rail 19 off the house, wherever the house is on a deck edge", () => {
    const ascot = getSystem("ascot")!;
    const deck = (ends: object) => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "face", substrate: "timber", sections: [{ lengthMm: 3000, measure: "deck_edge" }], ...ends } as any);
    const cap = (r: ReturnType<typeof deck>) => r.lines.find((l) => l.role === "cap")!.lengthMm;
    const rails = (r: ReturnType<typeof deck>) => r.lines.filter((l) => l.role === "topInner").map((l) => [l.lengthMm, l.firstCutMm, l.firstCutEndMm]);
    // Posts are 75 in from each end. A free end runs 50 past its post, so it is 25 short of the end of the deck: 3000 - 25 - 25.
    const free = deck({});
    expect(cap(free)).toBe(2950);
    // 3000 less 20 at the house and 25 at the free end.
    expect(cap(deck({ startEnd: "building" }))).toBe(2955);
    expect(cap(deck({ finishEnd: "building" }))).toBe(2955);
    expect(cap(deck({ startEnd: "building", finishEnd: "building" }))).toBe(2960);
    // The inner rail runs 75 - 19 = 56 past the house post, 6 more than the free end, and its first hole moves by the same 6.
    const [first] = rails(free);
    const [house] = rails(deck({ startEnd: "building" }));
    expect(house![0]).toBe(950 + 56 - 3);
    expect(house![0]! - first![0]!).toBe(6);
    expect(house![1]! - first![1]!).toBeCloseTo(6, 1);
    // Off the deck edge the post keeps its typed set-off: 4200 wall to wall less 20 each end.
    expect(cap(deck({ startEnd: "building", finishEnd: "building", sections: [{ lengthMm: 4200, measure: "wall_to_wall" }] }))).toBe(4160);
  });
  it("counts both posts at a deck corner on the cutting list, with their blanks and fixings", () => {
    const ascot = getSystem("ascot")!;
    const deck = (measure: "deck_edge" | "centres") => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "face", substrate: "timber",
      sections: [{ lengthMm: 1800, cornerAfter: true, measure }, { lengthMm: 2400, measure }] } as any);
    const qty = (r: ReturnType<typeof deck>, code: string) => r.lines.filter((l) => l.code === code).reduce((n, l) => n + l.qty, 0);
    const split = deck("deck_edge");
    // Two bays a side is three posts a side, and none shared: 3 + 3.
    expect(split.drawing.sections.map((s) => s.bays.length)).toEqual([2, 2]);
    expect(qty(split, "VPH2")).toBe(6);
    expect(qty(split, "VAP")).toBe(6);
    expect(qty(split, "BCSM608165")).toBe(24);
    expect((renderElevation(split.drawing).match(/class="post-tag/g) ?? []).length).toBe(6);
    // Measured to post centres the two faces share the corner post.
    expect(qty(deck("centres"), "VPH2")).toBe(5);
  });
  it("cuts face fixed stair posts to the long point, so the rail stays at the height asked for", () => {
    const ascot = getSystem("ascot")!;
    const make = (fixing: string, sections: any[]) => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing, substrate: "timber", sections } as any);
    const stair = { lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280 };
    const posts = (r: ReturnType<typeof make>) => r.lines.filter((l) => l.role === "post").map((l) => [l.qty, l.lengthMm, Math.round(l.endAngle2Deg ?? 0)]);
    // Centre height 1000 - 26 or 30 for the cap, plus 210 down the face. The 50 post is 25 past centre: 25 x 175 / 280 = 15.6.
    const level = posts(make("face", [{ lengthMm: 2400 }]))[0]![1]!;
    expect(posts(make("face", [stair]))).toEqual([[4, level + 16, 32]]);
    // The post where a landing turns down the stair is at its full height in the middle, so it keeps its length.
    expect(posts(make("face", [{ lengthMm: 1200 }, { ...stair, descends: true }]))).toEqual([[1, level, 0], [1, level, 32], [3, level + 16, 32]]);
    const sheet = workshopSheet(make("face", [{ lengthMm: 1200 }, { ...stair, descends: true }]), "Sample");
    expect(sheet).toContain("To the long point");
    expect(sheet).toContain("To the middle of the top");
    // Top fixed, the foot is cut to the pitch as well, so nothing is added.
    expect(new Set(posts(make("top", [stair])).map((p) => p[1])).size).toBe(1);
    expect(posts(make("top", [stair]))[0]![1]).toBe(posts(make("top", [{ lengthMm: 2400 }]))[0]![1]);
  });
  it("mitres the inner top rail at a corner on one post, and moves its first hole with the long point", () => {
    const rails = (code: string, corner: any, rule = "topInner") => {
      const system = getSystem(code)!;
      const r = design(system, { ...system.defaults, heightMm: 1000, fixing: "top", substrate: "timber", sections: [{ lengthMm: 2000, bays: 2, ...corner }, { lengthMm: 1000, bays: 1 }] } as any);
      return r.lines.filter((l) => l.role === rule || l.ruleId === rule);
    };
    const straight = rails("ascot", {});
    const turned = rails("ascot", { cornerAfter: true });
    // P1 end 25 post + 25 overhang, 3 back at the middle post. Then 27, half the 54 rail, past the corner post's centre.
    expect(turned.map((l) => [l.lengthMm, l.endAngleDeg ?? 0, l.endAngle2Deg ?? 0])).toEqual([[1047, 0, 0], [1000 - 3 + 27, 0, 45], [27 + 1000 + 50, 45, 0]]);
    expect(turned.map((l) => l.cutNote ?? "")).toEqual(["", "RIGHT end mitred at the corner. Length to the long point, on the outside", "LEFT end mitred at the corner. Length to the long point, on the outside"]);
    // First hole, the holes between and the last one still add up to each piece.
    for (const l of turned) expect(l.firstCutMm! + (l.balusterQty! - 1) * 115 + l.firstCutEndMm!).toBe(l.lengthMm);
    // Moving the corner end 30 out, from 3 short of the centre to 27 past it, moves the hole nearest it by 30 and no other.
    expect(straight.map((l) => [l.firstCutMm, l.firstCutEndMm])).toEqual([[147, 95], [94, 95], [94, 148]]);
    expect(turned.map((l) => [l.firstCutMm, l.firstCutEndMm])).toEqual([[147, 95], [94, 125], [124, 148]]);
    // The sheet gives 125 and 124 at the mitres. The punched holes 10 and 9 from the long point are cut away there.
    const s = getSystem("ascot")!;
    const sheet = workshopSheet(design(s, { ...s.defaults, heightMm: 1000, fixing: "top", substrate: "timber", sections: [{ lengthMm: 2000, bays: 2, cornerAfter: true }, { lengthMm: 1000, bays: 1 }] } as any), "Sample");
    expect(sheet).toContain('<td class="ws-offset">94</td><td>125</td>');
    expect(sheet).toContain('<td class="ws-offset">124</td><td>33*</td>');
    // The others stop their inner rails 21 or 1.5 short of the post's centre, and still meet 27 past it.
    const turnedLengths = (code: string, rule?: string) => rails(code, { cornerAfter: true }, rule).map((l) => [l.lengthMm, l.endAngleDeg ?? 0, l.endAngle2Deg ?? 0]);
    expect(turnedLengths("avon")).toEqual([[1018, 0, 0], [1000 - 21 + 27, 0, 45], [27 + 1000 + 39, 45, 0]]);
    expect(turnedLengths("windsor", "wind-drh").slice(1)).toEqual([[1026, 0, 45], [1066, 45, 0]]);
    // The link and the stair meet on a slope: held, not mitred.
    const stair = design(getSystem("ascot")!, { ...getSystem("ascot")!.defaults, heightMm: 1000, sections: [{ lengthMm: 1000, bays: 1, cornerAfter: true }, { lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280, descends: true }] } as any);
    expect(stair.lines.filter((l) => l.role === "topInner" && l.description.includes("HOLD, DON'T CUT")).reduce((n, l) => n + l.qty, 0)).toBe(2);
  });
  it("says which way a corner turns on the pieces that are mitred for it, and draws it", () => {
    const ascot = getSystem("ascot")!;
    const at = (cornerTurn?: "left" | "right", measure = "centres") => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "face", substrate: "timber", sections: [{ lengthMm: 2000, bays: 2, cornerAfter: true, cornerTurn, measure }, { lengthMm: 1000, bays: 1, measure }] } as any);
    const notes = (r: any) => r.lines.filter((l: any) => l.cutNote && (l.role === "cap" || l.cornerEnds)).map((l: any) => l.cutNote);
    expect(notes(at("left"))).toHaveLength(4);
    // Seen from outside with the house behind, a corner goes back towards the house. Nobody has to pick that.
    expect(notes(at())).toEqual(notes(at("left")));
    for (const note of notes(at())) expect(note).toContain("mitred at the corner. Length to the long point, on the outside");
    for (const note of notes(at("right"))) expect(note).toContain("mitred at an inside corner. Length to the long point, on the deck side");
    expect(workshopSheet(at(), "Sample")).not.toMatch(/ws-plan|picked|run turns (left|right)/);
    // Corners are cut on site. The factory gets full lengths of capping and inner rails cut square, whichever way it turns.
    for (const turn of [undefined, "left", "right"] as const) {
      const factory = workshopSheet(at(turn), "Sample");
      expect(factory).not.toMatch(/45°|long point, on the outside|>2082<|>1082</);
      expect(factory).toMatch(/Send with the job, don't cut · 1 × 6000 VRR</);
      expect(factory).toContain("RIGHT end cut square, mitred on site");
      const groups = cutGroups(at(turn).lines);
      expect(groups.map((g) => g.code)).not.toContain("VRR");
      expect(groups.flatMap((g) => g.rows).every((row) => !row.leftDeg && !row.rightDeg)).toBe(true);
      expect(groups.find((g) => g.code === "DRI2 P")!.rows.map((row) => row.lengthMm).sort()).toEqual(at(turn).lines.filter((l) => l.role === "topInner").map((l) => l.lengthMm).sort());
    }
    // The site sheet has the sizes. With the deck side at the top and P1 on the left, the long point is the bottom edge at a
    // normal corner and the top edge at an inside one.
    const tips = (r: any) => siteSheet(r, "Sample", "Deck", 1).split('<td class="site-part">').slice(1).map((row) => [...row.matchAll(/data-tip="([^"]+)"/g)].map((m) => m[1]).join(", "));
    expect(tips(at("right"))).toEqual(["finish top", "start top", "finish top", "start top"]);
    expect(tips(at("left"))).toEqual(["finish bottom", "start bottom", "finish bottom", "start bottom"]);
    expect(tips(at())).toEqual(tips(at("left")));
    expect(siteSheet(at(), "Sample", "Deck", 1)).not.toMatch(/either way|turns (left|right)|matches the way/);
    const site = siteSheet(at("left"), "Sample", "Deck", 1);
    for (const text of [">2082<", ">1082<", "P1 to P3", "P3 to P4", "P2 to P3", "First baluster hole is 125 from the long point.<", "First baluster hole is 124 from the long point.<", "1 × 6000 VRR"]) expect(site).toContain(text);
    // A revision frozen before the turn was kept still sends its corner capping out whole.
    const old = { ...at(), lines: at().lines.map(({ mitre, ...l }: any) => l) } as any;
    expect(workshopSheet(old, "Sample")).toMatch(/Send with the job/);
    expect(tips(old)).toHaveLength(4);
    // 2 legs of 4000 don't share a 6000 length, and a run without corners cuts its cap in the factory as before.
    const long = design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "top", substrate: "timber", sections: [{ lengthMm: 4000, bays: 4, cornerAfter: true }, { lengthMm: 4000, bays: 4 }] } as any);
    expect(siteCapLengths(long.lines)).toEqual([{ code: "VRR", stockMm: 6000, bars: 2 }]);
    const straight = design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "top", substrate: "timber", sections: [{ lengthMm: 2000, bays: 2 }] } as any);
    expect(siteCapLengths(straight.lines)).toEqual([]);
    expect(cutGroups(straight.lines).map((g) => g.code)).toContain("VRR");
    // The way it turns never moves a size.
    const sizes = (r: any) => r.lines.map((l: any) => [l.code, l.qty, l.lengthMm, l.endAngleDeg, l.endAngle2Deg, l.firstCutMm]);
    expect(sizes(at("left"))).toEqual(sizes(at("right")));
    // On the plan the second leg goes up the page for a left turn and down it for a right one.
    const legs = (r: any) => /polyline points="([^"]+)"/.exec(renderPlan(r.drawing))![1]!.split(" ").map((q) => Number(q.split(",")[1]));
    const [, l1, l2] = legs(at("left"));
    const [, r1, r2] = legs(at("right"));
    expect(l1! - l2!).toBeCloseTo(1000, 0);
    expect(r2! - r1!).toBeCloseTo(1000, 0);
    expect(renderPlan(at("left").drawing)).toContain("P3 · 90° corner");
    expect(renderPlan(at("right").drawing)).toContain("P3 · 90° inside corner");
    // Two posts at the corner: the short inner rail piece is made up on site, so it has no holes to give.
    expect(workshopSheet(at("left", "deck_edge"), "Sample")).toMatch(/Corner piece, made up on site<\/td>\s*<td>1<\/td><td><strong>\d+<\/strong><\/td><td>–<\/td><td>–<\/td>/);
    // Left then right: 1000 centres + 32 each end is 1064 tip to tip, and 64 less along either edge of the 64 cap.
    const zed = (measure: string) => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "face", substrate: "timber", capProfile: "VRR", sections: [{ lengthMm: 1000, bays: 1, cornerAfter: true, cornerTurn: "left", measure }, { lengthMm: 1000, bays: 1, cornerAfter: true, cornerTurn: "right", measure }, { lengthMm: 1000, bays: 1, measure }] } as any);
    const middle = zed("centres").lines.find((l) => l.role === "cap" && l.endAngleDeg && l.endAngle2Deg)!;
    expect(middle.lengthMm).toBe(1064);
    expect(middle.cutNote).toBe("Both ends mitred, outside corner on the left and inside corner on the right. Length is tip to tip, 1000 along either edge with the ends cut parallel");
    // The turns go opposite ways, so its long points are on opposite edges.
    expect(middle.mitre).toEqual({ start: "left", finish: "right", posts: "P2 to P3" });
    // On a deck edge an inside corner is not worked out, so what meets it is held. The first side only meets the outside one.
    const held = zed("deck_edge").lines.filter((l) => l.role === "cap" || /made up on site/.test(l.description)).map((l) => [l.role, l.description.includes("HOLD, DON'T CUT: an inside deck corner")]);
    expect(held).toEqual([["cap", false], ["cap", true], ["cap", true], ["topInner", true]]);
    expect(siteSheet(zed("deck_edge"), "Sample", "Deck", 1)).toContain("HOLD · where the posts go at an inside deck corner isn't worked out.");
    // Every plan has the front along the bottom. A run that starts at the house comes out from it first, and a stair comes out from the deck.
    const plan = (extra: object) => /polyline points="([^"]+)"/.exec(renderPlan(design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "top", substrate: "timber", ...extra } as any).drawing))![1]!.split(" ").map((q) => q.split(",").map(Number)).map((p, i, all) => (i ? [Math.round(p[0]! - all[i - 1]![0]!), Math.round(p[1]! - all[i - 1]![1]!)] : [0, 0])).slice(1);
    const corner = { cornerAfter: true };
    const level = (lengthMm: number, more = {}) => ({ lengthMm, measure: "centres", ...more });
    expect(plan({ sections: [level(3000, corner), level(2000)] })).toEqual([[3000, 0], [0, -2000]]);
    expect(plan({ startEnd: "building", sections: [level(2000, corner), level(3000)] }).map(([x, y]) => [Math.sign(x!), Math.sign(y!)])).toEqual([[0, 1], [1, 0]]);
    expect(plan({ sections: [level(2000, corner), level(4000, corner), level(2000)] })).toEqual([[0, 2000], [4000, 0], [0, -2000]]);
    expect(plan({ sections: [level(1800, corner), { lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280, descends: true }] })).toEqual([[1800, 0], [0, 2520]]);
    expect(plan({ sections: [{ lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280, ...corner }, level(1800)] })).toEqual([[0, -2520], [1800, 0]]);
    // Nothing on a plain sheet tells the workshop to check, verify or confirm.
    expect(workshopSheet(at("left"), "Sample")).not.toMatch(/\b(check|verify|confirm)|review only/i);
    expect(parseDesignForm({ system: "ascot", s0_length: "2000", s0_corner: "left", s1_length: "1000" } as never).input.sections[0]).toMatchObject({ cornerAfter: true, cornerTurn: "left" });
  });
  it("says the angle on the drawing and on a plan that clears its own labels, on the screen and the site sheet", () => {
    const ascot = getSystem("ascot")!;
    const run = (sections: object[]) => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "top", substrate: "timber", sections } as any);
    const bay = run([{ lengthMm: 2000, cornerAfter: true, cornerDeg: 45 }, { lengthMm: 1500, cornerAfter: true, cornerDeg: 45 }, { lengthMm: 2000 }]);
    expect(renderElevation(bay.drawing)).toContain("it turns 45° at P3 and 45° at P5.");
    expect(renderElevation(bay.drawing).match(/data-edit="corner"/g)).toHaveLength(2);
    // 45 between the rails would be 135, so it says which one it is.
    for (const text of ["P3 · 45° off straight", "P5 · 45° off straight"]) expect(siteSheet(bay, "Sample", "Deck", 1)).toContain(text);
    const shapes = [[2000, 1500, 2000], [1000, 900, 5000], [4000, 1200, 4000]].flatMap((lengths) => (["left", "right"] as const).map((second) => run(lengths.map((lengthMm, i) => ({ lengthMm, ...(i < 2 ? { cornerAfter: true, cornerTurn: i ? second : "right" } : {}) })))));
    for (const r of [bay, ...shapes]) {
      const boxes = [...renderPlan(r.drawing).matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" rx/g)].map((m) => m.slice(1).map(Number) as [number, number, number, number]);
      expect(boxes).toHaveLength(5);
      boxes.forEach(([x, y, w, h], i) => boxes.slice(i + 1).forEach(([x2, y2, w2, h2]) => expect(x < x2 + w2 && x2 < x + w && y < y2 + h2 && y2 < y + h).toBe(false)));
    }
    // A straight run has no plan and no note.
    const straight = run([{ lengthMm: 3000 }]);
    expect(renderPlan(straight.drawing)).toBe("");
    expect(renderElevation(straight.drawing)).not.toContain("Drawn flat");
  });
  it("mitres the caps at a corner measured to post centres", () => {
    const ascot = getSystem("ascot")!;
    const caps = (second: any, first: any = {}) => design(ascot, { ...ascot.defaults, heightMm: 1000, fixing: "face", substrate: "timber", capProfile: "VRR", sections: [{ lengthMm: 2000, bays: 2, cornerAfter: true, ...first }, second] } as any)
      .lines.filter((l) => l.role === "cap");
    const show = (l: ReturnType<typeof caps>) => l.map((c) => [c.lengthMm, c.endAngleDeg ?? 0, c.endAngle2Deg ?? 0]);
    // Free end 25 post + 25 past it = 50. The corner's long point is half the 64 cap, 32, past the post's centre, and the two butt up
    // tight (Matt, 28 Dec 2026: "tight, so important mitres for the top cap are good").
    expect(show(caps({ lengthMm: 1000, bays: 1 }))).toEqual([[2000 + 50 + 32, 0, 45], [1000 + 50 + 32, 45, 0]]);
    // A 45 degree turn is a 22.5 mitre: 32 x tan 22.5 = 13.3.
    expect(show(caps({ lengthMm: 1000, bays: 1 }, { cornerDeg: 45 }))).toEqual([[2063, 0, 22.5], [1063, 22.5, 0]]);
    // The same balustrade measured on the deck edge: 75 in to the free end post's centre, and the rail line 25 outside the deck.
    const edge = caps({ lengthMm: 1050, bays: 1, measure: "deck_edge" }, { lengthMm: 2050, measure: "deck_edge" });
    expect(show(edge)).toEqual(show(caps({ lengthMm: 1000, bays: 1 })));
    // A 45 degree turn on the deck edge: the end is 25 in at the free end, and (25 outside the deck + 32) x tan 22.5 = 23.6 past the corner.
    const skew = caps({ lengthMm: 1050, bays: 1, measure: "deck_edge" }, { lengthMm: 2050, measure: "deck_edge", cornerDeg: 45 });
    expect(show(skew)).toEqual([[2049, 0, 22.5], [1049, 22.5, 0]]);
    // Into a stair the mitre is cut on two angles, which is not worked out.
    const stair = { lengthMm: 0, pitchEntry: "steps", stepCount: 9, riserMm: 175, treadMm: 280, descends: true };
    for (const measure of ["centres", "deck_edge"]) expect(caps(stair, { measure }).every((c) => c.description.includes("HOLD, DON'T CUT"))).toBe(true);
  });
  it("mitres the top cap at each deck corner and adds a made-up inner rail corner", () => {
    const siena = getSystem("siena")!;
    const input: any = { ...siena.defaults, wallEnds: 0, plaMm: 0, glassLaminated: false, glassInterlayer: "none", occupancy: "housing", childrenPresent: true, edgework: "flat polish",
      heightMm: 1000, fixing: "face", substrate: "timber", startEnd: "building", finishEnd: "post", posts: 11,
      sections: [{ lengthMm: 1000, pitchDeg: 0, cornerAfter: true, bays: 1, measure: "deck_edge" }, { lengthMm: 3600, pitchDeg: 0, cornerAfter: true, bays: 4, measure: "deck_edge" }, { lengthMm: 2500, pitchDeg: 0, bays: 3, measure: "deck_edge" }] };
    const lines = design(siena, input).lines;
    const caps = lines.filter((line) => line.code === "VRR");
    // Corner post centre to the cap's long point: 75 set-back + 25 off the fascia + 32 half the VRR cap.
    expect(caps.map((line) => line.lengthMm)).toEqual([830 + 132 + 70, 3450 + 264, 2330 + 132 + 70]);
    expect(caps[1]!.endAngleDeg).toBe(45);
    expect(caps[1]!.endAngle2Deg).toBe(45);
    const corner = lines.find((line) => line.description.includes("corner made up on site"))!;
    expect(corner.qty).toBe(2);
  });
});

it("renders the same drilling reference on the cut list and the second A4 sheet",()=>{
  const result=design(getSystem("ascot")!,input);
  const sheet=workshopSheet(result,"DRAFT <check>");
  expect(result.warnings.filter(w=>["f4-gap","f4-end-gap"].includes(w.code))).toEqual([]);
  expect(sheet).toContain("VRL3 · Unpunched · new holes");
  expect(sheet).toContain("Hole centres in mm from P1: 101, 210");
  expect(sheet).toContain("Hole centres in mm from P1: 186, 295");
  expect(sheet).toContain("Partial cut at 335 mm");
  expect(sheet).toContain("4 down · 3 up");
  expect(sheet).toContain("4 angled holes");
  expect(sheet).toContain("VRL3 + AIR");
  expect(sheet).toContain("DRAFT &lt;check&gt;");
  expect(sheet).toContain("REVIEW ONLY");
  expect(sheet).not.toContain("undefined");
  const double=workshopSheet(design(getSystem("ascot")!,{...input,sides:2}),"DRAFT");
  expect(double).toContain("8 down · 6 up");
});

it("checks horizontal openings including post ends and the exact workshop limit",()=>{
  const check = (x:number, widthMm=280, pitchDeg=0) => complianceWarnings(getSystem("ascot")!,input,[
    {sectionIndex:0,widthMm,pitchDeg,postAtStart:true,postAtEnd:true,infill:[{xMm:80,widthMm:16},{xMm:x,widthMm:16}]}
  ]).map(w=>w.code);
  expect(check(195)).not.toContain("f4-gap");
  expect(check(196)).toContain("f4-check-gap");
  expect(check(196.01)).toContain("f4-gap");
  expect(check(197,280,37.5)).not.toContain("f4-gap");
  expect(check(195,340)).toContain("f4-end-gap");
});
