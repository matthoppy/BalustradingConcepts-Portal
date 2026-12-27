import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { spanMax } from "../src/designer/spans";
import { renderElevation } from "../src/designer/svg";
import type { DesignInput } from "../src/designer/types";

const vetro = getSystem("vetro")!;
const input: DesignInput = {
  ...(vetro.defaults as DesignInput),
  heightMm: 1000,
  fixing: "top",
  substrate: "concrete",
  postProfile: "APS",
  glassCode: "012 TGH",
  glassThicknessMm: 12,
  glassLaminated: false,
  sideRail: true,
  sections: [{ lengthMm: 3000 }],
};
const run = (o: Partial<DesignInput> = {}) => design(vetro, { ...input, ...o });
const qty = (r: ReturnType<typeof run>, code: string) => r.lines.filter((l) => l.code === code).reduce((sum, l) => sum + l.qty, 0);
const codes = (r: ReturnType<typeof run>) => r.warnings.map((w) => w.code);

describe("Vetro with the VRE side rail (Unex AS.35.08S, VD.35.08S, SS.35.08S)", () => {
  it("adds the rail parts, holds the rail lengths and leaves the posts and glass alone", () => {
    const side = run();
    const plain = run({ sideRail: false });
    expect(qty(side, "APS")).toBe(4);
    // A bracket on each post, 2 screws a bracket, an end cap each end, rivet pairs at 1000 max over 2700: 4 pairs.
    expect(["LBWN.P1", "LBWN.PF", "FV10-19TR.T1", "VECT", "FS4-4B", "TASV60C"].map((code) => qty(side, code))).toEqual([4, 0, 8, 2, 8, 0]);
    expect(["LBWN.P1", "VRE", "DRH", "VECT"].map((code) => qty(plain, code))).toEqual([0, 0, 0, 0]);
    expect(qty(plain, "TASV60C")).toBeGreaterThan(0);
    expect(side.lines.filter((l) => /HOLD, DON'T CUT/.test(l.description)).map((l) => l.code).sort()).toEqual(["DRH", "VRE"]);
    for (const code of ["APS", "AIA"]) {
      const cut = (r: typeof side) => r.lines.filter((l) => l.code === code).map((l) => [l.lengthMm, l.qty]);
      expect(cut(side)).toEqual(cut(plain));
    }
    // VD.35.08S typical values at 1000: post 990, insert 70, glass 912.
    expect(side.lines.find((l) => l.code === "APS")!.lengthMm).toBe(990);
    expect(side.lines.find((l) => l.code === "AIA")!.lengthMm).toBe(70);
    expect(side.lines.find((l) => l.group === "glass")!.heightMm).toBe(912);
    expect(qty(run({ finishGroup: "MILL" }), "LBWN.PF")).toBe(4);
  });

  it("checks post centres against its own table and wants toughened glass", () => {
    const at = (o: Partial<DesignInput>) => spanMax("vetro", { ...input, loadingClass: "N07", windSpeedMs: 50, ...o });
    expect(at({})).toMatchObject({ ok: true, maxMm: 1130, spec: "SS.35.08S" });
    expect(at({ heightMm: 1200, windSpeedMs: 64 })).toMatchObject({ maxMm: 640 });
    expect(at({ heightMm: 1200, loadingClass: "NPF", windSpeedMs: 44 })).toMatchObject({ maxMm: 1300 });
    expect(at({ postProfile: "APE", glassThicknessMm: 15, heightMm: 1200, windSpeedMs: 56 })).toMatchObject({ maxMm: 1120 });
    expect(at({ loadingClass: "N03R" })).toMatchObject({ maxMm: 1330 });
    expect(at({ postProfile: "APE", glassThicknessMm: 10 }).ok).toBe(false);
    expect(at({ sideRail: false })).toMatchObject({ spec: "SS.35.00" });
    expect(codes(run())).toContain("vetro-side-rail");
    expect(codes(run())).not.toContain("vetro-side-glass");
    expect(codes(run())).not.toContain("vetro-corner");
    expect(codes(run({ sections: [{ lengthMm: 2000, cornerAfter: true }, { lengthMm: 1000 }] }))).toContain("vetro-corner");
    expect(codes(run({ glassLaminated: true, glassThicknessMm: 13.2 }))).toContain("vetro-side-glass");
  });

  it("takes EVA or SentryGlas laminated glass when there is no rail", () => {
    const glass = (glassInterlayer: string, glassThicknessMm: number, glassLaminated = true, postProfile = "APS") => codes(run({ sideRail: false, glassLaminated, glassInterlayer, glassThicknessMm, postProfile })).includes("vetro-laminate");
    expect([glass("EVA", 11.2), glass("EVA", 13.52), glass("SGP", 13.2)]).toEqual([false, false, false]);
    expect([glass("none", 12, false), glass("PVB", 13.2), glass("EVA", 8.8), glass("EVA", 11.2, true, "APE")]).toEqual([true, true, true, true]);
  });

  it("draws no top rail, the posts past the glass and the side rail level with its top", () => {
    const plain = run({ sideRail: false });
    const side = run();
    expect(plain.drawing).toMatchObject({ openTopMm: 1000, postTopMm: 1002, capTopMm: 1015 });
    expect(side.drawing.sideRailTopMm).toBe(1000);
    expect(renderElevation(plain.drawing)).toContain("1000 mm to top of glass");
    expect(renderElevation(plain.drawing)).not.toContain("side-bracket\"");
    expect(renderElevation(side.drawing).match(/class="cap side-bracket"/g)).toHaveLength(4);
    // Nothing to fix to a wall when there is no rail.
    expect(qty(run({ sideRail: false, finishEnd: "wall" }), "PRWT")).toBe(0);
  });
});
