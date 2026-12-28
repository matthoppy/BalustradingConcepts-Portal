import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { getSystem } from "../src/designer/catalogue";
import { planFromDesign, postSpacingMm, readCustomerDesign, type CustomerDesign, type SetOutFigures } from "../src/designer/customer-design";
import { design } from "../src/designer/engine";
import { hashPassword, signSession } from "../src/http/auth";
import { asD1, memoryDb } from "./sqlite";

/** Designs as SetOut sends them, with the figures it set each one out to. Sizes only. */
const SENT = JSON.parse(readFileSync(fileURLToPath(new URL("./setout-designs.json", import.meta.url).href), "utf8")) as Array<{ name: string; document: unknown; figures: Required<SetOutFigures> }>;

/** Pool fences as the website draws them, with where it stands each post along each side. Sizes only. */
const POOLS = JSON.parse(readFileSync(fileURLToPath(new URL("./pool-designs.json", import.meta.url).href), "utf8")) as Array<{ name: string; document: unknown; figures: Required<SetOutFigures>; posts: number[][] }>;

const read = (document: unknown): CustomerDesign => {
  const d = readCustomerDesign(document);
  if (!d) throw new Error("not read");
  return d;
};
const sent = (change: Partial<CustomerDesign> & Record<string, unknown> = {}) => ({
  format: 1,
  kind: "barrier",
  design: { project: "balustrade", place: "deck", sides: [{ lengthMm: 5200, turn: 90 }, { lengthMm: 3100, turn: 90 }], style: "ascot", heightMm: 1000, fixing: "side", rail: true, glass: "clear", colour: "Black", surface: "timber", ...change },
});
const planned = (change: Parameters<typeof sent>[0] = {}, figures: SetOutFigures = {}) => planFromDesign(read(sent(change)), figures);
const bays = (run: { system: string; input: Parameters<typeof design>[1] }) => design(getSystem(run.system)!, run.input).drawing.sections.map((section) => section.bays.map((bay) => bay.widthMm));
const total = (widths: number[]) => widths.reduce((sum, width) => sum + width, 0);

