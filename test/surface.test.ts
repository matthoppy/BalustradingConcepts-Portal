import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { coatCategory, colourHex, POWDER_COATS } from "../src/designer/profiles";
import { applySurface, parseSteps, stepsText } from "../src/designer/stairs";
import { renderElevation, renderPlan } from "../src/designer/svg";
import type { DesignInput } from "../src/designer/types";
import { parseDesignForm } from "../src/http/calc";

const base: DesignInput = {
  heightMm: 1000,
  fixing: "top",
  substrate: "concrete",
  posts: 2,
  wallEnds: 0,
  gapMm: 115,
  plaMm: 0,
  capProfile: "PRR",
  postProfile: "VPH2",
  glassCode: "",
  glassThicknessMm: 0,
  finishGroup: "PC1",
  occupancy: "housing",
  childrenPresent: true,
  sections: [],
};

describe("measuring the surface", () => {
  it("builds an uneven stair on the line from the first nosing to the last", () => {
    const steps = [
      { riserMm: 175, goingMm: 260 },
      { riserMm: 190, goingMm: 240 },
      { riserMm: 180, goingMm: 250 },
    ];
    const section = applySurface({ lengthMm: 0, surface: { mode: "each_step", steps } });
    expect(section.lengthKind).toBe("horizontal");
    expect(section.lengthMm).toBe(750);
    expect(section.pitchDeg).toBeCloseTo((Math.atan2(545, 750) * 180) / Math.PI, 4);
    expect(section.riserMm).toBe(190);
    expect(section.treadMm).toBe(240);
    const result = design(getSystem("ascot")!, { ...base, sections: [{ lengthMm: 0, surface: { mode: "each_step", steps } }] });
    expect(result.drawing.sections[0]?.horizontalMm).toBeCloseTo(750, 0);
    expect(result.drawing.sections[0]?.riseMm).toBeCloseTo(545, 0);
    expect(result.drawing.sections[0]?.steps).toHaveLength(3);
    const svg = renderElevation(result.drawing);
    expect(svg).toContain('data-edit="step_riser"');
    expect(svg).toContain('data-edit="step_going"');
  });

  it("takes a stringer by total rise and going, and descends when asked", () => {
    const section = applySurface({ lengthMm: 0, descends: true, surface: { mode: "rise_going", riseMm: 1260, goingMm: 1750, stepCount: 7 } });
    expect(section.pitchDeg).toBeCloseTo(-(Math.atan2(1260, 1750) * 180) / Math.PI, 4);
    expect(section.lengthMm).toBe(1750);
    expect(section.riserMm).toBe(180);
    expect(section.treadMm).toBe(250);
    const result = design(getSystem("ascot")!, { ...base, sections: [{ lengthMm: 0, surface: { mode: "rise_going", riseMm: 1260, goingMm: 1750, stepCount: 7 } }] });
    const svg = renderElevation(result.drawing);
    expect(svg).toContain('data-edit="total_rise"');
    expect(svg).toContain('data-edit="total_going"');
    expect(svg).not.toContain('data-edit="length"');
  });

  it("reads every way of measuring a stair from the form", () => {
    const parsed = parseDesignForm({
      height: "1000",
      fixing: "top",
      substrate: "concrete",
      cap: "PRR",
      post: "VPH2",
      finish: "PC1",
      colour: "Ironsand",
      s0_kind: "flat",
      s0_length: "1200",
      s0_corner: "1",
      s0_corner_deg: "135",
      s1_kind: "stair",
      s1_pitch_entry: "each_step",
      s1_each: "180 250\n175x255\n182, 248",
      s2_kind: "stair",
      s2_pitch_entry: "rise_going",
      s2_total_rise: "900",
      s2_total_going: "1250",
      s2_rg_steps: "5",
      s2_down: "1",
    });
    expect(parsed.error).toBeUndefined();
    const [flat, each, stringer] = parsed.input.sections;
    expect(flat?.cornerAfter).toBe(true);
    expect(flat?.cornerDeg).toBe(135);
    expect(each?.surface).toEqual({ mode: "each_step", steps: [{ riserMm: 180, goingMm: 250 }, { riserMm: 175, goingMm: 255 }, { riserMm: 182, goingMm: 248 }] });
    expect(stringer?.surface).toEqual({ mode: "rise_going", riseMm: 900, goingMm: 1250, stepCount: 5 });
    expect(stringer?.descends).toBe(true);
    const result = design(getSystem("ascot")!, parsed.input);
    expect(result.drawing.sections).toHaveLength(3);
    expect(result.drawing.sections[2]?.riseMm).toBeLessThan(0);
    expect(result.drawing.colourHex).toBe(colourHex("Ironsand", "PC1"));
  });

  it("keeps a typed step list in order and round trips it", () => {
    const steps = parseSteps("180 250\n\n bad \n175 255");
    expect(steps).toEqual([{ riserMm: 180, goingMm: 250 }, { riserMm: 175, goingMm: 255 }]);
    expect(parseSteps(stepsText(steps))).toEqual(steps);
  });

  it("draws a plan with an editable corner angle", () => {
    const result = design(getSystem("ascot")!, {
      ...base,
      posts: 0,
      sections: [{ lengthMm: 3000, cornerAfter: true, cornerDeg: 120 }, { lengthMm: 2000 }],
    });
    expect(result.drawing.sections[0]?.cornerDeg).toBe(120);
    const plan = renderPlan(result.drawing);
    expect(plan).toContain('data-edit="corner"');
    expect(plan).toContain("120° off straight");
    expect(renderPlan(design(getSystem("ascot")!, { ...base, sections: [{ lengthMm: 3000 }] }).drawing)).toBe("");
  });
});

describe("powder coat colour", () => {
  it("uses the Unex P1 range, a typed hex, or mill grey", () => {
    expect(POWDER_COATS.filter((coat) => coat.category === "PC1")).toHaveLength(26);
    expect(POWDER_COATS.filter((coat) => coat.category === "PC2")).toHaveLength(19);
    expect(POWDER_COATS.filter((coat) => coat.category === "PC3")).toHaveLength(18);
    expect(new Set(POWDER_COATS.map((coat) => coat.name.toLowerCase())).size).toBe(POWDER_COATS.length);
    expect(coatCategory("Ironsand")).toBe("PC1");
    expect(coatCategory("ironsand ptx")).toBe("PC2");
    expect(coatCategory("Windsor Grey")).toBe("PC3");
    expect(colourHex("ironsand", "PC1")).toBe(POWDER_COATS.find((coat) => coat.name === "Ironsand")?.hex);
    expect(colourHex("#AABBCC", "PC1")).toBe("#aabbcc");
    expect(colourHex("", "MILL")).toBe("#b8bcbf");
  });

  it("scopes each drawing's colours so two drawings on a page do not clash", () => {
    const one = renderElevation(design(getSystem("ascot")!, { ...base, colourName: "Black", sections: [{ lengthMm: 2000 }] }).drawing);
    const two = renderElevation(design(getSystem("ascot")!, { ...base, colourName: "Titania", sections: [{ lengthMm: 2000 }] }).drawing);
    const id = (svg: string) => svg.match(/<svg[^>]* id="([^"]+)"/)?.[1];
    expect(id(one)).toBeTruthy();
    expect(id(one)).not.toBe(id(two));
    expect(one).toContain(`#${id(one)} .post-body`);
    expect(two).toContain(colourHex("Titania", "PC1"));
  });
});
