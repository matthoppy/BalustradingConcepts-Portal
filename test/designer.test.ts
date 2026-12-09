import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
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
    expect(qty(result, "VPH2", 963)).toBe(5);
    expect(qty(result, "PRR", 3860)).toBe(1);
    expect(qty(result, "VRL3", 885)).toBe(4);
    expect(qty(result, "PZT", 933)).toBe(2);
    expect(qty(result, "PZT", 993)).toBe(2);
    expect(qty(result, "AIR")).toBe(8);
    const glass = result.lines.find((item) => item.group === "glass");
    expect(glass?.widthMm).toBe(825);
    expect(glass?.heightMm).toBe(914);
    expect(glass?.qty).toBe(4);
  });

  it("matches the hardware predictions and prices glass by the metre rules", () => {
    expect(qty(result, "BSLR")).toBe(5);
    expect(qty(result, "SDSM610150")).toBe(10);
    expect(qty(result, "NTDM610")).toBe(10);
    expect(qty(result, "WASHER-M10")).toBe(10);
    expect(qty(result, "ANGG")).toBe(8);
    expect(qty(result, "PRCT")).toBe(2);
    expect(qty(result, "SWL6")).toBe(3.54);
    expect(qty(result, "SRG40")).toBe(3.54);
    expect(qty(result, "SRD")).toBe(7.7);
    expect(qty(result, "EWORK-FP")).toBe(7.31);
    expect(qty(result, "SCREW-8G-PAN")).toBe(16);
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

describe("Ascot worked example, item 242926", () => {
  const result = design(getSystem("ascot")!, {
    ...base,
    heightMm: 1100,
    fixing: "top",
    substrate: "double_joist",
    posts: 3,
    capProfile: "VRE",
    postProfile: "VPE",
    glassCode: "",
    glassThicknessMm: 0,
    sections: [{ lengthMm: 2100 }],
  });

  it("matches the fleet rules, including the DRI2 deduction V6 did not use on this job", () => {
    expect(qty(result, "VPE", 1062)).toBe(3);
    expect(qty(result, "VRE", 2060)).toBe(1);
    expect(qty(result, "DRI2 P", 1008)).toBe(2);
    expect(qty(result, "VRL3 PU", 920)).toBe(2);
    expect(qty(result, "DTS3", 983)).toBe(16);
    expect(qty(result, "BSMB")).toBe(3);
    expect(qty(result, "BCSM608165")).toBe(12);
    expect(qty(result, "SCREW-6G-CSK")).toBe(32);
    expect(qty(result, "VECT")).toBe(2);
    expect(qty(result, "ANGG")).toBe(4);
    expect(line(result, "FAB")?.qty).toBe(107);
    expect(line(result, "INSTALL")?.qty).toBe(118);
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
    expect(qty(result, "VRE", 1180)).toBe(2);
    expect(qty(result, "VRE", 1800)).toBe(1);
    const flightRail = line(result, "VRE", 1800);
    expect(flightRail?.endAngleDeg).toBeCloseTo(36.87, 2);
    expect(flightRail?.endAngle2Deg).toBeCloseTo(36.87, 2);
    expect(qty(result, "VRL3 PU", 1070)).toBe(2);
    expect(qty(result, "VRL3 PU", 770)).toBe(2);
    expect(line(result, "VRL3 PU", 770)?.endAngleDeg).toBeCloseTo(36.87, 2);
    expect(qty(result, "DTS3", 783)).toBe(30);
    const rakedFins = result.lines.find((item) => item.code === "DTS3" && item.endAngleDeg && item.endAngleDeg > 1);
    expect(rakedFins?.qty).toBe(12);
    expect(rakedFins?.lengthMm).toBe(783);
    const squarePosts = result.lines.find((item) => item.code === "VPE" && item.description.includes("square"));
    const rakedPosts = result.lines.find((item) => item.code === "VPE" && item.description.includes("top cut"));
    expect(squarePosts?.qty).toBe(2);
    expect(rakedPosts?.qty).toBe(3);
    expect(rakedPosts?.endAngleDeg).toBe(0);
    expect(rakedPosts?.endAngle2Deg).toBeCloseTo(36.87, 2);
    expect(rakedPosts?.lengthMm).toBe(862);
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
    expect(svg).toContain("H 900 mm from pitch line");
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
    expect(pane.widthMm).toBe(850);
    expect(pane.heightMm).toBe(914);
    expect(pane.pitchDeg).toBe(32);
    const rad = (32 * Math.PI) / 180;
    expect(pane.outline[1]?.x).toBeCloseTo(850 * Math.cos(rad), 1);
    expect(pane.outline[1]?.y).toBeCloseTo(850 * Math.sin(rad), 1);
    expect(pane.outline[3]).toEqual({ x: 0, y: 914 });
    const dxf = paneToDxf(pane, "BC-00001_P1");
    expect(dxf).toContain("\nCUT\n");
    expect(dxf).toContain("\nHOLES\n");
    expect(dxf).toContain("\nCUTOUTS\n");
    expect(dxf).toContain("\nTEXT\n");
    expect(dxf).toContain(String(Math.round(pane.outline[1]!.x * 100) / 100));
    const pdf = Buffer.from(glassOrderPdf({ jobNumber: "BC-00001", orderDate: "2026-12-09", panes: result.panes }));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("BC-00001");
    expect(pdf.toString("latin1")).toContain("850");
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
    expect(qty(result, "VPH2", 975)).toBe(3);
    expect(qty(result, "PRR", 2360)).toBe(1);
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
      sections: [{ lengthMm: 3000 }],
    });
    expect(wide.warnings.some((warning) => warning.code === "post-spacing" && warning.message.includes("placeholder"))).toBe(true);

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
