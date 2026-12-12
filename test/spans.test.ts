import { describe, expect, it } from "vitest";
import { design } from "../src/designer/engine";
import { getSystem } from "../src/designer/catalogue";
import { spanMax } from "../src/designer/spans";

const avon = getSystem("avon")!;
const base: any = { ...avon.defaults, wallEnds: 0, plaMm: 0, sections: [{ lengthMm: 3000 }] };

describe("Unex post centres (S max)", () => {
  it("reads the Avon table, rounding the wind speed up", () => {
    expect(spanMax("avon", { ...base, postProfile: "VPH2", heightMm: 1000, loadingClass: "N07", windSpeedMs: 50 })).toMatchObject({ ok: true, maxMm: 1380 });
    expect(spanMax("avon", { ...base, postProfile: "VPH2", heightMm: 1000, loadingClass: "N07", windSpeedMs: 57 })).toMatchObject({ ok: true, maxMm: 1280 });
    expect(spanMax("avon", { ...base, postProfile: "VPM2", heightMm: 1200, loadingClass: "NPF", windSpeedMs: 38 })).toMatchObject({ ok: true, maxMm: 1360 });
    expect(spanMax("avon", { ...base, postProfile: "VPE", heightMm: 1000, loadingClass: "N03R" })).toMatchObject({ ok: true, maxMm: 1570 });
  });
  it("interpolates between heights", () => {
    expect(spanMax("avon", { ...base, postProfile: "VPH2", heightMm: 1050, loadingClass: "N07", windSpeedMs: 50 })).toMatchObject({ ok: true, maxMm: 1315 });
  });
  it("Spectra picks the row by glass, and 6 mm is not allowed for N07", () => {
    const spectra = getSystem("spectra")!;
    const s: any = { ...spectra.defaults, sections: [{ lengthMm: 3000 }] };
    expect(spanMax("spectra", { ...s, postProfile: "APS", glassThicknessMm: 8, heightMm: 1000, loadingClass: "N07", windSpeedMs: 62 })).toMatchObject({ ok: true, maxMm: 1130 });
    expect(spanMax("spectra", { ...s, postProfile: "APS", glassThicknessMm: 6, heightMm: 1000, loadingClass: "N07", windSpeedMs: 50 })).toMatchObject({ ok: true, maxMm: 0 });
  });
  it("warns when a bay is wider than S max", () => {
    const wide = design(avon, { ...base, posts: 3, postProfile: "VPH2", heightMm: 1000, loadingClass: "N07", windSpeedMs: 50 });
    expect(wide.warnings.find((w) => w.code === "post-centres")?.severity).toBe("warning");
    const ok = design(avon, { ...base, posts: 4, postProfile: "VPH2", heightMm: 1000, loadingClass: "N07", windSpeedMs: 50 });
    expect(ok.warnings.find((w) => w.code === "post-centres")?.severity).toBe("info");
    expect(design(avon, base).warnings.some((w) => w.code === "post-centres")).toBe(false);
  });
});
