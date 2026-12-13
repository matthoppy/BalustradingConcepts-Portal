import { describe, expect, it } from "vitest";
import { baysFor, designFence, maxCentresMm, findRange } from "../src/fence/engine";

describe("fence engine", () => {
  it("uses panel centres as a fence and PS1 centres as a balustrade", () => {
    const delta = findRange("delta")!;
    expect(maxCentresMm(delta, "boundary", "deck", 1200)).toBe(2300);
    expect(maxCentresMm(delta, "balustrade", "deck", 1200)).toBe(1175);
    expect(maxCentresMm(findRange("arc")!, "balustrade", "deck", 1800)).toBe(1200);
    expect(maxCentresMm(findRange("delta35")!, "balustrade", "deck", 1200)).toBeNull();
    expect(maxCentresMm(findRange("swslat")!, "balustrade", "path", 1800)).toBeNull();
  });

  it("counts bays and posts per run", () => {
    expect(baysFor(20000, 2300)).toBe(9);
    const r = designFence({ rangeId: "delta", heightMm: 1200, use: "boundary", load: "deck", runs: [{ lengthMm: 20000 }, { lengthMm: 4000 }], gates: 1, install: true });
    expect(r.bays).toBe(11);
    expect(r.posts).toBe(13);
    const bay = r.lines.find((l) => l.code === "BL-DELTA-1200-BAY")!;
    const post = r.lines.find((l) => l.code === "BL-DELTA-1200-POST")!;
    expect(bay.qty).toBe(11);
    expect(post.qty).toBe(2);
    expect(r.lines.find((l) => l.code === "INSTALL")!.qty).toBe(13 * 45 + 11 * 20 + 90);
  });

  it("refuses Delta 35 on a deck and warns on a low pool fence", () => {
    const r = designFence({ rangeId: "delta35", heightMm: 1200, use: "balustrade", load: "deck", runs: [{ lengthMm: 5000 }], gates: 0, install: false });
    expect(r.lines).toHaveLength(0);
    expect(r.warnings.join(" ")).toMatch(/not decks/);
    const p = designFence({ rangeId: "delta", heightMm: 950, use: "pool", load: "deck", runs: [{ lengthMm: 5000 }], gates: 0, install: false });
    expect(p.warnings.join(" ")).toMatch(/1200/);
  });
});
