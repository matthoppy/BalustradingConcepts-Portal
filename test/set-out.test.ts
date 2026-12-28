import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { siteSheet } from "../src/http/site-sheet";
import { setOutLegs } from "../src/http/set-out";

const run = (extra: object, code = "ascot") => {
  const system = getSystem(code)!;
  return design(system, { ...system.defaults, heightMm: 1000, fixing: "top", substrate: "timber", ...extra } as any);
};
const marks = (r: ReturnType<typeof run>) => setOutLegs(r.drawing).map((leg) => [leg.start, ...leg.posts.map((p) => p.mm), leg.endMm]);

describe("where the installers start", () => {
  it("runs from the house and the deck corner on a deck edge, 50 clear plus half a 50 post", () => {
    const r = run({ fixing: "face", startEnd: "building", sections: [{ lengthMm: 3600, measure: "deck_edge", cornerAfter: true }, { lengthMm: 2400, measure: "deck_edge" }] });
    // 75 in at each end leaves 3450 and 2250, in 3 bays of 1150 and 2 of 1125. The far end reads the measured length.
    expect(marks(r)).toEqual([["House wall", 75, 1225, 2375, 3525, 3600], ["Deck corner", 75, 1200, 2325, 2400]]);
    const sheet = siteSheet(r, "Sample", "Deck", 1);
    // The post is cut 1184. 210 of it is below the floor, so its top is 974 up and the 26 cap makes 1000.
    expect(r.lines.find((l) => l.role === "post")!.lengthMm).toBe(1184);
    for (const text of ["210 below the finished floor", "The post tops finish 974 above the finished floor, and the top rail 1000.", "Stand P1, P4, P5 and P7 first", "4 × M8 × 165 coach screws", "Make up the inner rail corner piece"]) expect(sheet).toContain(text);
    expect(sheet).not.toMatch(/\b(check|verify|confirm)/i);
  });
  it("tapes back from where the chalk lines cross when the run was measured to post centres", () => {
    const r = run({ sections: [{ lengthMm: 3000, cornerAfter: true }, { lengthMm: 2000 }] });
    const cross = "Where the chalk lines cross, the centre of P4";
    expect(marks(r)).toEqual([[cross, 3000, 2000, 1000, 0, 3000], [cross, 0, 1000, 2000, 2000]]);
    // How far in the line goes is a job size. It is never made up.
    expect(siteSheet(r, "Sample", "Deck", 1)).toContain("HOLD · how far in the line goes isn't in this design.");
    expect(siteSheet(run({ setBackMm: 95, sections: [{ lengthMm: 3000 }] }), "Sample", "Deck", 1)).toContain("Ping a chalk line 95 in from the deck edge");
    expect(run({ setBackMm: 95, sections: [{ lengthMm: 3000 }] }).lines).toEqual(run({ sections: [{ lengthMm: 3000 }] }).lines);
  });
  it("follows the other ways a run is measured, and the far end always reads the measured length", () => {
    expect(marks(run({ startEnd: "building", finishEnd: "building", sections: [{ lengthMm: 4200, bays: 4, measure: "wall_to_wall" }] }))).toEqual([["House wall", 80, 1090, 2100, 3110, 4120, 4200]]);
    expect(marks(run({ sections: [{ lengthMm: 3000, bays: 2, measure: "post_face" }] }))).toEqual([["Outside face of P1", 25, 1500, 2975, 3000]]);
    expect(marks(run({ finishEnd: "edge", sections: [{ lengthMm: 3000, bays: 2, pitchDeg: 35 }] }))).toEqual([["End of the stringer", 3000, 1523, 45, 3000]]);
    expect(marks(run({ startEnd: "wall", sections: [{ lengthMm: 2400, bays: 2 }] }))).toEqual([["Wall or post the rail fixes to", 1200, 2400, 2400]]);
    // Set off the house by 55 to the post's face, so the last post is 80 off the wall and the tape runs back from there.
    expect(marks(run({ finishEnd: "building", sections: [{ lengthMm: 2400, bays: 2 }] }))).toEqual([["House wall", 2480, 1280, 80, 2480]]);
    // Measured to the wall face, nothing says where the set-off post stands.
    expect(setOutLegs(run({ startEnd: "building", sections: [{ lengthMm: 3000, measure: "wall_face" }] }).drawing)[0]!.hold).toBeTruthy();
  });
  it("says so where the steps for a style aren't written", () => {
    for (const code of ["finline", "spectra"]) expect(siteSheet(run({ fixing: "face", sections: [{ lengthMm: 3000 }] }, code), "Sample", "Deck", 1)).toMatch(/HOLD · (Not written yet|Fit the infill)/);
  });
});
