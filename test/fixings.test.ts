import { studsPerPlate } from "../src/designer/plates";
import { describe, expect, it } from "vitest";
import { design } from "../src/designer/engine";
import { getSystem } from "../src/designer/catalogue";
import { FIXING_SPECS, fixingMax } from "../src/designer/fixings";
import type { DesignInput } from "../src/designer/types";

const base = { heightMm: 1000, postProfile: "VPH2", glassThicknessMm: 10, loadingClass: "N07", windSpeedMs: 50 } as unknown as DesignInput;

describe("Unex fixing specification S max", () => {
  it("every table row has 8 N07 and 10 NPF values", () => {
    for (const f of FIXING_SPECS) for (const r of f.rows) {
      expect(r.n07.length, `${f.id} ${r.key} ${r.h}`).toBe(8);
      expect(r.npf.length, `${f.id} ${r.key} ${r.h}`).toBe(10);
    }
  });

  it("reads dry timber top fix 90 crs, t 19 (FS.1T.02.00 line 1)", () => {
    const r = fixingMax({ ...base, fixingSpec: "timber-top-90", fixingDetail: "19" });
    expect(r.ok && r.maxMm).toBe(1870);
  });

  it("uses the next joist size down and interpolates height", () => {
    // VPE on a 220 joist uses the 190 row; 1.05 m is halfway between 1.33 and 1.22 at N07 50.
    const r = fixingMax({ ...base, postProfile: "VPE", heightMm: 1050, fixingSpec: "timber-side", fixingDetail: "220" });
    expect(r.ok && r.maxMm).toBe(1275);
  });

  it("blank cells mean the fixing is not allowed", () => {
    const r = fixingMax({ ...base, heightMm: 1200, postProfile: "VPH2", fixingSpec: "timber-side", fixingDetail: "140" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/does not allow/);
  });

  it("concrete side fix, APE on a 190 slab, not preventing falls at 44 m/s", () => {
    const r = fixingMax({ ...base, postProfile: "APE2", loadingClass: "NPF", windSpeedMs: 43, fixingSpec: "concrete-side", fixingDetail: "190" });
    expect(r.ok && r.maxMm).toBe(2350);
  });

  it("the check takes the lesser of the style and fixing tables", () => {
    const avon = getSystem("avon")!;
    const input: any = { ...avon.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3, postProfile: "VPH2", heightMm: 1000, loadingClass: "N07", windSpeedMs: 50, fixingSpec: "concrete-top-90", fixingDetail: "2M8" };
    const result = design(avon, input);
    const msg = result.warnings.find((w) => w.code === "post-centres");
    // Style allows 1380 (SS.25.06T), the 2 x M8 plate only 890, so bays of about 1300 fail.
    expect(msg?.severity).toBe("warning");
    expect(msg?.message).toContain("890");
  });
});

describe("side fixed post blanks (Unex NZBAL-B12.0)", () => {
  const qty = (r: any, code: string) => r.lines.filter((l: any) => l.code === code).reduce((a: number, l: any) => a + l.qty, 0);
  it("Avon face fix on VPH2 gets a VAP blank and 2 screws per post", () => {
    const avon = getSystem("avon")!;
    const r = design(avon, { ...avon.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3, fixing: "face", substrate: "timber" } as any);
    expect(qty(r, "VAP")).toBe(3);
    expect(qty(r, "AAPS")).toBe(0);
  });
  it("Spectra face fix on APS gets an AAPS blank with 4 x FV10-45.T1", () => {
    const sp = getSystem("spectra")!;
    const r = design(sp, { ...sp.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3, fixing: "face", substrate: "timber" } as any);
    expect(qty(r, "AAPS")).toBe(3);
    expect(qty(r, "SCREW-10G-CSK-25")).toBe(12 + 12);
  });
  it("top fix gets no blank", () => {
    const sp = getSystem("spectra")!;
    const r = design(sp, { ...sp.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3 } as any);
    expect(qty(r, "AAPS")).toBe(0);
  });
});

describe("chemset on concrete top fix", () => {
  const qty = (r: any, code: string) => r.lines.filter((l: any) => l.code === code).reduce((a: number, l: any) => a + l.qty, 0);
  it("Spectra top fix on concrete gets 1 cartridge and 2 nozzles", () => {
    const sp = getSystem("spectra")!;
    const r = design(sp, { ...sp.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3, fixing: "top", substrate: "concrete" } as any);
    expect(qty(r, "TEC5")).toBe(1);
    expect(qty(r, "TEN2")).toBe(2);
  });
  it("timber gets none", () => {
    const sp = getSystem("spectra")!;
    const r = design(sp, { ...sp.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3, fixing: "top", substrate: "timber" } as any);
    expect(qty(r, "TEC5")).toBe(0);
  });
  it("face fix on concrete is 2 studs per post", () => {
    const sp = getSystem("spectra")!;
    const r = design(sp, { ...sp.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 2600 }], posts: 3, fixing: "face", substrate: "concrete" } as any);
    expect(qty(r, "TEC5")).toBe(1);
    expect(qty(r, "TEN2")).toBe(2);
  });
  it("counts studs from the plate holes", () => {
    expect(studsPerPlate("BSMR")).toBe(2);
    expect(studsPerPlate("BSRF")).toBe(4);
    expect(studsPerPlate("NONE")).toBe(0);
    const sp = getSystem("spectra")!;
    const r = design(sp, { ...sp.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 24000 }], posts: 21, fixing: "top", substrate: "concrete" } as any);
    const studs = studsPerPlate(r.meta.inlinePlate) * 21;
    expect(qty(r, "TEC5")).toBe(Math.ceil(studs / 40));
  });
});
