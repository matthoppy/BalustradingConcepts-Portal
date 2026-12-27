import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";

const base = {
  wallEnds: 0,
  plaMm: 0,
  glassLaminated: false,
  glassInterlayer: "none",
  finishGroup: "PC1",
  occupancy: "housing" as const,
  childrenPresent: true,
  edgework: "flat polish",
};

const qty = (r: ReturnType<typeof design>, code: string, length?: number) =>
  r.lines.filter((l) => l.code === code && (length == null || l.lengthMm === length)).reduce((s, l) => s + l.qty, 0);

describe("Windsor to Unex AS.05.06T", () => {
  // 3 bays at 900 centres, 4 VPH2 posts, 1100 high, top fixed on concrete, free posts both ends.
  const r = design(getSystem("windsor")!, {
    ...base, heightMm: 1100, fixing: "top", substrate: "concrete", posts: 4, gapMm: 115,
    capProfile: "VRR", postProfile: "VPH2", glassCode: "", glassThicknessMm: 0, sections: [{ lengthMm: 2700 }],
  });

  it("cuts lower and mid rail to the post faces, with a DIAP in the mid rail only", () => {
    const lower = r.lines.filter((l) => l.code === "VRL3 PU");
    // Second way: 1200 centres less half a 50 post at each end = the clear gap.
    const clear = 900 - 50;
    expect(qty(r, "VPH2")).toBe(4);
    expect(lower.every((l) => l.lengthMm === clear)).toBe(true);
    expect(qty(r, "VRL3 PU", clear)).toBe(3); // lower rail, 3 panels
    expect(qty(r, "VRL3", clear)).toBe(3); // mid rail, plain: the balusters screw to the DIA inside it
    expect(qty(r, "DIAP", clear)).toBe(3);
  });

  it("gives the same first hole for the lower rail and the DIA", () => {
    for (const code of ["VRL3 PU", "DIAP"]) {
      const l = r.lines.find((x) => x.code === code)!;
      expect(l.holeSpacingMm).toBe(115);
      // Second way: hole to end, 6 pitches, hole to end = the 850 rail.
      expect(l.firstCutMm).toBe(80);
      expect(l.firstCutMm! + 6 * 115 + l.firstCutEndMm!).toBe(850);
      expect(l.balusterQty).toBe(7);
    }
  });

  it("keeps every level gap under 100 on the flat and on a stair", () => {
    // 1200 centres: 10 balusters leave 49.5 at each post. 9 would leave 107.
    // 1000 along a 35 degree stair: 819.2 level less a 50 post = 769.2. 7 balusters at 94.2 level centres leave 94 at each post against 78 between, so an 8th goes in and leaves 47.
    for (const [lengthMm, pitchDeg, count, atPost] of [[1200, 0, 10, 49.5], [1000, 35, 8, 46.9]] as const) {
      const d = design(getSystem("windsor")!, { ...base, heightMm: 1000, fixing: "top", substrate: "concrete", posts: 2, gapMm: 115, capProfile: "VRR", postProfile: "VPH2", glassCode: "", glassThicknessMm: 0, sections: [{ lengthMm, pitchDeg }] });
      const cos = Math.cos((pitchDeg * Math.PI) / 180);
      const at = d.drawing!.sections[0]!.bays[0]!.infill.map((m) => m.xMm * cos);
      expect(at).toHaveLength(count);
      expect(at[0]! - 8 - 25).toBeCloseTo(atPost, 0);
      expect(lengthMm * cos - at[at.length - 1]! - 8 - 25).toBeCloseTo(atPost, 0);
      // One fewer would open the post gaps past 100, or on the stair clearly past the gaps between balusters.
      expect(atPost + (115 * cos) / 2).toBeGreaterThan(pitchDeg ? 115 * cos - 16 + 10 : 100);
      // The lower rail fits between the plumb posts, measured along the slope.
      expect(d.lines.find((l) => l.role === "bottomRail")!.lengthMm).toBe(Math.round(lengthMm - 50 / cos));
    }
  });

  it("joins the inner top rail over the post centres", () => {
    const drh = r.lines.filter((l) => l.code === "DRH");
    expect(qty(r, "DRH", 937)).toBe(2); // end bays: 900 + 40 - 3
    expect(qty(r, "DRH", 897)).toBe(1);
    // Second way: the pieces and two 3 gaps, plus 11.5 at each end, make the top rail.
    const cap = r.lines.find((l) => l.role === "cap")!.lengthMm!;
    expect(cap).toBe(2700 + 2 * 50);
    expect(drh.reduce((n, l) => n + l.lengthMm! * l.qty, 0) + 2 * 3 + 2 * 11.5).toBe(cap);
  });

  it("counts the AS.05.06T hardware", () => {
    expect(qty(r, "ANGG")).toBe(12); // 4 a panel
    expect(qty(r, "SCREW-10G-PAN")).toBe(24); // 2 a connector
    expect(qty(r, "SCREW-10G-CSK-25")).toBe(16); // 4 a post
    expect(qty(r, "FS4-4")).toBe(3 * 2 * 2); // 900 bay: a pair near each end
    const bal = qty(r, "DTS3");
    expect(bal).toBeGreaterThan(0);
    expect(qty(r, "SCREW-6G-CSK")).toBe(2 * bal);
    // Balusters and gaps fill the clear opening: n x 16 + (n + 1) gaps, each gap under 100.
    const perBay = bal / 3;
    const gap = (850 - perBay * 16) / (perBay + 1);
    expect(gap).toBeLessThan(100);
  });
});

