import { workshopSheet } from "../src/http/workshop";
import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { renderElevation } from "../src/designer/svg";
import type { DesignInput } from "../src/designer/types";
import { parseDesignForm } from "../src/http/calc";

const ascot = getSystem("ascot")!;
const stair: DesignInput = {
  ...(ascot.defaults as DesignInput),
  heightMm: 1000,
  fixing: "face",
  substrate: "timber",
  sections: [{ lengthMm: 0, pitchEntry: "steps", stepCount: 12, riserMm: 180, treadMm: 250 }],
};
const run = (extra: Partial<DesignInput> = {}) => design(ascot, { ...stair, ...extra });
const mounted = { finishEnd: "corner" as const, finishOnRun: true };
const qty = (r: ReturnType<typeof run>, code: string) => r.lines.filter((l) => l.code === code).reduce((n, l) => n + l.qty, 0);

describe("a stair wall mounted into the landing's straight run", () => {
  it("drops the stair's top post and cuts the top rail plumb for its wall mount", () => {
    const plain = run();
    const r = run(mounted);
    // 3697 on the slope is three panels: four posts, less the one that belongs to the landing.
    expect(qty(plain, "VPH2")).toBe(4);
    expect(qty(r, "VPH2")).toBe(3);
    // Only the top rail is wall mounted. The bottom rail goes into the post on an angled spigot.
    expect([qty(r, "VRCT"), qty(r, "BCL-WALLPLATE-4"), qty(r, "AWL"), qty(r, "ANGG")]).toEqual([1, 1, 0, 6]);
    expect(r.lines.filter((l) => /HOLD/.test(l.description))).toEqual([]);
    // Worked out level and by height, not along the slope: the rail's top corner touches the 4 plate on the post face.
    const pitch = Math.atan(180 / 250);
    const touches = (lengthMm: number, startMm: number, high: number) => (startMm + lengthMm) * Math.cos(pitch) - high * Math.sin(pitch);
    const cap = r.lines.find((l) => l.code === "VRR")!;
    const plainCap = plain.lines.find((l) => l.code === "VRR")!;
    const past = (plainCap.lengthMm! - 3000 / Math.cos(pitch)) / 2;
    expect(Math.abs(touches(cap.lengthMm!, -past, 30) - (3000 - 25 - 4))).toBeLessThan(1);
    expect([cap.endAngleDeg, cap.endAngle2Deg]).toEqual([0, 35.75]);
    // 30 high on a 35.75 slope, cut plumb: 30 / cos = 37.
    expect(r.lines.find((l) => l.code === "BCL-WALLPLATE-4")!.description).toContain("about 64 x 37");
    const inner = r.lines.find((l) => l.code === "DRI2 P" && l.plumbEnds)!;
    expect(Math.abs(touches(inner.lengthMm!, 2000 / Math.cos(pitch) + 3, 7) - (3000 - 25 - 4))).toBeLessThan(1);
    expect([inner.endAngleDeg, inner.endAngle2Deg]).toEqual([0, 35.75]);
    // Its holes still fill the rail.
    expect(Math.abs(inner.firstCutMm! + (inner.balusterQty! - 1) * 115 + inner.firstCutEndMm! - inner.lengthMm!)).toBeLessThanOrEqual(1);
    // The same stair measured from the top down is the mirror of it.
    const down = run({ startEnd: "corner", startOnRun: true, sections: [{ ...stair.sections[0]!, descends: true }] });
    expect(down.lines.find((l) => l.code === "VRR")).toMatchObject({ lengthMm: cap.lengthMm, endAngleDeg: 35.75, endAngle2Deg: 0 });
    // Whole and half millimetres round the other way round from this end.
    expect(Math.abs(down.lines.find((l) => l.code === "DRI2 P" && l.plumbEnds)!.firstCutMm! - inner.firstCutEndMm!)).toBeLessThanOrEqual(2);
    // Windsor's inner rail is not worked out there.
    const windsor = getSystem("windsor")!;
    expect(design(windsor, { ...stair, ...(windsor.defaults as DesignInput), sections: stair.sections, ...mounted }).lines.some((l) => l.role === "cap" && /HOLD/.test(l.description))).toBe(true);
    // Bottom rail: post face to post face along the slope, 3 bays of 1232.2 less 50 / cos 35.75 = 61.6 each.
    const bottoms = r.lines.filter((l) => l.code === "VRL3 PU");
    expect(bottoms.map((l) => [l.qty, Math.round(l.lengthMm!)])).toEqual([[3, 1171]]);
    expect((1171 + 50 / Math.cos(Math.atan(180 / 250))) * 3).toBeCloseTo(Math.hypot(3000, 2160), -1);
    // The balusters are the same as with a post there.
    expect(qty(r, "DTS3")).toBe(qty(plain, "DTS3"));
    expect(r.warnings.map((w) => w.code)).toContain("landing-run");
    expect(r.warnings.map((w) => w.code)).not.toContain("f4-end-gap");
  });

  it("gives the landing its own height and warns when the stair rail would miss the post face", () => {
    const codes = (heightMm: number, landingRunHeightMm?: number) => run({ ...mounted, heightMm, landingRunHeightMm }).warnings.map((w) => w.code);
    expect(run(mounted).drawing.landingRun?.heightMm).toBe(1000);
    expect(codes(950, 1000)).not.toContain("landing-run-height");
    expect(codes(1000, 1100)).not.toContain("landing-run-height");
    expect(codes(1000)).toContain("landing-run-height");
    expect(codes(1100, 1000)).toContain("landing-run-height");
    expect(codes(950, 1000)).toContain("landing-run-post");
    // The landing's height does not touch the stair's own cuts.
    const cuts = (h: number) => run({ ...mounted, landingRunHeightMm: h }).lines.map((l) => [l.code, l.lengthMm, l.qty]);
    expect(cuts(1200)).toEqual(cuts(1000));
  });

  it("leaves a shared corner end alone and asks about a level end", () => {
    expect(run({ finishEnd: "corner" }).lines.some((l) => /HOLD/.test(l.description))).toBe(false);
    expect(run({ ...mounted, sections: [{ lengthMm: 2400 }] }).warnings.map((w) => w.code)).toContain("landing-run-level");
  });

  it("draws the landing run and reads the choice off the form", () => {
    expect(renderElevation(run(mounted).drawing)).toContain("Landing's straight run");
    expect(renderElevation(run().drawing)).not.toContain("Landing's straight run");
    const form = parseDesignForm({ system: "ascot", finish_end: "run", landing_run_height: "1100", s0_length: "2400" } as never);
    expect(form.input).toMatchObject({ finishEnd: "corner", finishOnRun: true, landingRunHeightMm: 1100 });
  });
});

