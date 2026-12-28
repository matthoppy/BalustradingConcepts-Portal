import { numberedPosts } from "../designer/posts";
import type { DrawingModel } from "../designer/types";

/**
 * Where the installers start. Matt, 28 Dec 2026: "the site install sheet needs to have where to start, that could be
 * pinging a chalk line from a certain point back to get the centre of the posts or the deck", then "it will be based on
 * how it's measured as well". So each side is taped from the thing it was measured from, and every number runs from there.
 */
export interface SetOutLeg {
  /** What the tape hooks on. */
  start: string;
  /** What is at the other end, and what the tape reads there. */
  end: string;
  endMm: number;
  /** The tape runs back towards P1. */
  back: boolean;
  slope: boolean;
  posts: Array<{ number: number; mm: number }>;
  /** Only the post itself was measured from, so nothing on site says where the tape goes. */
  loose?: boolean;
  /** Why there are no numbers. */
  hold?: string;
}

interface Datum {
  text: string;
  /** From the datum to the end of the rail line, in along the side. */
  inMm: number;
  /** Something already on site to hook on, not just where a post was going to go. */
  solid: boolean;
  hold?: string;
}

const isSlope = (deg: number) => Math.abs(deg) > 0.5;

function datum(model: DrawingModel, i: number, side: "start" | "finish"): Datum {
  const section = model.sections[i]!;
  const start = side === "start";
  const posts = numberedPosts(model);
  const here = posts.find((p) => (start ? (p.section === i && p.alongMm < 1) || (p.before === i - 1 && p.after === i) : (p.section === i && Math.abs(p.alongMm - section.lengthMm) < 1) || (p.before === i && p.after === i + 1)));
  const centre = here ? `Centre of P${here.number}` : "Change of slope";
  if (i !== (start ? 0 : model.sections.length - 1)) {
    const joint = model.sections[start ? i - 1 : i]!;
    const other = model.sections[start ? i - 1 : i + 1]!;
    if (!joint.cornerAfter) return { text: centre, inMm: 0, solid: false };
    const inset = (start ? section.insetStartMm : section.insetEndMm) ?? 0;
    if (inset > 0) return { text: "Deck corner", inMm: inset, solid: true, ...(joint.cornerTurn === "right" && !isSlope(joint.pitchDeg) && !isSlope(model.sections[start ? i : i + 1]!.pitchDeg) ? { hold: "where the posts go at an inside deck corner isn't worked out" } : {}) };
    const crosses = model.fixing === "top" && !isSlope(section.pitchDeg) && !isSlope(other.pitchDeg);
    return crosses && here ? { text: `Where the chalk lines cross, the centre of P${here.number}`, inMm: 0, solid: true } : { text: centre, inMm: 0, solid: false };
  }
  const kind = (start ? model.startEnd : model.finishEnd) ?? "post";
  const inMm = start ? section.measuredStartMm : section.measuredEndMm;
  const note = section.measureNote ?? "";
  if (kind === "building") {
    // A revision saved before the set-out was kept has the wall set-off only where it was measured on the deck edge.
    const off = inMm ?? (start ? section.insetStartMm : section.insetEndMm);
    return { text: "House wall", inMm: off ?? 0, solid: true, ...(off ? {} : { hold: "how far the first post stands off the house isn't in this design" }) };
  }
  if (kind === "wall") return { text: "Wall or post the rail fixes to", inMm: 0, solid: true };
  if (kind === "existing") return { text: "Existing balustrade", inMm: 0, solid: true };
  if (kind === "corner") return { text: "Centre of the post it joins", inMm: 0, solid: true };
  if (kind === "open") return { text: "Open end", inMm: 0, solid: false };
  if (kind === "edge" && inMm) return { text: isSlope(section.pitchDeg) ? "End of the stringer" : "End of the deck", inMm, solid: true };
  if (inMm && note === "deck edge") return { text: "End of the deck", inMm, solid: true };
  if (inMm && note === "to outside of post") return { text: `Outside face of ${here ? `P${here.number}` : "the end post"}`, inMm, solid: false };
  return { text: centre, inMm: 0, solid: false };
}

