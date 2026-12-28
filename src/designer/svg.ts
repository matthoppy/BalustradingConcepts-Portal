import { CHANNEL_REACH_MM, CHANNEL_WIDE_MM, GLASS_LINE_MM, type GlassCorner } from "./panorama";
import { CHANNEL_CAP_MM, FIN_WIDTH_MM, CRT_WIDE_MM, FIN_BACKING_DEEP_MM, FIN_ACROSS_MM, FIN_CHANNEL_DEEP_MM, FIN_LINE_OFF_BACK_MM, type FinCorner } from "./finCorners";
import { cornerGap, numberedPosts, planStart, switchedFixing, type NumberedPost } from "./posts";
import { capSize } from "./profiles";
import type { BayDrawing, DrawingModel, SectionDrawing, StepMeasure } from "./types";

/**
 * Elevation for quotes and the workshop. X is horizontal, Y is up in the model
 * and down in SVG. A negative pitch descends, so a flat landing can sit at the
 * top of a stair. Each section is one straight run on the surface it stands on.
 *
 * Aluminium is drawn at its profile size in the powder coat colour. Dimensions
 * that change the run are drawn as blue chips; tapping one opens an editor.
 */
type YOf = (rise: number, up: number) => number;

let drawingCount = 0;

/** Prefix every rule with the drawing's id, so two drawings on one page keep their own colours. */
function scoped(id: string, css: string): string {
  return css.replace(/(^|\n)(\s*)([^{}\n]+)\{/g, (_all, start: string, indent: string, selectors: string) => {
    const scopedSelectors = selectors
      .split(",")
      .map((part) => `#${id} ${part.trim()}`)
      .join(", ");
    return `${start}${indent}${scopedSelectors} {`;
  });
}

interface Ctx {
  model: DrawingModel;
  font: number;
  yOf: YOf;
  coat: string;
  edge: string;
  postW: number;
  capH: number;
  capTop: number;
  postTop: number;
  base: number;
  underGap: number;
  faceDown: number;
  bottomRailH: number;
  infillW: number;
  structureDrop: number;
}

/** VRL3 lower rail height, NZBAL-A13.1 p. A19. */
const BOTTOM_RAIL_MM = 28;

/** Panorama with nothing on top of the glass: no cap line to draw, and the height is to the glass. */
function bareGlass(model: DrawingModel): boolean {
  return model.openTopMm != null || !!model.glassChannel && !(model.capAboveMm && model.capAboveMm > 0);
}

/** The Opus S25 comes satin stainless, not in the job's powder coat. */
const SATIN = "#a9b0b5";
function stainlessRail(model: DrawingModel): boolean {
  return model.capProfile === "S25";
}

const SIDE_RAIL_DRAWN_MM = 900;


/** Panorama glass stands 98 down in the 150 deep channel. */
const GLASS_IN_CHANNEL_MM = 98;

/** At a corner the panes run out past the deck edge, so unfolded they would overlap. The view stops them at the corner; the corner close-up shows the overlap. */
function paneDrawn(from: number, width: number, slope: number): [number, number] {
  return [Math.max(from, from < 0 ? 10 : 0), Math.min(from + width, from + width > slope ? slope - 10 : slope)];
}

/** The Panorama channel over the foot of the glass, with the hidden glass edge and the clamp lines dashed. */
function glassChannelBand(ctx: Ctx, section: SectionDrawing, clampsMm: number[], x0: number, x1: number, y0: number, y1: number): string {
  const { yOf } = ctx;
  const { topMm, depthMm } = ctx.model.glassChannel!;
  const slope = section.lengthMm || 1;
  const out = [railBand(ctx, x0, y0, x1, y1, topMm - depthMm, topMm, "glass-channel")];
  let along = 0;
  for (const bay of section.bays) {
    if (bay.glass) {
      const [from, to] = paneDrawn(along + bay.glass.xMm, bay.glass.widthMm, slope);
      const a = pointAlong(x0, y0, x1, y1, slope, from);
      const b = pointAlong(x0, y0, x1, y1, slope, to);
      const foot = topMm - GLASS_IN_CHANNEL_MM;
      out.push(`<polyline class="in-channel" points="${n(a.x)},${n(yOf(a.rise, topMm))} ${n(a.x)},${n(yOf(a.rise, foot))} ${n(b.x)},${n(yOf(b.rise, foot))} ${n(b.x)},${n(yOf(b.rise, topMm))}" />`);
    }
    along += bay.widthMm;
  }
  for (const at of clampsMm) {
    const p = pointAlong(x0, y0, x1, y1, slope, at);
    out.push(line(p.x, yOf(p.rise, topMm), p.x, yOf(p.rise, topMm - depthMm), "clamp"));
  }
  return out.join("\n  ");
}

export function renderElevation(model: DrawingModel): string {
  const postTop = model.postTopMm ?? model.heightMm;
  const capTop = model.capTopMm ?? postTop + (model.capAboveMm ?? 0);
  const base = model.bare ? 0 : (model.baseAboveMm ?? 0);
  const underGap = model.bare ? 0 : (model.underspaceMm ?? 68);
  const faceDown = model.bare ? 0 : (model.faceDownMm ?? 0);
  const postW = model.postWidthMm ?? 50;
  const cap = capSize(model.capProfile);
  let horizontal = 0;
  let cursor = 0;
  let minRise = 0;
  let maxRise = 0;
  for (const section of model.sections) {
    // A landing whose top follows the rake carries its top higher at the far post.
    const lift = (section.topLiftPerMm ?? 0) * section.horizontalMm;
    maxRise = Math.max(maxRise, cursor + lift);
    horizontal += section.horizontalMm;
    cursor += section.riseMm;
    minRise = Math.min(minRise, cursor);
    maxRise = Math.max(maxRise, cursor);
  }
  // Split posts at a deck-edge corner: the elevation opens a gap for the corner between them.
  const firstInset = (model.sections[0]?.insetStartMm ?? 0) + pieceRoom(model, "start");
  horizontal += pieceRoom(model, "finish");
  model.sections.forEach((section, index) => {
    horizontal += cornerGap(model, index);
  });
  horizontal += firstInset + (model.sections[model.sections.length - 1]?.insetEndMm ?? 0);
  if (horizontal <= 0) horizontal = 1;
  const font = Math.max(18, Math.round(Math.max(horizontal, 1800) / 46));
  const pitched = model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5);
  const structureDrop = model.bare ? 0 : structureDepth(model, pitched, faceDown);
  const stepRows = model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5) ? 4.2 : 0;
  const worldTop = maxRise + (model.bare ? font : Math.max(capTop, postTop));
  const worldBottom = minRise - structureDrop;
  const padTop = font * 5.2;
  const padLeft = font * 6.5;
  const padRight = font * 3 + (model.fasciaPlate ? model.fasciaPlate.wideMm / 2 : 0);
  const padBottom = font * (10 + stepRows);
  const width = horizontal + padLeft + padRight;
  const height = worldTop - worldBottom + padTop + padBottom;
  const yOf: YOf = (riseAt, up) => padTop + (worldTop - (riseAt + up));
  const coat = model.colourHex ?? "#2f3a42";
  const ctx: Ctx = {
    structureDrop,
    model,
    font,
    yOf,
    coat,
    edge: shade(coat, -0.35),
    postW,
    capH: model.capAboveMm != null && model.capAboveMm > 0 ? Math.max(cap.heightMm, 16) : cap.heightMm,
    capTop,
    postTop,
    base,
    underGap,
    faceDown,
    bottomRailH: BOTTOM_RAIL_MM,
    infillW: model.infillWidthMm ?? 16,
  };
  const ground: string[] = [];
  const metal: string[] = [];
  // Posts go over the rails and infill so the bottom rail stops at the post; the cap goes over the posts.
  const postLayer: string[] = [];
  const capLayer: string[] = [];
  const glass: string[] = [];
  const dims: string[] = [];
  // Drawn last so no dimension line crosses them.
  const cornerChips: string[] = [];
  const topChips: string[] = [];

  ground.push(structure(ctx, pitched, padLeft + firstInset));

  let x = padLeft + firstInset;
  let yRise = 0;
  let postIndex = 0;
  let levelRows = 0;
  // Clear of the post tags, which sit just above the cap.
  const dimRowTop = yOf(maxRise, capTop) - font * 2.4;
  model.sections.forEach((section, sectionIndex) => {
    const gap = cornerGap(model, sectionIndex);
    if (gap > 0 && !model.bare) {
      // The previous face's own corner post, then the corner itself.
      if (!model.postless) {
        postIndex += 1;
        postLayer.push(postShape(ctx, x, yRise, postIndex, model.sections[sectionIndex - 1]!.pitchDeg));
      }
      x += gap;
    }
    const x0 = x;
    const x1 = x + section.horizontalMm;
    const y0 = yRise;
    const y1 = yRise + section.riseMm;
    const raked = Math.abs(section.pitchDeg) > 0.5 ? " raked" : "";
    const slope = section.lengthMm || 1;
    const label = Math.abs(section.pitchDeg) < 0.05 ? "Landing" : "Stair";
    ground.push(`<g data-section-band="${sectionIndex}" data-x="${n(x0)}" data-w="${n(Math.max(x1 - x0, 1))}" data-label="${xml(`${sectionIndex + 1} ${label}`)}">`);
    ground.push(line(x0, yOf(y0, 0), x1, yOf(y1, 0), "pitch"));
    ground.push(`</g>`);
    if (!model.bare) {
      const top = topLineOf(section, x0, x1);
      let along = 0;
      section.bays.forEach((bay, bayIndex) => {
        const at = (distance: number) => pointAlong(x0, y0, x1, y1, slope, distance);
        if (!model.postless && bay.postAtStart && !(model.startOnRun && sectionIndex === 0 && bayIndex === 0)) {
          postIndex += 1;
          const p = at(along);
          // On the edge of a level landing the plate lies flat, on the landing.
          const before = bayIndex === 0 ? model.sections[sectionIndex - 1] : undefined;
          const onLanding = !!before && !top && !before.topLiftPerMm && Math.abs(before.pitchDeg) <= 0.5;
          postLayer.push(postShape(ctx, p.x, p.rise, postIndex, onLanding ? 0 : section.pitchDeg, top));
        }
        drawBay(ctx, metal, glass, section, bay, along, slope, x0, x1, y0, y1, top);
        along += bay.widthMm;
        const endOfRun = sectionIndex === model.sections.length - 1 && bayIndex === section.bays.length - 1;
        if (!model.postless && bay.postAtEnd && endOfRun && !model.finishOnRun) {
          postIndex += 1;
          const p = at(along);
          postLayer.push(postShape(ctx, p.x, p.rise, postIndex, section.pitchDeg, top));
        }
      });
      if (section.bays.length === 0 && !model.postless && sectionIndex === 0 && model.startPost !== false) {
        postIndex += 1;
        postLayer.push(postShape(ctx, x0, y0, postIndex, section.pitchDeg));
      }
      const bareTop = bareGlass(model);
      if (bareTop) {
        // Nothing sits on the glass.
      } else if (top) metal.push(line(x0, yOf(y0 + top.lift(x0), postTop), x1, yOf(y1 + top.lift(x1), postTop), "rail raked"));
      else metal.push(line(x0, yOf(y0, postTop), x1, yOf(y1, postTop), `rail${raked}`));
      const finMm = section.bays[0]?.infill[0]?.lengthMm;
      if (model.finLineOutMm != null && finMm) {
        // Finline channel, 180 high, behind the fins and level with the bottom of them.
        // Unfolded, the two channels meet at the corner. The corner close-up shows which one runs through.
        const foot = postTop - finMm;
        // At a run end the channel stops 25 short of the top rail (channelDeduct is both ends together).
        const from = sectionIndex === 0 ? x0 + 25 : x0;
        const to = sectionIndex === model.sections.length - 1 ? x1 - 25 : x1;
        if (!raked) metal.unshift(railBand(ctx, from, y0, to, y1, foot, foot + 180, "fin-channel"));
      }
      if (model.mountRailMm) metal.push(railBand(ctx, x0, y0, x1, y1, base, base + model.mountRailMm, "rail-bottom"));
      const capStart = capExtend(section, model, "start", sectionIndex);
      const capEnd = capExtend(section, model, "end", sectionIndex);
      const prev = model.sections[sectionIndex - 1];
      const next = model.sections[sectionIndex + 1];
      // A landing whose top follows this rake: the cap runs straight on over it to the landing post.
      const fedFromPrev = !!prev?.topLiftPerMm && prev.topKinkAtEnd === true;
      const fedFromNext = !!next?.topLiftPerMm && next.topKinkAtEnd === false;
      const cosHere = cosOf(section);
      const startRun = fedFromPrev ? (prev!.horizontalMm + capExtend(prev!, model, "start", sectionIndex - 1)) / cosHere : capStart;
      const endRun = fedFromNext ? (next!.horizontalMm + capExtend(next!, model, "end", sectionIndex + 1)) / cosHere : capEnd;
      const c0 = pointAlong(x0, y0, x1, y1, slope, -startRun);
      const c1 = pointAlong(x0, y0, x1, y1, slope, slope + endRun);
      const capLow = (s: SectionDrawing) => capTop - ctx.capH / cosOf(s);
      const cut: BandCuts = {};
      if (prev && !fedFromPrev) cut.start = { low: jointX(prev, section, x0, capLow(prev), capLow(section)), high: x0 };
      if (next && !fedFromNext) cut.end = { low: jointX(section, next, x1, capLow(section), capLow(next)), high: x1 };
      // A raked cap is cut square to the rail at a free end and takes a 4 mm end cap.
      const sin = Math.sin((section.pitchDeg * Math.PI) / 180);
      const endCaps: string[] = [];
      if (raked && (!prev || fedFromPrev) && startRun > 0) {
        // The overhang is held on the underside; a square cut is perpendicular to the cap, so the top
        // corner sits back up the slope at the high end and out past the underside at the low end.
        cut.start = { high: c0.x - ctx.capH * sin, low: c0.x };
        const e = pointAlong(x0, y0, x1, y1, slope, -startRun - 4);
        endCaps.push(cutBand(ctx, e.x, e.rise, c0.x, kOf(section), capLow(section), capTop, "cap end-cap", { start: { high: e.x - ctx.capH * sin, low: e.x }, end: { high: c0.x - ctx.capH * sin, low: c0.x } }));
      }
      if (raked && (!next || fedFromNext) && endRun > 0) {
        cut.end = { high: c1.x - ctx.capH * sin, low: c1.x };
        const e = pointAlong(x0, y0, x1, y1, slope, slope + endRun + 4);
        endCaps.push(cutBand(ctx, c1.x, c1.rise, e.x, kOf(section), capLow(section), capTop, "cap end-cap", { start: { high: c1.x - ctx.capH * sin, low: c1.x }, end: { high: e.x - ctx.capH * sin, low: e.x } }));
      }
      if (model.glassChannel) {
        postLayer.push(glassChannelBand(ctx, section, model.glassChannel.clampsMm[sectionIndex] ?? [], x0, x1, y0, y1));
        // The side rail sits on the inside face of the glass. Its height is for the picture only.
        if (model.glassChannel.sideRail) capLayer.push(railBand(ctx, x0, y0, x1, y1, SIDE_RAIL_DRAWN_MM, SIDE_RAIL_DRAWN_MM + 45, `cap${raked}`));
      }
      if (model.sideRailTopMm != null) {
        // Seen from the inside: the rail passes in front of the posts and the top of the glass, on a bracket at each post.
        const railTop = model.sideRailTopMm;
        const deep = capSize("VRE").heightMm;
        let d = 0;
        for (const stop of [0, ...section.bays.map((bay) => (d += bay.widthMm))]) {
          const p = pointAlong(x0, y0, x1, y1, slope, stop);
          capLayer.push(`<rect class="cap side-bracket" x="${n(p.x - 9)}" y="${n(yOf(p.rise, railTop - deep))}" width="18" height="${n(80 - deep)}" rx="9" />`);
        }
        capLayer.push(railBand(ctx, x0, y0, x1, y1, railTop - deep, railTop, `cap${raked}`));
      }
      if (!top && !bareTop) capLayer.push(cutBand(ctx, c0.x, c0.rise, c1.x, kOf(section), capLow(section), capTop, `cap${raked}`, cut), ...endCaps);
      if (model.bottomRail !== false) bottomRun(ctx, metal, section, x0, x1, y0, y1, slope, prev, next);
      if (model.midRailDownMm) bottomRun(ctx, metal, section, x0, x1, y0, y1, slope, prev, next, model.midRailDownMm);
      if (!model.postless && !raked && sectionIndex === 0 && model.startEnd === "wall") capLayer.push(wallMounts(ctx, x0, y0, 1));
      if (!model.postless && !raked && sectionIndex === model.sections.length - 1 && model.finishEnd === "wall") capLayer.push(wallMounts(ctx, x1, y1, -1));
      if (section.topRakeOption && !model.bare) {
        // Tap the top over a landing to switch it between level and following the stair.
        const on = !!top;
        const attrs = { "data-edit": "top_rake", "data-section": String(sectionIndex), "data-value": on ? "1" : "0" };
        // Over the first panel, so it clears a post tag in the middle of the landing.
        const mid = x0 + (section.bays.length > 1 ? section.bays[0]!.widthMm / 2 : (x1 - x0) / 2);
        const riseMid = y0 + (top ? top.lift(mid) : 0);
        const hitTop = Math.max(y0 + (top ? top.lift(x0) : 0), y1 + (top ? top.lift(x1) : 0));
        const extra = Object.entries(attrs).map(([key, value]) => ` ${key}="${xml(value)}"`).join("");
        metal.push(`<rect class="hit"${extra} x="${n(x0)}" y="${n(yOf(hitTop, capTop + font * 0.6))}" width="${n(Math.max(x1 - x0, 1))}" height="${n(yOf(y0, capTop - ctx.capH - font * 0.6) - yOf(hitTop, capTop + font * 0.6))}" />`);
        // Beside the landing post's tag, on the side the top falls away from, so it clears the tag and the cap.
        const highAtStart = !top || top.lift(x0) >= top.lift(x1);
        const postX = highAtStart ? x0 : x1;
        const chipY = yOf((highAtStart ? y0 : y1) + (top ? top.lift(postX) : 0), capTop) - font * 1.5;
        // A short section's length sits lower, right above the posts, so there it goes on the panel instead.
        topChips.push(on
          ? chip(ctx, postX + (highAtStart ? font * 1.1 : -font * 1.1), chipY, "Top follows stair", attrs, highAtStart ? "start" : "end", 0, true)
          : chip(ctx, mid, yOf(riseMid, capTop) + (levelRows % 2 === 0 ? -font * 2.75 : font * 2.4), "Level top", attrs, "middle", 0, true));
      }
      if (sectionIndex === 0) wallPiece(ctx, metal, dims, "start", x0, y0);
      if (sectionIndex === model.sections.length - 1) wallPiece(ctx, metal, dims, "finish", x1, y1);
      if (model.startOnRun && sectionIndex === 0) capLayer.push(landingRun(ctx, section, x0, y0, -1));
      if (model.finishOnRun && sectionIndex === model.sections.length - 1) capLayer.push(landingRun(ctx, section, x1, y1, 1));
      const row = raked || levelRows % 2 === 0 ? 0 : font * 1.9;
      if (!raked) levelRows += 1;
      if (raked) dims.push(slopeDim(ctx, section, sectionIndex, x0, x1, y0, y1));
      else dims.push(sectionDim(ctx, section, sectionIndex, x0 - (model.sections[sectionIndex - 1]?.finCorner ? 0 : section.insetStartMm ?? 0), x1 + (section.finCorner ? 0 : section.insetEndMm ?? 0), dimRowTop - font * 1.9 + row));
      if (Math.abs(section.pitchDeg) > 0.5) dims.push(pitchChip(ctx, section, sectionIndex, x0, y0, x1, y1, structureDrop));
      dims.push(stairDims(ctx, section, sectionIndex, x0, y0));
      if (section.bays.length > 1) bayDims(ctx, dims, section, sectionIndex, x0, x1, y0, y1, structureDrop);
      if (section.cornerAfter && next) cornerChip(ctx, cornerChips, section, next, sectionIndex, x1, y1);
    }
    x = x1;
    yRise = y1;
  });
  // On top of both sections' dimension lines.
  dims.push(...cornerChips);

  if (!model.bare) {
    const dimTop = model.openTopMm ?? (model.heightDatum === "cap" ? capTop : postTop);
    const dimX = padLeft - font * 2.2;
    const first = model.sections[0];
    const firstLift = first?.topLiftPerMm && first.topKinkAtEnd ? first.topLiftPerMm * first.horizontalMm : 0;
    const firstRise = 0;
    const yHi = yOf(firstRise + firstLift, dimTop);
    // A raked-top landing post is measured from the landing floor (FFL), not the pitch line.
    const yLo = yOf(firstRise, firstLift > 0.5 ? base : 0);
    dims.push(line(dimX, yLo, dimX, yHi, "dimline"));
    dims.push(tick(dimX, yLo, font, true));
    dims.push(tick(dimX, yHi, font, true));
    dims.push(line(dimX - font * 0.3, yHi, padLeft - font * 0.4, yHi, "leader"));
    const midY = (yHi + yLo) / 2;
    const datumWord = model.glassChannel || model.openTopMm != null ? (bareGlass(model) ? "glass" : "rail") : model.heightDatum === "cap" ? "cap" : "post";
    const p1 = Math.round(model.heightMm + firstLift - base);
    const heightLabel = firstLift > 0.5
      ? `${p1} at P1 above FFL`
      : `${Math.round(model.heightMm)} mm to ${noOwnPosts(model) && datumWord === "post" ? "underside of top rail" : `top of ${datumWord}`}`;
    const heightAttrs: Record<string, string> = firstLift > 0.5
      ? { "data-edit": "height_p1", "data-value": String(p1), "data-offset": String(Math.round((firstLift - base) * 10) / 10) }
      : { "data-edit": "height", "data-value": String(model.heightMm) };
    dims.push(chip(ctx, dimX - font * 0.9, midY, heightLabel, heightAttrs, "middle", -90));
    dims.push(`<text class="datum" x="${n(padLeft - (model.fasciaPlate ? model.fasciaPlate.wideMm / 2 : 0) - font * 0.4)}" y="${n(yLo + font * (model.glassChannel || base > 0 || firstLift > 0.5 ? 0.35 : 1.15))}" text-anchor="end">${!model.glassChannel && base > 0 && firstLift <= 0.5 ? "Pitch line" : "FFL"}</text>`);
    if (firstLift > 0.5 && base > 0) dims.push(`<text class="datum" x="${n(padLeft - font * 0.4)}" y="${n(yOf(firstRise, 0) + font * 0.35)}" text-anchor="end">Pitch line</text>`);
  }

  dims.push(...topChips);
  const blockY = height - font * 5;
  dims.push(titleBlock(ctx, blockY, padLeft, width - padRight));
  const boxW = Math.ceil(width);
  const boxH = Math.ceil(height);
  drawingCount += 1;
  const id = `elev${drawingCount}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="elevation" viewBox="0 0 ${boxW} ${boxH}" width="100%" preserveAspectRatio="xMidYMid meet" style="aspect-ratio:${boxW} / ${boxH}" role="img" aria-label="Balustrade elevation">
  <style>${scoped(id, `
    .pitch { stroke: #9a9183; stroke-width: ${n(Math.max(1.2, font / 16))}; stroke-dasharray: ${n(font * 0.5)} ${n(font * 0.25)}; fill: none; }
    .rail { stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1.5, font / 18))}; fill: none; }
    .screw { stroke: #c9cdd1; stroke-width: ${n(Math.max(1, font / 34))}; stroke-dasharray: ${n(font * 0.18)} ${n(font * 0.12)}; }
    .post { stroke: ${ctx.edge}; stroke-opacity: .55; stroke-width: ${n(Math.max(1, font / 40))}; stroke-dasharray: ${n(font * 0.6)} ${n(font * 0.2)} ${n(font * 0.1)} ${n(font * 0.2)}; }
    .plate.fascia-plate { fill: ${mixWhite(coat, 0.35)}; }
    .plate-screw { fill: #e9ecee; stroke: ${ctx.edge}; stroke-width: 1.5; }
    .tag-tap { fill: transparent; }
    .post-tag.edit .tag { stroke: #2f6fd6; }
    .post-tag.turned .tag { fill: #d08a2e; stroke: #7a4b0d; }
    .turned-mark path { fill: none; stroke: #b86e12; stroke-width: ${n(Math.max(2, font / 9))}; stroke-linecap: round; stroke-linejoin: round; }
    .run-mount { fill: #d08a2e; stroke: #7a4b0d; stroke-width: ${n(Math.max(1, font / 30))}; }
    .run-end { fill: ${mixWhite(coat, 0.55)}; stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1, font / 30))}; }
    .glass-channel { fill: ${mixWhite(coat, 0.45)}; stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1, font / 30))}; }
    .in-channel { fill: none; stroke: #ffffff; stroke-width: ${n(Math.max(1.2, font / 20))}; stroke-dasharray: ${n(font * 0.35)} ${n(font * 0.2)}; }
    .clamp { stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1.5, font / 14))}; stroke-dasharray: ${n(font * 0.3)} ${n(font * 0.18)}; }
    .fin-channel { fill: ${mixWhite(coat, 0.45)}; stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1, font / 30))}; }
    .cap, .rail-bottom, .post-body, .infill, .plate { fill: ${coat}; stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1, font / 30))}; stroke-linejoin: round; }
    ${stainlessRail(model) ? `.cap { fill: ${SATIN}; stroke: #6d747a; }` : ""}
    .glass { fill: url(#${id}-glassfill); stroke: #6f97a8; stroke-width: ${n(Math.max(1, font / 30))}; }
    .glint { stroke: #ffffff; stroke-opacity: .65; stroke-width: ${n(Math.max(2, font / 10))}; }
    .structure { fill: #e6ddd0; stroke: #a69a88; stroke-width: ${n(Math.max(1, font / 24))}; stroke-linejoin: round; }
    .timber, .structure[data-kind="stringer"] { fill: url(#${id}-grain); stroke: #a08a6c; stroke-width: ${n(Math.max(1, font / 24))}; }
    .structure-line { fill: none; stroke: #a69a88; stroke-width: ${n(Math.max(1, font / 26))}; }
    .step { fill: #efe8dd; stroke: #8f8370; stroke-width: ${n(Math.max(1.2, font / 20))}; stroke-linejoin: round; }
    .step.behind { fill: none; stroke-opacity: .7; stroke-dasharray: ${n(font * 0.3)} ${n(font * 0.2)}; }
    .hatch { fill: url(#${id}-hatch); stroke: #a69a88; stroke-width: 1; }
    .dimline, .leader { stroke: #8d949b; stroke-width: ${n(Math.max(1, font / 34))}; fill: none; }
    .leader { stroke-dasharray: ${n(font * 0.2)} ${n(font * 0.15)}; }
    .dim { fill: #4b535b; font: ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .datum { fill: #6b6357; font: italic ${n(font * 0.8)}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .tag { fill: #ffffff; stroke: ${ctx.edge}; stroke-width: ${n(Math.max(1, font / 30))}; }
    .tagtext { fill: #2b3238; font: 600 ${n(font * 0.62)}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .chip rect { fill: #e8f1fd; stroke: #2f6fd6; stroke-width: ${n(Math.max(1, font / 28))}; }
    .chip text { fill: #1452b8; font: 600 ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .chip.quiet rect { fill: #ffffff; stroke: #b9c2cc; }
    .chip.quiet text { fill: #4b535b; font-weight: 500; }
    .hit { fill: transparent; stroke: none; cursor: pointer; }
    .hit:hover { fill: rgba(47, 111, 214, .08); }
    .edit { cursor: pointer; }
    .edit:hover rect { fill: #d4e5fc; }
    .note { fill: #5c6670; font: ${n(Math.max(13, font * 0.72))}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .title { fill: #1f2933; font: 700 ${n(font * 1.05)}px system-ui, -apple-system, "Segoe UI", sans-serif; }`)}
  </style>
  <defs>
    <pattern id="${id}-hatch" width="${n(font / 2.5)}" height="${n(font / 2.5)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="${n(font / 2.5)}" height="${n(font / 2.5)}" fill="#ece6dc" />
      <line x1="0" y1="0" x2="0" y2="${n(font / 2.5)}" stroke="#c4b9a8" stroke-width="${n(Math.max(1, font / 22))}" />
    </pattern>
    <pattern id="${id}-grain" width="${n(font * 3)}" height="${n(font * 0.6)}" patternUnits="userSpaceOnUse">
      <rect width="${n(font * 3)}" height="${n(font * 0.6)}" fill="#e9dcc6" />
      <path d="M0 ${n(font * 0.3)} q ${n(font * 0.75)} ${n(-font * 0.12)} ${n(font * 1.5)} 0 t ${n(font * 1.5)} 0" fill="none" stroke="#d6c3a3" stroke-width="${n(Math.max(1, font / 26))}" />
    </pattern>
    <linearGradient id="${id}-glassfill" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d9eef3" stop-opacity=".85" />
      <stop offset="1" stop-color="#b9dbe4" stop-opacity=".7" />
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="#fbfaf7" />
  ${ground.join("\n  ")}
  ${glass.join("\n  ")}
  ${[...metal, ...postLayer, ...capLayer].join("\n  ")}
  ${dims.join("\n  ")}
</svg>`;
}

/** 1 for a corner that turns right, walking from P1, and -1 for one that turns left. */
function turnSign(section: SectionDrawing | undefined): number {
  return section?.cornerTurn === "right" ? 1 : -1;
}

/**
 * Plan of the run, drawn when it turns a corner. Lengths are horizontal.
 * Each corner shows how far the run turns, and that angle can be edited.
 */
/** The elevation for a printed sheet: nothing to tap, and without the lines about the designer's screen. */
export function paperElevation(model: DrawingModel): string {
  return renderElevation(model).replace(/data-edit=/g, "data-reference=").replace(/ ?Blue figures change the run\./, "").replace(/ ?Colour on screen is a guide only\./, "");
}

export function renderPlan(model: DrawingModel): string {
  if (model.bare || !model.sections.some((section) => section.cornerAfter)) return "";
  const pts: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
  let heading = planStart(model);
  model.sections.forEach((section) => {
    const last = pts[pts.length - 1]!;
    const edge = section.horizontalMm + (section.insetStartMm ?? 0) + (section.insetEndMm ?? 0);
    pts.push({ x: last.x + Math.cos(heading) * edge, y: last.y + Math.sin(heading) * edge });
    if (section.cornerAfter) heading -= (turnSign(section) * (section.cornerDeg ?? 90) * Math.PI) / 180;
  });
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  const size = Math.max(spanX, spanY, 1000);
  const font = Math.max(18, Math.round(size / 13));
  const pad = font * 4;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = spanX + pad * 2;
  const h = spanY + pad * 2;
  const X = (p: { x: number }) => p.x - minX;
  const Y = (p: { y: number }) => h - (p.y - minY);
  const coat = model.colourHex ?? "#2f3a42";
  const out: string[] = [];
  const thick = Math.max(font * 0.55, 40);
  const numbered = numberedPosts(model);
  // A long label beside a short leg can run past the usual margin, so widen the picture to hold it.
  let left = 0;
  let right = w;
  let top = 0;
  let bottom = h;
  const reach = (x: number, y: number, half: number) => {
    left = Math.min(left, x - half - font);
    right = Math.max(right, x + half + font);
    // The heading keeps its own line at the top.
    top = Math.min(top, y - font * 2.6);
    bottom = Math.max(bottom, y + font * 1.6);
  };
  // The deck behind the balustrade, which is the left of it walking from P1.
  const deep = Math.min(font * 2.2, ...model.sections.map((s) => s.horizontalMm * 0.45));
  const level = (i: number) => model.sections[i] != null && Math.abs(model.sections[i]!.pitchDeg) <= 0.5;
  const back = (i: number) => {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (-(b.y - a.y) / len) * deep, y: ((b.x - a.x) / len) * deep };
  };
  const strip = (corners: Array<{ x: number; y: number }>, cls = "deck") => out.push(`<polygon class="${cls}" points="${corners.map((p) => `${n(X(p))},${n(Y(p))}`).join(" ")}" />`);
  model.sections.forEach((section, i) => {
    const [a, b, o] = [pts[i]!, pts[i + 1]!, back(i)];
    if (!level(i)) {
      // A stair shows its nosings, on the side people walk.
      const steps = Math.max(2, section.stepCount ?? Math.round(section.horizontalMm / 280));
      const lines = Array.from({ length: steps + 1 }, (_, k) => {
        const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
        return `M${n(X(p))} ${n(Y(p))}L${n(X({ x: p.x + o.x }))} ${n(Y({ y: p.y + o.y }))}`;
      });
      out.push(`<path class="tread" d="${lines.join("")}" />`);
      return;
    }
    // Where a stair comes out from the deck, the deck carries on past the corner to the top of it.
    const past = (corner: SectionDrawing | undefined, other: number) => (corner?.cornerAfter && corner.cornerTurn === "right" && model.sections[other] && !level(other) ? 1 : 0);
    const [before, after] = [past(model.sections[i - 1], i - 1), past(section, i + 1)];
    const [from, to] = [{ x: a.x - o.y * before, y: a.y + o.x * before }, { x: b.x + o.y * after, y: b.y - o.x * after }];
    strip([from, to, { x: to.x + o.x, y: to.y + o.y }, { x: from.x + o.x, y: from.y + o.y }]);
    if (!section.cornerAfter || section.cornerTurn !== "right" || !level(i + 1)) return;
    // The deck carries on round the back of an inside corner.
    const q = back(i + 1);
    const meet = 1 + (o.x * q.x + o.y * q.y) / (deep * deep);
    strip([b, { x: b.x + o.x, y: b.y + o.y }, { x: b.x + (o.x + q.x) / meet, y: b.y + (o.y + q.y) / meet }, { x: b.x + q.x, y: b.y + q.y }]);
  });
  // The house, where an end of the run is at it.
  for (const [end, at, next] of [[model.startEnd, pts[0]!, pts[1]!], [model.finishEnd, pts[pts.length - 1]!, pts[pts.length - 2]!]] as const) {
    if (end !== "building") continue;
    const len = Math.hypot(at.x - next.x, at.y - next.y) || 1;
    const [ux, uy] = [(at.x - next.x) / len, (at.y - next.y) / len];
    const [wide, thickness] = [deep, font * 0.45];
    strip([[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([k, t]) => ({ x: at.x - uy * wide * k! + ux * thickness * t!, y: at.y + ux * wide * k! + uy * thickness * t! })), "house");
  }
  out.push(`<polyline points="${pts.map((p) => `${n(X(p))},${n(Y(p))}`).join(" ")}" fill="none" stroke="${coat}" stroke-width="${n(thick)}" stroke-linejoin="round" stroke-linecap="butt" />`);
  // Chips stay level on the page, so how far one has to stand off a line depends on which way the line runs.
  const wide = (text: string) => (textWidth(text, font) + font * 0.9) / 2;
  interface Spot { x: number; y: number }
  const placed: Array<Spot & { half: number; high: number }> = [];
  const legs: Spot[] = [];
  for (let i = 1; i < pts.length; i += 1) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (font * 0.3)) || 1;
    for (let k = 0; k <= steps; k += 1) legs.push({ x: X(a) + ((X(b) - X(a)) * k) / steps, y: Y(a) + ((Y(b) - Y(a)) * k) / steps });
  }
  /** The first of these spots that is clear of the run and of every label already down. */
  const put = (text: string, attrs: Record<string, string>, spots: Spot[]) => {
    const half = wide(text);
    const high = font * 0.73;
    const free = (at: Spot) => legs.every((p) => Math.abs(p.x - at.x) > half + thick * 0.4 || Math.abs(p.y - at.y) > high + thick * 0.4)
      && placed.every((p) => Math.abs(p.x - at.x) > half + p.half + font * 0.2 || Math.abs(p.y - at.y) > high + p.high + font * 0.2);
    const at = spots.find(free) ?? spots[0]!;
    placed.push({ ...at, half, high });
    reach(at.x, at.y, half);
    out.push(planChip(font, at.x, at.y, text, attrs));
  };
  // Name the two ends, so the plan reads the same way round as the elevation.
  const name = (at: Spot, from: Spot, words: string) => {
    const len = Math.hypot(X(at) - X(from), Y(at) - Y(from)) || 1;
    const off = font * ((words.length > 3 ? 1.7 : 1.3) + ((at === pts[0] ? model.startEnd : model.finishEnd) === "building" ? 0.45 : 0));
    const spot = { x: X(at) + ((X(at) - X(from)) / len) * off, y: Y(at) + ((Y(at) - Y(from)) / len) * off };
    placed.push({ ...spot, half: words.length * font * 0.3, high: font * 0.5 });
    out.push(`<text class="end" x="${n(spot.x)}" y="${n(spot.y + font * 0.35)}" text-anchor="middle">${words}</text>`);
  };
  const some = numbered.length > 1;
  name(pts[0]!, pts[1]!, some ? "P1" : "Start");
  name(pts[pts.length - 1]!, pts[pts.length - 2]!, some ? `P${numbered[numbered.length - 1]!.number}` : "End");
  const run = (index: number) => {
    const [a, b] = [pts[index]!, pts[index + 1]!];
    const len = Math.hypot(X(b) - X(a), Y(b) - Y(a)) || 1;
    return { a, b, len, ux: (X(b) - X(a)) / len, uy: (Y(b) - Y(a)) / len };
  };
  // The angles go first, outside each turn at the end of their own arc. The lengths fit round them, inside the turn if they can.
  model.sections.forEach((section, index) => {
    if (!section.cornerAfter || index === model.sections.length - 1) return;
    const { b, ux, uy } = run(index);
    const deg = section.cornerDeg ?? 90;
    // What the angle is measured from: straight on along this leg, round to the next one.
    const reachOn = Math.min(font * 2.2, Math.max(font * 1.1, run(index + 1).len * 0.6));
    const swing = (turnSign(section) * deg * Math.PI) / 180;
    const r = reachOn * 0.8;
    const vx = ux * Math.cos(swing) - uy * Math.sin(swing);
    const vy = ux * Math.sin(swing) + uy * Math.cos(swing);
    out.push(`<path class="angle" d="M${n(X(b))} ${n(Y(b))}l${n(ux * reachOn)} ${n(uy * reachOn)}" stroke-dasharray="${n(font * 0.35)} ${n(font * 0.25)}" /><path class="angle" d="M${n(X(b) + ux * r)} ${n(Y(b) + uy * r)}A${n(r)} ${n(r)} 0 0 ${swing > 0 ? 1 : 0} ${n(X(b) + vx * r)} ${n(Y(b) + vy * r)}" />`);
    // Keep the lengths off the arc too.
    for (let k = 0; k <= 4; k += 1) {
      const turn = (swing * k) / 4;
      placed.push({ x: X(b) + (ux * Math.cos(turn) - uy * Math.sin(turn)) * r, y: Y(b) + (ux * Math.sin(turn) + uy * Math.cos(turn)) * r, half: 0, high: 0 });
    }
    // One post at the corner, or the split pair either side of it.
    const posts = numbered.filter((p) => p.before === index ? p.after !== index : p.after === index + 1 && p.before == null).map((p) => p.number).join("/P");
    // A square corner reads the same either way round. Any other angle has to say it is off straight, not between the rails.
    const which = Math.abs(deg - 90) > 0.05 ? "off straight" : "corner";
    const inside = section.cornerTurn === "right" && [section, model.sections[index + 1]!].every((s) => Math.abs(s.pitchDeg) <= 0.5);
    const words = `${posts ? `P${posts} · ` : ""}${round1(deg)}° ${inside ? (which === "corner" ? "inside corner" : `${which}, inside corner`) : which}`;
    const beside = (v: number) => (Math.abs(v) < 0.2 ? 0 : Math.sign(v));
    const spots = [0, 1.2, 2.4, 3.6].map((more) => ({
      x: X(b) + ux * (reachOn + font * (0.3 + more)) + beside(ux) * wide(words),
      y: Y(b) + uy * (reachOn + font * (0.3 + more)) + beside(uy) * font * 0.73,
    }));
    put(words, { "data-edit": "corner", "data-section": String(index), "data-value": String(deg) }, spots);
  });
  // The shortest leg has the fewest places for its length, so it picks first.
  model.sections.map((section, index) => ({ section, index })).sort((p, q) => run(p.index).len - run(q.index).len).forEach(({ section, index }) => {
    const { a, b, len, ux, uy } = run(index);
    const inside = -turnSign(section.cornerAfter ? section : model.sections[index - 1]);
    const editable = section.surfaceMode === "angle" && Math.abs(section.pitchDeg) < 0.05;
    const attrs: Record<string, string> = editable
      ? { "data-edit": "length", "data-section": String(index), "data-value": String(Math.round(section.typedLengthMm ?? section.lengthMm)) }
      : {};
    const shown = section.horizontalMm + (section.insetStartMm ?? 0) + (section.insetEndMm ?? 0);
    const length = `${Math.round(shown)}${Math.abs(section.pitchDeg) > 0.5 ? ` going, ${section.pitchDeg < 0 ? "down" : "up"}` : ""}`;
    const spots = [0, 1.2, 2.4, 3.6].flatMap((more) => [inside, -inside].flatMap((side) => [0.5, 0.35, 0.65, 0.2, 0.8].map((part) => {
      const [nx, ny] = [side * uy, -side * ux];
      const off = Math.abs(nx) * wide(length) + Math.abs(ny) * font * 0.7 + font * (0.7 + more);
      return { x: X(a) + ux * len * part + nx * off, y: Y(a) + uy * len * part + ny * off };
    })));
    put(length, attrs, spots);
  });
  drawingCount += 1;
  const id = `plan${drawingCount}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="plan" viewBox="${Math.floor(left)} ${Math.floor(top)} ${Math.ceil(right - left)} ${Math.ceil(bottom - top)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan of the run">
  <style>${scoped(id, `
    .chip rect { fill: #e8f1fd; stroke: #2f6fd6; stroke-width: ${n(font / 28)}; }
    .chip text { fill: #1452b8; font: 600 ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .chip.quiet rect { fill: #ffffff; stroke: #b9c2cc; }
    .chip.quiet text { fill: #4b535b; font-weight: 500; }
    .edit { cursor: pointer; }
    .deck { fill: #eadfce; }
    .house { fill: #9aa5af; }
    .tread { fill: none; stroke: #c9b797; stroke-width: ${n(font / 12)}; }
    .angle { fill: none; stroke: #1452b8; stroke-width: ${n(font / 12)}; }
    .end { fill: #1f2933; font: 700 ${n(font * 0.9)}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .label { fill: #6b6357; font: italic ${n(font * 0.8)}px system-ui, sans-serif; }`)}
  </style>
  <rect x="${Math.floor(left)}" y="${Math.floor(top)}" width="100%" height="100%" fill="#fbfaf7" />
  <text class="label" x="${n(left + font * 0.6)}" y="${n(top + font * 1.2)}">Plan, from above. House at the top.</text>
  ${out.join("\n  ")}
</svg>`;
}

/**
 * A corner seen from above when a post on it has its fixing switched: the elevation lays the run out flat, so it can't
 * show which way the screws go. Not to scale.
 */
export function renderSwitchedCorner(model: DrawingModel): string {
  const posts = numberedPosts(model);
  const switched = posts.filter((post) => model.turnedPosts?.includes(post.number));
  if (!switched.some((post) => switchedFixing(model, post).corner)) return "";
  const BAY = 170;
  const half = 23;
  const edges: string[] = [];
  const rails: string[] = [];
  const marks: string[] = [];
  const pts: Array<{ x: number; y: number }> = [];
  const placed = new Set<number>();
  let heading = -planStart(model);
  let at = { x: 0, y: 0 };
  model.sections.forEach((section, i) => {
    const u = { x: Math.cos(heading), y: Math.sin(heading) };
    const go = (d: number) => ({ x: at.x + u.x * d, y: at.y + u.y * d });
    const start = posts.find((p) => p.after === i && p.before !== i);
    const end = posts.find((p) => p.before === i && p.after !== i);
    const mids = posts.filter((p) => p.before === i && p.after === i);
    // Enough posts to name the rail each side, with the middle of a long run left out.
    const shown = mids.length > 2 ? [mids[0]!, undefined, mids[mids.length - 1]!] : mids;
    const line = (a: number, b: number, dashed: boolean) => {
      const p = go(a);
      const q = go(b);
      rails.push(`<line class="rail" x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(q.x)}" y2="${n(q.y)}"${dashed ? ' stroke-dasharray="10 12"' : ""} />`);
    };
    const put = (post: NumberedPost | undefined, d: number) => {
      const c = go(d);
      pts.push(c);
      if (!post || placed.has(post.number)) return;
      placed.add(post.number);
      const on = switched.includes(post);
      marks.push(`<rect class="post${on ? " on" : ""}" x="${-half}" y="${-half}" width="${half * 2}" height="${half * 2}" transform="translate(${n(c.x)} ${n(c.y)}) rotate(${n((heading * 180) / Math.PI)})" />`);
      if (on) {
        const fixing = switchedFixing(model, post);
        const turn = fixing.section === i ? 0 : (turnSign(section) * (section.cornerDeg ?? 90) * Math.PI) / 180;
        const a = heading + turn + (fixing.dir < 0 ? Math.PI : 0);
        const v = { x: Math.cos(a), y: Math.sin(a) };
        const tail = { x: c.x - v.x * 74, y: c.y - v.y * 74 };
        const tip = { x: c.x + v.x * 76, y: c.y + v.y * 76 };
        const deg = n((a * 180) / Math.PI);
        const head = (p: { x: number; y: number }, flip: boolean) => `<path class="head" d="M0 0L-22 -13V13Z" transform="translate(${n(p.x)} ${n(p.y)}) rotate(${deg})${flip ? " rotate(180)" : ""}" />`;
        if (fixing.corner) {
          // The edge they screw into. Two posts either end of one bay make one length of it.
          const near = { x: c.x + v.x * (half + 31), y: c.y + v.y * (half + 31) };
          edges.push(`<rect class="edge" x="-31" y="${-BAY / 2}" width="62" height="${BAY}" transform="translate(${n(near.x)} ${n(near.y)}) rotate(${deg})" />`);
          for (const side of [-1, 1]) pts.push({ x: near.x + v.x * 31 - side * v.y * (BAY / 2), y: near.y + v.y * 31 + side * v.x * (BAY / 2) });
        }
        marks.push(`<line class="screw" x1="${n(tail.x)}" y1="${n(tail.y)}" x2="${n(tip.x - v.x * 18)}" y2="${n(tip.y - v.y * 18)}" />${head(tip, false)}${fixing.dir === 0 ? head(tail, true) : ""}`);
        pts.push(tip, tail);
      }
      // The number goes inside the turn, clear of the arrows.
      const corner = post.before != null && post.after != null && post.before !== post.after;
      const way = turnSign(section.cornerAfter ? section : model.sections[i - 1]);
      const inside = { x: -u.y * way, y: u.x * way };
      const tag = corner ? { x: c.x + (inside.x - u.x) * 44, y: c.y + (inside.y - u.y) * 44 } : { x: c.x + inside.x * 50, y: c.y + inside.y * 50 };
      marks.push(`<text class="num" x="${n(tag.x)}" y="${n(tag.y + 8)}" text-anchor="middle">P${post.number}</text>`);
      pts.push(tag);
    };
    const split = cornerGap(model, i) > 0 ? 45 : 0;
    const splitNext = i + 1 < model.sections.length && cornerGap(model, i + 1) > 0 ? 45 : 0;
    let d = split;
    put(start, d);
    for (const [k, post] of [...shown, end].entries()) {
      const last = k === shown.length;
      line(d, d + BAY, !post && !last);
      d += BAY;
      if (post || last) put(post, d);
    }
    const middle = go((split + d) / 2);
    const name = Math.abs(section.pitchDeg) > 0.5 ? (section.pitchDeg < 0 ? "stair, going down" : "stair, going up") : "";
    if (name) {
      marks.push(`<text class="name" transform="translate(${n(middle.x + u.y * 38)} ${n(middle.y - u.x * 38)}) rotate(${n((((heading * 180) / Math.PI + 90) % 180) - 90)})" text-anchor="middle" dy="8">${name}</text>`);
      pts.push({ x: middle.x + u.y * 50, y: middle.y - u.x * 50 });
    }
    at = go(d + splitNext);
    if (section.cornerAfter) heading += (turnSign(section) * (section.cornerDeg ?? 90) * Math.PI) / 180;
  });
  const x0 = Math.min(...pts.map((p) => p.x)) - 40;
  const y0 = Math.min(...pts.map((p) => p.y)) - 90;
  const w = Math.max(500, Math.max(...pts.map((p) => p.x)) + 40 - x0);
  const h = Math.max(...pts.map((p) => p.y)) + 92 - y0;
  drawingCount += 1;
  const id = `switched${drawingCount}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="plan switched" viewBox="${n(x0)} ${n(y0)} ${n(w)} ${n(h)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Switched posts from above">
  <style>${scoped(id, `
    .edge { fill: #e3caa3; stroke: #e3caa3; }
    .rail { stroke: #b4bac0; stroke-width: 14; }
    .post { fill: #33363b; }
    .post.on { fill: #d08a2e; stroke: #7a4b0d; stroke-width: 2; }
    .screw { stroke: #7a3f00; stroke-width: 7; }
    .head { fill: #7a3f00; }
    .num { fill: #1f2933; font: 700 24px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .name, .foot { fill: #5c6670; font: 20px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .head-text { fill: #1f2933; font: 700 24px system-ui, -apple-system, "Segoe UI", sans-serif; }`)}
  </style>
  <rect x="${n(x0)}" y="${n(y0)}" width="100%" height="100%" fill="#fbfaf7" />
  <text class="head-text" x="${n(x0 + 20)}" y="${n(y0 + 36)}">Switched posts, from above</text>
  ${edges.join("\n  ")}
  ${rails.join("\n  ")}
  ${marks.join("\n  ")}
  <text class="foot" x="${n(x0 + 20)}" y="${n(y0 + h - 44)}">Arrow = way the screws go, into the timber edge.</text>
  <text class="foot" x="${n(x0 + 20)}" y="${n(y0 + h - 18)}">Not to scale.</text>
</svg>`;
}

function planChip(font: number, x: number, y: number, text: string, attrs: Record<string, string>): string {
  const editable = !!attrs["data-edit"];
  const w = textWidth(text, font) + font * 0.9;
  const h = font * 1.45;
  const extra = Object.entries(attrs)
    .map(([key, value]) => ` ${key}="${xml(value)}"`)
    .join("");
  return `<g class="chip${editable ? " edit" : " quiet"}"${extra}><rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" /><text x="${n(x)}" y="${n(y + font * 0.35)}" text-anchor="middle">${xml(text)}</text></g>`;
}

function structureDepth(model: DrawingModel, pitched: boolean, faceDown: number): number {
  if (pitched) {
    const base = model.baseAboveMm ?? 0;
    let belowPitch = Math.max(0, 220 - base);
    for (const section of model.sections) {
      const steps = stepsOf(section);
      for (const step of steps) belowPitch = Math.max(belowPitch, step.riserMm + 40);
    }
    return Math.max(faceDown, belowPitch, 200, ...model.sections.map((section) => stringerForPlate(model, section)));
  }
  return Math.max(faceDown, (model.deckingMm ?? 20) + (model.joistMm ?? 190), 80);
}

function structure(ctx: Ctx, pitched: boolean, origin: number): string {
  const { model, yOf, font } = ctx;
  if (model.bare) return "";
  const sub = model.substrate ?? "";
  const slab = sub === "concrete" || sub === "masonry" || sub === "steel";
  const out: string[] = [];
  let x = origin;
  let rise = 0;
  const base = model.baseAboveMm ?? 0;
  const depth = 220;
  model.sections.forEach((section, index) => {
    x += cornerGap(model, index);
    const x0 = x;
    const x1 = x + section.horizontalMm;
    const y0 = rise;
    const y1 = rise + section.riseMm;
    const raked = Math.abs(section.pitchDeg) > 0.5;
    // The stringer or nib carries the plates or the side fixed posts, so it is drawn in front with the steps behind it.
    const stepCls = "step behind";
    const extend = endExtension(model, section, index);
    // A deck-edge length: the deck runs on past the posts to the corner or the house.
    const d0 = x0 - Math.max(0, section.insetStartMm ?? 0);
    const d1 = x1 + Math.max(0, section.insetEndMm ?? 0);
    // A free end post measured to its centre: carry the stringer or slab on far enough to hold the whole plate, or the side fixed post.
    const plateHalf = model.fasciaPlate ? model.fasciaPlate.wideMm / 2 : model.postless || !pitched ? 0 : model.fixing === "top" ? (model.plateAlongMm ?? 0) / 2 : ctx.postW / 2;
    const hold = plateHalf > 0 ? plateHalf * cosOf(section) + 15 : 0;
    const free = (kind: string | undefined) => (kind ?? "post") === "post";
    const before = index !== 0 ? 0 : pieceRoom(model, "start") || (free(model.startEnd) ? hold : 0);
    const after = index !== model.sections.length - 1 ? 0 : pieceRoom(model, "finish") || (free(model.finishEnd) ? hold : 0);
    const k = kOf(section);
    const xStart = x0 - before;
    const yStart = y0 - before * k;
    const xEnd = x1 + (extend.dx || after);
    const yEnd = y1 + (extend.dx ? extend.dy : after * k);
    if (raked && slab) {
      out.push(band(xStart, yStart, xEnd, yEnd, base, base - depth, yOf, "hatch"));
      out.push(stepsShape(section, x0, y0, yOf, stepCls));
    } else if (raked) {
      const housed = Math.max(stringerDepth(section, base), stringerForPlate(model, section));
      out.push(band(xStart, yStart, xEnd, yEnd, base, base - housed, yOf, "structure").replace(" />", ' data-kind="stringer" />'));
      out.push(stepsShape(section, x0, y0, yOf, stepCls));
    } else if (slab) {
      out.push(band(xStart, yStart, xEnd, yEnd, base, base - 160, yOf, "hatch"));
    } else if ((model.faceDownMm ?? 0) > 0) {
      out.push(deck(ctx, d0 - before, d1 + after, y0));
    } else {
      const board = model.deckingMm ?? 32;
      out.push(band(xStart, yStart, xEnd, yEnd, base, base - board, yOf, "timber"));
    }
    if (index === 0 && (model.startEnd === "building" || model.startEnd === "wall")) out.push(wallMark(ctx, d0 - pieceRoom(model, "start") - font * 1.1, y0));
    if (index === model.sections.length - 1 && (model.finishEnd === "building" || model.finishEnd === "wall")) out.push(wallMark(ctx, d1 + pieceRoom(model, "finish"), y1));
    x = x1;
    rise = y1;
  });
  return out.join("\n  ");
}

/**
 * A close-up plan of each Topline and Finline corner: where the corner fin and the next one sit, how the
 * rails meet, and on Finline which channel runs through. Tap the wording to swap it.
 */
export function renderFinCorners(model: DrawingModel): string {
  if (model.bare) return "";
  return model.sections.map((section, i) => {
    const glass = model.glassChannel?.corners?.[i];
    if (glass) return glassCornerDetail(model, glass, i);
    return section.finCorner?.settled ? finCornerDetail(model, section.finCorner, i) : "";
  }).join("");
}

/** Corner close-ups are worked out with the second side running down the page, then turned over so it runs back to the house. */
function turnedOver(parts: string[]): string {
  return `<g transform="scale(1 -1)">${parts.join("\n  ")}</g>`;
}

/** Panorama corner from above: which pane runs past, the clear gap, and how far each pane goes past the measured deck corner. */
function glassCornerDetail(model: DrawingModel, corner: GlassCorner, index: number): string {
  const S = 2;
  const LEG = 170;
  const font = 20;
  const { lineMm, glassMm, gapMm, beforeMm, afterMm } = corner;
  const packing = lineMm - GLASS_LINE_MM;
  // The deck corner is the origin. Section one runs left from it, section two runs down.
  const legs = [
    { p: (along: number, out: number) => ({ x: -along * S, y: -out * S }), past: beforeMm },
    { p: (along: number, out: number) => ({ x: out * S, y: along * S }), past: afterMm },
  ];
  const rect = (l: (typeof legs)[number], a: number, b: number, o0: number, o1: number, cls: string) =>
    `<polygon class="${cls}" points="${[l.p(a, o0), l.p(b, o0), l.p(b, o1), l.p(a, o1)].map((q) => `${n(q.x)},${n(q.y)}`).join(" ")}" />`;
  const text = (x: number, y: number, s: string, cls = "t", anchor = "middle") => `<text class="${cls}" transform="translate(${n(x)} ${n(y)}) scale(1 -1)" y="${n(font * 0.35)}" text-anchor="${anchor}">${xml(s)}</text>`;
  const plain = (x: number, y: number, s: string, cls: string) => `<text class="${cls}" x="${n(x)}" y="${n(y + font * 0.35)}" text-anchor="middle">${xml(s)}</text>`;
  const seg = (x1: number, y1: number, x2: number, y2: number, cls = "dim") => `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" />`;
  const out: string[] = [];
  out.push(`<polygon class="deck" points="${n(-LEG * S)},0 0,0 0,${n(LEG * S)} ${n(-LEG * S)},${n(LEG * S)}" />`);
  // Back channel and front cover are mitred at 45, long point on the outside.
  const backOut = packing + CHANNEL_REACH_MM["ABS150-13R"]!;
  const coverOut = packing + CHANNEL_WIDE_MM;
  for (const l of legs) out.push(`<polygon class="channel" points="${[l.p(-packing, packing), l.p(LEG, packing), l.p(LEG, coverOut), l.p(-coverOut, coverOut)].map((q) => `${n(q.x)},${n(q.y)}`).join(" ")}" />`);
  for (const l of legs) {
    const from = l.p(-backOut, backOut);
    const to = l.p(LEG, backOut);
    out.push(seg(from.x, from.y, to.x, to.y, "inside"));
  }
  for (const l of legs) out.push(rect(l, -l.past, LEG, lineMm - glassMm / 2, lineMm + glassMm / 2, "pane"));
  const outer = (lineMm + glassMm / 2) * S;
  const inner = (lineMm - glassMm / 2) * S;
  // The clear gap, on the butting pane's line.
  const label = (mm: number) => String(Math.round(mm * 10) / 10);
  const first = corner.through === "this";
  if (first) {
    const x = inner - 10;
    out.push(seg(x, -inner, x, -inner + gapMm * S, "gap"), seg(x, -inner + (gapMm * S) / 2, outer + 60, -inner + (gapMm * S) / 2, "lead"));
  } else {
    const y = -inner + 10;
    out.push(seg(inner, y, inner - gapMm * S, y, "gap"), seg(inner - (gapMm * S) / 2, y, inner - (gapMm * S) / 2, -outer - 26, "lead"), seg(inner - (gapMm * S) / 2, -outer - 26, outer + 60, -outer - 26, "lead"));
  }
  out.push(text(outer + 66, first ? -inner + (gapMm * S) / 2 : -outer - 26, `${label(gapMm)} clear gap`, "t big", "start"));
  // How far each pane goes past the measured deck corner.
  const row = -(packing + CHANNEL_WIDE_MM) * S - 30;
  const endX = beforeMm * S;
  out.push(seg(0, 0, 0, row - 6, "lead"), seg(endX, -outer, endX, row - 6, "lead"), seg(Math.min(0, endX), row, Math.max(0, endX), row), seg(0, row - 6, 0, row + 6), seg(endX, row - 6, endX, row + 6));
  out.push(text(Math.min(0, endX) - 10, row, `${label(Math.abs(beforeMm))} ${beforeMm < 0 ? "short of" : "past"} the deck corner`, "t big", "end"));
  const col = (packing + CHANNEL_WIDE_MM) * S + 34;
  const endY = -afterMm * S;
  out.push(seg(0, 0, col + 6, 0, "lead"), seg(outer, endY, col + 6, endY, "lead"), seg(col, Math.min(0, endY), col, Math.max(0, endY)), seg(col - 6, 0, col + 6, 0), seg(col - 6, endY, col + 6, endY));
  out.push(text(col + 14, Math.max(0, endY) + 48, `${label(Math.abs(afterMm))} ${afterMm < 0 ? "short of" : "past"}`, "t big", "start"), text(col + 14, Math.max(0, endY) + 22, "the deck corner", "t big", "start"));
  out.push(`<circle class="dot" cx="0" cy="0" r="5" />`, text(-14, 26, "Measured deck corner", "t", "end"));
  // Deck edge to the glass centreline.
  const at = LEG * S - 50;
  out.push(seg(0, at, lineMm * S, at), seg(0, at - 6, 0, at + 6), seg(lineMm * S, at - 6, lineMm * S, at + 6), text(-10, at, `${label(lineMm)} to glass centre${packing > 0 ? `, ${label(packing)} packing` : ""}`, "t", "end"));
  out.push(text(-LEG * S + 14, -(packing + CHANNEL_WIDE_MM) * S + 24, `Section ${index + 1}`, "t", "start"), text(col + 14, LEG * S - 20, `Section ${index + 2}`, "t name", "start"));
  const minX = -LEG * S - 20;
  const maxX = col + 190;
  const minY = -LEG * S - 50;
  const foot = -row + 12;
  const long = first ? index + 1 : index + 2;
  const words = `Section ${long} glass runs past, section ${first ? index + 2 : index + 1} stops short`;
  const wide = textWidth(words, font) + 28;
  const mid = (minX + maxX) / 2;
  const under: string[] = [];
  under.push(plain(mid, foot + 34, `Channel mitred 45°. Long points past the deck corner: back ${label(backOut)}, cover ${label(coverOut)}`, "t"));
  under.push(`<g class="chip edit" data-edit="corner_through" data-section="${index}" data-value="${corner.through}"><rect x="${n(mid - wide / 2)}" y="${n(foot + 60)}" width="${n(wide)}" height="30" rx="15" />${plain(mid, foot + 75, words, "chiptext")}</g>`);
  drawingCount += 1;
  const id = `glasscorner${drawingCount}`;
  const h = foot + 106 - minY;
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="plan fin-corner" viewBox="${n(minX)} ${n(minY)} ${n(maxX - minX)} ${n(h)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Glass corner close-up, section ${index + 1} to ${index + 2}">
  <style>${scoped(id, `
    .deck { fill: #eee3d0; stroke: #a08a6c; stroke-width: 1.5; }
    .channel { fill: ${mixWhite(model.colourHex ?? "#2f3a42", 0.7)}; stroke: #222; stroke-width: 1.2; }
    .inside { stroke: #555; stroke-width: 1; stroke-dasharray: 6 4; }
    .pane { fill: #a9d3e2; stroke: #1f5a70; stroke-width: 1.6; }
    .gap { stroke: #c2410c; stroke-width: 3; }
    .dim { stroke: #333; stroke-width: 1.2; }
    .lead { stroke: #777; stroke-width: 0.8; }
    .dot { fill: #222; }
    .t { fill: #222; font: 500 ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .t.big { font-weight: 700; }
    .t.name { fill: #4b535b; }
    .label { fill: #6b6357; font: italic ${font}px system-ui, sans-serif; }
    .chip rect { fill: #e8f1fd; stroke: #2f6fd6; stroke-width: 1; }
    .chiptext { fill: #1452b8; font: 600 ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .edit { cursor: pointer; }`)}
  </style>
  <rect x="${n(minX)}" y="${n(minY)}" width="${n(maxX - minX)}" height="${n(h)}" fill="#fbfaf7" />
  ${turnedOver(out)}
  ${under.join("\n  ")}
  <text class="label" x="${n(minX + 10)}" y="${n(minY + 24)}">Glass corner ${index + 1} from above, in mm. House at the top.</text>
</svg>`;
}

function finCornerDetail(model: DrawingModel, corner: FinCorner, index: number): string {
  const coat = model.colourHex ?? "#2f3a42";
  const LEG = 300;
  const font = 20;
  const rad = (corner.deg * Math.PI) / 180;
  const t = Math.tan(rad / 2);
  const finline = corner.kind === "finline";
  // The corner is the origin. "Along" runs away from it down a leg, "out" is towards the outside of the deck.
  const legs = [
    { d: { x: -1, y: 0 }, o: { x: 0, y: -1 }, leg: corner.before, name: `Section ${index + 1}`, next: false },
    { d: { x: Math.cos(rad), y: Math.sin(rad) }, o: { x: Math.sin(rad), y: -Math.cos(rad) }, leg: corner.after, name: `Section ${index + 2}`, next: true },
  ];
  type Leg = (typeof legs)[number];
  const P = (l: Leg, along: number, out: number) => ({ x: l.d.x * along + l.o.x * out, y: l.d.y * along + l.o.y * out });
  const shape = (pts: Array<{ x: number; y: number }>, cls: string) => `<polygon class="${cls}" points="${pts.map((p) => `${n(p.x)},${n(p.y)}`).join(" ")}" />`;
  // A strip down a leg, cut on the mitre line at the corner.
  const mitred = (l: Leg, w: number, cls: string) => shape([P(l, (-w / 2) * t, w / 2), P(l, LEG, w / 2), P(l, LEG, -w / 2), P(l, (w / 2) * t, -w / 2)], cls);
  const out: string[] = [];
  const text = (p: { x: number; y: number }, s: string, cls = "t", anchor = "middle") => `<text class="${cls}" transform="translate(${n(p.x)} ${n(p.y)}) scale(1 -1)" y="${n(font * 0.35)}" text-anchor="${anchor}">${xml(s)}</text>`;
  const plain = (p: { x: number; y: number }, s: string, cls: string) => `<text class="${cls}" x="${n(p.x)}" y="${n(p.y + font * 0.35)}" text-anchor="middle">${xml(s)}</text>`;
  const deckLine = finline ? -(model.finLineOutMm ?? FIN_LINE_OFF_BACK_MM) : 75;
  const deckAt = (l: Leg, along: number) => P(l, along, deckLine);
  const meet = P(legs[0]!, -deckLine * t, deckLine);
  const inner = { x: -LEG, y: Math.max(P(legs[1]!, LEG, 0).y, 0) };
  out.push(shape([deckAt(legs[0]!, LEG), meet, deckAt(legs[1]!, LEG), inner], "deck"));
  for (const l of legs) {
    if (finline) {
      const back = -FIN_LINE_OFF_BACK_MM;
      const face = -FIN_ACROSS_MM / 2;
      const front = back + FIN_BACKING_DEEP_MM;
      const end = l.leg.bottomShortMm;
      out.push(shape([P(l, end, back), P(l, LEG, back), P(l, LEG, front), P(l, end, front)], "channel"));
      out.push(shape([P(l, end, front), P(l, LEG, front), P(l, LEG, face), P(l, end, face)], "front"));
      if (l.leg.capMm) out.push(shape([P(l, end - l.leg.capMm, back), P(l, end, back), P(l, end, face), P(l, end - l.leg.capMm, face)], "endcap"));
    } else out.push(mitred(l, corner.railMm ?? 75, "channel"));
  }
  const spacing = legs.map((l) => finSpacing(model, index + (l.next ? 1 : 0)));
  legs.forEach((l, k) => {
    for (let at = l.leg.finMm; at < LEG - 6; at += spacing[k] || LEG) {
      out.push(shape([P(l, at - 6, 20), P(l, at + 6, 20), P(l, at + 6, -20), P(l, at - 6, -20)], "fin"));
    }
  });
  for (const l of legs) out.push(mitred(l, CRT_WIDE_MM, "rail"));
  // The corner point and the size to each corner fin, on the outside.
  legs.forEach((l, k) => {
    const row = 62;
    const a = P(l, 0, row);
    const b = P(l, l.leg.finMm, row);
    const c = P(l, l.leg.finMm + (spacing[k] || 0), row);
    const mark = (at: number) => `<line class="dim" x1="${n(P(l, at, row - 7).x)}" y1="${n(P(l, at, row - 7).y)}" x2="${n(P(l, at, row + 7).x)}" y2="${n(P(l, at, row + 7).y)}" />`;
    const lead = (at: number, from: number) => `<line class="lead" x1="${n(P(l, at, from).x)}" y1="${n(P(l, at, from).y)}" x2="${n(P(l, at, row).x)}" y2="${n(P(l, at, row).y)}" />`;
    out.push(lead(0, 0), lead(l.leg.finMm, 20));
    out.push(`<line class="dim" x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(spacing[k] ? c.x : b.x)}" y2="${n(spacing[k] ? c.y : b.y)}" />`, mark(0), mark(l.leg.finMm));
    const side = l.next && Math.abs(l.o.x) > 0.5 ? "start" : "middle";
    out.push(text(P(l, l.leg.finMm / 2, row + 22), String(Math.round(l.leg.finMm)), "t big", side));
    if (spacing[k]) {
      out.push(lead(l.leg.finMm + spacing[k]!, 20), mark(l.leg.finMm + spacing[k]!));
      out.push(text(P(l, l.leg.finMm + spacing[k]! / 2, row + 22), String(Math.round(spacing[k]! * 10) / 10), "t", side));
    }
    out.push(text(P(l, l.next ? LEG - 24 : LEG - 60, l.next ? -118 : -84), l.name, "t name"));
  });
  if (finline) {
    // Name the pieces from inside the deck, where there is room.
    const a = legs[0]!;
    const b = legs[1]!;
    const capped = a.leg.capMm ? a : b;
    const cap = P(capped, capped.leg.bottomShortMm - CHANNEL_CAP_MM / 2, -38);
    const at = { x: -112, y: 150 };
    out.push(`<line class="call" x1="${n(at.x)}" y1="${n(at.y)}" x2="${n(cap.x)}" y2="${n(cap.y)}" />`, `<circle class="dot" cx="${n(cap.x)}" cy="${n(cap.y)}" r="2.6" />`);
    out.push(text({ x: at.x - 6, y: at.y + 4 }, `End cap ${CHANNEL_CAP_MM}, flush`, "t big", "end"));
  }
  const far = Math.max(...legs.flatMap((l) => [P(l, LEG, 80).y, P(l, LEG, -80).y, 0]));
  const foot = 110;
  const under: string[] = [];
  const minX = -LEG - 20;
  const maxX = Math.max(P(legs[1]!, LEG, 110).x + 90, 210);
  const minY = -far - 70;
  const words = finline
    ? `Section ${corner.through === "this" ? index + 1 : index + 2} channel through, section ${corner.through === "this" ? index + 2 : index + 1} butts`
    : "Mounting rail and top rails mitred";
  const stop = finline ? `Channel stops ${FIN_CHANNEL_DEEP_MM - CHANNEL_CAP_MM} past the back of the other one` : "";
  // The clear gap along each leg, which the corner itself does not follow.
  const gaps = spacing.filter((mm) => mm > 0).map((mm) => Math.round((mm - FIN_WIDTH_MM) * 10) / 10);
  const even = gaps.length > 0 && gaps.every((mm) => Math.abs(mm - gaps[0]!) < 0.15);
  const gapWords = gaps.length === 0 ? "" : even ? `Clear gap ${gaps[0]} along both sides` : `Clear gaps ${gaps.join(" and ")}`;
  const extra = [gapWords, stop].filter(Boolean);
  const wordsY = foot + 48 + extra.length * 28;
  extra.forEach((line, i) => under.push(plain({ x: (minX + maxX) / 2, y: foot + 42 + i * 28 }, line, i === 0 && gapWords ? "t big" : "t")));
  const wide = textWidth(words, font) + 28;
  const mid = (minX + maxX) / 2;
  const chipAttrs = finline ? ` data-edit="corner_through" data-section="${index}" data-value="${corner.through}"` : "";
  under.push(finline
    ? `<g class="chip edit"${chipAttrs}><rect x="${n(mid - wide / 2)}" y="${n(wordsY - 15)}" width="${n(wide)}" height="30" rx="15" />${plain({ x: mid, y: wordsY }, words, "chiptext")}</g>`
    : plain({ x: mid, y: wordsY }, words, "t name"));
  drawingCount += 1;
  const id = `fincorner${drawingCount}`;
  const h = wordsY + 30 - minY;
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="plan fin-corner" viewBox="${n(minX)} ${n(minY)} ${n(maxX - minX)} ${n(h)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Corner close-up, section ${index + 1} to ${index + 2}">
  <style>${scoped(id, `
    .deck { fill: #eee3d0; stroke: #a08a6c; stroke-width: 1.5; }
    .channel { fill: ${mixWhite(coat, 0.6)}; stroke: #222; stroke-width: 1.2; }
    .front { fill: ${mixWhite(coat, 0.25)}; stroke: #222; stroke-width: 0.8; }
    .endcap { fill: #f0a030; stroke: #222; stroke-width: 0.8; }
    .call { stroke: #222; stroke-width: 1; }
    .dot { fill: #222; }
    .fin { fill: ${coat}; stroke: #111; stroke-width: 0.8; }
    .rail { fill: none; stroke: #2f3a42; stroke-width: 1.4; stroke-dasharray: 7 4; }
    .dim { stroke: #333; stroke-width: 1.2; }
    .lead { stroke: #777; stroke-width: 0.8; }
    .t { fill: #222; font: 500 ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .t.big { font-weight: 700; }
    .t.name { fill: #4b535b; }
    .label { fill: #6b6357; font: italic ${font}px system-ui, sans-serif; }
    .chip rect { fill: #e8f1fd; stroke: #2f6fd6; stroke-width: 1; }
    .chiptext { fill: #1452b8; font: 600 ${font}px system-ui, -apple-system, "Segoe UI", sans-serif; }
    .edit { cursor: pointer; }`)}
  </style>
  <rect x="${n(minX)}" y="${n(minY)}" width="${n(maxX - minX)}" height="${n(h)}" fill="#fbfaf7" />
  ${turnedOver(out)}
  ${under.join("\n  ")}
  <text class="label" x="${n(minX + 10)}" y="${n(minY + 20)}">Corner ${index + 1} from above, house at the top. Top rail dashed.</text>
  <text class="label" x="${n(minX + 10)}" y="${n(minY + 44)}">mm, rail centreline corner to fin centres.</text>
</svg>`;
}

/** Fin centres next to a corner, from the set-out itself. */
function finSpacing(model: DrawingModel, index: number): number {
  const fins = model.sections[index]?.bays[0]?.infill ?? [];
  return fins.length > 1 ? fins[1]!.xMm - fins[0]!.xMm : 0;
}

function deck(ctx: Ctx, x0: number, x1: number, rise: number): string {
  const { model, yOf } = ctx;
  const decking = model.deckingMm ?? 20;
  const joist = model.joistMm ?? 190;
  const yTop = yOf(rise, 0);
  const yBoard = yOf(rise, -decking);
  const yJoist = yOf(rise, -(decking + joist));
  const boards: string[] = [];
  const span = Math.max(x1 - x0, 1);
  const count = Math.max(2, Math.round(span / 140));
  for (let i = 1; i < count; i += 1) {
    const bx = x0 + (span * i) / count;
    boards.push(line(bx, yTop, bx, yBoard, "structure-line"));
  }
  return `<rect class="timber" x="${n(x0)}" y="${n(yBoard)}" width="${n(span)}" height="${n(yJoist - yBoard)}" />
  <rect class="structure" x="${n(x0)}" y="${n(yTop)}" width="${n(span)}" height="${n(Math.max(yBoard - yTop, 1))}" />
  ${boards.join("\n  ")}`;
}

function band(x0: number, y0: number, x1: number, y1: number, upTop: number, upBottom: number, yOf: YOf, cls: string): string {
  return `<polygon class="${cls}" points="${n(x0)},${n(yOf(y0, upTop))} ${n(x1)},${n(yOf(y1, upTop))} ${n(x1)},${n(yOf(y1, upBottom))} ${n(x0)},${n(yOf(y0, upBottom))}" />`;
}

/** The measured steps, or an even split when only the pitch is known. */
function stepsOf(section: SectionDrawing): StepMeasure[] {
  if (Math.abs(section.pitchDeg) <= 0.5 || section.horizontalMm < 40) return [];
  if (section.steps && section.steps.length > 0) return section.steps;
  const count = section.stepCount && section.stepCount > 0 ? section.stepCount : Math.max(1, Math.round(section.horizontalMm / 250));
  return Array.from({ length: count }, () => ({ riserMm: Math.abs(section.riseMm) / count, goingMm: section.horizontalMm / count }));
}

function stringerDepth(section: SectionDrawing, base: number): number {
  const steps = stepsOf(section);
  const riser = steps.reduce((most, step) => Math.max(most, step.riserMm), 0);
  return Math.max(220, base + riser + 40);
}

/** Vertical depth of stringer that backs the whole of an Extreme fascia plate. */
function stringerForPlate(model: DrawingModel, section: SectionDrawing): number {
  const plate = model.fasciaPlate;
  if (!plate) return 0;
  return plate.topDownMm + plate.deepMm + (plate.wideMm / 2) * Math.abs(Math.tan((section.pitchDeg * Math.PI) / 180)) + 6;
}

/** The wall plates each rail's end screws to, where a level run is mounted on a wall or an existing post. */
function wallMounts(ctx: Ctx, x: number, rise: number, dir: 1 | -1): string {
  const { model, yOf, capTop, capH, bottomRailH } = ctx;
  const wide = mountWide(ctx);
  const plate = (low: number, high: number) =>
    `<rect class="run-mount" x="${n(dir > 0 ? x : x - wide)}" y="${n(yOf(rise, high))}" width="${n(wide)}" height="${n(high - low)}" />`;
  const foot = ctx.base + (model.sections[dir > 0 ? 0 : model.sections.length - 1]?.underspaceMm ?? ctx.underGap);
  // The top rail screws to its own end cap, the same shape as the rail. AWL is 50 high on a 28 rail.
  const out = [plate(capTop - capH, capTop)];
  if (model.bottomRail !== false) out.push(plate(foot - 11, foot + bottomRailH + 11));
  if (model.midRailDownMm) {
    const top = ctx.postTop - model.midRailDownMm;
    out.push(plate(top - bottomRailH - 11, top + 11));
  }
  return out.join("");
}

/** A wall plate is only 4 to 6 thick, so it is drawn a little wider to show. */
function mountWide(ctx: Ctx): number {
  return Math.max(6, ctx.font * 0.18);
}

function wallMark(ctx: Ctx, x: number, rise: number): string {
  const { model, yOf, font } = ctx;
  const top = (model.capTopMm ?? model.heightMm) + font;
  // With a piece to the wall, or rails mounted on it, the whole wall shows down to the floor.
  const height = model.wallPiece || model.startEnd === "wall" || model.finishEnd === "wall" ? yOf(rise, 0) - yOf(rise, top) : font * 8;
  return `<rect class="hatch" x="${n(x)}" y="${n(yOf(rise, top))}" width="${n(font * 1.1)}" height="${n(height)}" />`;
}

/** Room past the end post's centre for a piece to the wall. */
function pieceRoom(model: DrawingModel, side: "start" | "finish"): number {
  const piece = model.wallPiece?.[side];
  return piece ? piece.openingMm + (model.postWidthMm ?? 50) / 2 : 0;
}

/** The cap runs on over a piece to the wall, to its clearance. */
function pieceCap(model: DrawingModel, side: "start" | "finish"): number | undefined {
  const piece = model.wallPiece?.[side];
  return piece ? piece.openingMm - piece.capClearMm : undefined;
}

/** The little piece from the end post to the wall: a bottom rail on a mount at the post, free at the wall, and its balusters, with the opening written under it. */
function wallPiece(ctx: Ctx, metal: string[], dims: string[], side: "start" | "finish", centre: number, rise: number): void {
  const { model, yOf, font, postW, base, underGap, postTop, infillW } = ctx;
  const piece = model.wallPiece?.[side];
  if (!piece || model.bare) return;
  const dir = side === "start" ? -1 : 1;
  const face = centre + (dir * postW) / 2;
  const wall = face + dir * piece.openingMm;
  const up = base + underGap;
  const [a, b] = face < wall ? [face, wall] : [wall, face];
  const end = wall - dir * piece.capClearMm;
  metal.push(railBand(ctx, Math.min(face, end), rise, Math.max(face, end), rise, up, up + ctx.bottomRailH, "rail-bottom wall-piece"));
  // The mount on the post, a plate a little taller than the rail. 6 thick (Unex AWL).
  const mount = face + dir * 6;
  metal.push(railBand(ctx, Math.min(face, mount), rise, Math.max(face, mount), rise, up - 12, up + ctx.bottomRailH + 12, "run-mount"));
  for (const at of piece.centresMm) {
    const x = face + dir * at;
    metal.push(`<rect class="infill" x="${n(x - infillW / 2)}" y="${n(yOf(rise, postTop))}" width="${n(infillW)}" height="${n(yOf(rise, up + ctx.bottomRailH) - yOf(rise, postTop))}" />`);
  }
  const y = yOf(rise, -ctx.structureDrop) + font * 1.6;
  dims.push(line(a, y, b, y, "dimline"), tick(a, y, font, false), tick(b, y, font, false));
  dims.push(`<text class="dim" x="${n((a + b) / 2)}" y="${n(y + font * 1.4)}" text-anchor="middle">${Math.round(piece.openingMm)} to wall</text>`);
}

/** The landing's straight run seen end on: one of its posts and its cap, at its own height, and the mount for the stair's top rail. */
function landingRun(ctx: Ctx, section: SectionDrawing, mid: number, rise: number, side: 1 | -1): string {
  const { model, yOf, font, postW } = ctx;
  const run = model.landingRun ?? { heightMm: model.heightMm, postTopMm: ctx.postTop, capTopMm: ctx.capTop };
  const cap = capSize(model.capProfile);
  const deckTo = mid + side * font * 2.7;
  const x = Math.min(mid, deckTo);
  const face = mid - (side * postW) / 2;
  // The mount stands on the near face of the post, behind the end of the top rail.
  const railTop = ctx.capTop - ((postW / 2) * side * section.riseMm) / Math.max(section.horizontalMm, 1);
  const mountTop = railTop + 1;
  const mountW = mountWide(ctx);
  // Down to the rail's underside at the outer face of the plate.
  const mountLow = railTop - ctx.capH / cosOf(section) - (mountW * Math.abs(section.riseMm)) / Math.max(section.horizontalMm, 1) - 1;
  const dimX = mid + side * font * 1.35;
  return `<rect class="structure" x="${n(x)}" y="${n(yOf(rise, 0))}" width="${n(Math.abs(deckTo - mid))}" height="${n(ctx.structureDrop * 0.5)}" />
  <rect class="run-end" x="${n(mid - postW / 2)}" y="${n(yOf(rise, run.postTopMm))}" width="${n(postW)}" height="${n(run.postTopMm)}" />
  <rect class="run-end" x="${n(mid - cap.widthMm / 2)}" y="${n(yOf(rise, run.capTopMm))}" width="${n(cap.widthMm)}" height="${n(Math.max(run.capTopMm - run.postTopMm, cap.heightMm))}" />
  <rect class="run-mount" x="${n(side > 0 ? face - mountW : face)}" y="${n(yOf(rise, mountTop))}" width="${n(mountW)}" height="${n(mountTop - mountLow)}" />
  ${line(dimX, yOf(rise, 0), dimX, yOf(rise, model.heightDatum === "cap" ? run.capTopMm : run.postTopMm), "dimline")}
  ${tick(dimX, yOf(rise, 0), font * 0.7, true)}${tick(dimX, yOf(rise, model.heightDatum === "cap" ? run.capTopMm : run.postTopMm), font * 0.7, true)}
  <text class="datum" transform="rotate(-90 ${n(dimX + side * font * 0.8)} ${n(yOf(rise, run.postTopMm / 2))})" x="${n(dimX + side * font * 0.8)}" y="${n(yOf(rise, run.postTopMm / 2) + font * 0.3)}" text-anchor="middle">Landing's straight run, ${Math.round(run.heightMm)} high</text>`;
}

/** Corner points of the step profile, nosing to nosing, in walking order. */
function stepPoints(section: SectionDrawing, x0: number, y0: number): Array<{ x: number; rise: number }> {
  const steps = stepsOf(section);
  const down = section.riseMm < 0;
  const pts = [{ x: x0, rise: y0 }];
  let x = x0;
  let rise = y0;
  for (const step of steps) {
    if (down) {
      rise -= step.riserMm;
      pts.push({ x, rise });
      x += step.goingMm;
      pts.push({ x, rise });
    } else {
      x += step.goingMm;
      pts.push({ x, rise });
      rise += step.riserMm;
      pts.push({ x, rise });
    }
  }
  return pts;
}

function stepsShape(section: SectionDrawing, x0: number, y0: number, yOf: YOf, cls: string): string {
  const pts = stepPoints(section, x0, y0);
  if (pts.length < 3) return "";
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const deepest = stepsOf(section).reduce((most, step) => Math.max(most, step.riserMm), 0) + 40;
  const outline = [...pts, { x: last.x, rise: last.rise - deepest }, { x: first.x, rise: first.rise - deepest }];
  return `<polygon class="${cls}" points="${outline.map((p) => `${n(p.x)},${n(yOf(p.rise, 0))}`).join(" ")}" />`;
}

/** Riser and going chips for a measured stair. Which ones edit depends on how it was measured. */
function stairDims(ctx: Ctx, section: SectionDrawing, sectionIndex: number, x0: number, y0: number): string {
  if (Math.abs(section.pitchDeg) <= 0.5) return "";
  const { yOf, font } = ctx;
  const mode = section.surfaceMode ?? "angle";
  const steps = stepsOf(section);
  if (!steps.length) return "";
  const out: string[] = [];
  const s = String(sectionIndex);
  const down = section.riseMm < 0;
  const going = steps.reduce((sum, step) => sum + step.goingMm, 0);
  const rise = steps.reduce((sum, step) => sum + step.riserMm, 0);
  const drop = ctx.structureDrop;
  if (mode === "each_step") {
    const pts = stepPoints(section, x0, y0);
    steps.forEach((step, index) => {
      const a = pts[index * 2]!;
      const b = pts[index * 2 + 1]!;
      const c = pts[index * 2 + 2]!;
      const riserX = down ? a.x : b.x;
      const riserMid = down ? (a.rise + b.rise) / 2 : (b.rise + c.rise) / 2;
      const treadMidX = down ? (b.x + c.x) / 2 : (a.x + b.x) / 2;
      const treadRise = down ? b.rise : a.rise;
      out.push(chip(ctx, riserX + (down ? -1 : 1) * font * 0.3, yOf(riserMid, 0), String(Math.round(step.riserMm)), { "data-edit": "step_riser", "data-section": s, "data-step": String(index), "data-value": String(step.riserMm) }, down ? "end" : "start", 0, true));
      out.push(chip(ctx, treadMidX, yOf(treadRise, 0) - font * 0.9, String(Math.round(step.goingMm)), { "data-edit": "step_going", "data-section": s, "data-step": String(index), "data-value": String(step.goingMm) }, "middle", 0, true));
    });
    return out.join("");
  }
  const lowRise = Math.min(y0, y0 + section.riseMm);
  const xRight = x0 + going;
  const yBottom = yOf(lowRise, -drop) + font * 3.6;
  out.push(line(x0, yBottom, xRight, yBottom, "dimline"), tick(x0, yBottom, font, false), tick(xRight, yBottom, font, false));
  const riseX = down ? x0 - font * 0.8 : xRight + (ctx.model.fasciaPlate ? ctx.model.fasciaPlate.wideMm / 2 : 0) + font * 0.8;
  const yA = yOf(y0, 0);
  const yB = yOf(y0 + (down ? -rise : rise), 0);
  out.push(line(riseX, yA, riseX, yB, "dimline"), tick(riseX, yA, font, true), tick(riseX, yB, font, true));
  if (mode === "rise_going") {
    out.push(chip(ctx, (x0 + xRight) / 2, yBottom, `${Math.round(going)} going`, { "data-edit": "total_going", "data-section": s, "data-value": String(round1(going)) }, "middle"));
    out.push(chip(ctx, riseX, (yA + yB) / 2, `${Math.round(rise)} rise`, { "data-edit": "total_rise", "data-section": s, "data-value": String(round1(rise)) }, "middle", -90));
    out.push(chip(ctx, (x0 + xRight) / 2, yBottom + font * 2, `${steps.length} steps`, { "data-edit": "rg_steps", "data-section": s, "data-value": String(steps.length) }, "middle", 0, true));
  } else if (mode === "steps") {
    const step = steps[0]!;
    out.push(chip(ctx, (x0 + xRight) / 2, yBottom, `${Math.round(going)} going`, {}, "middle"));
    out.push(chip(ctx, riseX, (yA + yB) / 2, `${Math.round(rise)} rise`, {}, "middle", -90));
    const label = (text: string, edit: string, value: number, dx: number) =>
      chip(ctx, (x0 + xRight) / 2 + dx, yBottom + font * 2, text, { "data-edit": edit, "data-section": s, "data-value": String(value) }, "middle", 0, true);
    out.push(label(`${steps.length} steps`, "steps", steps.length, -font * 5.4));
    out.push(label(`${Math.round(step.riserMm)} riser`, "riser", step.riserMm, 0));
    out.push(label(`${Math.round(step.goingMm)} going`, "tread", step.goingMm, font * 5.4));
  } else {
    out.push(chip(ctx, (x0 + xRight) / 2, yBottom, `${Math.round(going)} going`, {}, "middle"));
    out.push(chip(ctx, riseX, (yA + yB) / 2, `${Math.round(rise)} rise`, {}, "middle", -90));
  }
  return out.join("");
}

function endExtension(model: DrawingModel, section: SectionDrawing, index: number): { dx: number; dy: number } {
  const last = index === model.sections.length - 1;
  const first = index === 0;
  const clearance = model.plateClearanceMm ?? 0;
  const half = (model.plateAlongMm ?? 0) / 2;
  if (!(half > 0)) return { dx: 0, dy: 0 };
  const setback = half + clearance;
  const rad = (section.pitchDeg * Math.PI) / 180;
  const dx = setback * Math.cos(rad);
  const dy = setback * Math.sin(rad);
  if (last && model.finishEnd === "edge") return { dx, dy };
  if (first && model.startEnd === "edge" && model.sections.length === 1) return { dx: -dx, dy: -dy };
  return { dx: 0, dy: 0 };
}

function postShape(ctx: Ctx, x: number, rise: number, index: number, pitch: number, topLine?: TopLine): string {
  const { model, yOf, postW, postTop, base, faceDown, font } = ctx;
  const postStart = faceDown > 0 ? -faceDown : base;
  const plated = model.fixing === "top" && (model.plateAlongMm ?? 0) > 0;
  const turned = !!model.turnedPosts?.includes(index);
  // A switched post's fascia plate goes round with its fixing, so it isn't there front on.
  const plate = plated ? plateShape(ctx, x, rise, pitch) : turned ? "" : fasciaPlateShape(ctx, x, rise);
  const lift = topLine ? topLine.lift(x) : 0;
  const top = yOf(rise + lift, postTop);
  // The tag sits clear above the cap, which climbs past the post on a rake.
  const climb = Math.abs(Math.tan((pitch * Math.PI) / 180)) * (postW / 2 + font * 0.62);
  const tagY = Math.min(top, yOf(rise + lift, ctx.capTop + climb + (topLine ? Math.abs(topLine.k) * (postW / 2 + font * 0.62) : 0))) - font * 1.15;
  const r = font * 0.62;
  // On a face fix, tapping the number switches that post's fixing direction.
  const tap = model.fixing === "face" ? `<circle class="tag-tap" cx="${n(x)}" cy="${n(tagY)}" r="${n(font * 1.8)}" />` : "";
  const mark = turned ? switchedMark(model, index, x, yOf(rise, -faceDown), postW, font) : "";
  const tag = `${mark}<g class="post-tag${turned ? " turned" : ""}${tap ? " edit" : ""}"${tap ? ` data-edit="turn_post" data-value="${index}"` : ""}>${tap}<circle class="tag" cx="${n(x)}" cy="${n(tagY)}" r="${n(r)}" /><text class="tagtext" x="${n(x)}" y="${n(tagY + font * 0.22)}" text-anchor="middle">P${index}</text></g>`;
  if (plated && Math.abs(pitch) > 0.5) {
    // Top fix on a raked stringer: a flat plate lies on the stringer, the post foot is
    // cut to the pitch and sits flush on it, and the screw holes are angled so the
    // screws run straight up into the post.
    const rad = (pitch * Math.PI) / 180;
    const slope = Math.tan(rad);
    const lift = Math.max(model.plateThickMm ?? 12, 8) / Math.cos(rad);
    const seatAt = (dx: number) => yOf(rise + slope * dx, base + lift);
    const half = postW / 2;
    // The top is cut to the pitch too, so it sits flush under the inner rail.
    const topAt = (dx: number) => yOf(rise + slope * dx, postTop);
    const body = `<polygon class="post-body" data-kind="raked-foot" points="${n(x - half)},${n(topAt(-half))} ${n(x + half)},${n(topAt(half))} ${n(x + half)},${n(seatAt(half))} ${n(x - half)},${n(seatAt(-half))}" />`;
    const screws = [-0.25, 0.25]
      .map((f) => {
        const dx = postW * f;
        const yLow = yOf(rise + slope * dx, base);
        return line(x + dx, yLow, x + dx, seatAt(dx) - postW * 0.9, "screw");
      })
      .join("");
    return `${plate}${body}${screws}
  ${line(x, seatAt(0), x, top, "post")}
  ${tag}`;
  }
  const bottom = yOf(rise, postStart);
  if (topLine) {
    // A landing post under a raked top: square foot, top cut to the rake.
    const half = postW / 2;
    const tl = yOf(rise + lift - topLine.k * half, postTop);
    const tr = yOf(rise + lift + topLine.k * half, postTop);
    return `${plate}<polygon class="post-body" data-kind="raked-top" points="${n(x - half)},${n(tl)} ${n(x + half)},${n(tr)} ${n(x + half)},${n(bottom)} ${n(x - half)},${n(bottom)}" />
  ${line(x, bottom, x, top, "post")}
  ${tag}`;
  }
  if (faceDown > 0 && Math.abs(pitch) > 0.5) {
    // Face fixed on a rake: square foot, top cut to the pitch under the rail.
    const half = postW / 2;
    const k = Math.tan((pitch * Math.PI) / 180);
    return `${plate}<polygon class="post-body" data-kind="raked-top" points="${n(x - half)},${n(yOf(rise - k * half, postTop))} ${n(x + half)},${n(yOf(rise + k * half, postTop))} ${n(x + half)},${n(bottom)} ${n(x - half)},${n(bottom)}" />
  ${line(x, bottom, x, top, "post")}
  ${tag}`;
  }
  const postCap = model.openTopMm != null && Math.abs(pitch) <= 0.5 ? `<rect class="cap" x="${n(x - postW / 2)}" y="${n(yOf(rise, ctx.capTop))}" width="${n(postW)}" height="${n(ctx.capTop - postTop)}" />` : "";
  return `${plate}${postCap}<rect class="post-body" x="${n(x - postW / 2)}" y="${n(top)}" width="${n(postW)}" height="${n(bottom - top)}" />
  ${line(x, bottom, x, top, "post")}
  ${tag}`;
}

/** The Extreme fascia plate, behind the post, with the coach screws each side of it. */
function fasciaPlateShape(ctx: Ctx, x: number, rise: number): string {
  const plate = ctx.model.fasciaPlate;
  if (!plate) return "";
  const top = ctx.yOf(rise, -plate.topDownMm);
  const screws = plate.holesDownMm.flatMap((down) => [-1, 1].map((side) => `<circle class="plate-screw" cx="${n(x + (side * plate.holeWideMm) / 2)}" cy="${n(top + down)}" r="6.5" />`)).join("");
  return `<rect class="plate fascia-plate" x="${n(x - plate.wideMm / 2)}" y="${n(top)}" width="${plate.wideMm}" height="${plate.deepMm}" rx="4" />${screws}`;
}

/** Laid out flat, an arrow at a corner post would point along the wrong rail, so renderSwitchedCorner shows those. */
function switchedMark(model: DrawingModel, number: number, x: number, foot: number, postW: number, font: number): string {
  const post = numberedPosts(model).find((p) => p.number === number);
  const fixing = post && switchedFixing(model, post);
  return !fixing || fixing.corner ? "" : turnedMark(x, foot, postW, font, fixing.dir);
}

/** Under the foot of a post whose fixing is switched: which way the screws go, along the run. */
function turnedMark(x: number, foot: number, postW: number, font: number, dir: number): string {
  const y = foot + font * 0.75;
  const reach = postW / 2 + font * 0.7;
  const head = font * 0.28;
  const arrow = (side: number) => `<path d="M${n(x + side * (reach - head))} ${n(y - head)}L${n(x + side * reach)} ${n(y)}L${n(x + side * (reach - head))} ${n(y + head)}" />`;
  return `<g class="turned-mark"><path d="M${n(x - reach)} ${n(y)}L${n(x + reach)} ${n(y)}" />${dir > 0 ? "" : arrow(-1)}${dir < 0 ? "" : arrow(1)}</g>`;
}

/** A flat plate. On a rake it lies on the stringer: same thickness, square ends, turned to the pitch. */
/** Stair plates are 115 x 90 x 12, the 115 up the 90 stringer (Matt, 11 Dec 2026). */
const STAIR_PLATE_ALONG_MM = 115;

function plateShape(ctx: Ctx, x: number, rise: number, pitch: number): string {
  const { model, yOf, base } = ctx;
  const along = Math.abs(pitch) > 0.5 ? Math.max(model.plateAlongMm ?? 90, STAIR_PLATE_ALONG_MM) : model.plateAlongMm ?? 90;
  const thick = Math.max(model.plateThickMm ?? 12, 8);
  const rad = (pitch * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const half = along / 2;
  // Shift along the rake so the middle of the plate's top face is under the post centre.
  const mid = (uy * thick) / ux;
  // Corners in (x, rise) with the plate's underside on the stringer at base.
  const corner = (s: number, t: number) => ({ x: x + ux * (s + mid) - uy * t, rise: rise + uy * (s + mid) + ux * t });
  const pts = [corner(-half, 0), corner(half, 0), corner(half, thick), corner(-half, thick)];
  return `<polygon class="plate" points="${pts.map((p) => `${n(p.x)},${n(yOf(p.rise, base))}`).join(" ")}" />`;
}

/** A band between two heights above the pitch line, following the rake. */
function railBand(ctx: Ctx, xa: number, ra: number, xb: number, rb: number, upLow: number, upHigh: number, cls: string): string {
  const { yOf } = ctx;
  return `<polygon class="${cls}" points="${n(xa)},${n(yOf(ra, upHigh))} ${n(xb)},${n(yOf(rb, upHigh))} ${n(xb)},${n(yOf(rb, upLow))} ${n(xa)},${n(yOf(ra, upLow))}" />`;
}

function drawBay(
  ctx: Ctx,
  metal: string[],
  glass: string[],
  section: SectionDrawing,
  bay: BayDrawing,
  along: number,
  slope: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  topLine?: TopLine,
): void {
  const { yOf, base, underGap, postTop, infillW, font } = ctx;
  const railUp = base + (section.underspaceMm ?? underGap);
  const at = (distance: number) => pointAlong(x0, y0, x1, y1, slope, distance);
  if (bay.glass) {
    const left = along + bay.glass.xMm;
    const [from, to] = ctx.model.glassChannel ? paneDrawn(left, bay.glass.widthMm, slope) : [left, left + bay.glass.widthMm];
    const a = at(from);
    const b = at(to);
    const foot = railUp + (bay.glass.upMm ?? 0);
    const top = foot + bay.glass.heightMm;
    glass.push(
      `<polygon class="glass" points="${n(a.x)},${n(yOf(a.rise, foot))} ${n(b.x)},${n(yOf(b.rise, foot))} ${n(b.x)},${n(yOf(b.rise, top))} ${n(a.x)},${n(yOf(a.rise, top))}" />`,
    );
    const w = b.x - a.x;
    const gx = a.x + w * 0.18;
    const gy = yOf(a.rise + (b.rise - a.rise) * 0.18, top - bay.glass.heightMm * 0.2);
    glass.push(line(gx, gy, gx + Math.min(w * 0.18, font * 3), gy - Math.min(w * 0.18, font * 3), "glint"));
    if (ctx.model.glassChannel) {
      const text = bay.glass.hold ? "Glass on HOLD" : `Glass ${Math.round(bay.glass.widthMm)} x ${Math.round(bay.glass.heightMm)}`;
      if (textWidth(text, font * 0.8) < w * 0.95) glass.push(`<text class="dim" x="${n((a.x + b.x) / 2)}" y="${n(yOf((a.rise + b.rise) / 2, (foot + top) / 2))}" text-anchor="middle">${text}</text>`);
    }
  }
  const rail = ctx.bottomRailH;
  for (const infill of bay.infill) {
    if (infill.axis === "across") {
      const a = at(along + ctx.postW / 2);
      const b = at(along + bay.widthMm - ctx.postW / 2);
      const centre = infill.yMm ?? railUp;
      const half = (infill.widthMm || infillW) / 2;
      metal.push(railBand(ctx, a.x, a.rise, b.x, b.rise, centre - half, centre + half, "infill"));
    } else {
      const p = at(along + infill.xMm);
      const w = infill.widthMm > 0 && infill.widthMm < 120 ? infill.widthMm : infillW;
      // On a rake both ends are cut to the pitch, so they sit flush in the rails.
      const k = x1 - x0 > 0.5 ? (y1 - y0) / (x1 - x0) : 0;
      const l = p.rise - (k * w) / 2;
      const r = p.rise + (k * w) / 2;
      // With a mid rail the baluster stops 4 up inside it, and it stands on the lower rail.
      const mid = ctx.model.midRailDownMm;
      const hi = mid ? postTop - mid - rail / Math.max(Math.cos(Math.atan(k)), 0.2) + 4 : postTop;
      const lo = infill.lengthMm && !mid ? hi - infill.lengthMm : railUp + rail;
      // Under a raked top over a level landing, the baluster reaches up to the rake and its top is cut to it.
      const tl = topLine ? p.rise + topLine.lift(p.x) - (topLine.k * w) / 2 : l;
      const tr = topLine ? p.rise + topLine.lift(p.x) + (topLine.k * w) / 2 : r;
      metal.push(`<polygon class="infill" points="${n(p.x - w / 2)},${n(yOf(tl, hi))} ${n(p.x + w / 2)},${n(yOf(tr, hi))} ${n(p.x + w / 2)},${n(yOf(r, lo))} ${n(p.x - w / 2)},${n(yOf(l, lo))}" />`);
    }
  }
}

function bottomRun(ctx: Ctx, metal: string[], section: SectionDrawing, x0: number, x1: number, y0: number, y1: number, slope: number, prev?: SectionDrawing, next?: SectionDrawing, midDownMm?: number): void {
  const { base, underGap, postW } = ctx;
  const raked = Math.abs(section.pitchDeg) > 0.5 ? " raked" : "";
  // Same section square to the rail on a rake, so it reads taller on the drawing.
  const hOf = (s: SectionDrawing) => ctx.bottomRailH / cosOf(s);
  const h = hOf(section);
  // A mid rail is the same piece, hung down from the post top.
  const up = midDownMm != null ? ctx.postTop - midDownMm - h : base + (section.underspaceMm ?? underGap);
  const k = kOf(section);
  const cls = `rail-bottom${raked}`;
  if (section.bays.length === 0) {
    metal.push(cutBand(ctx, x0, y0, x1, k, up, up + h, cls, {}));
    return;
  }
  // VRL3 butts the post face on its spigot, cut plumb. On a rake the face is
  // postW / 2 across, which is further than that along the rail.
  const cos = cosOf(section);
  const face = postW / 2 / Math.max(cos, 0.2);
  let along = 0;
  section.bays.forEach((bay, index) => {
    const inset0 = bay.postAtStart ? face : 0;
    const inset1 = bay.postAtEnd ? face : 0;
    const a = pointAlong(x0, y0, x1, y1, slope, along + inset0);
    const b = pointAlong(x0, y0, x1, y1, slope, along + bay.widthMm - inset1);
    const cut: BandCuts = {};
    // A kink with no post: both pieces are mitred on the same line.
    if (index === 0 && !bay.postAtStart && prev) cut.start = { low: x0, high: jointX(prev, section, x0, up + hOf(prev), up + h) };
    if (index === section.bays.length - 1 && !bay.postAtEnd && next) cut.end = { low: x1, high: jointX(section, next, x1, up + h, up + hOf(next)) };
    metal.push(cutBand(ctx, a.x, a.rise, b.x, k, up, up + h, cls, cut));
    along += bay.widthMm;
  });
}

interface TopLine {
  /** How far the top sits above the section's own top at drawing x. */
  lift: (x: number) => number;
  /** Rise per mm of the top line. */
  k: number;
}

/** A level landing whose top follows the stair rake. */
function topLineOf(section: SectionDrawing, x0: number, x1: number): TopLine | undefined {
  const t = section.topLiftPerMm;
  if (!t) return undefined;
  return section.topKinkAtEnd
    ? { lift: (x) => t * Math.max(0, x1 - x), k: -t }
    : { lift: (x) => t * Math.max(0, x - x0), k: t };
}

function kOf(section: SectionDrawing): number {
  return section.horizontalMm > 0.5 ? section.riseMm / section.horizontalMm : 0;
}

function cosOf(section: SectionDrawing): number {
  return Math.max(0.2, Math.cos((section.pitchDeg * Math.PI) / 180));
}

/**
 * Where one edge of a band crosses the joint between two sections. Each edge is a line
 * "up" above its section's pitch line, and both pitch lines pass through the kink at xK,
 * so the two edges meet at xK + (upB - upA) / (kA - kB). Joining the two crossings gives
 * the mitre, which bisects the angle, so both pieces are cut to the same angle.
 */
function jointX(a: SectionDrawing, b: SectionDrawing, xK: number, upA: number, upB: number): number {
  const dk = kOf(a) - kOf(b);
  return Math.abs(dk) < 1e-6 ? xK : xK + (upB - upA) / dk;
}

interface BandCuts {
  start?: { low: number; high: number };
  end?: { low: number; high: number };
}

/** A band between two heights above a pitch line of slope k, with plumb or mitred ends. */
function cutBand(ctx: Ctx, xa: number, ra: number, xb: number, k: number, upLow: number, upHigh: number, cls: string, cut: BandCuts): string {
  const { yOf } = ctx;
  const rise = (x: number) => ra + k * (x - xa);
  const sl = cut.start?.low ?? xa;
  const sh = cut.start?.high ?? xa;
  const el = cut.end?.low ?? xb;
  const eh = cut.end?.high ?? xb;
  return `<polygon class="${cls}" points="${n(sh)},${n(yOf(rise(sh), upHigh))} ${n(eh)},${n(yOf(rise(eh), upHigh))} ${n(el)},${n(yOf(rise(el), upLow))} ${n(sl)},${n(yOf(rise(sl), upLow))}" />`;
}

function pointAlong(x0: number, y0: number, x1: number, y1: number, slope: number, distance: number): { x: number; rise: number } {
  const t = slope === 0 ? 0 : distance / slope;
  return { x: x0 + (x1 - x0) * t, rise: y0 + (y1 - y0) * t };
}

function capExtend(section: SectionDrawing, model: DrawingModel, side: "start" | "end", index: number): number {
  const postW = model.postWidthMm ?? 50;
  const free = (side === "start" ? model.startEnd : model.finishEnd) !== "building" && model.freeRailOverhangMm != null;
  const overhang = free ? model.freeRailOverhangMm ?? 35 : 25;
  const last = index === model.sections.length - 1;
  const first = index === 0;
  if (side === "start") {
    if (!first) return 0;
    if (model.startOnRun) return -postW / 2 / cosOf(section);
    if (model.startEnd === "wall" || model.startEnd === "existing" || model.startEnd === "corner") return 0;
    if (model.startPost === false) return 0;
    return postW / 2 / (free ? cosOf(section) : 1) + (model.shortCap?.start ?? pieceCap(model, "start") ?? overhang);
  }
  if (!last) return 0;
  if (model.finishOnRun) return -postW / 2 / cosOf(section);
  if (model.finishEnd === "wall" || model.finishEnd === "existing" || model.finishEnd === "corner") return 0;
  if (model.finishPost === false) return 0;
  return postW / 2 / (free ? cosOf(section) : 1) + (model.shortCap?.finish ?? pieceCap(model, "finish") ?? overhang);
}

/** The section length: its wording, and the edit it makes when tapped. */
function lengthChip(model: DrawingModel, section: SectionDrawing, index: number): { label: string; attrs: Record<string, string> } {
  const typed = Math.round(section.typedLengthMm ?? section.lengthMm);
  const edgeHere = (index === model.sections.length - 1 && model.finishEnd === "edge") || (index === 0 && model.startEnd === "edge" && model.sections.length === 1);
  const edgeNote = edgeHere ? "to stringer end" : (section.measureNote ?? "");
  const label = `${typed} ${edgeNote}`.trim();
  const fromSurface = section.surfaceMode === "steps" || section.surfaceMode === "each_step" || section.surfaceMode === "rise_going";
  const attrs: Record<string, string> = fromSurface ? {} : { "data-edit": "length", "data-section": String(index), "data-value": String(typed) };
  return { label, attrs };
}

function sectionDim(ctx: Ctx, section: SectionDrawing, index: number, x0: number, x1: number, dimY: number): string {
  const { model, font } = ctx;
  const { label, attrs } = lengthChip(model, section, index);
  return `${line(x0, dimY, x1, dimY, "dimline")}${tick(x0, dimY, font, false)}${tick(x1, dimY, font, false)}${chip(ctx, (x0 + x1) / 2, dimY, label, attrs, "middle")}`;
}

/**
 * A length measured along the slope is drawn along the slope, above the post tags. The line is moved straight
 * up, so its ends stay over the post centres. The level figure is the going, under the stair.
 */
function slopeDim(ctx: Ctx, section: SectionDrawing, index: number, x0: number, x1: number, y0: number, y1: number): string {
  const { yOf, font, postW, capTop } = ctx;
  const { label, attrs } = lengthChip(ctx.model, section, index);
  const climb = Math.abs(kOf(section)) * (postW / 2 + font * 0.62);
  const up = capTop + climb + font * 3.5;
  const a = yOf(y0, up);
  const b = yOf(y1, up);
  return `${line(x0, a, x1, b, "dimline")}${tick(x0, a, font, false)}${tick(x1, b, font, false)}${chip(ctx, (x0 + x1) / 2, (a + b) / 2, label, attrs, "middle", -section.pitchDeg)}`;
}

function pitchChip(ctx: Ctx, section: SectionDrawing, index: number, x0: number, y0: number, x1: number, y1: number, structureDrop: number): string {
  const { yOf, font } = ctx;
  const deg = Math.abs(section.pitchDeg);
  const down = section.pitchDeg < 0 ? " down" : "";
  const editable = (section.surfaceMode ?? "angle") === "angle";
  // Off the balustrade: under the stringer, on the open side, clear of the bay dimensions.
  const t = section.pitchDeg < 0 ? 0.35 : 0.65;
  const mx = x0 + (x1 - x0) * t;
  const under = yOf(y0 + (y1 - y0) * t, -structureDrop) + font * 5.4;
  const bayRow = yOf(Math.min(y0, y1), -structureDrop) + font * 1.2;
  const my = Math.min(under, bayRow - font * 1.8);
  const attrs: Record<string, string> = editable ? { "data-edit": "pitch", "data-section": String(index), "data-value": String(deg) } : {};
  return chip(ctx, mx, my, `${deg.toFixed(2)}°${down}`, attrs, "middle", 0, !editable);
}

function bayDims(ctx: Ctx, dims: string[], section: SectionDrawing, sectionIndex: number, x0: number, x1: number, y0: number, y1: number, structureDrop: number): void {
  const { yOf, font } = ctx;
  const widths = section.bays.map((bay) => bay.widthMm);
  const stair = Math.abs(section.pitchDeg) > 0.5;
  const y = yOf(Math.min(y0, y1), -structureDrop) + font * 1.6;
  let along = 0;
  const slope = section.lengthMm || 1;
  section.bays.forEach((bay, bayIndex) => {
    const a = pointAlong(x0, y0, x1, y1, slope, along);
    const b = pointAlong(x0, y0, x1, y1, slope, along + bay.widthMm);
    const mid = (a.x + b.x) / 2;
    // Stair panels are measured along the slope, so they are drawn along it, straight under their posts.
    const ya = stair ? yOf(a.rise, -structureDrop) + font * 1.4 : y;
    const yb = stair ? yOf(b.rise, -structureDrop) + font * 1.4 : y;
    const value = Math.round(bay.widthMm * 100) / 100;
    dims.push(
      `${line(a.x, ya, b.x, yb, "dimline")}${tick(a.x, ya, font, false)}${tick(b.x, yb, font, false)}${chip(ctx, mid, (ya + yb) / 2, ctx.model.glassChannel ? `Panel ${Math.round(value)}` : String(Math.round(value)), {
        "data-edit": "bay",
        "data-section": String(sectionIndex),
        "data-bay": String(bayIndex),
        "data-value": String(value),
        "data-widths": widths.join(","),
        "data-auto": bay.auto ? "1" : "0",
      }, "middle", stair ? -section.pitchDeg : 0, true)}`,
    );
    along += bay.widthMm;
  });
}

/** Every face is laid out in one line, so the angle it turns through is written at the corner. */
function cornerChip(ctx: Ctx, dims: string[], section: SectionDrawing, next: SectionDrawing, index: number, x: number, rise: number): void {
  const { font } = ctx;
  const deg = String(round1(section.cornerDeg ?? 90));
  const gap = section.finCorner ? 0 : (section.insetEndMm ?? 0) + (next.insetStartMm ?? 0);
  const slopes = [section, next].map((s) => Math.abs(s.pitchDeg) > 0.5);
  // Beside a stair it goes on the level side, clear of the stair's own sizes.
  const anchor = slopes[0] === slopes[1] ? "middle" : slopes[1] ? "end" : "start";
  const room = (s: SectionDrawing, bay: BayDrawing | undefined) => (s.bays.length > 1 && bay ? bay.widthMm / 2 - font * 1.6 : s.horizontalMm);
  const fits = (words: string) => {
    const wide = textWidth(words, font * 0.78) + font * 0.7;
    const need = anchor === "middle" ? wide / 2 - gap / 2 : wide + font * 1.3;
    return (anchor === "start" || room(section, section.bays.at(-1)) >= need) && (anchor === "end" || room(next, next.bays[0]) >= need);
  };
  // Short bays only leave room for the figure, or push it onto a row of its own under them.
  const beside = [`${deg}° corner`, `${deg}°`].find(fits);
  const text = beside ?? `${deg}°`;
  const at = anchor === "middle" ? x + gap / 2 : anchor === "end" ? x - font * 1.3 : x + gap + font * 1.3;
  dims.push(chip(ctx, at, ctx.yOf(rise, -ctx.structureDrop) + font * (beside ? 1.6 : 2.9), text, { "data-edit": "corner", "data-section": String(index), "data-value": deg }, anchor, 0, true));
}

/** Clamp centres on each size of pane, from the drawn clamps. */
function clampSpacings(model: DrawingModel): string {
  const found = new Set<number>();
  model.sections.forEach((section, index) => {
    const at = model.glassChannel?.clampsMm[index] ?? [];
    let from = 0;
    for (const bay of section.bays) {
      const pane = bay.glass;
      const mine = pane ? at.filter((x) => x > from + pane.xMm && x < from + pane.xMm + pane.widthMm) : [];
      if (mine.length > 1) found.add(Math.round(mine[1]! - mine[0]!));
      from += bay.widthMm;
    }
  });
  return found.size ? ` · 200 in from each pane end, then ${[...found].join(" or ")} centres` : "";
}

/** The level clear gaps, widest of each kind: post to first baluster, and baluster to baluster. */
function balusterGaps(model: DrawingModel): string {
  let post = 0;
  let between = 0;
  for (const section of model.sections) {
    const cos = cosOf(section);
    for (const bay of section.bays) {
      const marks = bay.infill;
      const first = marks[0];
      const last = marks[marks.length - 1];
      if (!first || !last) continue;
      const half = (model.postWidthMm ?? 50) / 2;
      // At a wall there is no post to take half of off the gap.
      const atStart = section === model.sections[0] && bay === section.bays[0] && model.startEnd === "wall" ? 0 : half;
      const atEnd = section === model.sections[model.sections.length - 1] && bay === section.bays[section.bays.length - 1] && model.finishEnd === "wall" ? 0 : half;
      post = Math.max(post, first.xMm * cos - first.widthMm / 2 - atStart, (bay.widthMm - last.xMm) * cos - last.widthMm / 2 - atEnd);
      marks.slice(1).forEach((mark, i) => { between = Math.max(between, (mark.xMm - marks[i]!.xMm) * cos - mark.widthMm); });
    }
  }
  return between > 0 ? `Gaps ${Math.round(post)} at posts, ${Math.round(between)} between balusters` : "";
}

/** One bay between two walls or existing posts has none of our posts. */
function noOwnPosts(model: DrawingModel): boolean {
  return !model.postless && model.startEnd === "wall" && model.finishEnd === "wall" && model.sections.length === 1 && model.sections[0]!.bays.length === 1;
}

function titleBlock(ctx: Ctx, y: number, x: number, right: number): string {
  const { model, font, underGap, base, coat } = ctx;
  const fixing = model.fixing === "face" ? "Face fix" : model.fixing === "top" ? "Top fix" : "";
  const fascia = model.fixing === "face" && /timber|joist/.test(model.substrate ?? "") ? { HP: "EKT-024 plate", EP: "EKT-029 plate" }[(model.postProfile ?? "").slice(0, 2)] : "";
  const plate = model.plateCode && model.plateCode !== "NONE" ? `${model.plateCode} plate` : fascia;
  const between = !model.postless && model.startEnd === "wall" && model.finishEnd === "wall";
  const ends = between ? "Rails mounted between walls or existing posts" : [model.startLabel, model.finishLabel].filter(Boolean).join(" to ");
  // One bay between two walls has none of our posts, so no post or post fixing to name.
  const noPosts = noOwnPosts(model);
  const finish = model.colourName ? `${model.colourName}${model.finishGroup?.startsWith("PC") ? " powder coat" : ""}` : finishLabel(model.finishGroup);
  const title = [model.systemName, finish].filter(Boolean).join(" · ");
  // Unex uses one APQ2 at a 90° corner on Vetro.
  const openCorner = model.openTopMm != null && model.postProfile !== "APQ2" && model.sections.some((section, i) => section.cornerAfter && i < model.sections.length - 1);
  const parts = [model.glassChannel ? (model.glassChannel.sideRail ? "Side rail, height not set" : stainlessRail(model) ? "S25 stainless link rail, lengths on HOLD" : model.capProfile ? `${model.capProfile} top rail` : "No rail") : model.capProfile ? `${model.capProfile} cap` : model.sideRailTopMm != null ? "VRE side rail, length on HOLD" : "", model.postProfile && !model.postless && !noPosts ? `${model.postProfile} posts${openCorner ? ", check APQ2 at the corner" : ""}` : "", noPosts ? "" : fixing, model.glassChannel && model.substrate === "triple_joist" ? "Wet timber" : model.glassChannel && model.substrate === "timber" ? "Dry timber" : noPosts ? "" : substrateLabel(model.substrate), noPosts ? "" : plate, model.turnedPosts?.length ? `${model.turnedPosts.map((p) => `P${p}`).join(", ")} fixing switched (orange)` : "", model.openTopMm != null ? "" : ends, model.openTopMm != null && model.glassThicknessMm ? `${model.glassThicknessMm} mm toughened ${model.sideRailTopMm == null ? "laminated glass, both upright edges siliconed" : "glass"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const sw = font * 1.9;
  const gap = Math.round(underGap);
  const chips: string[] = [];
  const chipY = y + font * 2.9;
  const gapText = `${gap} mm under ${model.bottomRail === false ? "the glass" : "bottom rail"}`;
  // Fins have no bottom rail and no glass, so there is no gap to set.
  const hasGap = !model.glassChannel && (model.bottomRail !== false || model.sections.some((section) => section.bays.some((bay) => bay.glass)));
  if (hasGap) chips.push(chip(ctx, x, chipY, gapText, { "data-edit": "underspace", "data-value": String(gap) }, "start"));
  let chipX = hasGap ? x + textWidth(gapText, font) + font * 2 : x;
  if (base > 0) {
    const text = `${Math.round(base)} mm stringer above pitch line`;
    chips.push(chip(ctx, chipX, chipY, text, { "data-edit": "base", "data-value": String(base) }, "start"));
    chipX += textWidth(text, font) + font * 2;
  }
  if (model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5)) {
    const both = model.sides === 2;
    chips.push(chip(ctx, chipX, chipY, both ? "x 2, one each side of the stair" : "One side", { "data-edit": "sides", "data-value": both ? "2" : "1" }, "start"));
  }
  void right;
  if (model.glassChannel) {
    const clamps = model.glassChannel.clampsMm.reduce((sum, at) => sum + at.length, 0);
    const centres = clampSpacings(model);
    chips.push(`<text class="note" x="${n(x)}" y="${n(chipY + font * 0.25)}">${xml(`Glass ${GLASS_IN_CHANNEL_MM} into the ${model.glassChannel.depthMm} channel · ${model.glassChannel.gapMm} clear between panes · ${clamps} clamps, shown dashed${centres}`)}</text>`);
  }
  if (model.midRailDownMm) {
    const raked = model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5);
    const sides = raked ? textWidth(model.sides === 2 ? "x 2, one each side of the stair" : "One side", font) + font * 2 : 0;
    const text = raked ? balusterGaps(model) : [`${model.midRailDownMm} clear under top rail`, balusterGaps(model)].filter(Boolean).join(" · ");
    chips.push(`<text class="note" x="${n(chipX + sides)}" y="${n(chipY + font * 0.25)}">${xml(text)}</text>`);
  }
  return `<line class="dimline" x1="${n(x)}" y1="${n(y - font * 1.3)}" x2="${n(right)}" y2="${n(y - font * 1.3)}" />
  <rect x="${n(x)}" y="${n(y - font * 0.95)}" width="${n(sw)}" height="${n(sw)}" rx="${n(font * 0.3)}" fill="${coat}" stroke="${ctx.edge}" stroke-width="${n(Math.max(1, font / 30))}" />
  <text class="title" x="${n(x + sw + font * 0.6)}" y="${n(y)}">${xml(title || "Balustrade")}</text>
  <text class="note" x="${n(x + sw + font * 0.6)}" y="${n(y + font * 0.95)}">${xml(parts)}</text>
  ${chips.join("\n  ")}
  <text class="note" x="${n(x)}" y="${n(y + font * 4.6)}">${flatNote(model)}${xml(flatNote(model) ? "" : model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5) ? "The rake is one straight line, first nosing to last. " : model.glassChannel?.corners?.some(Boolean) ? "Corner opened out flat, see the close-up. " : "")}Blue figures change the run. Colour on screen is a guide only.</text>`;
}

/** The elevation lays every face out in one line, so it has to say where the run really turns. */
function flatNote(model: DrawingModel): string {
  const posts = numberedPosts(model);
  const turns = model.sections.flatMap((section, i) => {
    if (!section.cornerAfter || i === model.sections.length - 1) return [];
    const last = posts.find((p) => p.before === i && p.after !== i);
    const inside = section.cornerTurn === "right" && [section, model.sections[i + 1]!].every((s) => Math.abs(s.pitchDeg) <= 0.5) ? " (inside corner)" : "";
    if (!last) return [`${round1(section.cornerDeg ?? 90)}°${inside}`];
    return [`${round1(section.cornerDeg ?? 90)}° at ${last.after === i + 1 ? `P${last.number}` : `P${last.number}/P${last.number + 1}`}${inside}`];
  });
  return turns.length ? `<tspan font-weight="700">Drawn flat: it turns ${turns.join(" and ")}.</tspan> ` : "";
}

function finishLabel(group: string | undefined): string {
  if (!group) return "";
  if (group.startsWith("MILL")) return "Mill finish";
  if (group.startsWith("ANO")) return "Anodised";
  if (group.startsWith("PC")) return "Powder coat";
  return group;
}

function substrateLabel(substrate: string | undefined): string {
  switch (substrate) {
    case "timber":
      return "Timber";
    case "single_joist":
      return "Single joist";
    case "double_joist":
      return "Double joist";
    case "triple_joist":
      return "Triple joist";
    case "concrete":
      return "Concrete";
    case "masonry":
      return "Masonry";
    case "steel":
      return "Steel";
    default:
      return substrate ?? "";
  }
}

/**
 * A dimension label. With data-edit it is a blue chip that opens an editor.
 * Without, it is a quiet white chip. "small" uses a smaller type for crowded rows.
 */
function chip(ctx: Ctx, x: number, y: number, text: string, attrs: Record<string, string>, anchor: "start" | "middle" | "end", rotate = 0, small = false): string {
  const font = small ? ctx.font * 0.78 : ctx.font;
  const editable = !!attrs["data-edit"];
  const w = textWidth(text, font) + font * 0.9;
  const h = font * 1.45;
  const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const extra = Object.entries(attrs)
    .map(([key, value]) => ` ${key}="${xml(value)}"`)
    .join("");
  const transform = rotate ? ` transform="rotate(${rotate} ${n(x)} ${n(y)})"` : "";
  const style = small ? ` style="font-size:${n(font)}px"` : "";
  return `<g class="chip${editable ? " edit dim" : " quiet"}"${extra}${transform}><rect x="${n(left)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" /><text x="${n(left + w / 2)}" y="${n(y + font * 0.36)}" text-anchor="middle"${style}>${xml(text)}</text></g>`;
}

function textWidth(text: string, font: number): number {
  let w = 0;
  for (const ch of text) w += /[0-9]/.test(ch) ? 0.58 : /[ .,·]/.test(ch) ? 0.3 : /[A-Z]/.test(ch) ? 0.68 : 0.55;
  return w * font;
}

/** Lighten (positive) or darken (negative) a #rrggbb colour. */
function shade(hex: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#1e2a33";
  const value = parseInt(m[1]!, 16);
  const channel = (shift: number) => {
    const c = (value >> shift) & 255;
    const next = amount < 0 ? c * (1 + amount) : c + (255 - c) * amount;
    return Math.max(0, Math.min(255, Math.round(next)));
  };
  const light = ((value >> 16) & 255) * 0.3 + ((value >> 8) & 255) * 0.59 + (value & 255) * 0.11;
  const adjust = light < 60 && amount < 0 ? -amount * 0.9 : amount;
  if (adjust !== amount) return shade(hex, adjust);
  return `#${[channel(16), channel(8), channel(0)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function tick(x: number, y: number, font: number, vertical: boolean): string {
  const t = Math.max(7, font * 0.3);
  return vertical ? line(x - t, y, x + t, y, "dimline") : line(x, y - t, x, y + t, "dimline");
}

function line(x1: number, y1: number, x2: number, y2: number, cls: string): string {
  return `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" />`;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function n(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return (Math.round(value * 10) / 10).toString();
}

function xml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type P3 = { x: number; y: number; z: number };

/**
 * A 3D view of the run from above, so returns and corners read at a glance. Built from the
 * same drawing model as the elevation and plan: posts, glass or balusters, rails and cap.
 */
export interface View3d {
  /** Extra turn about the vertical axis, radians, added to the default view. */
  turn?: number;
  /** Look-down angle, radians. The default 30° gives the classic iso view. */
  tilt?: number;
  /** Draw straight runs too (the job page orbit view). */
  always?: boolean;
  /** Zoom factor on the fitted view (1 = fit). */
  zoom?: number;
}

export function render3d(model: DrawingModel, view3d: View3d = {}): string {
  if (model.bare || model.sections.length === 0) return "";
  if (!view3d.always && !model.sections.some((section) => section.cornerAfter)) return "";
  const coat = model.colourHex ?? "#2f3a42";
  const base = model.baseAboveMm ?? 0;
  const postTop = model.postTopMm ?? model.heightMm;
  const capTop = model.capTopMm ?? postTop + 26;
  const finned = model.finLineOutMm != null || model.mountRailMm != null;
  const capH = finned ? 16 : 30;
  const capW = finned ? CRT_WIDE_MM : 64;
  const postW = model.postWidthMm ?? 50;
  const under = model.underspaceMm ?? 68;
  const railH = 28;
  const down = model.faceDownMm ? Math.min(model.faceDownMm, model.fasciaPlate ? 340 : 260) : 0;
  const fascia = Math.max(down, 180);
  // Walk the plan in 3D: x and y in plan, z up.
  const runs: Array<{ a: P3; b: P3; ux: number; uy: number; section: SectionDrawing }> = [];
  let heading = -planStart(model);
  let at: P3 = { x: 0, y: 0, z: 0 };
  for (const section of model.sections) {
    const ux = Math.cos(heading);
    const uy = Math.sin(heading);
    const edge = section.horizontalMm + inset3d(section, "start") + inset3d(section, "end");
    const b = { x: at.x + ux * edge, y: at.y + uy * edge, z: at.z + section.riseMm };
    runs.push({ a: at, b, ux, uy, section });
    at = b;
    // The projection below has y running down the page, so a right turn on the plan adds to the heading here.
    if (section.cornerAfter) heading += (turnSign(section) * (section.cornerDeg ?? 90) * Math.PI) / 180;
  }
  // Seen from outside with P1 on the left and the house behind, from whichever end the other sides are at.
  const plan = runs.flatMap((r) => [r.a, r.b]);
  const middleX = (Math.min(...plan.map((p) => p.x)) + Math.max(...plan.map((p) => p.x))) / 2;
  const lean = runs.reduce((sum, r) => sum + ((r.a.x + r.b.x) / 2 - middleX) * Math.abs(r.b.y - r.a.y), 0);
  const turn = -Math.PI / 4 + (lean < -1 ? -1 : 1) * (Math.PI / 7) + (view3d.turn ?? 0);
  const ct = Math.cos(turn);
  const st = Math.sin(turn);
  const rot = (p: P3): P3 => ({ x: p.x * ct - p.y * st, y: p.x * st + p.y * ct, z: p.z });
  const c30 = Math.cos(Math.PI / 6);
  const tilt = Math.min(Math.max(view3d.tilt ?? Math.PI / 6, 0.03), Math.PI / 2 - 0.03);
  // At the default 30° this is the classic iso: sy = 0.5 (x + y) - z.
  const kDepth = (c30 * Math.sin(tilt)) / c30;
  const kUp = Math.cos(tilt) / c30;
  // Nearer to the viewer is larger x + y after the turn.
  const proj = (p: P3) => {
    const q = rot(p);
    return { sx: (q.x - q.y) * c30, sy: (q.x + q.y) * kDepth - q.z * kUp, depth: q.x + q.y };
  };
  const faces: Array<{ depth: number; svg: string }> = [];
  const floor: Array<{ sx: number; sy: number }> = [];
  const poly = (pts: P3[], cls: string, bias = 0) => {
    const ps = pts.map(proj);
    if (cls === "deck") floor.push(...ps);
    const depth = ps.reduce((sum, p) => sum + p.depth, 0) / ps.length + bias;
    faces.push({ depth, svg: `<polygon class="${cls}" points="${ps.map((p) => `${n(p.sx)},${n(p.sy)}`).join(" ")}" />` });
  };
  const lerp = (a: P3, b: P3, t: number): P3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  const up = (p: P3, dz: number): P3 => ({ x: p.x, y: p.y, z: p.z + dz });
  const off = (p: P3, nx: number, ny: number, d: number): P3 => ({ x: p.x + nx * d, y: p.y + ny * d, z: p.z });
  // A box between two plan points, w wide across, from z0 to z1 above the points.
  const box = (a: P3, b: P3, w: number, z0: number, z1: number, cls: string, bias = 0) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const c = [off(a, nx, ny, -w / 2), off(b, nx, ny, -w / 2), off(b, nx, ny, w / 2), off(a, nx, ny, w / 2)];
    const lo = c.map((p) => up(p, z0));
    const hi = c.map((p) => up(p, z1));
    const sides: P3[][] = [
      [lo[0]!, lo[1]!, hi[1]!, hi[0]!],
      [lo[1]!, lo[2]!, hi[2]!, hi[1]!],
      [lo[2]!, lo[3]!, hi[3]!, hi[2]!],
      [lo[3]!, lo[0]!, hi[0]!, hi[3]!],
    ];
    // Only the faces turned towards the viewer.
    for (const face of sides) {
      const mid = lerp(face[0]!, face[1]!, 0.5);
      const centre = lerp(lerp(lo[0]!, lo[2]!, 0.5), mid, 0);
      const outward = rot({ x: mid.x - centre.x, y: mid.y - centre.y, z: 0 });
      if (outward.x + outward.y > 0.001) poly(face, `${cls} face-side`, bias);
    }
    poly(hi, `${cls} face-top`, bias + 0.5);
  };
  const flat = runs.every((r) => Math.abs(r.section.riseMm) < 1);
  if (flat && runs.length > 1) {
    // Close the shape for the deck surface.
    const ring = [runs[0]!.a, ...runs.map((r) => r.b)];
    // The house is square across the back.
    const house = Math.min(...ring.map((p) => p.y));
    ring.push({ ...ring[ring.length - 1]!, y: house }, { ...ring[0]!, y: house });
    poly(ring, "deck", -1e9);
  }
  const capRuns: Array<{ index: number; nx: number; ny: number; dirx: number; diry: number; shift: number; start: P3; end: P3 }> = [];
  for (const r of runs) {
    const { a, b, section } = r;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Deck edge: the fascia under the line, and a strip of deck on the house side.
    const nx = r.uy;
    const ny = -r.ux;
    // A run whose outside faces away is seen over the deck, so its fascia and post feet are hidden.
    const outward = rot({ x: -nx, y: -ny, z: 0 });
    const facing = outward.x + outward.y > 0;
    // Face-fixed posts go down the fascia on every face; seen over the deck the fascia is drawn too, so they read as fixed.
    // The floor runs on under a piece to the wall.
    const index = model.sections.indexOf(section);
    const fa = lerp(a, b, index === 0 ? -pieceRoom(model, "start") / len : 0);
    const fb = lerp(a, b, 1 + (index === model.sections.length - 1 ? pieceRoom(model, "finish") / len : 0));
    if (facing || down > 0) poly([fa, fb, up(fb, -fascia), up(fa, -fascia)], "fascia", -2e9);
    if (!flat || runs.length < 2) poly([fa, fb, off(fb, nx, ny, 900), off(fa, nx, ny, 900)], "deck", -400);
    if (model.bare) continue;
    let along = 0;
    const slopeLen = section.lengthMm || len;
    const inset0 = inset3d(section, "start");
    // Along the rail to a point on the deck edge, past the set-back at the start.
    // Face-fixed posts stand off the fascia, so the whole balustrade line sits just outside the deck edge.
    const shift = model.glassChannel ? 34 : model.finLineOutMm ?? (model.fixing === "face" ? postW / 2 + 6 : 0);
    const edgeAt = (d: number) => lerp(a, b, (inset0 + (d / slopeLen) * section.horizontalMm) / len);
    const toPlan = (d: number) => off(edgeAt(d), nx, ny, -shift);
    if (finned) {
      const at = model.sections.indexOf(section);
      const short0 = model.sections[at - 1]?.finCorner?.after.bottomShortMm ?? 0;
      const short1 = section.finCorner?.before.bottomShortMm ?? 0;
      const cap0 = model.sections[at - 1]?.finCorner?.after.capMm ?? 0;
      const cap1 = section.finCorner?.before.capMm ?? 0;
      const finMm = section.bays[0]?.infill[0]?.lengthMm;
      if (model.finLineOutMm != null && finMm) {
        // Finline channel, 180 high with the fins ending at the bottom of it.
        const foot = base + capTop - capH - finMm;
        const back = (p: P3) => off(p, nx, ny, FIN_LINE_OFF_BACK_MM - FIN_CHANNEL_DEEP_MM / 2);
        box(back(toPlan(short0 - cap0)), back(toPlan(slopeLen - short1 + cap1)), FIN_CHANNEL_DEEP_MM, foot, foot + 180, "channel3d", facing ? -1e8 : -1.6e9);
      } else if (model.mountRailMm) box(toPlan(Math.abs(short0)), toPlan(slopeLen - short1), section.finCorner?.railMm ?? 75, base + 10, base + model.mountRailMm, "metal3d", -300);
    }
    section.bays.forEach((bay) => {
      const p0 = toPlan(along);
      const p1 = toPlan(along + bay.widthMm);
      const g0 = toPlan(along + postW / 2);
      const g1 = toPlan(along + bay.widthMm - postW / 2);
      const channel = model.glassChannel;
      if (channel && bay.glass) {
        // The channel fixes to the fascia. Glass stands 34 out from the back of it, and shows above it.
        const pane = (d: number) => off(edgeAt(along + d), nx, ny, -34);
        // Carry the channel round a corner so the two pieces close up.
        const which = model.sections.indexOf(section);
        const over0 = along === 0 && model.sections[which - 1]?.cornerAfter ? CHANNEL_WIDE_MM : 0;
        const over1 = bay === section.bays[section.bays.length - 1] && section.cornerAfter && model.sections[which + 1] ? CHANNEL_WIDE_MM : 0;
        const c0 = off(edgeAt(along - over0), nx, ny, -CHANNEL_WIDE_MM / 2);
        const c1 = off(edgeAt(along + bay.widthMm + over1), nx, ny, -CHANNEL_WIDE_MM / 2);
        const foot = channel.topMm;
        const head = bareGlass(model) ? capTop : capTop - capH;
        const q0 = pane(bay.glass.xMm);
        const q1 = pane(bay.glass.xMm + bay.glass.widthMm);
        poly([up(q0, foot), up(q1, foot), up(q1, head), up(q0, head)], "glass3d", 1e6);
        if (channel.sideRail) box(off(q0, nx, ny, 30), off(q1, nx, ny, 30), 45, SIDE_RAIL_DRAWN_MM, SIDE_RAIL_DRAWN_MM + 45, "metal3d", 9e5);
        box(c0, c1, CHANNEL_WIDE_MM, foot - channel.depthMm, foot, "channel3d", facing ? -300 : -1.6e9);
      } else if (bay.glass) {
        // Vetro side rail: inside the posts. How far it stands off them is for the picture only.
        if (model.sideRailTopMm != null) {
          const deep = capSize("VRE").heightMm;
          const wide = capSize("VRE").widthMm;
          const away = postW / 2 + 60;
          // At a corner the two rails stop where they meet, not past each other.
          const which = model.sections.indexOf(section);
          const from = along === 0 && model.sections[which - 1]?.cornerAfter ? away - wide / 2 : 0;
          const to = bay === section.bays[section.bays.length - 1] && section.cornerAfter && model.sections[which + 1] ? away - wide / 2 : 0;
          for (const post of [from ? null : 0, bay.widthMm]) {
            if (post == null || (post && to)) continue;
            const c = toPlan(along + post);
            box(off(c, nx, ny, postW / 2), off(c, nx, ny, away), 18, base + model.sideRailTopMm - 82, base + model.sideRailTopMm - deep, "metal3d", 8e5);
          }
          box(off(toPlan(along + from), nx, ny, away), off(toPlan(along + bay.widthMm - to), nx, ny, away), wide, base + model.sideRailTopMm - deep, base + model.sideRailTopMm, "metal3d", 9e5);
        }
        poly([up(g0, base + under), up(g1, base + under), up(g1, base + (model.openTopMm ?? capTop - capH)), up(g0, base + (model.openTopMm ?? capTop - capH))], "glass3d", 1);
      }
      const midTop = model.midRailDownMm ? base + capTop - capH - model.midRailDownMm : undefined;
      if (midTop == null) {
        if (model.bottomRail !== false) box(g0, g1, 36, base + under, base + under + railH, "metal3d", 2);
      } else {
        // One slice of rail per baluster, so each baluster sorts over the lower rail and under the mid rail.
        const marks = bay.infill.map((m) => m.xMm);
        const cuts = [postW / 2, ...marks.slice(1).map((x, i) => (x + marks[i]!) / 2), bay.widthMm - postW / 2];
        cuts.slice(1).forEach((to, i) => {
          const s0 = toPlan(along + cuts[i]!);
          const s1 = toPlan(along + to);
          box(s0, s1, 36, base + under, base + under + railH, "metal3d slice", -20);
          box(s0, s1, 36, midTop - railH, midTop, "metal3d slice", 30);
        });
      }
      for (const mark of bay.infill) {
        const m = toPlan(along + mark.xMm);
        const w = mark.widthMm || 16;
        const dirx = (b.x - a.x) / len;
        const diry = (b.y - a.y) / len;
        const m0 = { x: m.x - dirx * w / 2, y: m.y - diry * w / 2, z: m.z };
        const m1 = { x: m.x + dirx * w / 2, y: m.y + diry * w / 2, z: m.z };
        const top3d = midTop != null ? midTop - railH : base + capTop - capH;
        if (finned && mark.lengthMm) box(m0, m1, FIN_ACROSS_MM, top3d - mark.lengthMm, top3d, "metal3d", 3);
        else box(m0, m1, 19, base + under + railH, top3d, "metal3d", 3);
      }
      along += bay.widthMm;
      void p0;
      void p1;
    });
    // The little piece from the end post to the wall.
    for (const side of ["start", "finish"] as const) {
      const piece = model.wallPiece?.[side];
      const here = model.sections.indexOf(section);
      if (!piece || here !== (side === "start" ? 0 : model.sections.length - 1)) continue;
      const out = (d: number) => toPlan(side === "start" ? -postW / 2 - d : slopeLen + postW / 2 + d);
      box(out(0), out(piece.openingMm - piece.capClearMm), 36, base + under, base + under + railH, "metal3d", 2);
      for (const at of piece.centresMm) box(out(at - 8), out(at + 8), 19, base + under + railH, base + capTop - capH, "metal3d", 3);
    }
    // Posts at every bay end.
    let d = 0;
    const posts: number[] = [];
    section.bays.forEach((bay, index) => {
      if (index === 0 && bay.postAtStart !== false) posts.push(0);
      d += bay.widthMm;
      if (bay.postAtEnd !== false) posts.push(d);
    });
    if (model.postless) posts.length = 0;
    const dirx = (b.x - a.x) / len;
    const diry = (b.y - a.y) / len;
    for (const at of posts) {
      const c = toPlan(at);
      const fp = model.fasciaPlate;
      if (fp) {
        // Between the post and the fascia, wider than the post each side.
        const back = off(edgeAt(at), nx, ny, -3);
        const end = (side: number) => ({ x: back.x + (side * dirx * fp.wideMm) / 2, y: back.y + (side * diry * fp.wideMm) / 2, z: back.z });
        box(end(-1), end(1), 6, -fp.topDownMm - fp.deepMm, -fp.topDownMm, "plate3d", facing ? -200 : -1.6e9);
      }
      const p0 = { x: c.x - dirx * postW / 2, y: c.y - diry * postW / 2, z: c.z };
      const p1 = { x: c.x + dirx * postW / 2, y: c.y + diry * postW / 2, z: c.z };
      if (facing || down <= 0) {
        box(p0, p1, postW, -down, base + (model.openTopMm != null ? capTop : Math.min(postTop, capTop - capH)), "post3d", 4);
      } else {
        // Seen over the deck: the foot is behind the deck edge, so it shows faintly through it.
        box(p0, p1, postW, -down, 0, "post3d", -1.5e9);
        box(p0, p1, postW, 0, base + (model.openTopMm != null ? capTop : Math.min(postTop, capTop - capH)), "post3d", 4);
      }
    }
    capRuns.push({ index: runs.indexOf(r), nx, ny, dirx, diry, shift, start: toPlan(-capExtend(section, model, "start", model.sections.indexOf(section))), end: toPlan(slopeLen + capExtend(section, model, "end", model.sections.indexOf(section))) });
  }
  // The cap: mitred where two faces meet, overhanging the end posts elsewhere. It is drawn in
  // short slices so it sorts correctly against the posts under it.
  const meet = (p: P3, d: { x: number; y: number }, q: P3, e: { x: number; y: number }): P3 => {
    const cross = d.x * e.y - d.y * e.x;
    if (Math.abs(cross) < 1e-9) return p;
    const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / cross;
    return { x: p.x + d.x * t, y: p.y + d.y * t, z: p.z };
  };
  if (bareGlass(model)) capRuns.length = 0;
  capRuns.forEach((c, i) => {
    const run = runs[c.index]!;
    const prev = i > 0 && runs[c.index - 1]!.section.cornerAfter ? capRuns[i - 1] : undefined;
    const next = run.section.cornerAfter ? capRuns[i + 1] : undefined;
    const edge = (side: number) => {
      const o = side * capW / 2;
      const p0 = off(c.start, c.nx, c.ny, o);
      const p1 = off(c.end, c.nx, c.ny, o);
      const dir = { x: c.dirx, y: c.diry };
      const s0 = prev ? meet(p0, dir, off(prev.end, prev.nx, prev.ny, o), { x: prev.dirx, y: prev.diry }) : p0;
      const s1 = next ? meet(p1, dir, off(next.start, next.nx, next.ny, o), { x: next.dirx, y: next.diry }) : p1;
      return [s0, s1] as const;
    };
    const [i0, i1] = edge(1);
    const [o0, o1] = edge(-1);
    const z0 = base + capTop - capH;
    const z1 = base + capTop;
    const lenHere = Math.max(Math.hypot(o1.x - o0.x, o1.y - o0.y), Math.hypot(i1.x - i0.x, i1.y - i0.y));
    const slices = Math.max(1, Math.ceil(lenHere / 120));
    for (let k = 0; k < slices; k++) {
      const t0 = k / slices;
      const t1 = (k + 1) / slices;
      const q = [lerp(o0, o1, t0), lerp(o0, o1, t1), lerp(i0, i1, t1), lerp(i0, i1, t0)];
      const lo = q.map((p) => up(p, z0));
      const hi = q.map((p) => up(p, z1));
      const centre = lerp(lerp(lo[0]!, lo[2]!, 0.5), lerp(lo[1]!, lo[3]!, 0.5), 0.5);
      const sides: P3[][] = [[lo[0]!, lo[1]!, hi[1]!, hi[0]!], [lo[2]!, lo[3]!, hi[3]!, hi[2]!]];
      if (k === 0 && !prev) sides.push([lo[3]!, lo[0]!, hi[0]!, hi[3]!]);
      if (k === slices - 1 && !next) sides.push([lo[1]!, lo[2]!, hi[2]!, hi[1]!]);
      sides.forEach((face, side) => {
        const mid = lerp(face[0]!, face[1]!, 0.5);
        // The long faces look straight out across the cap. Next to a mitre the slices are skewed, so their middles don't say which way that is.
        const outward = side < 2
          ? rot({ x: side === 0 ? -c.nx : c.nx, y: side === 0 ? -c.ny : c.ny, z: 0 })
          : rot({ x: mid.x - centre.x, y: mid.y - centre.y, z: 0 });
        if (outward.x + outward.y > 0.001) poly(face, "cap3d face-side slice", 1e9);
      });
      poly(hi, "cap3d face-top slice", 1e9 + 0.5);
    }
    // Outline the cap over its slices: the top, the bottom edge turned to the viewer, and square ends.
    const line = (pts: P3[]) => {
      const ps = pts.map(proj);
      faces.push({ depth: 3e9, svg: `<polyline class="cap3d-edge" points="${ps.map((p) => `${n(p.sx)},${n(p.sy)}`).join(" ")}" />` });
    };
    line([up(o0, z1), up(o1, z1), up(i1, z1), up(i0, z1), up(o0, z1)]);
    const midO = lerp(o0, o1, 0.5);
    const midI = lerp(i0, i1, 0.5);
    const outerSeen = (() => { const v = rot({ x: midO.x - midI.x, y: midO.y - midI.y, z: 0 }); return v.x + v.y > 0; })();
    const [e0, e1] = outerSeen ? [o0, o1] : [i0, i1];
    line([up(e0, z0), up(e1, z0)]);
    if (!prev) { line([up(o0, z0), up(o0, z1)]); line([up(i0, z0), up(i0, z1)]); }
    if (!next) { line([up(o1, z0), up(o1, z1)]); line([up(i1, z0), up(i1, z1)]); }
  });
  faces.sort((p, q) => p.depth - q.depth);
  const all = runs.flatMap((r) => [r.a, r.b]).flatMap((p) => [proj(up(p, -fascia)), proj(up(p, base + capTop + 100))]).concat(floor.map((p) => ({ ...p, depth: 0 })));
  const xs = all.map((p) => p.sx);
  const ys = all.map((p) => p.sy);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1000);
  const pad = size * 0.06;
  let minX = Math.min(...xs) - pad;
  let minY = Math.min(...ys) - pad;
  let w = Math.max(...xs) - minX + pad;
  let h = Math.max(...ys) - minY + pad;
  if (view3d.always) {
    // Orbit view: a fixed frame around the whole job at every turn, so it doesn't jump in size as it turns.
    const pts = runs.flatMap((r) => [r.a, r.b]).flatMap((p) => [up(p, -fascia), up(p, base + capTop + 100)]);
    const c = pts.reduce((m, p) => ({ x: m.x + p.x / pts.length, y: m.y + p.y / pts.length, z: m.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
    let halfW = 500;
    let halfH = 300;
    for (let k = 0; k < 24; k += 1) {
      const t = (k / 24) * 2 * Math.PI;
      const ck = Math.cos(t);
      const sk = Math.sin(t);
      for (const p of pts) {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const x = dx * ck - dy * sk;
        const y = dx * sk + dy * ck;
        halfW = Math.max(halfW, Math.abs((x - y) * c30));
        halfH = Math.max(halfH, Math.abs((x + y) * kDepth - (p.z - c.z) * kUp));
      }
    }
    const pc = proj(c);
    w = 2 * halfW * 1.06;
    h = 2 * halfH * 1.06;
    minX = pc.sx - w / 2;
    minY = pc.sy - h / 2;
  }
  const zoom = Math.max(0.2, Math.min(view3d.zoom ?? 1, 8));
  if (zoom !== 1) {
    const cx = minX + w / 2;
    const cy = minY + h / 2;
    w /= zoom;
    h /= zoom;
    minX = cx - w / 2;
    minY = cy - h / 2;
  }
  const font = Math.max(18, Math.round(size / 40));
  drawingCount += 1;
  const id = `iso${drawingCount}`;
  const stroke = n(Math.max(1, size / 1400));
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="iso" viewBox="${n(minX)} ${n(minY)} ${n(w)} ${n(h)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="3D view of the run">
  <style>${scoped(id, `
    polygon { stroke-linejoin: round; }
    .fascia { fill: #d8c7a8; stroke: #a08a6c; stroke-width: ${stroke}; }
    .deck { fill: #eee3d0; fill-opacity: .82; stroke: #c9b79a; stroke-width: ${stroke}; }
    .glass3d { fill: #bfe0ea; fill-opacity: .45; stroke: #6f97a8; stroke-width: ${stroke}; }
    .channel3d { fill: ${mixWhite(coat, 0.2)}; stroke: #111; stroke-opacity: .5; stroke-width: ${stroke}; }
    .post3d, .metal3d, .cap3d { fill: ${coat}; stroke: #111; stroke-opacity: .5; stroke-width: ${stroke}; }
    .plate3d { fill: ${mixWhite(coat, 0.35)}; stroke: #111; stroke-opacity: .5; stroke-width: ${stroke}; }
    .post3d.face-top, .metal3d.face-top, .cap3d.face-top { fill: ${mixWhite(coat, 0.35)}; }
    .cap3d.slice { stroke: ${coat}; stroke-opacity: 1; }
    .metal3d.face-side.slice { stroke: ${coat}; stroke-opacity: 1; }
    .metal3d.face-top.slice { stroke: ${mixWhite(coat, 0.35)}; stroke-opacity: 1; }
    .cap3d.face-top.slice { stroke: ${mixWhite(coat, 0.35)}; }
    ${stainlessRail(model) ? `.cap3d, .cap3d.slice { fill: ${SATIN}; stroke: ${SATIN}; } .cap3d.face-top, .cap3d.face-top.slice { fill: ${mixWhite(SATIN, 0.45)}; stroke: ${mixWhite(SATIN, 0.45)}; }` : ""}
    .cap3d-edge { fill: none; stroke: #111; stroke-opacity: .5; stroke-width: ${stroke}; stroke-linejoin: round; }
    .label { fill: #6b6357; font: italic ${n(font * 0.8)}px system-ui, sans-serif; }`)}
  </style>
  <rect x="${n(minX)}" y="${n(minY)}" width="${n(w)}" height="${n(h)}" fill="#fbfaf7" />
  <text class="label" x="${n(minX + font * 0.6)}" y="${n(minY + font * 1.2)}">3D view</text>
  ${faces.map((f) => f.svg).join("\n  ")}
</svg>`;
}

/** Rail end back to the end of the deck edge. A Finline length taken on the rail line runs past the deck. */
function inset3d(section: SectionDrawing, end: "start" | "end"): number {
  return end === "start" ? section.deckInsetStartMm ?? section.insetStartMm ?? 0 : section.deckInsetEndMm ?? section.insetEndMm ?? 0;
}

function mixWhite(hex: string, t: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const v = parseInt(m[1]!, 16);
  const ch = (shift: number) => Math.round(((v >> shift) & 255) * (1 - t) + 255 * t);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}
