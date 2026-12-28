import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { baysFor, designFence, FENCE_RANGES, FENCE_SUPPLY_MARKUP, findRange, maxCentresMm, type FenceInput } from "../src/fence/engine";
import { buildLookup } from "../src/http/calc";
import { fencePage, parseFenceQuery } from "../src/http/fence";
import { priceBom } from "../src/pricing";
import { asD1, memoryDb } from "./sqlite";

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

const urban = (rangeId: string, over: Partial<FenceInput> = {}): FenceInput => ({
  rangeId, heightMm: 1200, use: "boundary", load: "deck", runs: [{ lengthMm: 20000 }], gates: 0, install: false, ...over,
});

/** The live price list: every migration that touches components, in order. */
async function fencePrices() {
  const db = memoryDb();
  for (const f of ["0001_schema", "0002_seed", "0003_systems", "0004_pricebook", "0014_boundaryline_fencing", "0019_urban_group_fencing"])
    db.exec(readFileSync(`migrations/${f}.sql`, "utf8"));
  return { db, lookup: await buildLookup(asD1(db)) };
}
const AT_COST = { aluminium: 1, hardware: FENCE_SUPPLY_MARKUP, glass: 1, labour: 1, gst: 0.15, maxDiscount: 0, edgePolishPerM: 0 };

