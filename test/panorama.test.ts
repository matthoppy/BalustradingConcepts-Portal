import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { clampCentres, clampLimit } from "../src/designer/panorama";
import { renderElevation } from "../src/designer/svg";
import type { DesignInput } from "../src/designer/types";

const s = getSystem("panorama")!;
const run = (o: Partial<DesignInput>) => design(s, { ...s.defaults, loadingClass: "N07", windSpeedMs: 50, substrate: "concrete", sections: [{ lengthMm: 3600 }], ...o } as DesignInput);
const glass = (r: ReturnType<typeof run>) => r.lines.filter((l) => l.group === "glass");
const qty = (r: ReturnType<typeof run>, code: string) => r.lines.filter((l) => l.code === code).reduce((n, l) => n + l.qty, 0);

describe("Panorama to Unex NZBAL-D13.0 (Matt's photos, 27 Dec 2026)", () => {
  it("cuts the glass to VD.61: 98 into the channel, 12 off under a VRE top rail", () => {
    for (const heightMm of [1000, 1100, 1200]) {
      expect(glass(run({ heightMm }))[0]).toMatchObject({ widthMm: 1787, heightMm: heightMm + 98, qty: 2 });
      expect(glass(run({ heightMm, capProfile: "VRE" }))[0]!.heightMm).toBe(heightMm + 86);
    }
  });
  it("adds the panes and the 20 gaps back up to the run", () => {
    const g = glass(run({}))[0]!;
    expect(g.widthMm! * g.qty + 20 * (g.qty - 1) + 2 * 3).toBe(3600);
  });
  it("sets clamps 200 in from each end, then even, inside the Unex centres", () => {
    expect(clampCentres(1794, 400)).toEqual([200, 548.5, 897, 1245.5, 1594]);
    const r = run({});
    expect(qty(r, "AGS-13-020C")).toBe(10);
    expect(qty(r, "FE12-150")).toBe(10);
    expect(qty(run({ substrate: "timber" }), "AGS-13-020D")).toBe(10);
    expect(qty(run({ substrate: "timber" }), "FCP8-165")).toBe(20);
    expect(qty(run({ substrate: "steel" }), "FB12-40")).toBe(10);
  });
  it("tells the workshop where the clamps land on the channel", () => {
    const at = run({}).lines.find((l) => l.code === "ABS150-13R")!.clampsMm!;
    expect(at).toEqual([203, 549.8, 896.5, 1243.3, 1590, 2010, 2356.8, 2703.5, 3050.3, 3397]);
    // Second way: the last clamp is as far from its end as the first.
    expect(3600 - at[at.length - 1]!).toBe(at[0]);
  });
  it("marks glass that must not be ordered, and calls SentryGlas laminated", () => {
    expect(run({}).panes.every((p) => !p.hold && p.laminated && p.interlayer === "SGP")).toBe(true);
    expect(run({ sideRail: true }).panes.every((p) => p.hold)).toBe(true);
    expect(run({ substrate: "timber" }).panes.every((p) => !p.hold && /flush/.test(p.note ?? ""))).toBe(true);
    expect(run({ substrate: "timber", baseAbovePitchMm: 4 }).panes.every((p) => !p.note)).toBe(true);
  });
  it("reads the clamp tables and rounds the wind up", () => {
    const at = (o: Partial<DesignInput>) => clampLimit({ ...s.defaults, loadingClass: "N07", ...o } as DesignInput);
    expect(at({ heightMm: 1000, windSpeedMs: 57 }).maxMm).toBe(360);
    expect(at({ heightMm: 1200, windSpeedMs: 52 }).maxMm).toBe(380);
    expect(at({ heightMm: 1200, windSpeedMs: 52, capProfile: "VRE" }).maxMm).toBe(360);
    expect(at({ heightMm: 1100, windSpeedMs: 62 }).known).toBe(false);
    expect(at({ heightMm: 1000 })).toMatchObject({ maxMm: 300, known: false });
  });
  it("holds the glass where Unex has no height or the corner is not worked out", () => {
    const held = (r: ReturnType<typeof run>) => glass(r).every((l) => /HOLD/.test(l.description));
    expect(held(run({}))).toBe(false);
    expect(held(run({ sideRail: true }))).toBe(true);
    expect(held(run({ capProfile: "PRR" }))).toBe(true);
    const skew = run({ sections: [{ lengthMm: 1800, cornerAfter: true, cornerDeg: 45 }, { lengthMm: 1800 }] });
    expect(held(skew)).toBe(true);
  });
  it("measures the glass from the top of the channel, wherever that is against FFL", () => {
    expect(glass(run({ substrate: "timber" }))[0]!.heightMm).toBe(1098);
    expect(glass(run({ baseAbovePitchMm: 40 }))[0]!.heightMm).toBe(960 + 98);
    expect(glass(run({ baseAbovePitchMm: -30, capProfile: "VRE" }))[0]!.heightMm).toBe(1030 + 98 - 12);
  });
  it("runs one pane past the other at a corner, 20 clear", () => {
    // Steel: nothing behind the channel, so the glass centreline is 34 out. 13.52 glass.
    for (const cornerThrough of ["this", "next"] as const) {
      const r = run({ substrate: "steel", sections: [{ lengthMm: 1800, cornerAfter: true, cornerThrough }, { lengthMm: 1700 }] });
      const [a, b] = glass(r).map((l) => l.widthMm!);
      // Second way, in plan: the deck corner is 0. Each pane starts 3 in from its free end.
      const endA = -1800 + 3 + a!;
      const endB = -1700 + 3 + b!;
      const outer = 34 + 13.52 / 2;
      const inner = 34 - 13.52 / 2;
      const [long, short] = cornerThrough === "this" ? [endA, endB] : [endB, endA];
      expect(Math.abs(long - outer)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(inner - short - 20)).toBeLessThanOrEqual(0.5);
      expect(r.panes.every((p) => !p.hold)).toBe(true);
      expect(r.lines.some((l) => /HOLD/.test(l.description))).toBe(false);
      expect(r.warnings.some((w) => /silicone filled/.test(w.message))).toBe(true);
    }
  });
  it("mitres the channel and cover at a corner, to the long point", () => {
    const corner = (o: Partial<DesignInput>) => run({ substrate: "steel", startEnd: "wall", finishEnd: "wall", sections: [{ lengthMm: 1800, cornerAfter: true }, { lengthMm: 1700, cornerAfter: true }, { lengthMm: 1500 }], ...o });
    const cuts = (r: ReturnType<typeof run>, code: string) => r.lines.filter((l) => l.code === code).map((l) => [l.lengthMm, l.endAngleDeg ?? 0, l.endAngle2Deg ?? 0]);
    const r = corner({});
    expect(cuts(r, "ABS150-13R")).toEqual([[1836, 0, 45], [1772, 45, 45], [1536, 45, 0]]);
    expect(cuts(r, "AVS150-13")).toEqual([[1870, 0, 45], [1840, 45, 45], [1570, 45, 0]]);
    // Second way: the cover's inside edge is 67 shorter a mitre, which leaves it 3 past the deck corner, on the back channel's face.
    expect(1870 - 67 - 1800).toBe(3);
    // Packing moves every mitre out by itself.
    expect(cuts(corner({ substrate: "concrete" }), "ABS150-13R").map(([mm]) => mm)).toEqual([1848, 1795, 1548]);
    // The last clamp stays 200 from the end of the pane that runs past, 34 + 6.76 over the deck corner.
    const back = r.lines.filter((l) => l.code === "ABS150-13R");
    expect(Math.abs(1800 + 40.76 - back[0]!.clampsMm!.at(-1)! - 200)).toBeLessThan(0.1);
    // On the next piece the pane stops short of the corner: 34 - 6.76 - 20 = 7.24 past, and LEFT is a long point 36 out.
    expect(Math.abs(back[1]!.clampsMm![0]! - (36 - 7.24 + 200))).toBeLessThan(0.1);
    // Rails at a corner are still not worked out.
    expect(corner({ capProfile: "VRE" }).lines.filter((l) => l.code === "VRE" || l.code === "PZT").every((l) => /HOLD/.test(l.description))).toBe(true);
    const skew = run({ sections: [{ lengthMm: 1800, cornerAfter: true, cornerDeg: 45 }, { lengthMm: 1800 }] });
    expect(skew.lines.filter((l) => l.code === "ABS150-13R").every((l) => /HOLD/.test(l.description))).toBe(true);
  });
  it("packs the channel to what Matt uses: nothing on dry timber, EPDM on wet", () => {
    const sections = [{ lengthMm: 1800, cornerAfter: true }, { lengthMm: 1800 }];
    const long = (o: Partial<DesignInput>) => run({ sections, ...o }).lines.find((l) => l.code === "AVS150-13")!.lengthMm;
    const wet = run({ sections, substrate: "triple_joist" });
    expect(long({ substrate: "timber" })).toBe(1870);
    expect(long({ substrate: "triple_joist" })).toBe(1872);
    expect(long({ substrate: "timber", channelPackingMm: 13 })).toBe(1883);
    const packing = ["PK100-120BSY", "FS4-4", "SG120-12", "PK050-120BSV"];
    expect(packing.map((code) => qty(run({ substrate: "timber" }), code))).toEqual([0, 0, 0, 0]);
    // One packer and rivet a clamp. Ten 100 wide pieces of gasket come out of one 1200 strip.
    expect(packing.map((code) => qty(run({}), code))).toEqual([10, 10, 1, 0]);
    expect(qty(run({}), "FE12-150")).toBe(10);
    expect([qty(wet, "EPDM-WASHER"), qty(wet, "EPDM-STRIP")]).toEqual([0, 3.6]);
    const washers = run({ sections, substrate: "triple_joist", channelEpdm: "washer" });
    expect(qty(washers, "EPDM-WASHER")).toBe(qty(washers, "FCP8-165"));
    expect(qty(washers, "EPDM-STRIP")).toBe(0);
    expect(wet.panes.every((p) => /2 off the face/.test(p.note ?? ""))).toBe(true);
  });
  it("shares out equal panes between two corners", () => {
    const r = run({ sections: [{ lengthMm: 1500, cornerAfter: true }, { lengthMm: 3600, cornerAfter: true }, { lengthMm: 1500 }] });
    const mid = glass(r).filter((l) => l.qty === 2 || (l.widthMm! > 1700 && l.widthMm! < 1900));
    const total = mid.reduce((sum, l) => sum + l.widthMm! * l.qty, 0);
    // Short of the first corner, past the second: 45.5 is 34 + 11.5 behind the channel on concrete.
    expect(Math.abs(total + 20 - (3600 + (45.5 - 6.76 - 20) + (45.5 + 6.76)))).toBeLessThanOrEqual(1);
  });
  it("offers the Opus S25 link rail with its own parts and limits, glass on HOLD", () => {
    const s25 = { capProfile: "S25", glassCode: "012 TGH", glassThicknessMm: 12 };
    const r = run({ ...s25, startEnd: "wall", finishEnd: "post", sections: [{ lengthMm: 6000, cornerAfter: true }, { lengthMm: 1800 }] });
    expect(qty(r, "S25GR")).toBe(8);
    expect([qty(r, "S25J90-SS"), qty(r, "S25J180-SS"), qty(r, "S25WAL-SS"), qty(r, "S25WAR-SS"), qty(r, "S25EC-SS")]).toEqual([1, 1, 1, 0, 1]);
    // Nothing from the Unex rail comes with it. The only rivets are the packers' own.
    expect(["PZT", "SBC", "TASV60C", "VWT", "VEWT", "VRWT"].map((code) => qty(r, code))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(qty(r, "FS4-4")).toBe(qty(r, "PK100-120BSY"));
    expect(glass(r).every((l) => /HOLD/.test(l.description) && l.widthMm! <= 1900 && l.heightMm === 1000 + 98 - 8)).toBe(true);
    expect(r.lines.filter((l) => l.code === "S25").every((l) => /HOLD/.test(l.description))).toBe(true);
    // 3850 of deck is two panes at the Unex 2000, three at 1900.
    expect(glass(run({ ...s25, sections: [{ lengthMm: 3850 }] })).reduce((n, l) => n + l.qty, 0)).toBe(3);
    const thick = (glassThicknessMm: number) => run({ ...s25, glassThicknessMm }).warnings.some((w) => /12 to 13.5 mm glass/.test(w.message));
    expect([thick(10), thick(12), thick(13.52), thick(15)]).toEqual([true, false, false, true]);
    expect(run({ ...s25, heightMm: 1200 }).warnings.some((w) => /Don't use the S25/.test(w.message))).toBe(true);
  });
  it("draws the channel, the glass foot and every clamp, with no rail line unless there is a rail", () => {
    const svg = renderElevation(run({}).drawing);
    expect(svg.match(/class="clamp"/g)).toHaveLength(10);
    expect(svg).toContain("1000 mm to top of glass");
    expect(svg).not.toContain('class="cap"');
    expect(renderElevation(run({ capProfile: "VRE" }).drawing)).toContain('class="cap"');
  });
});
