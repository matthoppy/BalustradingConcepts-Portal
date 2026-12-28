import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { mergeStoredSystem, parseDesignForm } from "../src/http/calc";
import { cutScheduleHtml, designerView, qtyText } from "../src/http/views";
import { styleShape } from "../src/designer/form";
import { balusterCount, punchedCount, vbaRound } from "../src/designer/formula";
import { renderElevation } from "../src/designer/svg";
import { pitchFromRiseGoing, resolveSegments, stairOpening } from "../src/designer/stairs";
import type { DesignInput, SystemDef } from "../src/designer/types";
import { paneToDxf } from "../src/glass/dxf";
import { glassOrderPdf } from "../src/glass/pdf";
import { optimiseCuts } from "../src/cutting";
import { priceBom, resolveDiscount, type PriceLookup } from "../src/pricing";

function line(result: ReturnType<typeof design>, code: string, length?: number) {
  return result.lines.find((item) => item.code === code && (length == null || item.lengthMm === length));
}

function qty(result: ReturnType<typeof design>, code: string, length?: number) {
  return result.lines
    .filter((item) => item.code === code && (length == null || item.lengthMm === length))
    .reduce((sum, item) => sum + item.qty, 0);
}

const base = {
  wallEnds: 0,
  gapMm: 115,
  plaMm: 0,
  glassLaminated: false,
  glassInterlayer: "none",
  finishGroup: "PC1",
  occupancy: "housing" as const,
  childrenPresent: true,
  edgework: "flat polish",
};

describe("formula helpers", () => {
  it("rounds halves to even, the way the V6 macro does", () => {
    expect(vbaRound(29.5)).toBe(30);
    expect(vbaRound(28.5)).toBe(28);
  });

  it("counts Finline fins the way the macro does", () => {
    expect(balusterCount(3000, 50, 100, 55, 100)).toBe(29);
  });

  it("centres Ascot balusters on a 920 mm opening", () => {
    expect(punchedCount(920, 115, 16, 100)).toBe(8);
  });
});

describe("top caps", () => {
  it("offers only the caps that clip onto that style's insert, and hides a railless style", () => {
    const ascot = getSystem("ascot")!;
    expect(styleShape(ascot).cap).toBe(true);
    expect(ascot.build?.caps.map((cap) => cap.code)).toEqual(["ART", "PRR", "VRE", "VRR", "VRT"]);
    expect(ascot.build?.capCut).toBe("run");
    expect(getSystem("keston")?.build?.caps.map((cap) => cap.code)).toEqual(["VRR"]);
    expect(getSystem("finline")?.build?.caps.map((cap) => cap.code)).toEqual(["CRT"]);
    expect(styleShape(getSystem("vetro")!).cap).toBe(false);
    expect(styleShape(getSystem("panorama")!).cap).toBe(true);
    expect(getSystem("windsor")?.build?.insert).toBe("DRH");
    expect(getSystem("avon")?.build?.insertByCap?.VRT).toBe("DZT3");
  });
});

describe("Avon worked example, item 242778", () => {
  const result = design(getSystem("avon")!, {
    ...base,
    heightMm: 1000,
    fixing: "top",
    substrate: "concrete",
    posts: 5,
    gapMm: 0,
    capProfile: "PRR",
    postProfile: "VPH2",
    glassCode: "06CLTGH",
    glassThicknessMm: 6,
    sections: [{ lengthMm: 3900 }],
  });

  it("matches the extrusion and glass predictions", () => {
    expect(qty(result, "VPH2", 962)).toBe(5);
    // V6 cut the cap 20 short of each end post centre; Matt (Dec 2026): the cap always overhangs the end post by 25.
    expect(qty(result, "PRR", 4000)).toBe(1);
    expect(qty(result, "VRL2", 885)).toBe(4);
    expect(qty(result, "PZT", 933)).toBe(2);
    expect(qty(result, "PZT", 993)).toBe(2);
    expect(qty(result, "AIR")).toBe(8);
    const glass = result.lines.find((item) => item.group === "glass");
    expect(glass?.widthMm).toBe(883); // V6 had 825; Matt: 20 mm post face to glass each side, less 2 clearance;
    expect(glass?.heightMm).toBe(898); // V6 quote had 914; Unex geometry (Matt, 12 Dec) gives 1000 - 88 - 28 + 14;
    expect(glass?.qty).toBe(4);
  });

  it("matches the hardware predictions and prices glass by the metre rules", () => {
    expect(qty(result, "BSLR")).toBe(5);
    expect(qty(result, "SDSM610150")).toBe(10);
    expect(qty(result, "NTDM610")).toBe(10);
    expect(qty(result, "WASHER-M10")).toBe(10);
    expect(qty(result, "ANG")).toBe(8);
    expect(qty(result, "SBH")).toBe(8);
    expect(qty(result, "PRCT")).toBe(2);
    expect(qty(result, "SWE70")).toBe(3.54);
    expect(qty(result, "SRG70")).toBe(3.54);
    expect(qty(result, "SRD")).toBe(7.7);
    expect(qty(result, "EWORK-FP")).toBe(7.18);
    // Unex AS.25.06T: FV10-19.T1 inner rail screws, 4 per post; FS4-4 rivet pairs within 150 of each panel end.
    expect(qty(result, "SCREW-10G-CSK-25")).toBe(20);
    expect(qty(result, "FS4-4")).toBe(16);
    expect(qty(result, "GLAZE")).toBe(40);
    expect(line(result, "FAB")?.qty).toBe(155);
    expect(line(result, "INSTALL")?.qty).toBe(206.5);
  });
});

describe("Finline worked example, item 241960", () => {
  const result = design(getSystem("finline")!, {
    ...base,
    heightMm: 1100,
    fixing: "face",
    substrate: "double_joist",
    posts: 2,
    wallEnds: 1,
    gapMm: 100,
    capProfile: "CRT",
    postProfile: "APQ2",
    glassCode: "",
    glassThicknessMm: 0,
    sections: [{ lengthMm: 3000 }],
  });

  it("matches the channel, fin and fixing predictions", () => {
    expect(qty(result, "CRT", 3000)).toBe(1);
    expect(qty(result, "CRH", 3000)).toBe(1);
    expect(qty(result, "CBC", 2950)).toBe(1);
    expect(qty(result, "CFC", 2950)).toBe(1);
    expect(qty(result, "CTL", 1273)).toBe(29);
    expect(qty(result, "APQ2", 1100)).toBe(1);
    expect(qty(result, "ZPR")).toBe(58);
    expect(qty(result, "SCREW-10G")).toBe(58);
    expect(qty(result, "BCSM608165")).toBe(4);
    expect(line(result, "FAB")?.qty).toBe(178.4);
    expect(line(result, "INSTALL")?.qty).toBe(218);
  });

  it("follows the fin-length setting rather than a hard-coded macro", () => {
    const system = structuredClone(getSystem("finline")!) as SystemDef;
    system.parameters.finAddFace = 164;
    const shorter = design(system, {
      ...base,
      heightMm: 1100,
      fixing: "face",
      substrate: "double_joist",
      posts: 2,
      wallEnds: 1,
      gapMm: 100,
      capProfile: "CRT",
      postProfile: "APQ2",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [{ lengthMm: 3000 }],
    });
    expect(qty(shorter, "CTL", 1264)).toBe(29);
  });
});

