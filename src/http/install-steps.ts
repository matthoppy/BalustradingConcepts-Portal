import { numberedPosts, switchedNote } from "../designer/posts";
import type { BomLine, DesignResult } from "../designer/types";
import { setOutLegs } from "./set-out";

/**
 * How to put it up, for this job's own style, fixing and what it fixes to. Figures are from the Unex manuals
 * (NZBAL-B12.0 pp85-94, 126, 190-192, NZBAL-E13.0 pp55-58, EX-BA.01) and Matt's own rules in docs/DESIGNER-RULES.md.
 */
export interface Step {
  title: string;
  text: string;
  hold?: boolean;
}

const BALUSTERS = new Set(["Ascot", "Windsor"]);

function fixingText(result: DesignResult): string {
  const { drawing, lines } = result;
  const face = drawing.fixing === "face";
  const sub = drawing.substrate ?? "";
  if (sub === "concrete" || sub === "masonry") {
    return `Chemset studs, ${face ? "2 a post" : "one in each plate hole"}. Drill 10 for M8 studs or 12 for M10, 10 deeper than the stud goes in (80 in the concrete for M8, 90 for M10). Blow the hole out, brush it, blow it out again. Stand the post in place, plumb, before the epoxy goes in. Fill the hole, then twist the stud in slowly until a little epoxy comes out, and wipe it off. Polymer washer against the aluminium, then the stainless washer and dome nut. Leave it to cure for the time on the cartridge before tightening or loading it. Not under 5 °C.`;
  }
  if (sub === "steel") return `Put the isolating tape between the ${face ? "post" : "plate"} and the steel, then bolt it up, with a polymer washer between the aluminium and the stainless washer.`;
  const posts = numberedPosts(drawing).length * (drawing.sides ?? 1);
  const screws = lines.find((l) => l.code === "BCSM608165" || l.code === "FC8-165");
  const each = screws && posts ? screws.qty / posts : 0;
  // Only where the fixing really has that many holes: a face fix, or the four hole plate.
  const count = Number.isInteger(each) && each > 0 && (face || drawing.plateCode === "BSQB") ? `${each} × ` : "";
  const wood = face ? "the edge joist" : "the joist or nogging, not just the decking";
  if (!screws) return `Fix it into ${wood}, with the fixings on the job's list.`;
  return `${count}M8 × 165 coach screws and washers ${count ? "a post " : ""}into ${wood}. Drill 5.5 the full depth of the screw, then 8 as deep as the plain shank goes. On wet timber, such as an open deck, bond every screw in with Sika Supergrip 2 Hour.`;
}

