import { describe, expect, it } from "vitest";
import { getSystem } from "../src/designer/catalogue";
import { applyStyleDefaults } from "../src/designer/form";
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

  it("side fixed, the AIA runs down to the blank at the post foot", () => {
    // 20 decking + 190 joist below the deck. The glass must sit at the same level either way.
    for (const code of ["spectra", "vetro"]) {
      const known = getSystem(code)!;
      const cut = (fixing: "top" | "face", id: string) =>
        design(known, { ...known.defaults, fixing, heightMm: 1000, posts: 3, deckingMm: 20, joistMm: 190, sections: [{ lengthMm: 2400 }] } as unknown as DesignInput).lines.find((line) => line.ruleId === `${code}-${id}`)!.lengthMm!;
      expect(cut("top", "aia")).toBe(70);
      expect(cut("face", "aia")).toBe(292); // 88 - 6 + 210
      // AIA top above the deck: 12 plate + 70, and 292 - 210.
      expect(12 + cut("top", "aia")).toBe(cut("face", "aia") - 210);
      // Both posts finish at the same height: 12 on the plate, 210 down the side.
      expect(cut("face", "post") - 210).toBe(cut("top", "post") + 12);
    }
  });

  it("changing style in the form takes the new style's gap, and keeps a typed one", () => {
    const ascot = getSystem("ascot")!;
    const vetro = getSystem("vetro")!;
    // The form posts every field, so Ascot's 68 arrives with the change to Vetro.
    const posted = { ...ascot.defaults, underspaceMm: 68, deckingMm: 20, joistMm: 190, posts: 3, sections: [{ lengthMm: 2400 }] } as unknown as DesignInput;
    const glass = (input: DesignInput) => design(vetro, input).lines.find((line) => line.group === "glass")!.heightMm;
    expect(glass({ ...applyStyleDefaults(posted, vetro, ascot), heightMm: 1000 })).toBe(912);
    expect(glass({ ...applyStyleDefaults({ ...posted, underspaceMm: 80 }, vetro, ascot), heightMm: 1000 })).toBe(920);
  });
});