describe("Quote 13158 v2, Ascot face fix, 2100 mm wall to wall", () => {
  const result = design(getSystem("ascot")!, {
    ...base,
    heightMm: 1000,
    fixing: "face",
    substrate: "timber",
    posts: 3,
    capProfile: "VRE",
    postProfile: "VPH2",
    glassCode: "",
    glassThicknessMm: 0,
    deckingMm: 20,
    joistMm: 190,
    startEnd: "building",
    finishEnd: "building",
    sections: [{ lengthMm: 2100, measure: "wall_to_wall" }],
  });

  it("matches the V6 cutting sheet", () => {
    expect(result.drawing.sections[0]?.lengthMm).toBe(1940);
    expect(result.warnings.some((warning) => warning.code === "building-overhang")).toBe(true);
    const sheet = result.lines.filter((item) => item.group === "cut");
    const cut = (code: string, length: number) => sheet.filter((item) => item.code === code && item.lengthMm === length);
    expect(cut("AIR", 920).reduce((sum, item) => sum + item.qty, 0)).toBe(2);
    expect(cut("AIR", 920)[0]?.description).toBe("Infill Clip Concealed");
    expect(cut("VRL3 PU", 920)).toHaveLength(1);
    expect(cut("VRL3 PU", 920)[0]).toMatchObject({
      description: "Rail Lower Punched 115mm Centres",
      qty: 2,
      firstCutMm: 57,
      firstCutEndMm: 58,
      balusterQty: 8,
      holeSpacingMm: 115,
      endAngleDeg: 0,
      endAngle2Deg: 0,
    });
    const dri = cut("DRI2 P", 1028);
    expect(dri).toHaveLength(2);
    expect(dri.reduce((sum, item) => sum + item.qty, 0)).toBe(2);
    expect(dri.every((item) => item.description === "Rail Inner Top Punched 115mm Centres" && item.endAngleDeg === 0 && item.endAngle2Deg === 0 && item.balusterQty === 8)).toBe(true);
    expect(dri.some((item) => item.firstCutMm === 143)).toBe(true);
    expect(Math.abs(143 - 142)).toBeLessThanOrEqual(1);
    expect(cut("DTS3", 885)[0]).toMatchObject({ description: "Baluster Standard", qty: 16, endAngleDeg: 0, endAngle2Deg: 0 });
    expect(cut("VRE", 2060)[0]).toMatchObject({ description: "Rail Elliptical Top Outer", qty: 1, endAngleDeg: 0, endAngle2Deg: 0 });
    expect(cut("VPH2", 1184)[0]).toMatchObject({ description: "Post Heavy Duty", qty: 3, endAngleDeg: 0, endAngle2Deg: 0 });
    const schedule = cutScheduleHtml(result.lines);
    expect(schedule).toContain("Angle L");
    expect(schedule).toContain("Angle R");
    expect(schedule).toContain("First cut 57");
    expect(schedule).toContain(">2060<");
    expect(schedule).toContain(">1184<");
    const walls = [...renderElevation(result.drawing).matchAll(/<rect class="hatch" x="([\d.]+)"/g)].map((wall) => Number(wall[1]));
    expect(walls).toHaveLength(2);
    expect(Math.max(...walls) - Math.min(...walls)).toBeGreaterThan(1500);

    const raked = design(getSystem("ascot")!, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "concrete",
      posts: 2,
      capProfile: "VRE",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [{ lengthMm: 2000, pitchDeg: 37.5, lengthKind: "slope", bays: 2 }],
    });
    const along = raked.lines.filter((item) => item.code === "DRI2 P");
    expect(along).toHaveLength(2);
    expect(along.every((item) => item.lengthMm === Math.round(1000 + 25 / Math.cos(37.5 * Math.PI / 180) + 35 - 3))).toBe(true);
    expect(along.every((item) => item.holeSpacingMm === 115 && item.balusterQty === 8)).toBe(true);
    expect(along.every((item) => (item.firstCutMm ?? 0) > 0 && (item.firstCutEndMm ?? 0) > 0)).toBe(true);
    expect(along.every(item => item.endAngleDeg === 0 && item.endAngle2Deg === 0)).toBe(true);
    const rakedBottom = raked.lines.find((item) => item.code === "VRL3 PU");
    expect(rakedBottom?.lengthMm).toBe(937);

    const walled = design(getSystem("ascot")!, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "concrete",
      posts: 2,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      startEnd: "wall",
      sections: [{ lengthMm: 2000, bays: 1 }],
    });
    const wallRail = walled.lines.find((item) => item.code === "DRI2 P");
    // Off the 4 end cap at the wall, past the far post centre by half the post and the 25 overhang: as long as the cap.
    expect(wallRail?.wallEndCut).toBeUndefined();
    expect(wallRail?.lengthMm).toBe(2000 - 4 + 50);
    expect(walled.lines.find((item) => item.role === "cap")?.lengthMm).toBe(wallRail?.lengthMm);
    // "It is a style actually to wall mount the top rail and the bottom rail into existing wooden posts" (Matt, 28 Dec 2026).
    const between = (code: string) => design(getSystem(code)!, { ...getSystem(code)!.defaults, startEnd: "wall", finishEnd: "wall", sections: [{ lengthMm: 1200, bays: 1 }] } as never);
    const ascot = between("ascot");
    expect(ascot.lines.filter((item) => ["DRI2 P", "VRL3 PU", "VRR", "AIR"].includes(item.code!)).map((item) => [item.role === "cap" || item.code === "DRI2 P" ? "top" : "bottom", item.lengthMm]).sort()).toEqual([["bottom", 1188], ["bottom", 1188], ["top", 1192], ["top", 1192]]);
    // The punched holes line up: the top rail starts 2 nearer the wall than the bottom one.
    const first = (code: string) => ascot.lines.find((item) => item.code === code)!.firstCutMm!;
    expect(4 + first("DRI2 P")).toBe(6 + first("VRL3 PU"));
    expect(ascot.lines.some((item) => item.role === "post" || /BCSM|WASHER|VAP|TEC5/.test(item.code!))).toBe(false);
    // Rails go on wall plates at both ends, so no spigot connectors.
    const count = (r: typeof ascot, code: string) => r.lines.filter((item) => item.code === code).reduce((n, item) => n + item.qty, 0);
    expect([count(ascot, "AWL"), count(ascot, "ANGG"), count(ascot, "VRCT"), count(ascot, "VRWT")]).toEqual([2, 0, 2, 0]);
    expect([count(between("windsor"), "AWL"), count(between("windsor"), "ANGG")]).toEqual([4, 0]);
    expect(renderElevation(ascot.drawing)).toContain("between the two faces");
    // Avon the same: top rail off a 4 end cap each end, lower rail off a 6 AWL, glass 20 off each face less 2 to fit.
    const avon = between("avon");
    const lengths = (r: typeof ascot, code: string) => r.lines.filter((item) => item.code === code).map((item) => item.lengthMm);
    expect([count(avon, "VPH2"), avon.meta.posts]).toEqual([0, 0]);
    expect([lengths(avon, "VRR"), lengths(avon, "PZT"), lengths(avon, "VRL2")]).toEqual([[1192], [1192], [1188]]);
    const pane = avon.lines.find((item) => item.group === "glass")!;
    expect(pane.widthMm).toBe(1200 - 2 * 20 - 2);
    expect([count(avon, "AWL"), count(avon, "ANG"), count(avon, "SCREW-10G-PAN")]).toEqual([2, 0, 0]);
    expect(avon.lines.some((item) => /HOLD/.test(item.description))).toBe(false);
    // One end on our own post, 2 bays of 1000: lower rail loses 6 at the wall and its usual 30.5 at a post.
    const half = design(getSystem("avon")!, { ...getSystem("avon")!.defaults, startEnd: "wall", finishEnd: "post", sections: [{ lengthMm: 2000, bays: 2 }] } as never);
    expect(count(half, "VPH2")).toBe(2);
    expect(lengths(half, "VRL2").sort()).toEqual([939, 964]);
    expect(half.lines.filter((item) => item.group === "glass").map((item) => item.widthMm).sort()).toEqual([908, 933]);
    const glassAt = half.drawing.sections[0]!.bays[0]!.glass!;
    expect([glassAt.xMm, 1000 - glassAt.xMm - glassAt.widthMm]).toEqual([21, 46]);
    const wallBottom = walled.lines.find((item) => item.code === "VRL3 PU");
    // Wall to the post face is 1975, less the 6 AWL.
    expect(wallBottom?.lengthMm).toBe(1969);
    // The top rail starts 4 off the wall and the bottom one 6, so its first hole is 2 further along.
    expect(wallRail?.firstCutMm).toBe(wallBottom!.firstCutMm! + 2);
    const holes = wallBottom!.balusterQty!;
    expect(6 + wallBottom!.firstCutMm! + (holes - 1) * 115 + wallBottom!.firstCutEndMm! + 25).toBe(2000);
    // Drawn where they are cut, with no gap over 100 at the wall or the post.
    const marks = walled.drawing.sections[0]!.bays[0]!.infill.map((m) => m.xMm);
    expect(marks).toHaveLength(holes);
    expect(Math.abs(marks[0]! - 6 - wallBottom!.firstCutMm!)).toBeLessThan(1);
    expect(marks[0]! - 8).toBeLessThanOrEqual(100);
    expect(1975 - marks.at(-1)! - 8).toBeLessThanOrEqual(100);
    expect(qty(result, "VRL3 PU", 920)).toBe(2);
    expect(qty(result, "DTS3", 885)).toBe(16);
    expect(qty(result, "BCSM608165")).toBe(12);
    expect(qty(result, "SCREW-6G-CSK")).toBe(32);
    expect(qty(result, "VECT")).toBe(2);
    expect(qty(result, "ANGG")).toBe(4);
    expect(line(result, "FAB")?.qty).toBe(107);
    expect(line(result, "INSTALL")?.qty).toBe(118);
  });

  it("moves a wall-to-wall length in by the set-off plus half the post at each building", () => {
    const closer = design(getSystem("ascot")!, {
      ...base,
      heightMm: 1100,
      fixing: "top",
      substrate: "double_joist",
      posts: 3,
      capProfile: "VRE",
      postProfile: "VPE",
      glassCode: "",
      glassThicknessMm: 0,
      startEnd: "building",
      finishEnd: "building",
      wallSetoffMm: 40,
      sections: [{ lengthMm: 2100, measure: "wall_to_wall", bays: 2 }],
    });
    expect(closer.drawing.sections[0]?.lengthMm).toBe(2100 - 2 * (40 + 25));
    expect(closer.lines.find((item) => item.code === "VRL3 PU")?.lengthMm).toBe((2100 - 2 * (40 + 25)) / 2 - 50);
  });

  it("cuts a middle bay short at both posts and overhangs a bay with two free ends", () => {
    const three = design(getSystem("ascot")!, {
      ...base,
      heightMm: 1100,
      fixing: "top",
      substrate: "double_joist",
      posts: 4,
      capProfile: "VRE",
      postProfile: "VPE",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [{ lengthMm: 3150, bays: 3 }],
    });
    const middle = three.lines.find((item) => item.code === "DRI2 P" && item.lengthMm === 1050 - 6);
    expect(middle).toMatchObject({ firstCutMm: 119, firstCutEndMm: 120, balusterQty: 8, holeSpacingMm: 115 });
    const open = design(getSystem("ascot")!, {
      ...base,
      heightMm: 1100,
      fixing: "top",
      substrate: "concrete",
      posts: 2,
      capProfile: "VRE",
      postProfile: "VPE",
      glassCode: "",
      glassThicknessMm: 0,
      startEnd: "open",
      finishEnd: "open",
      sections: [{ lengthMm: 1050, bays: 1 }],
    });
    const both = open.lines.find((item) => item.code === "DRI2 P");
    expect(both).toMatchObject({ lengthMm: 1050 + 60 + 60, firstCutMm: 182, firstCutEndMm: 183 });
    const schedule = cutScheduleHtml(open.lines);
    expect(schedule).toContain("First cut 182");
    expect(schedule).toContain("Baluster qty");
    expect(schedule).toContain("Hole spacing");
    expect(schedule).toContain("Angle L");
    expect(schedule).toContain(">1000<");
  });

  it("meets a mitre at the kink and keeps a saved parameter when the rules move on", () => {
    const mitre = design(getSystem("ascot")!, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "double_joist",
      posts: 3,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [
        { lengthMm: 275, bays: 1, transitionAfter: "mitre" },
        { lengthMm: 1000, bays: 1 },
      ],
    });
    const landing = mitre.lines.find((item) => item.code === "DRI2 P" && item.lengthMm === 275 + 50);
    expect(landing?.firstCutMm).toBeGreaterThan(50);
    const stored = structuredClone(getSystem("ascot")!) as SystemDef;
    stored.parameters.innerDeduct = 22;
    delete stored.parameters.railEndOverhangMm;
    stored.rules = stored.rules.map((rule) => (rule.id === "ascot-dri2" ? { ...rule, length: "bay - innerDeduct" } : rule));
    const merged = mergeStoredSystem(stored, getSystem("ascot")!);
    expect(merged.parameters.innerDeduct).toBe(22);
    expect(merged.parameters.railEndOverhangMm).toBe(25);
    expect(merged.rules.find((rule) => rule.id === "ascot-dri2")?.length).toContain("railLength");

    const clear = structuredClone(getSystem("ascot")!) as SystemDef;
    clear.parameters.bottomRailCentres = 0;
    const opened = design(clear, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "concrete",
      posts: 2,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [{ lengthMm: 1050, bays: 1 }],
    });
    expect(opened.lines.find((item) => item.code === "VRL3 PU")?.lengthMm).toBe(1000);
    expect(opened.lines.find((item) => item.code === "DTS3")?.lengthMm).toBe(1000 - 68 - 24 - 23);
  });

  it("leaves First cut blank and warns when the system has no hole data", () => {
    const bare = structuredClone(getSystem("ascot")!) as SystemDef;
    bare.parameters.punchedPitch = 0;
    bare.parameters.balusterWidth = 0;
    const result = design(bare, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "concrete",
      posts: 2,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [{ lengthMm: 1050, bays: 1 }],
    });
    expect(result.warnings.some((warning) => warning.code === "rail-holes")).toBe(true);
    expect(result.lines.find((item) => item.code === "DRI2 P")?.firstCutMm).toBeUndefined();
    expect(result.lines.find((item) => item.code === "VRL3 PU")?.firstCutMm).toBeUndefined();
    expect(result.lines.find((item) => item.code === "VRL3 PU")?.lengthMm).toBe(1000);

    const derived = structuredClone(getSystem("ascot")!) as SystemDef;
    derived.parameters.punchedPitch = 0;
    const spaced = design(derived, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "concrete",
      posts: 2,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      sections: [{ lengthMm: 1050, bays: 1 }],
    });
    expect(spaced.warnings.some((warning) => warning.code === "rail-holes" && warning.message.includes("maximum clear gap"))).toBe(true);
    const rail = spaced.lines.find((item) => item.code === "VRL3 PU");
    expect(rail?.firstCutMm).toBe(rail?.firstCutEndMm);
    expect(rail?.holeSpacingMm).toBeLessThanOrEqual(16 + 100);
    expect(rail?.balusterQty).toBeGreaterThan(0);
  });
});

