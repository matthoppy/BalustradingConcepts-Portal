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

  it("cuts lower and mid rail to the post faces, with a DIAP in each", () => {
    const lower = r.lines.filter((l) => l.code === "VRL3 PU");
    // Second way: 1200 centres less half a 50 post at each end = the clear gap.
    const clear = 900 - 50;
    expect(qty(r, "VPH2")).toBe(4);
    expect(lower.every((l) => l.lengthMm === clear)).toBe(true);
    expect(qty(r, "VRL3 PU")).toBe(6); // lower + mid, 3 panels
    expect(qty(r, "DIAP", clear)).toBe(6);
    expect(r.lines.find((l) => l.code === "DTS3")?.notes).toContain("HOLD");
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
