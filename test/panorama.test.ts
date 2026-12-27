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
      expect(glass(run({ heightMm }))[0]).toMatchObject({ widthMm: 1794, heightMm: heightMm + 98, qty: 2 });
      expect(glass(run({ heightMm, capProfile: "VRE" }))[0]!.heightMm).toBe(heightMm + 86);
    }
  });
  it("adds the panes and the 6 joints back up to the run", () => {
    const g = glass(run({}))[0]!;
    expect(g.widthMm! * g.qty + 6 * (g.qty - 1) + 2 * 3).toBe(3600);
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
    expect(at).toEqual([203, 551.5, 900, 1248.5, 1597, 2003, 2351.5, 2700, 3048.5, 3397]);
    // Second way: the last clamp is as far from its end as the first.
    expect(3600 - at[at.length - 1]!).toBe(at[0]);
  });
  it("marks glass that must not be ordered, and calls SentryGlas laminated", () => {
    expect(run({}).panes.every((p) => !p.hold && p.laminated && p.interlayer === "SGP")).toBe(true);
    expect(run({ substrate: "timber" }).panes.every((p) => p.hold)).toBe(true);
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
    expect(held(run({ substrate: "timber" }))).toBe(true);
    expect(held(run({ sideRail: true }))).toBe(true);
    expect(held(run({ capProfile: "PRR" }))).toBe(true);
    const corner = run({ sections: [{ lengthMm: 1800, cornerAfter: true }, { lengthMm: 1800 }] });
    expect(held(corner)).toBe(true);
    expect(corner.lines.filter((l) => l.code === "ABS150-13R").every((l) => /HOLD/.test(l.description))).toBe(true);
  });
  it("draws the channel, the glass foot and every clamp, with no rail line unless there is a rail", () => {
    const svg = renderElevation(run({}).drawing);
    expect(svg.match(/class="clamp"/g)).toHaveLength(10);
    expect(svg).toContain("1000 mm to top of glass");
    expect(svg).not.toContain('class="cap"');
    expect(renderElevation(run({ capProfile: "VRE" }).drawing)).toContain('class="cap"');
  });
});