describe("stairs", () => {
  it("reads a 3-4-5 flight from riser and tread", () => {
    expect(pitchFromRiseGoing(180, 240)).toBeCloseTo(36.8698976, 4);
    const [segment] = resolveSegments([
      { lengthMm: 0, pitchEntry: "steps", stepCount: 6, riserMm: 180, treadMm: 240 },
    ]);
    expect(segment?.slopeMm).toBeCloseTo(1800, 4);
    expect(segment?.horizontalMm).toBe(1440);
    expect(segment?.riseMm).toBe(1080);
    expect(segment?.cutStartDeg).toBeCloseTo(36.87, 2);
    expect(segment?.cutEndDeg).toBeCloseTo(36.87, 2);
  });

  it("mitres a landing into a flight and keeps the outer ends plumb", () => {
    const segments = resolveSegments([
      { lengthMm: 1000, transitionAfter: "mitre" },
      { lengthMm: 1000, pitchDeg: 32 },
    ]);
    expect(segments[0]?.cutEndDeg).toBe(16);
    expect(segments[1]?.cutStartDeg).toBe(16);
    expect(segments[1]?.cutEndDeg).toBe(32);
    expect(segments[0]?.cutStartDeg).toBe(0);
  });

  it("turns a horizontal going into a slope length", () => {
    const [segment] = resolveSegments([{ lengthMm: 1000, pitchDeg: 32, lengthKind: "horizontal" }]);
    expect(segment?.slopeMm).toBeCloseTo(1000 / Math.cos((32 * Math.PI) / 180), 4);
  });

  const stair: DesignInput = {
    ...base,
    heightMm: 900,
    fixing: "top",
    substrate: "concrete",
    posts: 5,
    capProfile: "VRE",
    postProfile: "VPE",
    glassCode: "",
    glassThicknessMm: 0,
    sections: [
      { lengthMm: 1200, bays: 1, transitionAfter: "post" },
      { lengthMm: 0, pitchEntry: "steps", stepCount: 6, riserMm: 180, treadMm: 240, bays: 2, transitionAfter: "post" },
      { lengthMm: 1200, bays: 1 },
    ],
  };

  it("builds a landing, a raked flight and a landing with slope cuts", () => {
    const result = design(getSystem("ascot")!, stair);
    expect(result.drawing.sections.map((section) => Math.round(section.lengthMm))).toEqual([1200, 1800, 1200]);
    expect(result.drawing.sections[1]?.pitchDeg).toBeCloseTo(36.87, 1);
    expect(qty(result, "VRE", 1257)).toBe(2);
    expect(qty(result, "VRE", 1794)).toBe(1);
    const flightRail = line(result, "VRE", 1794);
    expect(flightRail?.endAngleDeg).toBeCloseTo(36.87, 2);
    expect(flightRail?.endAngle2Deg).toBeCloseTo(36.87, 2);
    expect(qty(result, "VRL3 PU", 1150)).toBe(2);
    expect(qty(result, "VRL3 PU", 838)).toBe(2);
    expect(line(result, "VRL3 PU", 838)?.endAngleDeg).toBeCloseTo(36.87, 2);
    // A projected 62.5 mm post leaves 837.5 along the rake. Six at 115 leave 97 mm clear at each post against 76 between, so a seventh goes in.
    expect(qty(result, "DTS3")).toBe(34);
    expect(qty(result, "DTS3", 785)).toBe(34);
    const rakedFins = result.lines.find((item) => item.code === "DTS3" && item.endAngleDeg && item.endAngleDeg > 1);
    expect(rakedFins?.qty).toBe(14);
    expect(rakedFins?.lengthMm).toBe(785);
    const squarePosts = result.lines.find((item) => item.code === "VPE" && item.description.includes("square"));
    const rakedPosts = result.lines.find((item) => item.code === "VPE" && item.description.includes("top cut"));
    expect(squarePosts?.qty).toBe(2);
    expect(rakedPosts?.qty).toBe(3);
    expect(rakedPosts?.endAngleDeg).toBe(0);
    expect(rakedPosts?.endAngle2Deg).toBeCloseTo(36.87, 2);
    expect(rakedPosts?.lengthMm).toBe(858);
    expect(qty(result, "BSORG")).toBe(5);
    expect(result.warnings.some((warning) => warning.code === "pitch-change")).toBe(true);
    expect(result.warnings.some((warning) => warning.code === "f4-height")).toBe(false);
    expect(result.warnings.some((warning) => warning.code === "f4-stair-triangle")).toBe(true);
  });

  it("warns when the stair barrier is under 900 mm from the pitch line", () => {
    const low = design(getSystem("ascot")!, { ...stair, heightMm: 850 });
    expect(low.warnings.some((warning) => warning.code === "f4-height" && warning.message.includes("900"))).toBe(true);
    expect(low.lines.length).toBeGreaterThan(0);
  });

  it("warns when the stair triangle can pass a 150 mm sphere", () => {
    const system = structuredClone(getSystem("ascot")!) as SystemDef;
    system.parameters.underspace = 200;
    const open = design(system, stair);
    const warning = open.warnings.find((item) => item.code === "f4-stair-triangle" && item.severity === "warning");
    expect(warning).toBeTruthy();
    const check = stairOpening(180, 240, 200);
    expect(check.sphereFitsRailGap).toBe(true);
  });

  it("draws the elevation to scale along the pitch", () => {
    const svg = renderElevation(design(getSystem("ascot")!, stair).drawing);
    expect(svg).toContain("<svg");
    expect(svg).toContain("36.87°");
    expect(svg).toContain("900 mm to top of post");
    expect(svg).toContain("FFL");
    expect(svg).toContain('class="post"');
    const viewBox = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    expect(Number(viewBox?.[1])).toBeGreaterThan(1200 + 1440 + 1200);
  });

  it("exports raked Avon glass as a parallelogram", () => {
    const result = design(getSystem("avon")!, {
      ...base,
      heightMm: 1000,
      fixing: "top",
      substrate: "concrete",
      posts: 3,
      gapMm: 0,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "06CLTGH",
      glassThicknessMm: 6,
      sections: [{ lengthMm: 2000, pitchDeg: 32, bays: 2 }],
    });
    expect(result.panes).toHaveLength(2);
    const pane = result.panes[0]!;
    expect(pane.shape).toBe("parallelogram");
    expect(pane.widthMm).toBe(908);
    expect(pane.heightMm).toBe(898);
    expect(pane.pitchDeg).toBe(32);
    const rad = (32 * Math.PI) / 180;
    expect(pane.outline[1]?.x).toBeCloseTo(908 * Math.cos(rad), 1);
    expect(pane.outline[1]?.y).toBeCloseTo(908 * Math.sin(rad), 1);
    expect(pane.outline[3]).toEqual({ x: 0, y: 898 });
    const dxf = paneToDxf(pane, "BC-00001_P1");
    expect(dxf).toContain("\nCUT\n");
    expect(dxf).toContain("\nHOLES\n");
    expect(dxf).toContain("\nCUTOUTS\n");
    expect(dxf).toContain("\nTEXT\n");
    expect(dxf).toContain(String(Math.round(pane.outline[1]!.x * 100) / 100));
    const pdf = Buffer.from(glassOrderPdf({ jobNumber: "BC-00001", orderDate: "2026-12-09", panes: result.panes }));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("BC-00001");
    expect(pdf.toString("latin1")).toContain("908");
    expect(pdf.toString("latin1")).toContain("parallelogram");
  });
});