export function setOutLegs(model: DrawingModel): SetOutLeg[] {
  if (model.postless || model.bare) return [];
  const posts = numberedPosts(model);
  return model.sections.map((section, i) => {
    const from = datum(model, i, "start");
    const to = datum(model, i, "finish");
    const back = to.solid && !from.solid;
    const here1 = / of P\d+$/.test(from.text);
    const [near, far] = back ? [to, from] : [from, to];
    const length = section.lengthMm;
    const marks = posts
      .filter((p) => p.section === i || (p.before === i && p.after === i + 1))
      .map((p) => ({ number: p.number, along: p.section === i ? p.alongMm : length }))
      .map((p) => ({ number: p.number, mm: Math.round(near.inMm + (back ? length - p.along : p.along)) }));
    return {
      start: near.text,
      end: far.text,
      endMm: Math.round(near.inMm + length + far.inMm),
      back,
      slope: isSlope(section.pitchDeg),
      posts: marks,
      ...(i === 0 && !near.solid && here1 ? { loose: true } : {}),
      ...(near.hold || far.hold ? { hold: near.hold ?? far.hold } : {}),
    };
  });
}

const esc = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** One side from above, the way every drawing is: from outside, P1's end on the left and the deck behind. */
function legPicture(model: DrawingModel, leg: SetOutLeg): string {
  const [left, right] = [46, 654];
  const top = model.fixing === "top";
  const edge = 84;
  const line = top ? 50 : edge + 11;
  const x = (mm: number) => {
    const along = (mm / Math.max(1, leg.endMm)) * (right - left);
    return leg.back ? right - along : left + along;
  };
  const hook = x(0);
  // The word goes between two posts, clear of the lines down to the numbers.
  const sorted = leg.posts.map((p) => x(p.mm)).sort((a, b) => a - b);
  const clear = sorted.length > 1 ? (sorted[0]! + sorted[1]!) / 2 : 350;
  const far = sorted.length > 2 ? (sorted.at(-1)! + sorted.at(-2)!) / 2 : clear;
  const out: string[] = [`<rect x="${left - 12}" y="${edge - 72}" width="${right - left + 24}" height="72" fill="#eadfce"/><path d="M${left - 12} ${edge}H${right + 12}" stroke="#6b5a44" stroke-width="3"/>`];
  out.push(`<text x="${clear}" y="${top ? 36 : 44}" text-anchor="middle" fill="#6b5a44">${leg.slope ? "Stair" : "Deck"}</text>`);
  for (const [text, at] of [[leg.start, hook], [leg.end, x(leg.endMm)]] as const) {
    if (/wall/i.test(text)) out.push(`<rect x="${at < 350 ? at - 34 : at}" y="12" width="34" height="100" fill="#9aa5af"/>`);
  }
  out.push(`<text x="${far}" y="${edge + 16}" text-anchor="middle" font-size="13" fill="#6b5a44">${leg.slope ? "Outside" : "Deck edge"}</text>`);
  if (top) out.push(`<text x="${far}" y="${line + 21}" text-anchor="middle" font-size="14" fill="#0667a8">Chalk line${model.setBackMm && !leg.slope ? `, ${model.setBackMm} in` : ""}</text><path d="M${left - 4} ${line}H${right + 4}" stroke="#0667a8" stroke-width="2.5" stroke-dasharray="9 5"/>`);
  let last = { at: -99, low: false };
  for (const post of [...leg.posts].sort((a, b) => x(a.mm) - x(b.mm))) {
    const at = x(post.mm);
    const low = at - last.at < 62 && !last.low;
    last = { at, low };
    // Beside the start line, not under it.
    const onHook = Math.abs(at - hook) < 14;
    out.push(`<rect x="${at - 8}" y="${line - 8}" width="16" height="16" fill="#182c40"/><path d="M${at} ${line + 8}V${low ? 146 : 124}" stroke="#182c40"/>
      <text x="${at + (onHook ? (leg.back ? -14 : 14) : 0)}" y="${line - 14}" text-anchor="${onHook ? (leg.back ? "end" : "start") : "middle"}" font-weight="bold">P${post.number}</text><text x="${at}" y="${low ? 162 : 140}" text-anchor="middle" font-weight="bold" font-size="18">${post.mm}</text>`);
  }
  out.push(`<path d="M${hook} -12V118" stroke="#c2410c" stroke-width="3"/><path d="M${hook} -12l${leg.back ? -16 : 16} 7l${leg.back ? 16 : -16} 7z" fill="#c2410c"/><text x="${hook + (leg.back ? -20 : 20)}" y="0" text-anchor="${leg.back ? "end" : "start"}" fill="#c2410c" font-weight="bold">START</text>`);
  if (!leg.posts.some((p) => p.mm === leg.endMm)) {
    const end = x(leg.endMm);
    out.push(`<path d="M${end} -12V118" stroke="#6b5a44" stroke-width="2"/><text x="${end + (leg.back ? 8 : -8)}" y="0" text-anchor="${leg.back ? "start" : "end"}" fill="#6b5a44">${esc(leg.end)} <tspan font-weight="bold">${leg.endMm}</tspan></text>`);
  }
  return `<svg class="set-out" viewBox="0 -18 700 184" role="img" aria-label="Post centres from the start point" font-family="Arial" font-size="15" fill="#182c40">${out.join("")}</svg>`;
}

