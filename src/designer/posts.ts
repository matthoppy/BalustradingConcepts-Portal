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
  /** Extra height where a landing's top follows the rake. */
  liftMm: number;
}

/** Has to count the same posts as renderElevation. test/fixing-direction.test.ts holds the two together. */
export function numberedPosts(model: DrawingModel): NumberedPost[] {
  const out: NumberedPost[] = [];
  if (model.postless) return out;
  const add = (before: number | undefined, after: number | undefined, liftMm = 0) => {
    const topCutDeg = Math.max(Math.abs(before ?? 0), Math.abs(after ?? 0));
    out.push({ number: out.length + 1, topCutDeg, oneRake: topCutDeg > 0.05 && (before == null || after == null || Math.abs(before - after) < 0.05), liftMm });
  };
  let before: number | undefined;
  model.sections.forEach((section, i) => {
    if (cornerGap(model, i) > 0) {
      add(before, undefined);
      before = undefined;
    }
    const slope = section.lengthMm || 1;
    const lift = (along: number) => {
      const level = (along / slope) * section.horizontalMm;
      return (section.topLiftPerMm ?? 0) * Math.max(0, section.topKinkAtEnd ? section.horizontalMm - level : level);
    };
    let along = 0;
    section.bays.forEach((bay, b) => {
      if (bay.postAtStart && !(model.startOnRun && i === 0 && b === 0)) add(before, section.pitchDeg, lift(along));
      before = section.pitchDeg;
      along += bay.widthMm;
      if (bay.postAtEnd && i === model.sections.length - 1 && b === section.bays.length - 1 && !model.finishOnRun) add(section.pitchDeg, undefined, lift(along));
    });
    if (section.bays.length === 0 && i === 0 && model.startPost !== false) add(undefined, section.pitchDeg);
  });
  return out;
}

/** The turned posts that are really there to turn: only on a face fix, and only our own posts. */
export function turnedPosts(model: DrawingModel, asked: number[] | undefined): number[] {
  if (model.fixing !== "face" || !asked?.length) return [];
  return numberedPosts(model).map((post) => post.number).filter((number) => asked.includes(number));
}