describe("cutting list", () => {
  it("uses a stored offcut before a new bar and keeps leftovers of at least 500 mm", () => {
    const plan = optimiseCuts({
      stockLengthMm: 6000,
      kerfMm: 3.5,
      minOffcutMm: 500,
      offcuts: [{ id: 7, lengthMm: 1500 }],
      pieces: [
        { lengthMm: 1400, qty: 1 },
        { lengthMm: 4000, qty: 1 },
      ],
    });
    expect(plan.bars.some((bar) => bar.source === "offcut" && bar.offcutId === 7)).toBe(true);
    expect(plan.bars.some((bar) => bar.source === "bar")).toBe(true);
    expect(plan.consumedOffcutIds).toEqual([7]);
    const fresh = plan.bars.find((bar) => bar.source === "bar");
    expect(fresh?.reusable).toBe(true);
    expect(fresh!.leftoverMm).toBeGreaterThanOrEqual(500);
  });

  it("does not return a leftover under 500 mm", () => {
    const plan = optimiseCuts({
      stockLengthMm: 6000,
      kerfMm: 3.5,
      minOffcutMm: 500,
      pieces: [{ lengthMm: 5600, qty: 1 }],
    });
    expect(plan.newOffcuts).toHaveLength(0);
    expect(plan.bars[0]?.leftoverMm).toBeLessThan(500);
  });
});

