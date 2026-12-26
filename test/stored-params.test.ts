import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import type { DesignInput, SystemDef } from "../src/designer/types";
import { mergeStoredSystem } from "../src/http/calc";
import { SEEDED_PARAMETERS } from "../src/http/seed-params";

const seeded = (code: string, extra: Partial<SystemDef> = {}): SystemDef => {
  const known = getSystem(code)!;
  return { ...known, parameters: { ...SEEDED_PARAMETERS[code]!.parameters }, ...extra };
};

describe("stored systems rows", () => {
  it.each([
    ["avon", 898], // 1000 - 88 - 14
    ["spectra", 820], // 1000 - 88 - 90 - 2
    ["vetro", 912], // 1000 - 88
  ])("%s glass uses the catalogue underspace, not the seeded 68", (code, height) => {
    const known = getSystem(code)!;
    const merged = mergeStoredSystem(seeded(code), known);
    expect(merged.parameters.underspace).toBe(88);
    const result = design(merged, { ...known.defaults, heightMm: 1000, posts: 3, sections: [{ lengthMm: 2400 }] } as unknown as DesignInput);
    const glass = result.lines.filter((line) => line.group === "glass");
    expect(glass.length).toBeGreaterThan(0);
    for (const pane of glass) expect(pane.heightMm).toBe(height);
  });

  it("keeps a real edit on an older row", () => {
    const ascot = seeded("ascot");
    ascot.parameters.capDeduct = 30;
    expect(mergeStoredSystem(ascot, getSystem("ascot")!).parameters.capDeduct).toBe(30);
  });

  it("a row saved from the systems page counts only its listed edits", () => {
    const known = getSystem("vetro")!;
    expect(mergeStoredSystem(seeded("vetro", { parameterEdits: {} }), known).parameters.underspace).toBe(88);
    expect(mergeStoredSystem(seeded("vetro", { parameterEdits: { underspace: 80 } }), known).parameters.underspace).toBe(80);
  });
});