describe("Windsor heights to Unex VD.05 (NZBAL-A12.0)", () => {
  const at = (heightMm: number, capProfile: string, more = {}) => design(getSystem("windsor")!, {
    ...base, heightMm, fixing: "top", substrate: "concrete", posts: 4, gapMm: 115,
    capProfile, postProfile: "VPH2", glassCode: "", glassThicknessMm: 0, sections: [{ lengthMm: 2700 }], ...more,
  });
  const cut = (r: ReturnType<typeof design>, code: string) => [...new Set(r.lines.filter((l) => l.code === code).map((l) => l.lengthMm))];

  // Post height and baluster height at 1000 / 1100 / 1200, as printed.
  it.each([
    ["VRT", [950, 1050, 1150], [724, 824, 924], 38],
    ["ART", [962, 1062, 1162], [736, 836, 936], 26],
    ["PRR", [964, 1064, 1164], [738, 838, 938], 24],
    ["VRE", [962, 1062, 1162], [736, 836, 936], 26],
    ["VRR", [958, 1058, 1158], [732, 832, 932], 30],
  ] as const)("matches the printed table for %s", (cap, posts, balusters, rail) => {
    [1000, 1100, 1200].forEach((height, i) => {
      const r = at(height, cap);
      expect(cut(r, "VPH2")).toEqual([posts[i]]);
      expect(cut(r, "DTS3")).toEqual([balusters[i]]);
      // Second way, up from the deck: gap, lower rail 28, baluster, mid rail 28 less the 4 it goes in, space, top rail.
      expect(87 + 28 + balusters[i]! + 24 + 99 + rail).toBe(height);
      expect(12 + posts[i]! + rail).toBe(height);
    });
  });

  it("reads the height as overall whatever was saved, and draws the mid rail", () => {
    const r = at(1000, "VRR", { heightDatum: "post" });
    expect(cut(r, "DTS3")).toEqual([732]);
    expect(r.drawing).toMatchObject({ postTopMm: 970, capTopMm: 1000, midRailDownMm: 99, underspaceMm: 87 });
    expect(r.lines.some((l) => /HOLD/.test(`${l.description} ${l.notes ?? ""}`))).toBe(false);
  });

  it("holds the baluster on a slope", () => {
    const r = at(1000, "VRR", { sections: [{ lengthMm: 2700, pitchDeg: 35 }] });
    const bal = r.lines.filter((l) => l.code === "DTS3");
    expect(bal.length).toBeGreaterThan(0);
    expect(bal.every((l) => l.description.includes("HOLD"))).toBe(true);
  });
});