describe("pricing", () => {
  it("applies category markups, the class discount and GST", () => {
    const lookup: PriceLookup = {
      extrusionPerM: () => 10,
      componentEach: () => 1,
      glassPerM2: () => 70,
      labourPerHour: () => 60,
    };
    const priced = priceBom(
      [
        { group: "cut", code: "PRR", description: "rail", qty: 1, unit: "mm", lengthMm: 1000, category: "aluminium" },
        { group: "glass", code: "06CLTGH", description: "glass", qty: 1, unit: "pane", widthMm: 1000, heightMm: 1000, category: "glass" },
      ],
      lookup,
      { aluminium: 2, hardware: 2, glass: 2.5, labour: 2, gst: 0.15, maxDiscount: 0.35, edgePolishPerM: 0 },
      0.05,
      "PC1",
    );
    expect(priced.lines[0]?.sell).toBe(20);
    expect(priced.lines[1]?.sell).toBe(175);
    expect(priced.gross).toBe(195);
    expect(priced.nett).toBe(185.25);
    expect(priced.gst).toBe(27.79);
  });

  it("rejects a manual discount over 35%", () => {
    expect(resolveDiscount(0.05, 0.4, 0.35).error).toMatch(/35%/);
    expect(resolveDiscount(0.05, null, 0.35).pct).toBe(0.05);
  });
});

describe("catalogue", () => {
  it("keeps current styles active and leaves the 2026 absences inactive", () => {
    expect(getSystem("wilton")).toBeUndefined();
    expect(getSystem("ascot")?.active).toBe(true);
    expect(getSystem("camden")?.active).toBe(false);
    expect(getSystem("metropolis")?.completeness).toBe("incomplete");
    expect(getSystem("keston")?.completeness).toBe("partial");
  });

  it("warns, and still prices, rail-free Vetro that is not SentryGlas", () => {
    const result = design(getSystem("vetro")!, {
      ...base,
      heightMm: 1030,
      fixing: "face",
      substrate: "concrete",
      posts: 3,
      gapMm: 0,
      capProfile: "",
      postProfile: "APS",
      glassCode: "10CLTGH",
      glassThicknessMm: 10,
      glassLaminated: false,
      sections: [{ lengthMm: 2000 }],
    });
    expect(result.warnings.some((warning) => warning.code === "vetro-laminate")).toBe(true);
    expect(result.panes.length).toBeGreaterThan(0);
  });
});

describe("job type barrier checks", () => {
  const straight = {
    ...base,
    fixing: "face" as const,
    substrate: "concrete",
    posts: 2,
    capProfile: "VRE",
    postProfile: "VPE",
    glassCode: "",
    glassThicknessMm: 0,
    sections: [{ lengthMm: 2000 }],
  };

  it("uses 1000 mm on the level for residential and 900 mm on stairs", () => {
    const ok = design(getSystem("ascot")!, { ...straight, heightMm: 1000, barrier: "housing" });
    expect(ok.warnings.some((warning) => warning.code === "f4-height")).toBe(false);
    const low = design(getSystem("ascot")!, { ...straight, heightMm: 999, barrier: "housing" });
    expect(low.warnings.some((warning) => warning.code === "f4-height" && warning.message.includes("1000"))).toBe(true);
    const stair = design(getSystem("ascot")!, {
      ...straight,
      heightMm: 899,
      barrier: "housing",
      sections: [{ lengthMm: 0, pitchEntry: "steps", stepCount: 6, riserMm: 180, treadMm: 240, bays: 2 }],
    });
    expect(stair.warnings.some((warning) => warning.code === "f4-height" && warning.message.includes("900"))).toBe(true);
  });

  it("uses 1100 mm for commercial and 1200 mm for a pool fence, and skips a heat pump cover", () => {
    const commercial = design(getSystem("ascot")!, { ...straight, heightMm: 1000, barrier: "other" });
    expect(commercial.warnings.some((warning) => warning.code === "f4-height" && warning.message.includes("1100"))).toBe(true);
    const pool = design(getSystem("ascot")!, { ...straight, heightMm: 1100, barrier: "pool" });
    expect(pool.warnings.some((warning) => warning.code === "f9-height" && warning.message.includes("1200"))).toBe(true);
    expect(pool.warnings.some((warning) => warning.code === "f9-gap")).toBe(false);
    const wider = structuredClone(getSystem("ascot")!) as SystemDef;
    wider.parameters.punchedPitch = 117;
    const open = design(wider, { ...straight, heightMm: 1200, barrier: "pool" });
    expect(open.warnings.some((warning) => warning.code === "f9-gap")).toBe(true);
    const cover = design(getSystem("ascot")!, { ...straight, heightMm: 500, barrier: "none" });
    expect(cover.warnings.some((warning) => warning.code === "f4-height" || warning.code === "f9-height")).toBe(false);
  });
});

describe("Safa-Slat", () => {
  it("is an active style with an even-gap worked example", () => {
    const system = getSystem("safa-slat");
    expect(system?.active).toBe(true);
    const result = design(system!, {
      ...base,
      heightMm: 1000,
      gapMm: 98,
      fixing: "face",
      substrate: "concrete",
      posts: 0,
      plaMm: 0,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      slatCode: "SAF",
      slatAxis: "horizontal",
      barrier: "housing",
      sections: [{ lengthMm: 2400 }],
    });
    expect(result.meta.posts).toBe(3);
    expect(result.meta.bays).toBe(2);
    expect(qty(result, "SAF", 1180)).toBe(12);
    expect(qty(result, "AIAP", 960)).toBe(4);
    expect(qty(result, "VPH2", 1184)).toBe(3);
    expect(qty(result, "PRR", 2500)).toBe(1); // overhangs both end posts by 25
    expect(qty(result, "SSTHG12050T17")).toBe(24);
    expect(qty(result, "BCSM608165")).toBe(12);
    const holes = result.lines.find((item) => item.code === "MILL-SAFA-POST");
    expect(holes?.qty).toBe(24);
    const slat = line(result, "SAF", 1180);
    expect(slat?.notes).toContain("3.5 mm");
    const bay = result.drawing.sections[0]?.bays[0];
    expect(bay?.infill).toHaveLength(6);
    expect(bay?.infill[0]?.axis).toBe("across");
    expect(bay?.infill[0]?.yMm).toBeGreaterThan(80);
    expect(bay?.infill[5]?.yMm).toBeLessThan(1000);
    expect(renderElevation(result.drawing)).toContain("infill");
    expect(result.warnings.some((warning) => warning.code === "f4-gap")).toBe(false);
    expect(result.warnings.some((warning) => warning.code === "safa-brochure-gap")).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("placeholder"))).toBe(false);

    const plan = optimiseCuts({
      stockLengthMm: 10000,
      kerfMm: 3.5,
      minOffcutMm: 500,
      pieces: [{ lengthMm: 1180, qty: 12, label: "SAF" }],
    });
    expect(plan.unplaced).toHaveLength(0);
    expect(plan.bars.length).toBe(2);
    expect(plan.pieceMm).toBe(1180 * 12);

    const wide = design(system!, {
      ...base,
      heightMm: 1000,
      gapMm: 98,
      fixing: "face",
      substrate: "concrete",
      posts: 2,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      slatCode: "SAF",
      slatAxis: "horizontal",
      sections: [{ lengthMm: 3000, bays: 1 }],
    });
    expect(wide.warnings.some((warning) => warning.code === "post-spacing" && warning.message.includes("low-wind"))).toBe(true);

    const screen = design(system!, {
      ...base,
      heightMm: 1000,
      gapMm: 150,
      fixing: "face",
      substrate: "concrete",
      posts: 3,
      capProfile: "PRR",
      postProfile: "VPH2",
      glassCode: "",
      glassThicknessMm: 0,
      slatCode: "SAF",
      slatAxis: "horizontal",
      barrier: "none",
      sections: [{ lengthMm: 2400 }],
    });
    expect(screen.warnings.some((warning) => warning.code === "safa-screen-gap")).toBe(true);
    expect(screen.warnings.some((warning) => warning.code === "f4-height")).toBe(false);
  });
});

