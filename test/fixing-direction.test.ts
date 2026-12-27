import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { numberedPosts } from "../src/designer/posts";
import { renderElevation } from "../src/designer/svg";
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
});