describe("Spectra inner top rail", () => {
  it("joins over the post centres and adds up to the top rail", () => {
    const s = getSystem("spectra")!;
    // The live systems row still holds the old seeded 42, which must not come back.
    const stored = mergeStoredSystem({ ...s, parameters: { ...SEEDED_PARAMETERS.spectra!.parameters } }, s);
    const rails = (sectionMm: number, posts: number, more = {}) => {
      const d = design(stored, { ...s.defaults, posts, sections: [{ lengthMm: sectionMm, ...more }] } as never);
      return { drh: d.lines.filter((l) => l.code === "DRH").map((l) => [l.lengthMm!, l.qty]), cap: d.lines.find((l) => l.role === "cap")!.lengthMm! };
    };
    const three = rails(3600, 4);
    expect(three).toEqual({ drh: [[1237, 2], [1197, 1]], cap: 3700 });
    // Pieces, a 3 gap at each joint and 11.5 short at each end.
    expect(three.drh.reduce((n, [mm, qty]) => n + mm! * qty!, 0) + 2 * 3 + 2 * 11.5).toBe(three.cap);
    const slope = rails(2400, 3, { pitchDeg: 30 });
    expect(slope.drh.reduce((n, [mm, qty]) => n + mm! * qty!, 0) + 3 + 2 * 11.5).toBe(slope.cap);
  });
});

describe("Spectra end posts", () => {
  const r = design(getSystem("spectra")!, {
    ...base, heightMm: 1000, fixing: "face", substrate: "timber", posts: 3, gapMm: 0,
    capProfile: "VRR", postProfile: "APS", glassCode: "08CLTGH", glassThicknessMm: 8, sections: [{ lengthMm: 2400 }],
  });
  it("adds a full-height AIR in each end post's open recess and face-fix coach screws", () => {
    expect(qty(r, "AIR", 1000)).toBe(2);
    expect(qty(r, "BCSM608165")).toBe(12);
    const glass = r.lines.find((l) => l.group === "glass");
    expect(glass?.heightMm).toBe(1000 - 88 - 90 - 2);
  });
});

import { spanMax } from "../src/designer/spans";
import { fixingMax, fixingSpecsFor } from "../src/designer/fixings";