describe("the landing's own run where a stair rail mounts", () => {
  it("stops the cap in line with the side of the stair rail, end cap included", () => {
    const landing: Partial<DesignInput> = { sections: [{ lengthMm: 2400 }], finishEnd: "post" };
    const plain = run(landing);
    const r = run({ ...landing, finishStairHere: true });
    const cap = (x: typeof r) => x.lines.find((l) => l.code === "VRR")!.lengthMm!;
    const inner = (x: typeof r) => x.lines.filter((l) => l.code === "DRI2 P").reduce((sum, l) => sum + l.lengthMm! * l.qty, 0);
    // Both ends 25 past a 50 post: 2400 + 50 + 50. Half a 64 rail is 32 past the centre, less the 4 end cap.
    expect(cap(plain)).toBe(2500);
    expect(cap(r)).toBe(2400 + 50 + 28);
    // The inner rail is shorter by the same 22, and the end posts and holes stay put.
    expect(inner(plain) - inner(r)).toBe(22);
    expect(r.lines.some((l) => /HOLD/.test(l.description))).toBe(false);
    const both = run({ ...landing, startEnd: "post", startStairHere: true, finishStairHere: true });
    expect(cap(both)).toBe(2456);
    const holes = (x: typeof r) => x.lines.filter((l) => l.code === "VRL3 PU").map((l) => [l.lengthMm, l.firstCutMm, l.qty]);
    expect(holes(both)).toEqual(holes(plain));
    // Avon's inner rail has a set end length, which would stick out.
    const avon = getSystem("avon")!;
    const a = design(avon, { ...(avon.defaults as DesignInput), sections: [{ lengthMm: 2400 }], finishEnd: "post", finishStairHere: true });
    expect(a.lines.filter((l) => /HOLD, DON'T CUT: too long/.test(l.description)).map((l) => [l.code, l.qty])).toEqual([["PZT", 1]]);
    // A separate stair post beside it: flush with the landing post, 25 - 4 past its centre.
    const flush = run({ ...landing, finishCapFlush: true });
    expect(cap(flush)).toBe(2400 + 50 + 21);
    expect(inner(plain) - inner(flush)).toBe(29);
    expect(flush.drawing.shortCap).toEqual({ finish: 0 });
    expect(flush.lines.some((l) => /HOLD/.test(l.description))).toBe(false);
    expect([qty(flush, "VPH2"), qty(flush, "VRCT")]).toEqual([qty(plain, "VPH2"), qty(plain, "VRCT")]);
    expect(parseDesignForm({ system: "ascot", finish_end: "flush", s0_length: "2400" } as never).input).toMatchObject({ finishEnd: "post", finishCapFlush: true });
    const sloped = run({ ...landing, sections: [{ lengthMm: 2400, pitchDeg: 35 }], finishCapFlush: true });
    expect(sloped.lines.filter((l) => /short cap on a slope/.test(l.description)).map((l) => l.code)).toContain("VRR");
    expect([qty(r, "VPH2"), qty(r, "VRCT")]).toEqual([qty(plain, "VPH2"), qty(plain, "VRCT")]);
    const form = parseDesignForm({ system: "ascot", start_end: "stair", s0_length: "2400" } as never);
    expect(form.input).toMatchObject({ startEnd: "post", startStairHere: true });
  });
});

describe("the little piece to the wall", () => {
  it("fills an opening over 100 between the last post and the wall", () => {
    const at = (wallSetoffMm: number, more: Partial<DesignInput> = {}) => run({ sections: [{ lengthMm: 2400 }], startEnd: "post", finishEnd: "building", wallSetoffMm, ...more });
    const none = at(100);
    const r = at(180);
    expect(none.drawing.wallPiece).toBeUndefined();
    expect(none.lines.some((l) => l.code === "AWL")).toBe(false);
    // 180 post to wall: gap 82, baluster 16, gap 82.
    expect(r.drawing.wallPiece!.finish).toMatchObject({ openingMm: 180, gapMm: 82, centresMm: [90] });
    expect(["DTS3", "SCREW-6G-CSK", "AWL", "VAL3", "FV8-19", "SCREW-10G-CSK-25", "ANGG", "VPH2"].map((code) => qty(r, code) - qty(none, code))).toEqual([1, 2, 1, 1, 6, 2, 0, 0]);
    // The bottom rail's own cut hangs off the post, 20 clear of the wall, less the 6 mount and 3 end cap: 6 + 151 + 3 + 20 = 180.
    const piece = r.lines.find((l) => l.code === "VRL3")!;
    expect(piece).toMatchObject({ lengthMm: 151, qty: 1, cutNote: "Baluster centres 84 from the POST end of this rail" });
    expect(r.lines.filter((l) => /HOLD/.test(l.description))).toEqual([]);
    // Top rail: 2400 bay end + 25 half post + 180 - 19 off the wall, so the hole is 90 - 19 from that end.
    const top = r.lines.find((l) => l.code === "DRI2 P" && l.cutNote)!;
    expect(top.cutNote).toContain("centres 71 from the RIGHT (wall) end");
    expect(top.lengthMm! - none.lines.find((l) => l.code === "DRI2 P" && l.lengthMm! > 1250)!.lengthMm!).toBe(80);
    const sheet = workshopSheet(r, "Test");
    expect(sheet).toContain("Baluster centres 84 from the POST end");
    expect(sheet).not.toMatch(/<strong>HOLD/);
    expect(sheet).toContain("centres 71 from the RIGHT (wall) end");
    expect(sheet).toContain("Bottom rail end cap");
    // Two balusters once one can't keep the gaps to 100: 3 x 89.3 + 2 x 16 = 300.
    expect(at(300).drawing.wallPiece!.finish).toMatchObject({ gapMm: 89.3, centresMm: [97.3, 202.7] });
    expect(renderElevation(r.drawing).match(/wall-piece/g)).toHaveLength(1);
    expect(at(180, { startEnd: "building" }).drawing.wallPiece!.start!.centresMm).toEqual([90]);
    const avon = getSystem("avon")!;
    const a = design(avon, { ...(avon.defaults as DesignInput), sections: [{ lengthMm: 2400 }], finishEnd: "building", wallSetoffMm: 180 });
    expect(a.warnings.map((w) => w.code)).toContain("wall-gap");
  });
});

describe("stair dimensions", () => {
  it("draws slope lengths along the slope, over the posts", () => {
    const svg = renderElevation(run().drawing);
    const chips = [...svg.matchAll(/<g class="chip[^>]*transform="rotate\((-?[\d.]+)[^>]*>.*?<text[^>]*>([^<]*)</g)].map((m) => [m[2], Math.round(Number(m[1]) * 10) / 10]);
    expect(chips.find(([t]) => t === "3697 to post centres")?.[1]).toBeCloseTo(-35.75, 0);
    expect(chips.filter(([t, a]) => t === "1232" && Math.abs(Number(a) + 35.75) < 0.2)).toHaveLength(3);
    // The going stays level.
    expect(chips.some(([t]) => t === "3000 going")).toBe(false);
    expect(svg).toContain("3000 going");
  });
});

describe("face-fix holes drilled the other way", () => {
  it("gives the turned end post its own line and changes nothing else", () => {
    const plain = run();
    const r = run({ finishHolesTurned: true });
    const posts = (x: typeof r) => x.lines.filter((l) => l.role === "post");
    expect(posts(r).map((l) => [l.qty, /other way/.test(l.cutNote ?? "")])).toEqual([[3, false], [1, true]]);
    expect(new Set(posts(r).map((l) => `${l.lengthMm} ${l.endAngle2Deg}`)).size).toBe(1);
    const rest = (x: typeof r) => x.lines.filter((l) => l.role !== "post").map((l) => [l.code, l.qty, l.lengthMm]);
    expect(rest(r)).toEqual(rest(plain));
    expect(qty(run({ startHolesTurned: true, finishHolesTurned: true }), "VPH2")).toBe(4);
    expect(workshopSheet(r, "Test")).toContain("End post: drill the face-fix holes the other way");
    // No holes in the side of a top-fixed post, and no post of ours at a wall mounted end.
    expect(posts(run({ fixing: "top", finishHolesTurned: true })).some((l) => l.cutNote)).toBe(false);
    expect(posts(run({ ...mounted, finishHolesTurned: true })).some((l) => l.cutNote)).toBe(false);
    const form = parseDesignForm({ system: "ascot", holes_turned: "both", s0_length: "2400" } as never);
    expect(form.input).toMatchObject({ startHolesTurned: true, finishHolesTurned: true });
  });
});
