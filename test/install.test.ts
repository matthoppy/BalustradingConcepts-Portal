import { describe, expect, it } from "vitest";
import {
  applyHomography,
  evenStations,
  guidance,
  homography,
  invert3,
  mmPerPixel,
  parsePoints,
  stepSpeech,
  viewRdLongBalcony,
} from "../src/install/setout";
import { installPage } from "../src/http/install";

describe("install guide set-out", () => {
  it("spaces pedestals evenly with no gap over the limit", () => {
    expect(evenStations(100, 4850, 1200)).toEqual([100, 1288, 2475, 3663, 4850]);
    expect(evenStations(0, 1000, 1200)).toEqual([0, 1000]);
  });

  it("builds the 43 View Rd long balcony test grid inside the PS1 limits", () => {
    const s = viewRdLongBalcony();
    expect(s.points).toHaveLength(10);
    const lines = [...new Set(s.points.map((p) => p.out))];
    expect(lines).toEqual([100, 1100]);
    expect(lines[1]! - lines[0]!).toBeLessThanOrEqual(1000);
    const along = s.points.filter((p) => p.out === 100).map((p) => p.along);
    for (let i = 1; i < along.length; i++) expect(along[i]! - along[i - 1]!).toBeLessThanOrEqual(1200);
    expect(along[0]).toBeLessThanOrEqual(100);
    expect(s.length - along.at(-1)!).toBeLessThanOrEqual(100);
  });

  it("parses typed points and reports bad lines", () => {
    const { points, errors } = parsePoints("# header\nP1, 50, 1150, post\nH1\t600\t1150\tdrill\nbad line\nX, 1, 2, nail");
    expect(points).toEqual([
      { label: "P1", along: 50, out: 1150, kind: "post" },
      { label: "H1", along: 600, out: 1150, kind: "drill" },
    ]);
    expect(errors).toHaveLength(2);
  });

  it("speaks each step from both datums, and warns that drilling is taped", () => {
    const s = viewRdLongBalcony();
    expect(stepSpeech(s, 2)).toBe("Point 3 of 10. Pedestal B1-3. From the left end wall, 2,475 along. From the house wall, 100 out.");
    s.points[0]!.kind = "drill";
    expect(stepSpeech(s, 0)).toContain("isn't accurate enough for drilling");
    expect(stepSpeech(s, 10)).toContain("All done");
  });

  it("tells you which way to move, in datum terms", () => {
    const s = viewRdLongBalcony();
    const target = s.points[0]!; // 100 along, 100 out
    expect(guidance(s, target, { x: 220, y: 60 }, 15).text).toBe("Move 40 away from the house wall, and 120 towards the left end wall.");
    expect(guidance(s, target, { x: 108, y: 95 }, 15).onMark).toBe(true);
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