describe("Vetro to Unex NZBAL-C12.0", () => {
  const input = {
    ...base, heightMm: 1000, fixing: "face" as const, substrate: "timber", posts: 3, gapMm: 0,
    capProfile: "", postProfile: "APS", glassCode: "12EVA", glassThicknessMm: 12, sections: [{ lengthMm: 2400 }],
    loadingClass: "N07" as const, windSpeedMs: 50,
  };
  it("reads SS.35.00 by post and glass", () => {
    expect(spanMax("vetro", input)).toMatchObject({ ok: true, maxMm: 1390 });
    expect(spanMax("vetro", { ...input, postProfile: "APE", glassThicknessMm: 15 })).toMatchObject({ ok: true, maxMm: 1770 });
    // 1.05 m is half way between 1.26 and 1.39 at 1.1 and 1.0.
    expect(spanMax("vetro", { ...input, heightMm: 1050 })).toMatchObject({ ok: true, maxMm: Math.round((1.39 + 1.26) / 2 * 1000) });
  });
  it("offers the Vetro-only fixing pages only on Vetro and reads them", () => {
    expect(fixingSpecsFor("vetro").some((f) => f.id === "vetro-timber-side")).toBe(true);
    expect(fixingSpecsFor("spectra").some((f) => f.id === "vetro-timber-side")).toBe(false);
    expect(fixingMax({ ...input, fixingSpec: "vetro-timber-side", fixingDetail: "190" } as any, "vetro")).toMatchObject({ ok: true, maxMm: 1390 });
    expect(fixingMax({ ...input, fixingSpec: "vetro-timber-side", fixingDetail: "140" } as any, "vetro")).toMatchObject({ ok: true, maxMm: 970 });
    expect(fixingMax({ ...input, fixingSpec: "vetro-timber-side" } as any, "spectra").ok).toBe(false);
    expect(fixingMax({ ...input, fixingSpec: "vetro-dkg2", fixingDetail: "150", heightMm: 1100 } as any, "vetro").ok).toBe(false);
  });
  it("adds the AS.35.00 parts", () => {
    const r = design(getSystem("vetro")!, input as any);
    expect(qty(r, "ACPR")).toBe(3);
    expect(qty(r, "AKS2")).toBe(4);
    expect(qty(r, "SRG40")).toBeCloseTo(2 * 2 * 912 / 1000, 2);
    expect(qty(r, "TASV60C")).toBe(1); // 3.65 m of edge
  });
  it("cuts to VD.35.00", () => {
    const r = design(getSystem("vetro")!, { ...input, fixing: "top", substrate: "concrete" } as any);
    const glass = r.lines.find((l) => l.group === "glass");
    expect(glass?.heightMm).toBe(912); // H - U
    // Second way: 1200 centres, less a 50 APS, plus 16 into each recess, less 2 clearance.
    expect(glass?.widthMm).toBe(1200 - 50 + 2 * 16 - 2);
    expect(qty(r, "APS", 990)).toBe(3); // H + TE - 12
    expect(qty(r, "AIA", 70)).toBe(4); // U - 18, two a panel
  });
  it("warns on the DKG2 bracket height", () => {
    const codes = (fixingSpec?: string) => design(getSystem("vetro")!, { ...input, fixingSpec } as any).warnings.map((w) => w.code);
    expect(codes("vetro-dkg2-res")).toContain("vetro-dkg2-height");
    expect(codes("vetro-timber-side")).not.toContain("vetro-dkg2-height");
  });
  it("uses the stair glass support kit on a rake (p155)", () => {
    const flat = design(getSystem("vetro")!, input as any);
    expect(qty(flat, "AKS2")).toBe(4);
    expect(qty(flat, "AAPS")).toBe(3); // side fix blank, p154
    const stair = design(getSystem("vetro")!, { ...input, sections: [{ lengthMm: 2400, pitchDeg: 35, lengthKind: "slope", bays: 2 }] } as any);
    expect(qty(stair, "AKSVS.BK")).toBe(4);
    expect(qty(stair, "AKS2")).toBe(0);
  });
});