describe("a customer's design set out in the Portal", () => {
  const POSTED = SENT.filter(({ document }) => !["panorama", "arena", "mini-post", "finline", "topline"].includes(read(document).style));

  it.each(POSTED)("$name: posts, gaps and the ends add up to the customer's length", ({ document, figures }) => {
    const d = read(document);
    const plan = planFromDesign(d, figures);
    const [run] = plan.runs;
    // A post stands 50 off the house to its edge. Posts are 50 along the rail, and 60 on Extreme but for a top fixed X1500.
    const offHouse = 50 + (d.style.startsWith("x") && !(d.style === "x1500" && d.fixing === "top") ? 30 : 25);
    const intoCorner = (turn: number) => (turn === 0 ? 0 : d.fixing === "side" ? offHouse : Math.sign(turn) * figures.lineInMm * Math.tan((Math.abs(turn) * Math.PI) / 360));
    const alongStairs = run!.name.includes("with the stairs");
    bays(run!)
      .slice(0, d.sides.length)
      .forEach((widths, i) => {
        const start = i === 0 ? offHouse : intoCorner(d.sides[i - 1]!.turn);
        const isLast = i === d.sides.length - 1;
        if (!(isLast && alongStairs)) {
          const end = isLast ? offHouse : intoCorner(d.sides[i]!.turn);
          expect(start + total(widths) + end).toBeCloseTo(d.sides[i]!.lengthMm, 0);
        }
        // Never wider than the picture, or than the Portal's own tables.
        expect(Math.max(...widths)).toBeLessThanOrEqual(postSpacingMm(getSystem(run!.system)!, run!.input, figures.mostMm)! + 0.5);
        // The picture runs a top fixed deck on to the stair's own post, so only there can it have a panel more.
        if (!d.stairEnd) expect(widths.length).toBeGreaterThanOrEqual(figures.panels[i]!);
        expect(run!.sides[i]).toMatchObject({ typedMm: d.sides[i]!.lengthMm, panels: widths.length, shownPanels: figures.panels[i] });
      });
  });

  it.each(SENT)("$name: what the office reads adds up", ({ document, figures }) => {
    for (const run of planFromDesign(read(document), figures).runs) {
      const drawn = bays(run);
      run.sides.forEach((side, i) => {
        if (side.panels === undefined) return;
        const taken = [...side.why.matchAll(/(end posts|first post|last post) (\d+) in/g)].reduce((sum, [, which, mm]) => sum + Number(mm) * (which === "end posts" ? 2 : 1), 0);
        expect(Math.abs(total(drawn[i]!) + taken - side.runMm)).toBeLessThanOrEqual(1.5);
        expect(side.panels * side.centresMm!).toBeGreaterThanOrEqual(total(drawn[i]!) - side.panels);
      });
    }
  });

  it.each(SENT)("$name: every part has a run, or says it is by hand", ({ document, figures }) => {
    const d = read(document);
    const plan = planFromDesign(d, figures);
    if (["arena", "mini-post"].includes(d.style)) {
      expect(plan.runs).toEqual([]);
      expect(plan.byHand[0]).toContain("no rules for this style");
      return;
    }
    expect(plan.runs[0]!.sides.filter((side) => side.label.startsWith("Side"))).toHaveLength(d.sides.length);
    // The deck edge beside stairs that carry straight on is for whoever measures.
    expect(plan.assumed.join(" ").includes("beside them")).toBe(d.stairEnd?.dir === "along" && d.place !== "path");
    if (!d.stairEnd) return expect(plan.byHand).toEqual([]);
    const onStairs = plan.runs.flatMap((run) => run.sides.filter((side) => side.label === "Stairs").flatMap((side) => Array.from({ length: run.input.sides ?? 1 }, () => side.typedMm)));
    // Six steps up is five goings between nosings. √(180² + 280²) = 332.9 each.
    if (plan.leftOut?.includes("the stairs")) expect(plan.byHand.join(" ")).toContain("6 steps up of 180, goings of 280, 1000 wide, on both sides");
    else expect(onStairs).toEqual([1664, 1664]);
  });

  it("sets a deck out along its edge, and a top fix between post centres", () => {
    // 5200 - 75 at the house - 75 at the corner = 5050, and 3100 - 150 = 2950.
    const side = planned({}, { mostMm: 1040 }).runs[0]!;
    expect(side.input.sections.map((section) => section.lengthMm)).toEqual([5200, 3100]);
    expect(bays(side).map((widths) => [widths.length, Math.round(total(widths))])).toEqual([[5, 5050], [3, 2950]]);
    // Two posts at a side fixed corner: 6 and 4.
    expect(side.input.posts).toBe(10);
    // The line of posts is 45 in from the edge: 5200 - 75 - 45 = 5080, and 3100 - 45 - 75 = 2980. One post at the corner.
    const top = planned({ fixing: "top" }, { mostMm: 1250, lineInMm: 45 }).runs[0]!;
    expect(top.input.sections.map((section) => section.lengthMm)).toEqual([5080, 2980]);
    expect(bays(top).map((widths) => widths.length)).toEqual([5, 3]);
    expect(top.input.posts).toBe(9);
    // An inside corner puts the line of posts further round: 5200 - 75 + 45, and 3100 + 45 - 75.
    const inside = planned({ fixing: "top", sides: [{ lengthMm: 5200, turn: -90 }, { lengthMm: 3100, turn: 90 }] }, { lineInMm: 45 }).runs[0]!;
    expect(inside.input.sections.map((section) => section.lengthMm)).toEqual([5170, 3070]);
    expect(inside.input.sections[0]).toMatchObject({ cornerAfter: true, cornerTurn: "right" });
  });

  it("holds the posts closer than the picture where the Portal's tables say so", () => {
    // Two M10 studs in concrete at 1100 high is 1000. Ascot's own table is 1130, which is what the picture went by.
    const run = planned({ fixing: "top", surface: "concrete", heightMm: 1100, sides: [{ lengthMm: 4600, turn: 90 }] }, { mostMm: 1130, panels: [4] }).runs[0]!;
    // 4600 - 150 = 4450: four bays would be 1112.
    expect(bays(run)[0]).toHaveLength(5);
    expect(run.sides[0]).toMatchObject({ panels: 5, shownPanels: 4 });
  });

  it("gives Avon the glass it needs, and tinted glass by thickness", () => {
    expect(planned({ style: "avon", heightMm: 1100 }).runs[0]!.input).toMatchObject({ glassThicknessMm: 8, glassCode: "08CLTGH" });
    expect(planned({ style: "avon", heightMm: 1100, glass: "grey" }).runs[0]!.input).toMatchObject({ glassThicknessMm: 8, glassCode: "008GRYT" });
    expect(planned({ style: "siena", glass: "frosted" }).assumed).toContain("Frosted glass is priced as Etchlite.");
    expect(planned({ style: "panorama", glass: "grey", rail: false }).assumed.join(" ")).toContain("so this has clear in it");
  });

  it("says how many panels are on each side of the stairs, and what the price leaves out", () => {
    const stairEnd = { steps: 6, riseMm: 180, goingMm: 280, dir: "out" as const, both: true, widthMm: 1000 };
    const out = planned({ stairEnd } as never);
    expect(out.leftOut).toBeUndefined();
    expect(out.runs[1]!.sides[0]).toMatchObject({ typed: "6 steps", runMm: 1664, eachSide: true });
    expect(planned({ style: "safa-slat", stairEnd } as never)).toMatchObject({ leftOut: ["the stairs"] });
    expect(out.byHand).toEqual([]);
  });

  it("says when it goes all the way round", () => {
    const sides = [4000, 3000, 4000, 3000].map((lengthMm) => ({ lengthMm, turn: 90 }));
    expect(planned({ fixing: "top", sides }).assumed.join(" ")).toContain("Take one post off");
    expect(planned({ sides: sides.slice(0, 3) }).assumed.join(" ")).not.toContain("all the way round");
  });

  it("fills in the fence calculator for Boundaryline and Urban Group", () => {
    const pool = { project: "pool" as const, place: "path" as const, style: "delta", heightMm: 1200, fixing: "top" as const, surface: "lawn" as const, sides: [{ lengthMm: 8000, turn: 90, gate: { at: "middle", wideMm: 1020 } }, { lengthMm: 5000, turn: 90 }] };
    const plan = planned(pool as never, { gates: [{ side: 0, leftMm: 3490, gateMm: 1020, rightMm: 3490 }] });
    expect(plan.runs).toEqual([]);
    expect(plan.fences).toEqual([{ name: "DuraPanel Delta", params: { company: "Boundaryline", range: "delta", height: "1200", use: "pool", load: "path", fixing: "ground", gates: "1", len0: "3490", len1: "3490", len2: "5000" } }]);
    expect(plan.byHand.join(" ")).toContain("a gate 1020 wide");
    // 8000 and 5000 meet at one post, and the calculator gives each length its own.
    expect(plan.byHand.join(" ")).toContain("1 post too many, where side A meets B");
    // Hard on the corner, the gate hangs on side B's own post. The 85 is that post, not a length of fence.
    const onCorner = planned(pool as never, { gates: [{ side: 0, leftMm: 6895, gateMm: 1020, rightMm: 85 }] });
    expect(onCorner.byHand.join(" ")).not.toContain("too many");
    expect(onCorner.byHand.join(" ")).not.toContain("add one");
    expect(onCorner.fences![0]!.params).toMatchObject({ len0: "6895", len1: "5000" });
    expect(onCorner.fences![0]!.params.len2).toBeUndefined();
    // Hard against the free end, nothing else has that post.
    expect(planned(pool as never, { gates: [{ side: 0, leftMm: 50, gateMm: 1020, rightMm: 6930 }] }).byHand.join(" ")).toContain("hard against the left end of side A. Its post there isn't counted, so add one.");
    // Without SetOut's pieces the gate still comes out of the length.
    expect(planned(pool as never).fences![0]!.params).toMatchObject({ len0: "6980", len1: "5000" });
  });

  it.each(POOLS)("$name: every post is where the customer's picture has it", ({ document, figures, posts }) => {
    const d = read(document);
    const plan = planFromDesign(d, figures);
    // The bays the Portal made on each side, start to end, against the gaps between the picture's posts.
    const made = d.sides.map((): number[] => []);
    const inOrder = plan.runs.flatMap((run) => bays(run).map((widths, i) => ({ side: `${run.sides[i]!.label} ${run.sides[i]!.part ?? ""}`, widths })));
    inOrder.sort((a, b) => a.side.localeCompare(b.side)).forEach(({ side, widths }) => made[side.charCodeAt(5) - 65]!.push(...widths));
    const unex = (i: number) => ["siena", "spectra", "avon", "ascot", "windsor", "keston"].includes(d.sides[i]!.style ?? d.style);
    d.sides.forEach((side, i) => {
      // The fence calculator's sides, and glass on mini posts.
      if (!unex(i)) return expect(made[i]).toEqual([]);
      const gaps = posts[i]!.slice(1).map((x, k) => x - posts[i]![k]!);
      // Gate post to gate post is the opening and a 50 post.
      const fence = side.gate ? gaps.filter((mm) => Math.abs(mm - side.gate!.wideMm - 50) > 0.2) : gaps;
      expect(made[i]!.length).toBe(fence.length);
      made[i]!.forEach((mm, k) => expect(Math.abs(mm - fence[k]!)).toBeLessThan(0.6));
      // The other way: bays, the opening, and what the ends and corners take add up to the side.
      expect(posts[i]![0]! + total(made[i]!) + (side.gate ? side.gate.wideMm + 50 : 0) + side.lengthMm - posts[i]!.at(-1)!).toBeCloseTo(side.lengthMm, -0.5);
    });
    // Posts in the runs, against the picture's with each corner post once.
    const closed = Math.abs(d.sides.reduce((sum, side) => sum + side.turn, 0)) === 360 && d.sides.length > 3;
    const drawn = posts.flat().length - (closed ? d.sides.length : d.sides.length - 1);
    const words = plan.byHand.join(" ");
    const counted = plan.runs.reduce((sum, run) => sum + run.input.posts, 0);
    const twice = plan.byHand.find((line) => line.includes("the style changes"))?.match(/ meets /g)?.length ?? 0;
    if (d.sides.every((_, i) => unex(i))) expect(counted + (words.match(/so add one/g)?.length ?? 0) - (words.includes("Take one post off") ? 1 : 0) - twice).toBe(drawn);
    for (const run of plan.runs) {
      expect(run.input).toMatchObject({ heightMm: 1200, occupancy: "pool", fixing: "top" });
      expect(design(getSystem(run.system)!, run.input).warnings.filter((warning) => warning.code === "f9-height")).toEqual([]);
    }
    const gates = d.sides.filter((side, i) => side.gate && unex(i)).length;
    const elsewhere = d.sides.flatMap((_, i) => (unex(i) ? [] : [String.fromCharCode(65 + i)]));
    expect(plan.leftOut).toEqual([...(gates ? [gates > 1 ? "the gates" : "the gate"] : []), ...(elsewhere.length ? [`side${elsewhere.length > 1 ? "s" : ""} ${elsewhere.join(" and ")}`] : [])]);
  });

  const mixed = (sides: Array<Record<string, unknown>>, styles: Array<[string, string, number, number]>, figures: SetOutFigures = {}, change: Record<string, unknown> = {}) => {
    const document = { ...sent({ project: "pool", style: styles[0]![0], heightMm: 1200, fixing: "top", sides: sides.map((side, i) => ({ turn: 90, ...side, ...(styles[i]![0] === styles[0]![0] ? {} : { style: styles[i]![0] }) })) as never, ...change }), format: 2 };
    return planFromDesign(read(document), { mostMm: styles[0]![2], lineInMm: styles[0]![3], ...figures, styles: styles.map(([, name, mostMm, lineInMm], side) => ({ side, name, mostMm, lineInMm })) });
  };
  const ASCOT: [string, string, number, number] = ["ascot", "Ascot", 930, 45];
  const DELTA: [string, string, number, number] = ["delta", "DuraPanel Delta", 2300, 60];
  const GLASS: [string, string, number, number] = ["pool-glass", "Frameless pool glass", 1800, 70];

  it("sets out a pool with a style on each side", () => {
    const plan = mixed([{ lengthMm: 5000 }, { lengthMm: 8000, gate: { at: "middle", wideMm: 900 } }, { lengthMm: 4000 }], [ASCOT, DELTA, ASCOT], { panels: [6, 4, 5], gates: [{ side: 1, leftMm: 3550, gateMm: 900, rightMm: 3550 }] });
    // Every side stands on the one line, 60 in. 5000 - 50 - 60 = 4890 in 6, and 4000 - 60 - 50 = 3890 in 5.
    expect(plan.runs.map((run) => [run.name, bays(run)[0]!.length, Math.round(total(bays(run)[0]!)), run.input.posts])).toEqual([["Ascot, side A", 6, 4890, 7], ["Ascot, side C", 5, 3890, 6]]);
    expect(plan.runs[0]!.sides[0]!.why).toBe("post centre to post centre, 50 off at the end, 60 off at the corner");
    expect(plan.fences).toEqual([{ name: "DuraPanel Delta, side B", params: { company: "Boundaryline", range: "delta", height: "1200", use: "pool", load: "deck", fixing: "plate", gates: "1", len0: "3550", len1: "3550" } }]);
    expect(plan.sides).toEqual([
      { label: "Side A", style: "Ascot", lengthMm: 5000 },
      { label: "Side B", style: "DuraPanel Delta", lengthMm: 8000, gate: "900 wide, 3550 to its left and 3550 to its right, seen from outside" },
      { label: "Side C", style: "Ascot", lengthMm: 4000 },
    ]);
    expect(plan.leftOut).toEqual(["side B"]);
    expect(plan.byHand.join(" ")).toContain("Where side A meets B and where side B meets C, the style changes and both sides count the corner post. Take one off at each.");
  });

  it("stops a run short of a fence's wider post at the corner", () => {
    const document = { ...sent({ project: "pool", heightMm: 1200, fixing: "top", sides: [{ lengthMm: 5000, turn: 90 }, { lengthMm: 3000, turn: 90, style: "ug-premier" }] as never }), format: 2 };
    const styles = [{ side: 0, mostMm: 930, lineInMm: 45, postMm: 50 }, { side: 1, mostMm: 2450, lineInMm: 67.5, postMm: 65 }];
    const [run] = planFromDesign(read(document), { lineInMm: 67.5, styles }).runs;
    // 5000 - 50 - 67.5 = 4882.5 to the middle of the corner post, which sticks out 32.5 where Ascot's is 25.
    expect(total(bays(run!)[0]!)).toBeCloseTo(4875, 1);
    expect(run!.sides[0]!.why).toBe("post centre to post centre, 50 off at the end, 67.5 off at the corner, 7.5 for the wider post there");
  });

  it("carries a run round the corners in the same style, and only those", () => {
    // All the way round, and only side C is different: D, A and B are one run.
    const plan = mixed([{ lengthMm: 4000 }, { lengthMm: 3000 }, { lengthMm: 4000 }, { lengthMm: 3000 }], [ASCOT, ASCOT, DELTA, ASCOT], { panels: [5, 4, 2, 4] });
    expect(plan.runs.map((run) => run.name)).toEqual(["Ascot, sides D to B"]);
    // Less 60 at every corner: 3000 - 120 and 4000 - 120.
    expect(bays(plan.runs[0]!).map((widths) => [widths.length, Math.round(total(widths))])).toEqual([[4, 2880], [5, 3880], [4, 2880]]);
    expect(plan.runs[0]!.input.posts).toBe(14);
    expect(plan.runs[0]!.input.sections.map((section) => !!section.cornerAfter)).toEqual([true, true, false]);
    expect(plan.byHand.join(" ")).toContain("both sides count the corner post. Take one off at each.");
    expect(plan.byHand.join(" ")).not.toContain("all the way round");
    // Two of the same calculator style that meet have one post too many. The one across from them doesn't.
    const fences = mixed([{ lengthMm: 4000 }, { lengthMm: 3000 }, { lengthMm: 4000 }], [DELTA, DELTA, ["vecta", "DuraPanel Vecta", 2300, 60]]);
    expect(fences.runs).toEqual([]);
    expect(fences.fences!.map(({ name, params }) => [name, params.len0, params.len1])).toEqual([["DuraPanel Delta, sides A and B", "4000", "3000"], ["DuraPanel Vecta, side C", "4000", undefined]]);
    expect(fences.byHand.join(" ")).toContain("DuraPanel Delta: the calculator counts each length on its own, so it has 1 post too many, where side A meets B.");
    expect(fences.byHand.join(" ")).toContain("Where side B meets C, the style changes and both sides count the corner post. Take one off.");
  });

  it("leaves glass on mini posts to be worked out by hand, and says whose post is at the corner", () => {
    const plan = mixed([{ lengthMm: 4000 }, { lengthMm: 6000 }], [GLASS, ["siena", "Siena", 920, 52.5]], { panels: [3, 7] }, { surface: "concrete" });
    // 6000 - 70 - 50 = 5880.
    expect(plan.runs.map((run) => [run.name, Math.round(total(bays(run)[0]!))])).toEqual([["Siena, side B", 5880]]);
    expect(plan.leftOut).toEqual(["side A"]);
    expect(plan.byHand).toEqual([
      "It isn't fenced all the way round. Check what closes off the rest, as that has to keep children out of the pool too.",
      "Side A is 4000 of Frameless pool glass. The Portal has no rules for that style yet, so it has no run and no price. Work it out from the customer's sizes.",
      "Their picture has the Siena post where side A meets B, and the glass on side A starts 40 clear of it.",
    ]);
  });

  it("only takes a style on a side from format 2, and only sets a mix out round a pool", () => {
    const sides = [{ lengthMm: 5000, turn: 90 }, { lengthMm: 3000, turn: 90, style: "avon" }];
    expect(read(sent({ sides })).sides[1]!.style).toBeUndefined();
    expect(planned({ sides }).runs.map((run) => run.system)).toEqual(["ascot"]);
    const deck = planFromDesign(read({ ...sent({ sides }), format: 2 }));
    expect(deck).toMatchObject({ runs: [], sides: [{ style: "Ascot" }, { style: "Avon" }] });
    expect(deck.byHand.join(" ")).toContain("more than one style");
    // Styles that can be climbed or have no posts aren't set out round a pool.
    expect(planned({ project: "pool", style: "safa-slat", heightMm: 1200, fixing: "top" }).runs).toEqual([]);
  });

  it("won't read what isn't a design it knows", () => {
    expect(readCustomerDesign({ ...sent(), format: 3 })).toBeNull();
    expect(readCustomerDesign({ ...sent({ sides: [{ lengthMm: 5000, turn: 90, style: 7 as never }] }), format: 2 })).toBeNull();
    expect(readCustomerDesign(sent({ sides: [] }))).toBeNull();
    expect(readCustomerDesign(sent({ sides: [{ lengthMm: Number.NaN, turn: 90 }] }))).toBeNull();
    expect(readCustomerDesign(sent({ heightMm: 99_999 }))).toBeNull();
    expect(readCustomerDesign("<script>")).toBeNull();
  });
});

