import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { numberedPosts, switchedFixing } from "../src/designer/posts";
import { renderElevation, renderSwitchedCorner } from "../src/designer/svg";
import type { DesignInput } from "../src/designer/types";
import { parseDesignForm } from "../src/http/calc";
import { workshopSheet } from "../src/http/workshop";

const ascot = getSystem("ascot")!;
const stair = { lengthMm: 0, pitchEntry: "steps", stepCount: 12, riserMm: 180, treadMm: 250 } as const;
const run = (extra: Partial<DesignInput> = {}) =>
  design(ascot, { ...(ascot.defaults as DesignInput), heightMm: 1000, fixing: "face", substrate: "timber", sections: [stair], ...extra });
type Result = ReturnType<typeof run>;
const posts = (r: Result) => r.lines.filter((l) => l.role === "post");
const turned = (r: Result) => posts(r).filter((l) => l.cutNote).map((l) => [l.qty, l.cutNote!.split(":")[0]]);
const total = (r: Result) => posts(r).reduce((n, l) => n + l.qty, 0);

describe("switched fixing direction", () => {
  it("numbers the posts the way the drawing does", () => {
    const runs: Partial<DesignInput>[] = [
      {},
      { finishEnd: "corner", finishOnRun: true },
      { sections: [{ lengthMm: 1800, cornerAfter: true, measure: "deck_edge" }, { lengthMm: 2400, measure: "deck_edge" }] },
      { sections: [{ lengthMm: 1500 }, stair] },
      { sections: [{ lengthMm: 900, topRake: true, transitionAfter: "mitre" }, { lengthMm: 3600, pitchDeg: -37.5, descends: true }] },
    ];
    for (const extra of runs) {
      const r = run(extra);
      const drawn = [...renderElevation(r.drawing).matchAll(/>P(\d+)<\/text><\/g>/g)].map((m) => Number(m[1]));
      expect(numberedPosts(r.drawing).map((p) => p.number)).toEqual(drawn);
      expect(drawn.length).toBe(total(r));
    }
  });

  it("gives any posts their own line and changes nothing else", () => {
    const plain = run();
    const r = run({ turnedPosts: [1, 3] });
    expect(turned(r)).toEqual([[2, "P1 and P3"]]);
    expect(posts(r).map((l) => l.qty)).toEqual([2, 2]);
    expect(new Set(posts(r).map((l) => `${l.lengthMm} ${l.endAngle2Deg}`)).size).toBe(1);
    const rest = (x: Result) => x.lines.filter((l) => l.role !== "post").map((l) => [l.code, l.qty, l.lengthMm]);
    expect(rest(r)).toEqual(rest(plain));
    expect(workshopSheet(r, "Test")).toContain("P1 and P3: switch the fixing direction");
    expect(renderElevation(r.drawing).match(/class="turned-mark"/g)).toHaveLength(2);
    // Every post switched, and both sides of the stair.
    expect(posts(run({ turnedPosts: [1, 2, 3, 4] })).map((l) => l.qty)).toEqual([4]);
    expect(turned(run({ turnedPosts: [1, 3], sides: 2 }))).toEqual([[4, "P1 and P3"]]);
  });

  it("takes each post from its own length", () => {
    const r = run({ turnedPosts: [1, 3], sections: [{ lengthMm: 1500 }, stair] });
    const plain = run({ sections: [{ lengthMm: 1500 }, stair] });
    expect(total(r)).toBe(total(plain));
    const cuts = r.lines.filter((l) => l.role === "post" && l.cutNote).map((l) => Math.round(Number(l.endAngle2Deg ?? 0)));
    expect(cuts).toEqual([0, 36]);
    // P4 is where the stair meets the landing at the top, so it is cut to the stair, and not to the long point like P1.
    const top = run({ turnedPosts: [1, 4], sections: [stair, { lengthMm: 1500 }] });
    const named = top.lines.filter((l) => l.role === "post" && l.cutNote).map((l) => [l.cutNote!.split(":")[0], Math.round(Number(l.endAngle2Deg ?? 0)), /long point/.test(l.description)]);
    expect(named).toEqual([["P1", 36, true], ["P4", 36, false]]);
  });

  it("leaves a top fix alone, and says when a chosen post is gone", () => {
    expect(turned(run({ fixing: "top", turnedPosts: [1] }))).toEqual([]);
    const gone = run({ turnedPosts: [4], finishEnd: "corner", finishOnRun: true });
    expect(turned(gone)).toEqual([]);
    expect(gone.warnings.find((w) => w.code === "turned-posts")!.message).toContain("P4");
    expect(parseDesignForm({ system: "ascot", turned_posts: "P3, 1", s0_length: "2400" } as never).input.turnedPosts).toEqual([1, 3]);
  });

  it("sends the screws of both posts at the top of a stairwell into the deck edge there", () => {
    // Deck rail along one side of the well, a short link, then the stair down the stringer (Matt's picture, confirmed 28 Dec 2026).
    const well = { sections: [{ lengthMm: 2000, bays: 2, cornerAfter: true }, { lengthMm: 220, bays: 1, cornerAfter: true }, { ...stair, descends: true }] };
    const r = run({ ...well, turnedPosts: [3, 4] });
    const [a, b] = numberedPosts(r.drawing).filter((p) => p.number === 3 || p.number === 4).map((p) => switchedFixing(r.drawing, p));
    // On past the end of the deck rail, and back past the top of the stair rail: the same edge.
    expect([a, b]).toEqual([{ section: 0, dir: 1, corner: true }, { section: 2, dir: -1, corner: true }]);
    const notes = posts(r).map((l) => l.cutNote).filter(Boolean);
    expect(notes).toEqual([
      "P3: switch the fixing direction, drill the face-fix holes in line with the P2 to P3 rail, not square to it",
      "P4: switch the fixing direction, drill the face-fix holes in line with the P4 to P5 rail, not square to it",
    ]);
    const lengths = (x: Result) => posts(x).flatMap((l) => Array(l.qty).fill(`${l.lengthMm} ${l.endAngle2Deg ?? 0}`)).sort();
    expect(lengths(r)).toEqual(lengths(run(well)));
    // The link and the stair meet on a slope, so those two caps are held. The deck rail's is an ordinary mitre.
    expect(r.lines.filter((l) => l.role === "cap").map((l) => l.description.includes("HOLD, DON'T CUT"))).toEqual([false, true, true]);
    const plan = renderSwitchedCorner(r.drawing);
    expect(plan.match(/class="post on"/g)).toHaveLength(2);
    expect(renderElevation(r.drawing)).toContain("Drawn flat: it turns 90° at P3 and 90° at P4.");
    expect(workshopSheet(r, "Test")).toContain("Switched posts, from above");
    // No corner, no plan: the elevation shows it.
    expect(renderSwitchedCorner(run({ turnedPosts: [1] }).drawing)).toBe("");
  });
});