describe("Topline to Unex NZBAL-E13.0", () => {
  it("draws the fin between the top rail and the mounting rail, and adds up to the overall height", () => {
    const system = getSystem("topline")!;
    for (const heightDatum of ["post", "cap"]) {
      const r = design(system, { ...system.defaults, heightMm: 1000, heightDatum, sections: [{ lengthMm: 3000 }] } as any);
      const fin = r.lines.find((l) => l.ruleId === "top-fin")!.lengthMm!;
      expect(fin).toBe(962);
      expect(r.drawing.sections[0]!.bays[0]!.infill[0]!.lengthMm).toBe(fin);
      expect(16 + fin + r.drawing.mountRailMm!).toBe(r.drawing.capTopMm);
      expect(r.drawing.capTopMm).toBe(1000);
    }
  });

  const input = {
    ...base, heightMm: 1000, gapMm: 100, fixing: "top" as const, posts: 0, wallEnds: 0, capProfile: "CRT", postProfile: "",
    glassCode: "", glassThicknessMm: 0, substrate: "concrete", sections: [{ lengthMm: 3000 }], startEnd: "open", finishEnd: "open",
  };
  it("concrete, 1000 high, 3000 run", () => {
    const r = design(getSystem("topline")!, input as any);
    const fins = qty(r, "CTL", 962); // VD.74.15T: H - 38
    expect(fins).toBe(29);
    expect(qty(r, "CSL")).toBe(0); // none at 1.0 m
    // Rows: gaps 1, 2, 27, 28 plus every 2nd gap 4..26 = 4 + 12.
    expect(qty(r, "PK075-090BTW")).toBe(16);
    expect(qty(r, "NTDM610")).toBe(16);
    expect(qty(r, "TEC5")).toBe(1);
    expect(qty(r, "CBBN75", 2975)).toBe(1);
    expect(qty(r, "FV10-19.T1")).toBe(2 * fins);
    expect(qty(r, "FVHT10-50.T1")).toBe(2 * fins);
    expect(qty(r, "FS4-4")).toBe(8); // pairs at 150, 1150, 2150, 2850
    expect(qty(r, "CCT")).toBe(2);
  });
  it("timber, 1200 high, wall at the start", () => {
    const r = design(getSystem("topline")!, { ...input, heightMm: 1200, gapMm: 75, substrate: "double_joist", startEnd: "wall" } as any);
    const ctl = qty(r, "CTL", 1162);
    const csl = qty(r, "CSL", 1162);
    expect(csl).toBe(4); // 4 solid fins at the one free end
    const gaps = ctl + csl - 1;
    // Second way: rows at gaps 1, 2, g-1, g and every 3rd gap from 5.
    let rows = 0;
    for (let g = 1; g <= gaps; g++) if (g <= 2 || g >= gaps - 1 || (g > 2 && (g - 2) % 3 === 0 && g < gaps - 1)) rows++;
    expect(qty(r, "PK090-100BTJ")).toBe(rows);
    expect(qty(r, "BCSM608165")).toBe(2 * rows);
    expect(qty(r, "CBBN90")).toBe(1);
    expect(qty(r, "CBBN75")).toBe(0);
    expect(qty(r, "CWT")).toBe(1);
    expect(qty(r, "CCT")).toBe(1);
    expect(qty(r, "CCL")).toBe(0);
  });
});

import { mergeStoredSystem } from "../src/http/calc";
import { SEEDED_PARAMETERS } from "../src/http/seed-params";
describe("stored systems rows", () => {
  it("a seeded row does not hide catalogue changes, a real edit is kept", () => {
    const vetro = getSystem("vetro")!;
    const seededVetro = { ...vetro, completeness: "partial", parameters: { ...SEEDED_PARAMETERS.vetro!.parameters } } as any;
    const merged = mergeStoredSystem(seededVetro, vetro);
    expect(merged.parameters.underspace).toBe(88); // VD.35.00, not the seeded 68
    expect(merged.completeness).toBe(vetro.completeness);
    const ascot = getSystem("ascot")!;
    const editedAscot = { ...ascot, parameters: { ...SEEDED_PARAMETERS.ascot!.parameters, capDeduct: 30 } } as any;
    expect(mergeStoredSystem(editedAscot, ascot).parameters.capDeduct).toBe(30);
    const topline = getSystem("topline")!;
    expect(mergeStoredSystem({ ...topline, parameters: { ...SEEDED_PARAMETERS.topline!.parameters } } as any, topline).parameters.finDrop).toBe(38);
    // Saved from the systems page: only parameterEdits count.
    expect(mergeStoredSystem({ ...topline, parameters: { finDrop: 8 }, parameterEdits: {} } as any, topline).parameters.finDrop).toBe(38);
    expect(mergeStoredSystem({ ...topline, parameters: { finDrop: 8 }, parameterEdits: { finDrop: 30 } } as any, topline).parameters.finDrop).toBe(30);
  });
});