export function installSteps(result: DesignResult): Step[] {
  const { drawing, lines } = result;
  const style = (drawing.systemName ?? "").split(" ")[0]!;
  const steps: Step[] = [];
  const add = (title: string, text: string, hold = false) => steps.push({ title, text, ...(hold ? { hold } : {}) });
  const has = (code: string) => lines.some((l) => l.qty > 0 && l.code.startsWith(code));
  const face = drawing.fixing === "face";
  const slope = drawing.sections.some((s) => Math.abs(s.pitchDeg) > 0.5);
  const corners = drawing.sections.some((s) => s.cornerAfter);
  const cap = lines.some((l) => l.role === "cap");
  if (drawing.postless) {
    add("Not written yet", `The install steps for ${style} aren't on this sheet yet.`, true);
    return steps;
  }

  const all = numberedPosts(drawing);
  const turned = all.filter((p) => drawing.turnedPosts?.includes(p.number)).map((p) => `P${p.number}: ${switchedNote(drawing, p, all)}.`).join(" ");
  // The first and last post of each side are what the string lines run between.
  const legs = setOutLegs(drawing).filter((leg) => leg.posts.length);
  const ends = [...new Set(legs.flatMap((leg) => [leg.posts[0]!.number, leg.posts.at(-1)!.number]))].sort((x, y) => x - y);
  const between = all.some((p) => !ends.includes(p.number));
  const names = ends.map((n) => `P${n}`).join(", ").replace(/, (P\d+)$/, " and $1");
  if (drawing.fasciaPlate) {
    add("Fix the big plates to the face", `Centre each plate on its post mark, top edge ${drawing.fasciaPlate.topDownMm} below the top of the deck. ${fixingText(result)}`);
  }
  const how = drawing.fasciaPlate
    ? "M10 × 90 countersunk screws through the post and plate, with dome nuts. Wrap the thread in Teflon tape first. Gasket between the post and the plate."
    : fixingText(result);
  const stand = face
    ? `Middle of the post on its mark, foot on the chalk line.${drawing.fasciaPlate ? "" : " Pack behind it solid, the full size of the post, with no gaps."}`
    : "Middle of the post on the chalk line and its mark.";
  add(`Stand ${names} first`, `${stand} Plumb each one both ways as you fix it.${turned ? ` ${turned}` : ""}`);
  add("Fixings", how);
  if (between) add("Posts in between", `Pull a string line along the post tops${legs.length > 1 ? ", one for each side" : ""}, then stand and fix the rest to it the same way.`);

  const under = Math.round(drawing.underspaceMm ?? 0);
  // Two posts at a corner: the rail stops at them and a small piece is made up between.
  const split = lines.some((l) => /corner made up on site/.test(l.description));
  const mitreInner = () => {
    if (corners && !split) add("Mitre the inner top rail at the corners", "Sizes are in the corner table on this sheet.");
  };
  const cornerPiece = () => {
    if (corners && split) add("Make up the inner rail corner piece", "It goes between the two corner posts. Mitre it and cut both legs to fit.");
  };
  const inner = "Screw the inner top rail down to the top of each post, 4 screws a post (10G × 1 inch). Rails join over the middle of a post.";
  if (BALUSTERS.has(style) || drawing.systemName === "Extreme baluster") {
    const plumb = slope ? ", measured straight down" : "";
    const windsor = style === "Windsor";
    add("Rail connectors", "Screw them to the posts, 2 screws each, drilled 4.1.");
    mitreInner();
    add("Make up the panels", windsor ? "Screw the balusters to the bottom rail and the middle rail." : "Screw the balusters to the bottom rail and the inner top rail, through the punched holes.");
    add("Fit the panels", `Sit the ${windsor ? "bottom and middle rails" : "bottom rail"} on the connectors, ${under} clear under the bottom rail${plumb}, and do up the grub screws.`);
    add("Fix the inner top rail", inner);
    cornerPiece();
  } else if (style === "Avon") {
    add("Fit the bottom rail", `Screw the rail connectors to the posts, 2 screws each, drilled 4.1. Sit the bottom rail on them, with ${under} clear under it.${slope ? " Drain hole at the low end." : ""}`);
    mitreInner();
    add("Fit the glass", "Setting blocks 30 in from each end of the bottom rail. The retained gasket goes on the outside. Stand the glass on the blocks, fit the inner top rail with its double seal down over the glass, then push the wedge in from the inside.");
    add("Fix the inner top rail", inner);
    cornerPiece();
  } else {
    add("Fit the infill", `The steps for the ${style} infill aren't on this sheet yet.`, true);
  }
  if (slope && drawing.sections.length > 1) add("Join the sloping rails to the next ones", "The steps for that joint aren't on this sheet yet.", true);
  if (corners && cap) add("Mitre the capping at the corners", "Sizes are in the corner table on this sheet. The mitres go up tight, no gap.");
  if (cap) {
    const spacing = result.panes.length ? 1000 : 750;
    add("Clip the capping on", `It clips down over the inner top rail. Put joins a quarter of the way across a panel, not over a post. Rivet up through the inner rail, drilled 3.3: a pair within 150 of each end of a panel, no more than ${spacing} apart, and one each side of a join.${has("VRCT") || lines.some((l) => /end cap/i.test(l.description)) ? " End caps get one rivet, on one side only, or the rail won't clip on." : ""}`);
  }
  add("Clean up", "Brush off all the drill swarf, because it rusts and stains. Keep the drain holes at the bottom of the posts clear.");
  return steps;
}

const esc = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

export function installHtml(result: DesignResult): string {
  return `<h3>How to install</h3><ol class="site-steps">${installSteps(result).map((s) => `<li${s.hold ? ' class="site-hold"' : ""}><b>${s.hold ? "HOLD · " : ""}${esc(s.title)}.</b> ${esc(s.text)}</li>`).join("")}</ol>`;
}

export const postLengths = (lines: BomLine[]): number[] => lines.filter((l) => l.role === "post" && l.qty > 0 && l.lengthMm).map((l) => l.lengthMm!);