/** The chalk line: how far in, or on a face fix how far down the face. */
function chalkLine(model: DrawingModel, postLengths: number[]): string {
  const level = model.sections.every((s) => !isSlope(s.pitchDeg));
  const base = model.baseAboveMm ?? 0;
  const cut = level && new Set(postLengths).size === 1 ? postLengths[0]! : undefined;
  // From the posts as they are cut, so the drawing's height and the post can't disagree on site.
  const finish = (top: number) => ` The post tops finish ${Math.round(top)} above the finished floor${model.capAboveMm ? `, and the top rail ${Math.round(top + model.capAboveMm)}` : ""}.`;
  if (model.fixing === "face") {
    const foot = (model.faceDownMm ?? 0) - base;
    const tops = cut ? finish(cut - foot) : "";
    return `<p><b>Mark the post centres along the top edge of the deck</b>, then square each one down the face.</p>${level
      ? `<p><b>Ping a level chalk line along the face, ${Math.round(foot)} below the finished floor.</b> The foot of every post sits on it.${tops}</p>`
      : ""}`;
  }
  const tops = cut ? finish(base + (model.plateThickMm ?? 0) + cut) : "";
  const many = model.sections.length > 1;
  const flat = model.sections.some((s) => !isSlope(s.pitchDeg));
  if (!flat) return "<p><b>Ping the chalk line up the stringer</b> and mark the post centres along it.</p>";
  const stair = model.sections.some((s) => isSlope(s.pitchDeg)) ? " On the stair it runs up the stringer." : "";
  return `${model.setBackMm
    ? `<p><b>Ping a chalk line ${model.setBackMm} in from the deck edge</b>${many ? " along each side" : ""}. The middle of every post stands on it.${stair}${tops}</p>`
    : `<p><b>Ping a chalk line${many ? " along each side" : ""}, in from the deck edge.</b> The middle of every post stands on it.${stair}${tops}</p><p class="site-hold"><b>HOLD · how far in the line goes isn't in this design.</b></p>`}`;
}

export function whereToStart(model: DrawingModel, postLengths: number[]): string {
  const legs = setOutLegs(model);
  if (!legs.length) return `<h3>Where to start</h3><p class="site-hold"><b>HOLD · the set-out for ${esc(model.systemName ?? "this style")} isn't worked out yet.</b></p>`;
  const many = legs.length > 1;
  return `<h3>Where to start</h3>${chalkLine(model, postLengths)}
    <p>Hook the tape at START and leave it there. Every number is from START to the middle of the post${legs.some((l) => l.slope) ? ", along the slope on a stair" : ""}. Each side is drawn as you see it from outside.${(model.sides ?? 1) > 1 ? " Both sides are the same." : ""}</p>
    ${legs.map((leg, i) => `<div class="site-leg">${many ? `<b>Side ${i + 1}</b> · ` : ""}${leg.hold ? `<span class="site-hold"><b>HOLD · ${esc(leg.hold)}.</b></span>` : `<b class="site-start">START: ${esc(leg.start)}</b>
      ${legPicture(model, leg)}
      ${leg.loose ? `<p class="site-hold"><b>HOLD · this run was measured to post centres, so the design doesn't say how far ${esc(leg.start.replace(/^.* of /, ""))} is from a wall or the end of the deck.</b></p>` : ""}
      <div class="site-marks">${leg.posts.map((p) => `<span>P${p.number} <b>${p.mm}</b></span>`).join("")}${leg.posts.some((p) => p.mm === leg.endMm) ? "" : `<span>${esc(leg.end)} <b>${leg.endMm}</b></span>`}</div>`}</div>`).join("")}`;
}