const SECRET = "test-session-secret-value";
const TOKEN = "design-test-token-value";
const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe("a design arriving from SetOut", () => {
  let db: ReturnType<typeof memoryDb>;
  let files: Map<string, ArrayBuffer>;
  let environment: Env;

  const payload = (change: Record<string, unknown> = {}) => ({
    job: "job_01",
    id: "design_01",
    revision: 1,
    reference: "BCL-0012",
    url: "https://app.example.com/jobs/job_01",
    customer: { name: "Deck Demo", email: "deck@example.com", phone: "021 000 0000", address: "1 Demo Street, Avondale", postcode: "1026" },
    notes: "Steps are a bit out of level. <b>Call after 3</b>",
    siteMeasure: true,
    name: "Ascot balustrade",
    document: sent(),
    figures: { mostMm: 1040, lineInMm: 45, gates: [], panels: [5, 3] },
    summary: [["Style", "Ascot, square balusters"], ["Length", "8.3 m (A 5.2 m, B 3.1 m)"]],
    setOut: ["Side A: 5200 mm, 6 posts, 5 panels at 1010 centres"],
    warnings: [],
    ...change,
  });
  const send = (body: unknown, options: { token?: string; pictures?: boolean; env?: Partial<Env> } = {}) => {
    const form = new FormData();
    form.set("payload", typeof body === "string" ? body : JSON.stringify(body));
    if (options.pictures !== false) {
      form.append("drawing", new File([PICTURE], "design.jpg", { type: "image/jpeg" }));
      form.append("photo", new File([PICTURE], "my deck.jpg", { type: "image/jpeg" }));
      form.append("photo", new File(["<script>"], "nasty.html", { type: "text/html" }));
    }
    return app.request("http://example.com/api/designs", { method: "POST", headers: { "x-design-token": options.token ?? TOKEN }, body: form }, { ...environment, ...options.env });
  };
  const all = <T>(sql: string, ...values: Array<string | number>) => db.prepare(sql).all(...values) as T[];
  const jobPage = async (id: number, role: "staff" | "installer" = "staff") => {
    const email = `${role}@example.com`;
    const [known] = all<{ id: number }>("SELECT id FROM staff_users WHERE email = ?", email);
    const userId =
      known?.id ??
      Number(
        db
          .prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, 'Office', ?, (SELECT id FROM roles WHERE built_in = ?), ?)")
          .run(email, role, role === "staff" ? "admin" : "installer", await hashPassword("not-used-in-this-test-1")).lastInsertRowid,
      );
    if (role === "installer") {
      const booking = db.prepare("INSERT INTO schedule_bookings (job_id, kind, starts_at, ends_at) VALUES (?, 'install', '2027-01-20T08:00', '2027-01-20T10:00')").run(id);
      db.prepare("INSERT INTO schedule_assignees (booking_id, staff_id) VALUES (?, ?)").run(booking.lastInsertRowid, userId);
    }
    const page = await app.request(`http://example.com/app/jobs/${id}`, { headers: { cookie: `bcl_session=${await signSession(userId, SECRET)}` } }, environment);
    return { status: page.status, html: await page.text() };
  };

  beforeAll(() => {
    db = memoryDb();
    const folder = fileURLToPath(new URL("../migrations/", import.meta.url).href);
    for (const file of readdirSync(folder).sort()) db.exec(readFileSync(folder + file, "utf8"));
    files = new Map();
    environment = {
      DB: asD1(db),
      FILES: { put: async (key: string, value: ArrayBuffer) => void files.set(key, value) },
      ENVIRONMENT: "development",
      SESSION_SECRET: SECRET,
      DESIGN_INTAKE_TOKEN: TOKEN,
    } as unknown as Env;
  });

  it("makes the lead, the draft quote and the files, once", async () => {
    const response = await send(payload());
    expect(response.status).toBe(201);
    const { id, number } = (await response.json()) as { id: number; number: string };
    const [job] = all<Record<string, unknown>>("SELECT * FROM jobs WHERE id = ?", id);
    expect(job).toMatchObject({ number, title: "Ascot balustrade", status: "lead", lead_source: "website", job_type_code: "residential", styles: "Ascot balustrade", approx_metres: 8.3, finish_colour: "Black", substrate: "timber", fixing: "face fix", site_contact_phone: "021 000 0000" });
    expect(all("SELECT name, email FROM customers WHERE id = ?", job!.customer_id as number)).toEqual([{ name: "Deck Demo", email: "deck@example.com" }]);

    const [quote] = all<{ id: number; status: string; sell_total: number }>("SELECT v.id, v.status, v.sell_total FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE q.job_id = ?", id);
    expect(quote!.status).toBe("draft");
    expect(quote!.sell_total).toBeGreaterThan(0);
    const items = all<{ system_code: string; description: string; input_json: string; result_json: string }>("SELECT * FROM quote_items WHERE version_id = ?", quote!.id);
    expect(items.map((item) => [item.system_code, item.description])).toEqual([["ascot", "Deck, sides A to B"]]);
    expect(JSON.parse(items[0]!.input_json).sections.map((section: { lengthMm: number }) => section.lengthMm)).toEqual([5200, 3100]);
    expect(JSON.parse(items[0]!.result_json).lines.length).toBeGreaterThan(0);

    // The page's picture and the photo, but not the web page dressed up as one.
    expect(all<{ filename: string }>("SELECT filename FROM job_files WHERE job_id = ? ORDER BY id", id).map((file) => file.filename)).toEqual(["customer-design.jpg", "my_deck.jpg"]);
    expect(files.size).toBe(2);

    // SetOut trying again gets the same job, and nothing is made twice.
    const again = await send(payload());
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ id, number });
    expect(all("SELECT id FROM quotes WHERE job_id = ?", id)).toHaveLength(1);
    expect(files.size).toBe(2);
  });

  it("shows the design to the office and not to installers", async () => {
    const [{ job_id: id }] = all<{ job_id: number }>("SELECT job_id FROM job_designs WHERE external_job_id = 'job_01'") as [{ job_id: number }];
    const { status, html } = await jobPage(id);
    expect(status).toBe(200);
    expect(html).toContain("Customer's design");
    expect(html).toContain("Measure on site before anything is ordered or cut");
    expect(html).toContain("They asked for a site measure");
    expect(html).toContain('href="https://app.example.com/jobs/job_01"');
    expect(html).toContain("&lt;b&gt;Call after 3&lt;/b&gt;");
    expect(html).not.toContain("<b>Call after 3</b>");
    expect(html).toMatch(/quotes\/\d+\/items\/\d+">Open this run/);
    expect(html).toContain("Until that is done the price on this job is a guide.");
    expect(html).toContain("same as theirs, along the edge, end posts 75 in");
    // 5200 less 75 at each end is 5050, in 5 panels. 3100 is 2950 in 3.
    expect(html).toContain("1010 centres");
    expect(html).toContain("983 centres");
    expect(html).not.toContain("What changed");
    const installer = await jobPage(id, "installer");
    expect(installer.status).toBe(200);
    expect(installer.html).not.toContain("Customer's design");
  });

  it("puts a changed design on the same job and leaves the first quote alone", async () => {
    const before = all<{ input_json: string }>("SELECT i.input_json FROM quote_items i JOIN quote_versions v ON v.id = i.version_id JOIN quotes q ON q.id = v.quote_id JOIN job_designs d ON d.job_id = q.job_id WHERE d.external_job_id = 'job_01'");
    const response = await send(payload({ revision: 2, document: sent({ sides: [{ lengthMm: 5400, turn: 90 }] }), figures: { mostMm: 1040, panels: [6] }, summary: [["Style", "Ascot, square balusters"], ["Length", "5.4 m"]] }));
    expect(response.status).toBe(201);
    const { id } = (await response.json()) as { id: number };
    expect(all("SELECT DISTINCT job_id FROM job_designs WHERE external_job_id = 'job_01'")).toEqual([{ job_id: id }]);
    const quotes = all<{ option_name: string | null; input_json: string }>("SELECT q.option_name, i.input_json FROM quotes q JOIN quote_versions v ON v.quote_id = q.id JOIN quote_items i ON i.version_id = v.id WHERE q.job_id = ? ORDER BY q.id", id);
    expect(quotes.map((quote) => quote.option_name)).toEqual([null, "Changed design 2"]);
    expect(quotes[0]!.input_json).toBe(before[0]!.input_json);
    // A second design on the same job in SetOut is another quote too.
    const another = await send(payload({ id: "design_01b", name: "Avon balustrade", document: sent({ style: "avon" }) }));
    expect(((await another.json()) as { id: number }).id).toBe(id);
    expect(all("SELECT option_name FROM quotes WHERE job_id = ? ORDER BY id DESC LIMIT 1", id)).toEqual([{ option_name: "Avon balustrade" }]);
    const { html } = await jobPage(id);
    expect(html.match(/<h2[^>]*>Customer's design/g)).toHaveLength(2);
    expect(html.match(/Earlier design/g)).toHaveLength(1);
    expect(html).toContain("This change has its own draft quote.");
    expect(html).toContain("Length: 5.4 m. It was 8.3 m (A 5.2 m, B 3.1 m).");
    expect(html).not.toContain("Style: Ascot");
  });

  it("takes the same thing from the designer on the website", async () => {
    const response = await send(payload({ from: "website", job: "website-41", id: "website-41", reference: "W-0041", url: "https://www.example.com/admin/enquiries/41" }));
    expect(response.status).toBe(201);
    const { html } = await jobPage(((await response.json()) as { id: number }).id);
    expect(html).toContain("Website W-0041");
    expect(html).toContain("Open it on the website dashboard");
    expect(html).not.toContain("SetOut W-0041");
  });

  it("still makes the job when there is nothing the Portal can set out", async () => {
    const byHand = await send(payload({ job: "job_02", id: "design_02", name: "Arena Points balustrade", document: sent({ style: "arena" }) }));
    expect(byHand.status).toBe(201);
    const { id } = (await byHand.json()) as { id: number };
    expect(all("SELECT id FROM quotes WHERE job_id = ?", id)).toEqual([]);
    expect((await jobPage(id)).html).toContain("The Portal has no rules for this style yet");

    const unread = await send(payload({ job: "job_03", id: "design_03", document: { format: 9, kind: "barrier" } }));
    expect(unread.status).toBe(201);
    expect((await jobPage(((await unread.json()) as { id: number }).id)).html).toContain("couldn't read this design");

    const fence = await send(payload({ job: "job_04", id: "design_04", name: "DuraPanel Delta pool fence", document: sent({ project: "pool", place: "path", style: "delta", heightMm: 1200, fixing: "top", surface: "lawn" }) }));
    const fenceJob = ((await fence.json()) as { id: number }).id;
    expect(all("SELECT job_type_code FROM jobs WHERE id = ?", fenceJob)).toEqual([{ job_type_code: "pool" }]);
    expect((await jobPage(fenceJob)).html).toContain("/app/fencing?company=Boundaryline&amp;range=delta&amp;height=1200");
  });

  it("shows which style is on which side, and what is priced where", async () => {
    const document = { ...sent({ project: "pool", heightMm: 1200, fixing: "top", sides: [{ lengthMm: 5000, turn: 90 }, { lengthMm: 8000, turn: 90, style: "delta", gate: { at: "middle", wideMm: 900 } }, { lengthMm: 4000, turn: 90, style: "avon" }] as never }), format: 2 };
    const styles = [{ side: 0, style: "ascot", name: "Ascot", mostMm: 930, lineInMm: 45 }, { side: 1, style: "delta", name: "DuraPanel <b>Delta</b>", mostMm: 2300, lineInMm: 60 }, { side: 2, style: "avon", name: "Avon", mostMm: 930, lineInMm: 45 }];
    const response = await send(payload({ from: "website", job: "job_09", id: "design_09", name: "Pool fence in 3 styles", document, figures: { mostMm: 930, lineInMm: 45, panels: [6, 4, 5], gates: [{ side: 1, leftMm: 3550, gateMm: 900, rightMm: 3550 }], styles } }));
    expect(response.status).toBe(201);
    const { id } = (await response.json()) as { id: number };
    expect(all("SELECT job_type_code, approx_metres FROM jobs WHERE id = ?", id)).toEqual([{ job_type_code: "pool", approx_metres: 17 }]);
    const items = all<{ system_code: string; description: string; price_json: string }>("SELECT i.* FROM quote_items i JOIN quote_versions v ON v.id = i.version_id JOIN quotes q ON q.id = v.quote_id WHERE q.job_id = ? ORDER BY i.sort_order", id);
    expect(items.map((item) => [item.system_code, item.description])).toEqual([["ascot", "Ascot, side A"], ["avon", "Avon, side C"]]);
    expect(items.every((item) => JSON.parse(item.price_json).total > 0)).toBe(true);
    const { html } = await jobPage(id);
    expect(html).toContain("Style on each side");
    expect(html).toContain("DuraPanel &lt;b&gt;Delta&lt;/b&gt;");
    expect(html).toContain("Gate 900 wide, 3550 to its left and 3550 to its right");
    expect(html).toContain("a guide. Not in that price: side B.");
    expect(html).toContain("/app/fencing?company=Boundaryline&amp;range=delta&amp;height=1200&amp;use=pool&amp;load=deck&amp;fixing=plate&amp;gates=1&amp;len0=3550&amp;len1=3550&amp;job=");
    expect(html).toContain("Filled in: 1200 high, 1 gate, and their lengths of 3550 and 3550.");
    expect(html).toContain("not on the draft quote");
  });

  it("still shows a design kept before there could be more than one style", async () => {
    const response = await send(payload({ job: "job_10", id: "design_10", document: sent({ style: "delta" }) }));
    const { id } = (await response.json()) as { id: number };
    const kept = (plan: Record<string, unknown>) => db.prepare("UPDATE job_designs SET plan_json = ? WHERE external_id = 'design_10'").run(JSON.stringify({ runs: [], byHand: [], assumed: [], ...plan }));
    kept({ fence: { company: "Boundaryline", range: "delta", len0: "5000" } });
    const { html } = await jobPage(id);
    expect(html).toContain("/app/fencing?company=Boundaryline&amp;range=delta&amp;len0=5000&amp;job=");
    expect(html).toContain("so there is no draft quote");
    kept({ runs: [{ itemId: 0, name: "Deck", sides: [] }], stairsLeftOut: true });
    expect((await jobPage(id)).html).toContain("a guide. Not in that price: the stairs.");
  });

  it("keeps the job when the pictures won't store, and takes them on the next try", async () => {
    const noFiles = { FILES: { put: async () => Promise.reject(new Error("down")) } } as unknown as Partial<Env>;
    const first = await send(payload({ job: "job_05", id: "design_05" }), { env: noFiles });
    expect(first.status).toBe(201);
    const { id } = (await first.json()) as { id: number };
    expect(all("SELECT id FROM job_files WHERE job_id = ?", id)).toEqual([]);
    expect((await send(payload({ job: "job_05", id: "design_05" }))).status).toBe(200);
    expect(all("SELECT id FROM job_files WHERE job_id = ?", id)).toHaveLength(2);
  });

  it("doesn't make a second job while the first is being saved", async () => {
    db.prepare("INSERT INTO job_designs (external_job_id, external_id, revision, payload_json) VALUES ('job_06', 'design_06', 1, '{}')").run();
    expect((await send(payload({ job: "job_06", id: "design_06" }))).status).toBe(409);
    // It stopped part way. Two minutes on, the next try finishes it.
    db.prepare("UPDATE job_designs SET received_at = datetime('now', '-3 minutes') WHERE external_id = 'design_06'").run();
    expect((await send(payload({ job: "job_06", id: "design_06" }))).status).toBe(201);
    expect(all("SELECT id FROM job_designs WHERE external_id = 'design_06' AND job_id IS NOT NULL")).toHaveLength(1);
  });

  it("takes designs only from SetOut", async () => {
    const jobs = () => all("SELECT id FROM jobs").length;
    const before = jobs();
    expect((await send(payload({ job: "job_07", id: "design_07" }), { token: "not-the-token" })).status).toBe(401);
    expect((await send(payload({ job: "job_07", id: "design_07" }), { env: { DESIGN_INTAKE_TOKEN: undefined } })).status).toBe(401);
    expect((await send("not json")).status).toBe(400);
    expect((await send(payload({ job: "job_07", id: "design_07", customer: { name: "No contact" } }))).status).toBe(400);
    expect(jobs()).toBe(before);
    // A link that isn't a web address is dropped, so it can't be tapped.
    const response = await send(payload({ job: "job_08", id: "design_08", url: "javascript:alert(1)" }));
    expect((await jobPage(((await response.json()) as { id: number }).id)).html).not.toContain("javascript:alert");
  });
});
