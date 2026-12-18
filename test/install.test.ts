import { describe, expect, it } from "vitest";
import {
  applyHomography,
  evenStations,
  guidance,
  homography,
  invert3,
  mmPerPixel,
  parsePoints,
  formatPoints,
  pedestalStations,
  squareTriangle,
  stepSpeech,
  tileJoints,
  viewRdLongBalcony,
} from "../src/install/setout";
import { installPage } from "../src/http/install";

describe("install guide set-out", () => {
  it("spaces pedestals evenly with no gap over the limit", () => {
    expect(evenStations(100, 4850, 1200)).toEqual([100, 1288, 2475, 3663, 4850]);
    expect(evenStations(0, 1000, 1200)).toEqual([0, 1000]);
  });

  it("builds the 43 View Rd long balcony from the tile grid inside the PS1 limits", () => {
    const s = viewRdLongBalcony();
    const kinds = s.points.map((p) => p.kind);
    // Datum string and square line, then pedestals, then the lines as a check.
    expect(kinds.slice(0, 3)).toEqual(["check", "check", "check"]);
    expect(kinds[3]).toBe("pedestal");
    expect(kinds.indexOf("bearer-line")).toBeGreaterThan(kinds.lastIndexOf("pedestal"));
    const joists = s.points.filter((p) => p.kind === "joist-line").map((p) => p.along);
    expect(joists[0]).toBe(35);
    expect(joists.at(-1)).toBe(4915);
    // Inner joists sit under tile joints, 605 apart.
    for (let i = 2; i < joists.length - 1; i++) expect(joists[i]! - joists[i - 1]!).toBe(605);
    const peds = s.points.filter((p) => p.kind === "pedestal" && p.out === 100).map((p) => p.along);
    for (let i = 1; i < peds.length; i++) expect(peds[i]! - peds[i - 1]!).toBeLessThanOrEqual(1212);
    // Every pedestal is on a joist line.
    for (const p of peds) expect(joists).toContain(p);
  });

  it("centres the tiles for even end cuts unless a first joint is given", () => {
    expect(tileJoints(4950, 600, 5, null)).toEqual([358, 963, 1568, 2173, 2778, 3383, 3988, 4593]);
    expect(tileJoints(4950, 600, 5, 605)[0]).toBe(605);
  });

  it("picks pedestal stations no more than the span apart", () => {
    expect(pedestalStations([35, 358, 963, 1568, 2173], 1212)).toEqual([35, 963, 2173]);
  });

  it("keeps check steps through the editor", () => {
    const s = viewRdLongBalcony();
    const round = parsePoints(formatPoints(s.points));
    expect(round.errors).toEqual([]);
    expect(round.points.map((p) => p.say ?? p.label)).toEqual(s.points.map((p) => p.say ?? p.label));
  });

  it("scales the 3-4-5 square check to fit", () => {
    expect(squareTriangle(4915, 1100)).toEqual({ along: 1200, out: 900, diagonal: 1500 });
    expect(squareTriangle(8000, 6000)).toEqual({ along: 8000, out: 6000, diagonal: 10000 });
  });

  it("parses typed points and reports bad lines", () => {
    const { points, errors } = parsePoints("# header\nP1, 50, 1150, post\nH1\t600\t1150\tdrill\nbad line\nX, 1, 2, nail");
    expect(points).toEqual([
      { label: "P1", along: 50, out: 1150, kind: "post" },
      { label: "H1", along: 600, out: 1150, kind: "drill" },
    ]);
    expect(errors).toHaveLength(2);
  });

  it("speaks lines and points from the datums, and warns that drilling is taped", () => {
    const s = viewRdLongBalcony();
    expect(s.points).toHaveLength(28);
    expect(stepSpeech(s, 0)).toContain("Run a string line 100 out from the house wall");
    expect(stepSpeech(s, 1)).toContain("Mark 1,200 along the string and 900 up the square line. The diagonal between the marks must be 1,500.");
    expect(stepSpeech(s, 2)).toContain("stand the staff on the door threshold at finished floor level");
    expect(stepSpeech(s, 3)).toBe("Step 4 of 28. Pedestal B1/J1. From the left end wall, 35 along. From the house wall, 100 out.");
    expect(stepSpeech(s, 15)).toContain("should be 4,981 both ways");
    expect(stepSpeech(s, 16)).toBe("Step 17 of 28. Bearer line B1. Check: 100 out from the house wall, parallel to it.");
    s.points[0]!.kind = "drill";
    expect(stepSpeech(s, 0)).toContain("isn't accurate enough for drilling");
    expect(stepSpeech(s, 28)).toContain("All done");
  });

  it("walks the card close, then hands over to the tape", () => {
    const s = viewRdLongBalcony();
    const target = { label: "B1/J3", along: 963, out: 100, kind: "pedestal" as const };
    expect(guidance(s, target, { x: 1083, y: 60 }, 30).text).toBe("Move 40 away from the house wall, and 120 towards the left end wall.");
    const close = guidance(s, target, { x: 975, y: 95 }, 30);
    expect(close.onMark).toBe(true);
    expect(close.text).toBe("Close to B1/J3. Now tape it: 963 along, 100 out.");
  });
});

describe("camera homography", () => {
  // A camera looking down at an angle: deck rectangle shows as a trapezoid.
  const image = [
    { x: 300, y: 900 },
    { x: 1700, y: 900 },
    { x: 1400, y: 300 },
    { x: 600, y: 300 },
  ];
  const deck = [
    { x: 0, y: 0 },
    { x: 4950, y: 0 },
    { x: 4950, y: 1200 },
    { x: 0, y: 1200 },
  ];

  it("maps the 4 targets exactly and round-trips through the inverse", () => {
    const h = homography(image, deck)!;
    image.forEach((p, i) => {
      const d = applyHomography(h, p);
      expect(d.x).toBeCloseTo(deck[i]!.x, 6);
      expect(d.y).toBeCloseTo(deck[i]!.y, 6);
    });
    const inv = invert3(h)!;
    const back = applyHomography(inv, applyHomography(h, { x: 1000, y: 600 }));
    expect(back.x).toBeCloseTo(1000, 6);
    expect(back.y).toBeCloseTo(600, 6);
  });

  it("reports a coarser pixel further from the camera", () => {
    const h = homography(image, deck)!;
    expect(mmPerPixel(h, { x: 1000, y: 320 })).toBeGreaterThan(mmPerPixel(h, { x: 1000, y: 880 }));
  });

  it("refuses targets that are all on a line", () => {
    expect(homography([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], deck)).toBeNull();
  });
});

describe("install page", () => {
  it("renders the page with its storage key and the client script", () => {
    const html = installPage({ key: "job-7", jobNumber: "V6-13151", jobId: 7 });
    expect(html).toContain('data-key="job-7"');
    expect(html).toContain("/app/jobs/7");
    expect(html).toContain("<script>");
  });
});