describe("Urban Group", () => {
  it("uses the PS1 post centres for each height, load and post fixing", () => {
    const at = (id: string, use: "pool" | "balustrade", load: "deck" | "path", fixing: "ground" | "plate") =>
      findRange(id)!.heights.map((h) => maxCentresMm(findRange(id)!, use, load, h, fixing));
    // StabiFence heights 1200, 1400, 1600, 1800, 2000. 1400 and 2000 are not in the PS1.
    expect(at("ug-stabifence", "pool", "path", "ground")).toEqual([1875, null, 1400, 937, null]);
    expect(at("ug-stabifence", "pool", "path", "plate")).toEqual([1150, null, 937, 625, null]);
    expect(at("ug-stabifence", "balustrade", "path", "ground")).toEqual([1875, null, 1400, 937, null]);
    expect(at("ug-stabifence", "balustrade", "path", "plate")).toEqual([1150, null, 937, 625, null]);
    // Fresno heights 1200, 1500, 1800.
    expect(at("ug-fresno", "pool", "path", "ground")).toEqual([1900, 1600, 1200]);
    expect(at("ug-fresno", "pool", "path", "plate")).toEqual([1200, 1000, 800]);
    expect(at("ug-fresno", "balustrade", "path", "ground")).toEqual([1700, 1600, 1200]);
    expect(at("ug-fresno", "balustrade", "path", "plate")).toEqual([1000, 1000, 700]);
  });

  it("always uses base plated centres on a deck, whatever is picked", () => {
    for (const fixing of ["ground", "plate"] as const) {
      expect(findRange("ug-stabifence")!.heights.map((h) => maxCentresMm(findRange("ug-stabifence")!, "balustrade", "deck", h, fixing))).toEqual([937, null, 937, 625, null]);
      expect(findRange("ug-fresno")!.heights.map((h) => maxCentresMm(findRange("ug-fresno")!, "balustrade", "deck", h, fixing))).toEqual([1000, 1000, 700]);
    }
    const r = designFence(urban("ug-fresno", { use: "balustrade", runs: [{ lengthMm: 5000 }] }));
    expect(r).toMatchObject({ centresMm: 1000, plated: true, bays: 5, posts: 6 });
    expect(r.warnings.join(" ")).toMatch(/base plated centres/);
  });

  it("holds back every use Urban hasn't published centres for, and says why", () => {
    const refused = (id: string, use: "pool" | "balustrade", load: "deck" | "path", heightMm = findRange(id)!.heights[0]) => {
      const r = designFence(urban(id, { use, load, heightMm }));
      expect(r.lines, `${id} ${use} ${load}`).toHaveLength(0);
      return r.warnings.join(" ");
    };
    for (const id of ["ug-stabifence-vertical", "ug-groove", "ug-stabi-slat", "ug-stabi-slat-top", "ug-colourfence", "ug-assure-hd", "ug-secura"]) {
      refused(id, "pool", "path");
      refused(id, "balustrade", "path");
      refused(id, "balustrade", "deck");
    }
    for (const id of ["ug-aventis", "ug-paladin", "ug-premier", "ug-maximus", "ug-assure"]) {
      expect(refused(id, "balustrade", "deck")).toMatch(/deck/);
      expect(maxCentresMm(findRange(id)!, "balustrade", "path", findRange(id)!.heights[0])).not.toBeNull();
    }
    expect(refused("ug-assure-hd", "pool", "path")).toMatch(/100 mm/);
    for (const id of ["ug-aventis", "ug-premier"]) expect(refused(id, "pool", "path", 1000)).toMatch(/at least 1200/);
    expect(refused("ug-stabifence", "pool", "path", 1400)).toMatch(/1200, 1600, 1800 mm/);
  });

  it("prices by the metre plus a fixed amount per job", async () => {
    const { lookup } = await fencePrices();
    // Premier 1200, 20 m: 20 x 111 + 166.50 = 2386.50. GST 357.98 (357.975 rounded up).
    const r = designFence(urban("ug-premier"));
    expect(r.lines.map((l) => [l.code, l.qty])).toEqual([["UG-PREMIER-1200-M", 20], ["UG-PREMIER-1200-JOB", 1]]);
    expect(r).toMatchObject({ bays: 9, posts: 10 });
    const p = priceBom(r.lines, lookup, AT_COST, 0, "PC1");
    expect(p.nett).toBe(2386.5);
    expect(p.total).toBeCloseTo(2744.48, 1);
    // ColourFence 1800, runs of 12.35 m and 4.4 m, one gate: 16.75 x 105 + 150 = 1908.75, gate has no price.
    const c = designFence(urban("ug-colourfence", { heightMm: 1800, runs: [{ lengthMm: 12350 }, { lengthMm: 4400 }], gates: 1 }));
    const cp = priceBom(c.lines, lookup, AT_COST, 0, "PC1");
    expect(c.bays).toBe(6 + 2);
    expect(c.posts).toBe(7 + 3);
    expect(cp.nett).toBe(1908.75);
    expect(cp.lines.filter((l) => l.missingPrice).map((l) => l.line.code)).toEqual(["UG-COLOURFENCE-1800-GATE"]);
    // Paladin 1500, 6 m and 2 gates: 6 x 269 + 403.50 + 2 x 700 = 3417.50.
    const g = designFence(urban("ug-paladin", { heightMm: 1500, runs: [{ lengthMm: 6000 }], gates: 2 }));
    expect(priceBom(g.lines, lookup, AT_COST, 0, "PC1").nett).toBe(3417.5);
  });

  it("gives no price where the posts are closer than a full panel", async () => {
    const { lookup } = await fencePrices();
    const r = designFence(urban("ug-assure", { use: "balustrade", load: "path", runs: [{ lengthMm: 5000 }] }));
    expect(r).toMatchObject({ centresMm: 1265, bays: 4, posts: 5 });
    expect(r.lines.map((l) => [l.code, l.qty])).toEqual([["UG-ASSURE-1200-BAY", 4], ["UG-ASSURE-1200-POST", 1]]);
    expect(r.warnings.join(" ")).toMatch(/No price at 1265/);
    const p = priceBom(r.lines, lookup, AT_COST, 0, "PC1");
    expect(p.lines.every((l) => l.missingPrice)).toBe(true);
    expect(p.nett).toBe(0);
  });

  it("only has prices the calculator can use, and leaves Boundaryline alone", async () => {
    const { db } = await fencePrices();
    const made = new Set<string>();
    for (const range of FENCE_RANGES.filter((r) => r.company === "Urban Group"))
      for (const heightMm of range.heights) for (const l of designFence(urban(range.id, { heightMm, gates: 1 })).lines) made.add(l.code);
    const codes = (db.prepare("SELECT code FROM components WHERE code LIKE 'UG-%'").all() as Array<{ code: string }>).map((r) => r.code);
    expect(codes).toHaveLength(97);
    expect(codes.filter((c) => !made.has(c))).toEqual([]);
    const count = (list: string) =>
      (db.prepare("SELECT COUNT(*) AS n FROM component_prices WHERE price_list_name = ?").get(list) as { n: number }).n;
    expect(count("Urban Group web 2026-12")).toBe(97);
    expect(count("Boundaryline web 2026-12")).toBe(86);
    // Running it twice adds nothing.
    db.exec(readFileSync("migrations/0019_urban_group_fencing.sql", "utf8"));
    expect(count("Urban Group web 2026-12")).toBe(97);
  });
});