describe("flat landing then a raked flight", () => {
  const input: DesignInput = {
    ...base,
    heightMm: 1000,
    fixing: "top",
    substrate: "double_joist",
    posts: 3,
    plaMm: 200,
    capProfile: "PRR",
    postProfile: "VPH2",
    glassCode: "",
    glassThicknessMm: 0,
    sections: [
      { lengthMm: 275, lengthKind: "horizontal", pitchDeg: 0, transitionAfter: "mitre" },
      { lengthMm: 4535, lengthKind: "slope", pitchDeg: 37.5 },
    ],
  };
  const result = design(getSystem("ascot")!, input);
  const rise = 4535 * Math.sin((37.5 * Math.PI) / 180);

  it("keeps the landing level and draws the flight at 37.5 degrees", () => {
    const [landing, flight] = result.drawing.sections;
    expect(result.drawing.sections).toHaveLength(2);
    expect(landing?.pitchDeg).toBeCloseTo(0, 2);
    expect(landing?.lengthMm).toBeCloseTo(275, 0);
    expect(landing?.riseMm).toBe(0);
    expect(landing?.transitionAfter).toBe("mitre");
    expect(landing?.cutEndDeg).toBeCloseTo(18.75, 1);
    expect(flight?.pitchDeg).toBeCloseTo(37.5, 2);
    expect(flight?.lengthMm).toBeCloseTo(4535, 0);
    expect(flight?.riseMm).toBeCloseTo(rise, 0);
    expect(flight?.transitionAfter).toBe("none");
    expect(flight?.cutStartDeg).toBeCloseTo(18.75, 1);
    expect(flight?.cutEndDeg).toBeCloseTo(37.5, 1);
    expect(result.lines.some((item) => item.code === "BSMB")).toBe(true);
    expect(result.lines.some((item) => item.role === "cap" && (item.lengthMm ?? 0) > 0)).toBe(true);
    expect(result.lines.some((item) => item.code === "VRL3 PU" && (item.lengthMm ?? 0) > 0)).toBe(true);

    const svg = renderElevation(result.drawing);
    expect(svg).toContain("aspect-ratio:");
    expect(svg).toContain('class="rail raked"');
    const rails = [...svg.matchAll(/<line class="rail( raked)?" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    expect(rails).toHaveLength(2);
    const flatY1 = Number(rails[0]?.[3]);
    const flatY2 = Number(rails[0]?.[5]);
    const rakeY1 = Number(rails[1]?.[3]);
    const rakeY2 = Number(rails[1]?.[5]);
    expect(flatY1).toBeCloseTo(flatY2, 0);
    expect(rakeY1 - rakeY2).toBeCloseTo(rise, 0);
    expect(rakeY2).toBeLessThan(rakeY1);
  });

  it("reads the same run from the short form, and an older form without a kind", () => {
    const parsed = parseDesignForm({
      description: "Flat then stair",
      height: "1000",
      fixing: "top",
      substrate: "double_joist",
      posts: "3",
      gap: "115",
      pla: "200",
      cap: "PRR",
      post: "VPH2",
      finish: "PC1",
      s0_kind: "flat",
      s0_length: "275",
      s0_transition: "mitre",
      s1_kind: "stair",
      s1_length: "4535",
      s1_length_kind: "slope",
      s1_pitch_entry: "angle",
      s1_pitch: "37.5",
    });
    expect(parsed.error).toBeUndefined();
    expect(parsed.input.sections[0]).toMatchObject({ lengthMm: 275, pitchDeg: 0, lengthKind: "horizontal", transitionAfter: "mitre" });
    expect(parsed.input.sections[1]).toMatchObject({ lengthMm: 4535, pitchDeg: 37.5, lengthKind: "slope", pitchEntry: "angle" });

    const legacy = parseDesignForm({ height: "1000", s0_length: "3000", s0_length_kind: "slope", s0_pitch: "0" });
    expect(legacy.input.sections).toHaveLength(1);
    expect(legacy.input.sections[0]?.lengthMm).toBe(3000);
  });

  it("shows only the Ascot questions and counts pieces, not millimetres", () => {
    const system = getSystem("ascot")!;
    const priced = priceBom(
      result.lines,
      { extrusionPerM: () => null, componentEach: () => null, glassPerM2: () => null, labourPerHour: () => 80 },
      { aluminium: 2, hardware: 2, glass: 2, labour: 2, gst: 0.15, maxDiscount: 0.2, edgePolishPerM: 0 },
      0,
      "PC1",
    );
    const html = designerView({
      action: "/app/jobs/1/quotes/1/items/1",
      systems: [{ code: "ascot", name: "Ascot", active: 1, completeness: "complete" }],
      fills: [],
      system,
      input,
      description: "Flat then stair",
      manualSell: null,
      result,
      priced,
      editable: true,
      showSell: true,
      showCost: false,
    });
    expect(html).toContain("Add flat section");
    expect(html).toContain("Add stair section");
    expect(html).toContain("Along the rail");
    expect(html).toContain("37.5");
    expect(html).toContain("Double joist");
    expect(html).toContain("Top cap");
    expect(html).toContain(">PRR<");
    expect(html).toContain(">VRE<");
    expect(html).not.toContain(">CRT<");
    expect(html).toContain("Top fix");
    expect(html).toContain("Advanced");
    expect(html).toContain("Join and corner");
    expect(html).not.toContain("s2_length");
    expect(html).not.toContain(">Glass<");
    const bom = html.slice(html.lastIndexOf("<h2>Bill of materials</h2>"));
    expect(bom).not.toContain("across the fleet");
    expect(bom).not.toContain("Confirm before switching");
    expect(html).toContain("Price missing");
    expect(html).not.toContain("no price");
    expect(html).toContain(">2 pcs<");
    expect(html).toContain(" each<");
    expect(html).not.toContain("<th>Cost</th>");
    expect(html).toContain('class="rail raked"');

    const withCosts = designerView({
      action: "/app/jobs/1/quotes/1/items/1",
      systems: [{ code: "ascot", name: "Ascot", active: 1, completeness: "complete" }],
      fills: [],
      system,
      input,
      description: "Flat then stair",
      manualSell: null,
      result,
      priced,
      editable: true,
      showSell: true,
      showCost: true,
    });
    const costBom = withCosts.slice(withCosts.lastIndexOf("<h2>Bill of materials</h2>"));
    expect(costBom).toContain("Pricing note");
    expect(costBom).toContain("across the fleet");
    expect(withCosts).toContain("<th>Cost</th>");
    expect(qtyText(2, "mm")).toBe("2 pcs");
    expect(qtyText(12, "each")).toBe("12 each");
    expect(qtyText(1, "mm")).toBe("1 pc");
  });

  it("pulls a plate-edge measurement back to the post centre before the rail tuck", () => {
    const measured = design(getSystem("ascot")!, {
      ...input,
      startEnd: "post",
      finishEnd: "post",
      sections: [
        { lengthMm: 275, lengthKind: "horizontal", pitchDeg: 0, transitionAfter: "mitre", measure: "centres" },
        { lengthMm: 4535, lengthKind: "slope", pitchDeg: 37.5, measure: "plate_edge" },
      ],
    });
    const plateInset = 115 / 2;
    const centre = 4535 - plateInset;
    const flight = measured.drawing.sections[1];
    expect(flight?.lengthMm).toBeCloseTo(centre, 0);
    expect(flight?.riseMm).toBeCloseTo(centre * Math.sin((37.5 * Math.PI) / 180), 0);
    expect(flight?.pitchDeg).toBeCloseTo(37.5, 2);
    expect(measured.drawing.sections[0]?.lengthMm).toBeCloseTo(275, 0);
    expect(measured.drawing.startLabel).toBe("End post");
    expect(measured.drawing.finishLabel).toBe("End post");
    const caps = measured.lines.filter((item) => item.role === "cap");
    expect(caps).toHaveLength(measured.drawing.sections.length);
    expect(caps.every((cap) => (cap.lengthMm ?? 0) <= 6000)).toBe(true);
    expect(measured.drawing.sections[1]?.bays.length).toBe(Math.ceil(centre / 1250 - 1e-9));
    const svg = renderElevation(measured.drawing);
    expect(svg).toContain("to plate edge");
    expect(svg).toContain("End post");
    expect(svg).toContain('class="rail raked"');
    const walled = design(getSystem("ascot")!, { ...input, startEnd: "wall", finishEnd: "post" });
    expect(walled.lines.some((item) => item.code === "PRCT" && /wall mount/.test(item.description))).toBe(true);
    expect(walled.drawing.startPost).toBe(false);
    expect(walled.lines.find((item) => item.description === "Top rail end cap")?.qty).toBe(1);
  });

  it("puts the Suntory cap 950 mm above the pitch line and the stringer 70 mm up", () => {
    const suntory = design(getSystem("ascot")!, {
      ...input,
      heightMm: 950,
      heightDatum: "cap",
      baseAbovePitchMm: 70,
      fixing: "top",
      substrate: "timber",
      capProfile: "VRE",
      postProfile: "VPH2",
      startEnd: "post",
      finishEnd: "edge",
      plateClearanceMm: 0,
      sections: [
        { lengthMm: 275, lengthKind: "horizontal", pitchDeg: 0, transitionAfter: "mitre", measure: "centres" },
        { lengthMm: 4535, lengthKind: "slope", pitchDeg: -37.5, measure: "centres" },
      ],
    });
    expect(suntory.drawing.capTopMm).toBe(950);
    expect(suntory.drawing.baseAboveMm).toBe(70);
    expect(suntory.drawing.postTopMm).toBe(924);
    expect(suntory.drawing.sections[0]?.pitchDeg).toBeCloseTo(0, 2);
    expect(suntory.drawing.sections[0]?.riseMm).toBe(0);
    expect(suntory.drawing.sections[1]?.pitchDeg).toBeCloseTo(-37.5, 2);
    expect(suntory.drawing.sections[1]?.lengthMm).toBeCloseTo(4535 - 45, 0);
    expect(suntory.drawing.sections[1]!.riseMm).toBeLessThan(0);
    expect(suntory.meta.posts).toBe(5);
    expect(qty(suntory, "VPH2", 842)).toBe(5);
    const square = suntory.lines.find((item) => item.code === "VPH2" && item.description.includes("square"));
    const raked = suntory.lines.find((item) => item.code === "VPH2" && item.description.includes("top cut"));
    expect(square?.qty).toBe(1);
    expect(raked?.qty).toBe(4);
    expect(raked?.endAngle2Deg).toBeCloseTo(37.5, 1);
    expect(qty(suntory, "VRE", 335)).toBe(1);
    expect(qty(suntory, "VRE", 4557)).toBe(1);
    expect(suntory.lines.filter((item) => item.code === "VRE")).toHaveLength(2);
    expect(qty(suntory, "DTS3", 739)).toBeGreaterThan(0);
    expect(suntory.warnings.some((warning) => warning.code === "height-datum" && warning.message.includes("vertical"))).toBe(true);
    expect(suntory.warnings.some((warning) => warning.code === "plate-on-edge" && warning.message.includes("90"))).toBe(true);
    expect(suntory.warnings.some((warning) => warning.code === "straight-rake")).toBe(true);
    expect(suntory.warnings.some((warning) => warning.message.includes("no post"))).toBe(true);
    expect(line(suntory,"DRI2 P",1248)).toMatchObject({ bendMm:335,endAngleDeg:0,endAngle2Deg:0 });
    expect(line(suntory,"VRL3",250)?.landingCentres).toHaveLength(2);
    expect(suntory.drawing.freeRailOverhangMm).toBe(35);
    const svg = renderElevation(suntory.drawing);
    expect(svg).toContain("950 mm to top of cap");
    expect(svg).toContain("70 mm stringer");
    expect(svg).toContain("4535 to stringer end");
    const pitchLines = [...svg.matchAll(/<line class="pitch" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    const rakePitch = pitchLines.find((line) => Math.abs(Number(line[2]) - Number(line[4])) > 1);
    expect(rakePitch).toBeTruthy();
    const pitchAt = (x: number) => {
      const x1 = Number(rakePitch?.[1]);
      const y1 = Number(rakePitch?.[2]);
      const x2 = Number(rakePitch?.[3]);
      const y2 = Number(rakePitch?.[4]);
      return y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
    };
    const flight = [...svg.matchAll(/<polygon class="structure" points="([^"]+)"/g)]
      .map((poly) => poly[1].split(" ").map((pair) => pair.split(",").map(Number)))
      .find((points) => Math.abs(points[0][0] - points[1][0]) > 1000);
    expect(flight?.[0][1]).toBeCloseTo(pitchAt(flight?.[0][0] ?? 0) - 70, 0);
    expect(flight?.[1][1]).toBeCloseTo(pitchAt(flight?.[1][0] ?? 0) - 70, 0);
    const profile = svg.match(/<polygon class="step(?: behind)?" points="([^"]+)"/);
    const housed = (profile?.[1] ?? "").split(" ").map((pair) => pair.split(",").map(Number));
    expect(housed.length).toBeGreaterThan(8);
    for (const [x, y] of housed) {
      if (x! < Number(rakePitch?.[1]) - 1 || x! > Number(rakePitch?.[3]) + 1) continue;
      expect(y).toBeGreaterThanOrEqual(pitchAt(x!) - 0.6);
    }
    expect(svg).toContain("one straight line");
    const rails = [...svg.matchAll(/<line class="rail( raked)?" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    expect(rails).toHaveLength(2);
    expect(svg.match(/class="rail raked"/g)).toHaveLength(1);
    expect(svg.match(/class="cap raked"/g)).toHaveLength(1);
    const flatY1 = Number(rails[0]?.[3]);
    const flatY2 = Number(rails[0]?.[5]);
    const rakeY1 = Number(rails[1]?.[3]);
    const rakeY2 = Number(rails[1]?.[5]);
    expect(flatY1).toBeCloseTo(flatY2, 0);
    expect(rakeY2).toBeGreaterThan(rakeY1);
    const bendX = Number(rails[0]?.[4]);
    const posts = [...svg.matchAll(/<line class="post" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    expect(posts).toHaveLength(5);
    expect(posts.every((post) => Math.abs(Number(post[1]) - bendX) > 2)).toBe(true);
    const rakePosts = posts.filter((post) => Number(post[1]) > bendX + 2);
    const x1 = Number(rails[1]?.[2]);
    const yA = Number(rails[1]?.[3]);
    const x2 = Number(rails[1]?.[4]);
    const yB = Number(rails[1]?.[5]);
    for (const post of rakePosts) {
      const px = Number(post[1]);
      const top = Number(post[4]);
      const onLine = yA + ((yB - yA) * (px - x1)) / (x2 - x1);
      expect(top).toBeCloseTo(onLine, 0);
    }
    const parsed = parseDesignForm({
      height: "950",
      height_to: "cap",
      base_above: "70",
      fixing: "top",
      substrate: "timber",
      cap: "VRE",
      post: "VPH2",
      finish_end: "edge",
      plate_clearance: "0",
      s0_kind: "flat",
      s0_length: "275",
      s0_measure: "centres",
      s0_transition: "mitre",
      s1_kind: "stair",
      s1_length: "4535",
      s1_length_kind: "slope",
      s1_pitch: "37.5",
      s1_down: "1",
    });
    expect(parsed.input.finishEnd).toBe("edge");
    expect(parsed.input.sections[1]?.pitchDeg).toBeCloseTo(-37.5, 2);
    expect(parsed.input.sections[1]?.descends).toBe(true);
  });
});

describe("glass heights from the post top (Matt, 12 Dec 2026)", () => {
  const job = { heightMm: 1000, gapMm: 0, fixing: "top" as const, substrate: "concrete", posts: 3, sections: [{ lengthMm: 2400, pitchDeg: 0, bays: 2 }] };
  it("Avon: glass 7 into the top rail and 7 into the VRL2, for every cap", () => {
    for (const cap of ["VRR", "PRR", "VRE"]) {
      const s = getSystem("avon")!;
      const r = design(s, { ...s.defaults, ...job, capProfile: cap } as any);
      expect(r.lines.find((l) => l.group === "glass")?.heightMm).toBe(898);
    }
  });
  it("Spectra: glass in the post recess, 90 under the post top, on the AIA at 88", () => {
    const s = getSystem("spectra")!;
    const r = design(s, { ...s.defaults, ...job } as any);
    expect(r.lines.find((l) => l.group === "glass")?.heightMm).toBe(820);
    expect(r.lines.find((l) => l.code === "AIR")?.lengthMm).toBe(89);
    expect(r.lines.find((l) => l.code === "AIA")?.lengthMm).toBe(70);
  });
});

describe("glass widths (Matt, 12 Dec 2026)", () => {
  const job = { heightMm: 1000, gapMm: 0, fixing: "top" as const, substrate: "concrete", posts: 2, sections: [{ lengthMm: 1050, pitchDeg: 0, bays: 1 }] };
  it("Spectra glass goes 7.5 into each APS post, less 2 clearance", () => {
    const s = getSystem("spectra")!;
    const r = design(s, { ...s.defaults, ...job, postProfile: "APS" } as any);
    const bay = Number(r.lines.find((l) => l.group === "glass")?.widthMm);
    const avon = design(getSystem("avon")!, { ...getSystem("avon")!.defaults, ...job } as any);
    // Same post centres: Spectra = centres - 50 + 15 - 2, Avon = centres - 50 - 40 - 2.
    expect(bay - Number(avon.lines.find((l) => l.group === "glass")?.widthMm)).toBe(55);
  });
});

describe("print bar", () => {
  it("prints the page and hides itself on paper", async () => {
    const { printBar } = await import("../src/http/views");
    const html = printBar("cutting list");
    expect(html).toContain('onclick="window.print()"');
    expect(html).toContain("Print cutting list");
    expect(html).toContain("noprint");
  });
});

describe("lower rail between plumb posts on a stair", () => {
  it("cuts the same Ascot lower rail for every top rail, and it fits between the posts", () => {
    const s = getSystem("ascot")!;
    for (const capProfile of ["VRR", "PRR", "VRT", "ART", "VRE"]) {
      for (const pitchDeg of [0, 30, 35, 37.5]) {
        const r = design(s, { ...s.defaults, capProfile, postProfile: "VPH2", heightMm: 1000, fixing: "top", substrate: "concrete", posts: 2, sections: [{ lengthMm: 1000, pitchDeg }] } as any);
        const rail = r.lines.find((l) => l.role === "bottomRail")!;
        const cos = Math.cos((pitchDeg * Math.PI) / 180);
        // Along the slope: a 50 wide plumb post takes 50 / cos.
        expect(rail.lengthMm).toBe(Math.round(1000 - 50 / cos));
        // Second way, all level: the rail and one post width make the bay.
        expect(rail.lengthMm! * cos + 50).toBeCloseTo(1000 * cos, 0);
      }
    }
  });
});

describe("one more baluster on a stair when the post gaps are left wide (Matt, 27 Dec 2026)", () => {
  // Level gaps, worked out from the rail that gets cut: first hole, 115 centres, last hole.
  const gaps = (lengthMm: number, pitchDeg: number) => {
    const s = getSystem("ascot")!;
    const r = design(s, { ...s.defaults, capProfile: "VRR", postProfile: "VPH2", heightMm: 1000, fixing: "top", substrate: "concrete", posts: 2, sections: [{ lengthMm, pitchDeg }] } as any);
    const rail = r.lines.find((l) => l.role === "bottomRail")!;
    const cos = Math.cos((pitchDeg * Math.PI) / 180);
    const n = rail.balusterQty!;
    expect(r.lines.filter((l) => l.code === "DTS3").reduce((sum, l) => sum + l.qty, 0)).toBe(n);
    expect(rail.firstCutMm! + (n - 1) * 115 + rail.firstCutEndMm!).toBeCloseTo(rail.lengthMm!, 0);
    return { n, post: Math.round(rail.firstCutMm! * cos - 8), between: Math.round(115 * cos - 16) };
  };
  it("adds one at 1000 centres and 35 degrees", () => {
    expect(gaps(1000, 35)).toEqual({ n: 8, post: 46, between: 78 });
  });
  it("leaves a stair alone when the post gap is close to the others", () => {
    expect(gaps(1200, 37.5)).toEqual({ n: 9, post: 78, between: 75 });
  });
  it("leaves level runs at the fewest that pass", () => {
    expect(gaps(1200, 0)).toEqual({ n: 10, post: 49, between: 99 });
    expect(gaps(1186, 0).n).toBe(9);
  });
  it("sets a stair out to look like the flat it meets", () => {
    const s = getSystem("ascot")!;
    const marks = (flat: number, stair: number, pitchDeg: number) => {
      const r = design(s, { ...s.defaults, capProfile: "VRR", postProfile: "VPH2", heightMm: 1000, fixing: "top", substrate: "concrete", posts: 3, sections: [{ lengthMm: stair, pitchDeg, transitionAfter: "post" }, { lengthMm: flat }] } as any);
      return r.drawing!.sections.map((section) => {
        const cos = Math.cos((section.pitchDeg * Math.PI) / 180);
        const x = section.bays[0]!.infill.map((m) => m.xMm * cos);
        return [Math.round(x[0]! - 33), Math.round(x[1]! - x[0]! - 16), x.length];
      });
    };
    // Flat posts at half the baluster gap: the stair follows, even where 9 on their own would pass.
    expect(marks(1200, 1200, 37.5)).toEqual([[32, 75, 10], [50, 99, 10]]);
    // The flat keeps its 9: matching would take one more, and fewer wins when it is close.
    expect(marks(1186, 1000, 35)).toEqual([[47, 78, 8], [100, 99, 9]]);
  });
  it("matches the faces of a level run that turns corners", () => {
    const s = getSystem("ascot")!;
    const run = (side: number) => design(s, { ...s.defaults, capProfile: "VRR", postProfile: "VPH2", heightMm: 1000, fixing: "top", substrate: "concrete", posts: 2, sections: [{ lengthMm: 2 * side, bays: 2, cornerAfter: true }, { lengthMm: 1180, bays: 1, cornerAfter: true }, { lengthMm: side, bays: 1 }] } as any);
    const count = (r: ReturnType<typeof run>) => r.drawing!.sections.flatMap((section) => section.bays.map((bay) => {
      const x = bay.infill.map((m) => m.xMm);
      // Level sum: post face to post face is the bay less one post.
      expect(x[0]! - 33 + (x.length - 1) * 115 + 16 + (bay.widthMm - x[x.length - 1]! - 33)).toBeCloseTo(bay.widthMm - 50, 5);
      return x.length;
    }));
    // 1180 alone takes 9 and leaves 97 at the posts. Beside faces that leave 50 it takes 10 and leaves 40.
    expect(count(run(1200))).toEqual([10, 10, 10, 10]);
    expect(run(1200).lines.filter((l) => l.code === "DTS3").reduce((sum, l) => sum + l.qty, 0)).toBe(40);
    // Beside faces that leave 65 the gain is small, so it keeps the fewest.
    expect(count(run(1000))).toEqual([8, 8, 9, 8]);
  });
});
