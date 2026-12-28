import { optimiseCuts } from "../cutting";
import type { BomLine } from "../designer/types";
import { capStockMm } from "../designer/unex";

/**
 * Corner mitres on the capping and inner rail are cut on site (Matt, 28 Dec 2026: "the guys do that on site, more in the
 * site installation instructions"). Corner capping goes out in full lengths. The factory cuts the inner rail square at the
 * same length, out to the long point. The site sheet shows the sizes and which way the angle goes.
 */

type Turn = "left" | "right";
type Mitre = NonNullable<BomLine["mitre"]>;

const NOTE = /(?:^|\. )((?:LEFT end|RIGHT end|Both ends) mitred (?:at the corner|where the run)[\s\S]*)$/;

/** The mitred ends of a piece. Revisions frozen before the turn was kept only have the angles, so there it isn't known. */
export function siteMitre(line: BomLine): Mitre | undefined {
  if (!line.lengthMm || /HOLD/.test(line.description)) return undefined;
  const old = line.role === "cap" ? /Mitred at the deck corner/.test(line.notes ?? "") : !!line.cornerEnds;
  const mitre: Mitre | undefined = line.mitre ?? (old ? { start: "either", finish: "either" } : undefined);
  if (!mitre) return undefined;
  const start = line.endAngleDeg ? mitre.start : undefined;
  const finish = line.endAngle2Deg ? mitre.finish : undefined;
  return start || finish ? { ...(start ? { start } : {}), ...(finish ? { finish } : {}), ...(mitre.posts ? { posts: mitre.posts } : {}) } : undefined;
}

export function mitreText(line: BomLine): string {
  return (NOTE.exec(line.cutNote ?? "")?.[1] ?? "").replace(", left or right turn not picked in the designer", "");
}

/** The piece as the factory cuts it: square where the corner gets mitred on site. */
export function factoryCut(line: BomLine): BomLine {
  const mitre = siteMitre(line);
  if (!mitre) return line;
  const { mitre: _, ...rest } = line;
  const ends = mitre.start && mitre.finish ? "Both ends" : mitre.start ? "LEFT end" : "RIGHT end";
  return {
    ...rest,
    ...(mitre.start ? { endAngleDeg: 0 } : {}),
    ...(mitre.finish ? { endAngle2Deg: 0 } : {}),
    cutNote: [(line.cutNote ?? "").replace(NOTE, ""), `${ends} cut square, mitred on site`].filter(Boolean).join(". "),
  };
}

/** One piece from above, the P1 end on the left. The long point is on the outside of the turn: the top edge turning right. */
function piece(lengthMm: number, start: { deg: number; turn: Turn } | undefined, finish: { deg: number; turn: Turn } | undefined, caption: string): string {
  const [x0, x1, y0, y1] = [8, 252, 34, 70];
  const cut = (deg: number) => Math.min(90, (y1 - y0) * Math.tan((deg * Math.PI) / 180));
  const back = (end: { deg: number; turn: Turn } | undefined, edge: Turn) => (end && end.turn !== edge ? cut(end.deg) : 0);
  // "right" is the top edge here, being the outside of a right turn.
  const points = [
    [x0 + back(start, "right"), y0],
    [x1 - back(finish, "right"), y0],
    [x1 - back(finish, "left"), y1],
    [x0 + back(start, "left"), y1],
  ].map((p) => p.map((v) => Math.round(v * 10) / 10).join(",")).join(" ");
  const tip = (x: number, end: { turn: Turn } | undefined, name: string) =>
    end ? `<circle data-tip="${name} ${end.turn === "right" ? "top" : "bottom"}" cx="${x}" cy="${end.turn === "right" ? y0 : y1}" r="4.5" fill="#c2410c"/>` : "";
  const angle = (end: { deg: number } | undefined, x: number, anchor: string) =>
    end ? `<text x="${x}" y="57" font-size="14" font-weight="bold" text-anchor="${anchor}">${Number(end.deg.toFixed(2))}°</text>` : "";
  return `<svg class="mitre" viewBox="0 0 260 76" role="img" aria-label="${lengthMm} mm to the long point, seen from above. ${caption}" font-family="Arial" fill="#182c40">
    <path d="M${x0} 18H${x1}M${x0} 11v14M${x1} 11v14" stroke="#61758b" fill="none"/><rect x="101" y="4" width="58" height="22" fill="#fff"/><text x="130" y="24" font-size="20" font-weight="bold" text-anchor="middle">${lengthMm}</text>
    <polygon points="${points}" fill="#dfe6ec" stroke="#182c40" stroke-width="1.8"/>${angle(start, x0 + 44, "start")}${angle(finish, x1 - 44, "end")}${tip(x0, start, "start")}${tip(x1, finish, "finish")}
    ${caption ? `<text x="130" y="57" font-size="14" text-anchor="middle">${caption}</text>` : ""}</svg>`;
}

/** Which way the mitres go on a piece cut for a corner. With no turn picked in the designer it shows both. */
export function mitrePicture(line: BomLine): string {
  const mitre = siteMitre(line);
  if (!mitre) return "";
  const draw = (other: Turn, caption: string) => {
    const end = (turn: Turn | "either" | undefined, deg: number | undefined) => (turn && deg ? { deg, turn: turn === "either" ? other : turn } : undefined);
    return piece(line.lengthMm!, end(mitre.start, line.endAngleDeg), end(mitre.finish, line.endAngle2Deg), caption);
  };
  return mitre.start === "either" || mitre.finish === "either" ? draw("left", "If it turns left") + draw("right", "If it turns right") : draw("right", "");
}

/** Capping at a corner is sent out in full lengths and cut on site (Matt, 28 Dec 2026), so no size of it goes on a factory sheet. */
export function siteCap(line: BomLine): boolean {
  return line.role === "cap" && !!line.lengthMm && (!!siteMitre(line) || /HOLD, DON'T CUT[^)]*corner/.test(line.description));
}

export interface FullLengths {
  code: string;
  stockMm: number;
  bars: number;
}

/** How many full lengths cover the corner capping. New bars only: an offcut isn't a full length. */
export function siteCapLengths(lines: BomLine[], kerfMm = 4, stockOf: (code: string) => number = capStockMm): FullLengths[] {
  const byCode = new Map<string, BomLine[]>();
  for (const line of lines) if (line.qty > 0 && siteCap(line)) byCode.set(line.code, [...(byCode.get(line.code) ?? []), line]);
  return [...byCode].map(([code, caps]) => {
    const stockMm = stockOf(code);
    const plan = optimiseCuts({ stockLengthMm: stockMm, kerfMm, minOffcutMm: 500, pieces: caps.map((l) => ({ lengthMm: l.lengthMm!, qty: l.qty })) });
    // A leg as long as the bar has no room for the saw cut, so it takes a bar to itself.
    return { code, stockMm, bars: plan.bars.length + plan.unplaced.length };
  });
}
