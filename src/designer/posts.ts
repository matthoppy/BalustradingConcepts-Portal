/** The posts of a run in the order the drawing numbers them, P1 first. */
import type { DrawingModel } from "./types";

/** Level room at a deck corner between the last post of one face and the first of the next. */
export function cornerGap(model: DrawingModel, index: number): number {
  if (index === 0) return 0;
  const prev = model.sections[index - 1]!;
  if (!prev.cornerAfter || prev.finCorner) return 0;
  return Math.max(0, (prev.insetEndMm ?? 0) + (model.sections[index]!.insetStartMm ?? 0));
}

export interface NumberedPost {
  number: number;
  /** The steeper slope of the bays either side, which is what its top is cut to. */
  topCutDeg: number;
  /** The rail runs straight over it on one slope. */
  oneRake: boolean;
  /** The section of the rail coming in, and of the rail going on. The same one twice in the middle of a section. */
  before?: number;
  after?: number;
  /** Extra height where a landing's top follows the rake. */
  liftMm: number;
  /** Where its centre is: this far along this section's rail. */
  section: number;
  alongMm: number;
}

/** Has to count the same posts as renderElevation. test/fixing-direction.test.ts holds the two together. */
export function numberedPosts(model: DrawingModel): NumberedPost[] {
  const out: NumberedPost[] = [];
  if (model.postless) return out;
  const pitch = (section: number | undefined) => (section == null ? undefined : model.sections[section]!.pitchDeg);
  const add = (from: number | undefined, to: number | undefined, section: number, alongMm: number, liftMm = 0) => {
    const before = pitch(from);
    const after = pitch(to);
    const topCutDeg = Math.max(Math.abs(before ?? 0), Math.abs(after ?? 0));
    out.push({ number: out.length + 1, topCutDeg, oneRake: topCutDeg > 0.05 && (before == null || after == null || Math.abs(before - after) < 0.05), before: from, after: to, liftMm, section, alongMm });
  };
  let before: number | undefined;
  model.sections.forEach((section, i) => {
    if (cornerGap(model, i) > 0) {
      add(before, undefined, before ?? i - 1, model.sections[before ?? i - 1]!.lengthMm);
      before = undefined;
    }
    const slope = section.lengthMm || 1;
    const lift = (along: number) => {
      const level = (along / slope) * section.horizontalMm;
      return (section.topLiftPerMm ?? 0) * Math.max(0, section.topKinkAtEnd ? section.horizontalMm - level : level);
    };
    let along = 0;
    section.bays.forEach((bay, b) => {
      if (bay.postAtStart && !(model.startOnRun && i === 0 && b === 0)) add(before, i, i, along, lift(along));
      before = i;
      along += bay.widthMm;
      if (bay.postAtEnd && i === model.sections.length - 1 && b === section.bays.length - 1 && !model.finishOnRun) add(i, undefined, i, along, lift(along));
    });
    if (section.bays.length === 0 && i === 0 && model.startPost !== false) add(undefined, i, i, 0);
  });
  return out;
}

/** The turned posts that are really there to turn: only on a face fix, and only our own posts. */
export function turnedPosts(model: DrawingModel, asked: number[] | undefined): number[] {
  if (model.fixing !== "face" || !asked?.length) return [];
  return numberedPosts(model).map((post) => post.number).filter((number) => asked.includes(number));
}

export interface SwitchedFixing {
  /** The section whose rail the screws run in line with. */
  section: number;
  /** 1 the screws go on past the end of that rail, -1 back past its start, 0 either way from the middle of a run. */
  dir: -1 | 0 | 1;
  /** The post stands on a corner, so it carries two rails and the note has to say which one. */
  corner: boolean;
}

/**
 * Which way the screws go once a post is switched: in line with its rail instead of square to it.
 * A corner post has two rails. It is counted as one of the longer rail's posts, so at the top of a stairwell the
 * posts each end of the short link both screw into the deck edge there (Matt, 28 Dec 2026, Mairangi Bay).
 */
export function switchedFixing(model: DrawingModel, post: NumberedPost): SwitchedFixing {
  const { before, after } = post;
  if (before == null || after == null) return { section: before ?? after ?? 0, dir: before == null ? -1 : 1, corner: false };
  if (before === after || !model.sections[before]!.cornerAfter) return { section: before, dir: 0, corner: false };
  const long = (i: number) => model.sections[i]!.lengthMm;
  return long(before) >= long(after) ? { section: before, dir: 1, corner: true } : { section: after, dir: -1, corner: true };
}

/** How to drill a switched post, for the cutting list. */
export function switchedNote(model: DrawingModel, post: NumberedPost, posts: NumberedPost[]): string {
  const fixing = switchedFixing(model, post);
  if (!fixing.corner) return "drill the face-fix holes side to side, in line with the rail, not front to back";
  const other = posts.find((p) => p.number === post.number - fixing.dir);
  const joined = other && (fixing.dir > 0 ? other.after : other.before) === fixing.section;
  const rail = joined ? `the P${Math.min(post.number, other.number)} to P${Math.max(post.number, other.number)} rail` : `the rail ${fixing.dir > 0 ? "before" : "after"} P${post.number}`;
  return `drill the face-fix holes in line with ${rail}, not square to it`;
}

/**
 * Which way a corner turns, walking from P1. Every drawing is seen from outside with the house behind and P1 on the left
 * (Matt, 28 Dec 2026: "we usually view the drawing from the outside so if you're looking at a house it goes from left to
 * right"). So a corner goes back towards the house, which is left. A stair comes out from the house, which is right.
 */
export function cornerWay(picked: "left" | "right" | undefined, pitchDeg: number, nextPitchDeg: number): "left" | "right" {
  return picked ?? (Math.abs(pitchDeg) > 0.5 || Math.abs(nextPitchDeg) > 0.5 ? "right" : "left");
}

/**
 * How far left of straight across the first side sets off, in radians, on a plan with the house at the top. The front is
 * the level side that faces out most squarely. Where two are as good, a run that starts at the house has its front second.
 */
export function planStart(model: DrawingModel): number {
  let at = 0;
  const sides = model.sections.map((section) => {
    const here = { at, level: Math.abs(section.pitchDeg) <= 0.5 };
    if (section.cornerAfter) at += ((section.cornerTurn === "right" ? -1 : 1) * (section.cornerDeg ?? 90) * Math.PI) / 180;
    return here;
  });
  const level = sides.filter((side) => side.level);
  const all = level.length ? level : sides;
  const middle = (all[0]!.at + all[all.length - 1]!.at) / 2;
  const later = model.startEnd === "building" && model.finishEnd !== "building";
  const front = (later ? [...all].reverse() : all).reduce((best, side) => (Math.abs(side.at - middle) < Math.abs(best.at - middle) - 0.001 ? side : best));
  return -front.at;
}