describe("fence page", () => {
  const page = (q: Record<string, string>) => {
    const input = parseFenceQuery(q);
    return { input, html: fencePage(q, input, designFence(input), null, false) };
  };

  it("opens on Boundaryline without the Urban Group extras", () => {
    const { input, html } = page({ len0: "20000" });
    expect(input).toMatchObject({ company: "Boundaryline", heightMm: 1200, fixing: "ground" });
    expect(html).not.toContain('name="fixing"');
    expect(html).not.toContain("Urban Group range");
  });

  it("falls back to a height the style is made in and says so", () => {
    const { input, html } = page({ company: "Urban Group", range: "ug-secura", height: "1200", len0: "20000" });
    expect(input.heightMm).toBe(1800);
    expect(html).toContain("doesn't come in 1200 mm");
    expect(html).toContain("Urban Group range");
  });

  it("shows Urban's guide range beside the total, on the supply only", async () => {
    const { lookup } = await fencePrices();
    const input = parseFenceQuery({ company: "Urban Group", range: "ug-premier", len0: "20000", install: "1" });
    const result = designFence(input);
    const priced = priceBom(result.lines, lookup, AT_COST, 0, "PC1");
    // 2386.50 less 10% is 2147.85, plus 15% is 2744.48.
    expect(fencePage({}, input, result, priced, true)).toContain("Allow $2,150 to $2,740 excl. GST");
  });

  it("says what a refused style can be swapped for", () => {
    const { html } = page({ company: "Urban Group", range: "ug-paladin", height: "1200", use: "balustrade", load: "deck", len0: "6000" });
    expect(html).toContain("Not priced");
    expect(html).toContain("gives post centres for this at 1200 mm in: StabiFence Classic, Fresno slat.");
  });

  it("only points to a PS1 for the styles that have one", () => {
    const warns = (id: string, use: "pool" | "balustrade") => designFence(urban(id, { use, load: "path" })).warnings.join(" ");
    expect(warns("ug-fresno", "pool")).toMatch(/PS1 fixing detail/);
    expect(warns("ug-paladin", "balustrade")).not.toMatch(/PS1 fixing detail/);
    expect(warns("ug-paladin", "balustrade")).toMatch(/doesn't give the load/);
    expect(warns("delta", "balustrade")).toMatch(/Boundaryline PS1 fixing detail/);
  });

  it("says which heights and documents a rating covers", () => {
    const { html } = page({ company: "Urban Group", range: "ug-stabifence", len0: "20000" });
    expect(html).toContain("PS1, decks too, 1200, 1600, 1800 only");
    expect(html).toContain("<td>Data sheet, 1200 only</td>");
    expect(html).toContain("Not in Urban's PS1 at 1400 or 2000 high");
  });

  it("asks how the posts are fixed only where it changes the centres", () => {
    expect(page({ company: "Urban Group", range: "ug-fresno", len0: "1000" }).html).toContain('name="fixing"');
    expect(page({ company: "Urban Group", range: "ug-assure", len0: "1000" }).html).not.toContain('name="fixing"');
  });
});
