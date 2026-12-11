import type { BayDrawing, DrawingModel, SectionDrawing } from "./types";

/**
 * Shop-drawing elevation. X is horizontal, Y is up in the model and down in SVG.
 * A negative pitch descends, so a flat landing can sit at the top of a stair.
 * Each section is one straight run. Posts on a rake stop on that line.
 */
export function renderElevation(model: DrawingModel): string {
  const postTop = model.postTopMm ?? model.heightMm;
  const capTop = model.capTopMm ?? postTop + (model.capAboveMm ?? 0);
  const base = model.bare ? 0 : (model.baseAboveMm ?? 0);
  const underGap = model.bare ? 0 : (model.underspaceMm ?? 68);
  const faceDown = model.bare ? 0 : (model.faceDownMm ?? 0);
  const postW = model.postWidthMm ?? 50;
  let horizontal = 0;
  let cursor = 0;
  let minRise = 0;
  let maxRise = 0;
  for (const section of model.sections) {
    horizontal += section.horizontalMm;
    cursor += section.riseMm;
    minRise = Math.min(minRise, cursor);
    maxRise = Math.max(maxRise, cursor);
  }
  if (horizontal <= 0) horizontal = 1;
  const font = Math.max(16, Math.round(horizontal / 52));
  const pitched = model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5);
  const structureDrop = model.bare ? 0 : structureDepth(model, pitched, faceDown);
  const worldTop = maxRise + (model.bare ? font : Math.max(capTop, postTop));
  const worldBottom = minRise - structureDrop;
  const padTop = Math.max(font * 6.4, 110);
  const padLeft = Math.max(font * 8.2, 150);
  const padRight = Math.max(font * 2.2, 48);
  const padBottom = Math.max(font * 9, 160);
  const width = horizontal + padLeft + padRight;
  const height = worldTop - worldBottom + padTop + padBottom;
  const yOf = (riseAt: number, up: number) => padTop + (worldTop - (riseAt + up));
  const heightLabel = model.heightDatum === "cap" ? `${Math.round(model.heightMm)} mm to top of cap` : `${Math.round(model.heightMm)} mm to top of post`;
  const parts: string[] = [];
  const rails: string[] = [];

  parts.push(structure(model, pitched, yOf, padLeft, font, postW));

  let x = padLeft;
  let yRise = 0;
  let postIndex = 0;
  model.sections.forEach((section, sectionIndex) => {
    const x0 = x;
    const x1 = x + section.horizontalMm;
    const y0 = yRise;
    const y1 = yRise + section.riseMm;
    const raked = Math.abs(section.pitchDeg) > 0.5 ? " raked" : "";
    const slope = section.lengthMm || 1;
    const label = Math.abs(section.pitchDeg) < 0.05 ? "Landing" : "Stair";
    parts.push(`<g data-section-band="${sectionIndex}" data-x="${n(x0)}" data-w="${n(Math.max(x1 - x0, 1))}" data-label="${xml(label)}">`);
    parts.push(line(x0, yOf(y0, 0), x1, yOf(y1, 0), "pitch"));
    if (!model.bare) {
      let along = 0;
      section.bays.forEach((bay, bayIndex) => {
        const tPost = (fraction: number) => ({ x: x0 + (x1 - x0) * fraction, rise: y0 + (y1 - y0) * fraction });
        if (!model.postless && bay.postAtStart) {
          const at = tPost(along / slope);
          postIndex += 1;
          parts.push(postMark(model, at.x, at.rise, yOf, postTop, base, faceDown, font, postIndex, section.pitchDeg));
        }
        drawBay(parts, model, section, bay, along, slope, x0, x1, y0, y1, yOf, postTop, base, underGap);
        along += bay.widthMm;
        const endOfRun = sectionIndex === model.sections.length - 1 && bayIndex === section.bays.length - 1;
        if (!model.postless && bay.postAtEnd && endOfRun) {
          const at = tPost(along / slope);
          postIndex += 1;
          parts.push(postMark(model, at.x, at.rise, yOf, postTop, base, faceDown, font, postIndex, section.pitchDeg));
        }
      });
      if (section.bays.length === 0 && !model.postless && sectionIndex === 0 && model.startPost !== false) {
        postIndex += 1;
        parts.push(postMark(model, x0, y0, yOf, postTop, base, faceDown, font, postIndex, section.pitchDeg));
      }
      rails.push(line(x0, yOf(y0, postTop), x1, yOf(y1, postTop), `rail${raked}`));
      const capStart = capExtend(section, model, "start", sectionIndex);
      const capEnd = capExtend(section, model, "end", sectionIndex);
      const cap0 = pointAlong(x0, y0, x1, y1, slope, -capStart);
      const cap1 = pointAlong(x0, y0, x1, y1, slope, slope + capEnd);
      rails.push(line(cap0.x, yOf(cap0.rise, capTop), cap1.x, yOf(cap1.rise, capTop), `cap${raked}`));
      bottomRun(rails, section, x0, x1, y0, y1, slope, yOf, base + underGap, postW);
      const above = yOf(maxRise, capTop);
      const row = sectionIndex % 2 === 0 ? font * 4.3 : font * 2.5;
      rails.push(sectionDim(section, sectionIndex, model, x0, x1, above - row, font));
      if (Math.abs(section.pitchDeg) > 0.5) {
        const ax = x0 + font * 0.4;
        const ay = above - font * 1.15;
        const down = section.pitchDeg < 0 ? " down" : "";
        rails.push(
          `<text class="dim edit" data-edit="pitch" data-section="${sectionIndex}" data-value="${Math.abs(section.pitchDeg)}" x="${n(ax)}" y="${n(ay)}" text-anchor="start">${xml(`${Math.abs(section.pitchDeg).toFixed(2)}°${down}`)}</text>`,
        );
      }
      if (section.bays.length > 1) bayDims(rails, section, sectionIndex, x0, x1, y0, y1, yOf, font, structureDrop);
    }
    parts.push(`</g>`);
    x = x1;
    yRise = y1;
  });

  if (!model.bare) {
    const dimTop = model.heightDatum === "cap" ? capTop : postTop;
    const dimX = font * 1.4;
    const yHi = yOf(maxRise, dimTop);
    const yLo = yOf(maxRise, 0);
    parts.push(line(dimX, yLo, dimX, yHi, "dimline"));
    parts.push(tick(dimX, yLo, font, true));
    parts.push(tick(dimX, yHi, font, true));
    const midY = (yHi + yLo) / 2;
    parts.push(
      `<text class="dim edit" data-edit="height" data-value="${model.heightMm}" x="${n(dimX - font * 0.8)}" y="${n(midY)}" text-anchor="middle" transform="rotate(-90 ${n(dimX - font * 0.8)} ${n(midY)})">${xml(heightLabel)}</text>`,
    );
    parts.push(`<text class="dim" x="${n(font * 0.3)}" y="${n(yOf(maxRise, 0))}" text-anchor="start">${base > 0 ? "Pitch line" : "FFL"}</text>`);
  }

  const legendY = height - font * 3.3;
  parts.push(legend(model, font, legendY, padLeft, underGap, base));
  const boxW = Math.ceil(width);
  const boxH = Math.ceil(height);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" class="elevation" viewBox="0 0 ${boxW} ${boxH}" width="100%" preserveAspectRatio="xMidYMid meet" style="aspect-ratio:${boxW} / ${boxH}" role="img" aria-label="Balustrade elevation">
  <style>
    .pitch { stroke: #8a8175; stroke-width: ${Math.max(1, font / 18)}; stroke-dasharray: ${font * 0.35} ${font * 0.22}; fill: none; }
    .rail, .cap, .rail-bottom { stroke: #1e3a4c; fill: none; }
    .rail { stroke-width: ${Math.max(2, font / 14)}; }
    .cap { stroke-width: ${Math.max(4, font / 8)}; }
    .rail-bottom { stroke-width: ${Math.max(2, font / 16)}; }
    .post { stroke: #1e3a4c; stroke-width: ${Math.max(3, font / 10)}; }
    .plate { fill: #4a5560; stroke: #1e3a4c; stroke-width: 1; }
    .infill { stroke: #a24b2a; stroke-width: ${Math.max(1.5, font / 18)}; }
    .glass { fill: #d5e4ea; stroke: #3d6d82; stroke-width: 1; opacity: 0.85; }
    .structure { fill: #d9d0c3; stroke: #8a8175; stroke-width: ${Math.max(1, font / 20)}; }
    .structure-line { fill: none; stroke: #8a8175; stroke-width: ${Math.max(1, font / 22)}; }
    .hatch { fill: url(#hatch); stroke: #8a8175; stroke-width: 1; }
    .dim, .dimline { stroke: #8a8175; fill: #3f3a34; font: ${font}px sans-serif; }
    .dimline { fill: none; stroke-width: 1; }
    .edit { cursor: pointer; text-decoration: underline; }
    .note { fill: #5c564e; font: ${Math.max(13, Math.round(font * 0.72))}px sans-serif; }
  </style>
  <defs>
    <pattern id="hatch" width="${Math.max(8, font / 4)}" height="${Math.max(8, font / 4)}" patternUnits="userSpaceOnUse">
      <path d="M0,${Math.max(8, font / 4)} l${Math.max(8, font / 4)},-${Math.max(8, font / 4)}" stroke="#b7ad9f" stroke-width="1" />
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="#f7f4ee" />
  ${parts.join("\n  ")}
  ${rails.join("\n  ")}
</svg>`;
}

function structureDepth(model: DrawingModel, pitched: boolean, faceDown: number): number {
  if (pitched) {
    const base = model.baseAboveMm ?? 0;
    let belowPitch = Math.max(0, 220 - base);
    for (const section of model.sections) {
      const count = stepCount(section);
      if (count <= 0) continue;
      belowPitch = Math.max(belowPitch, Math.abs(section.riseMm) / count + 40);
    }
    return Math.max(faceDown, belowPitch, 200);
  }
  return Math.max(faceDown, (model.deckingMm ?? 20) + (model.joistMm ?? 190), 80);
}

function structure(
  model: DrawingModel,
  pitched: boolean,
  yOf: (rise: number, up: number) => number,
  origin: number,
  font: number,
  postW: number,
): string {
  if (model.bare) return "";
  const sub = model.substrate ?? "";
  const slab = sub === "concrete" || sub === "masonry" || sub === "steel";
  const out: string[] = [];
  let x = origin;
  let rise = 0;
  const base = model.baseAboveMm ?? 0;
  const depth = 220;
  model.sections.forEach((section, index) => {
    const x0 = x;
    const x1 = x + section.horizontalMm;
    const y0 = rise;
    const y1 = rise + section.riseMm;
    const raked = Math.abs(section.pitchDeg) > 0.5;
    const extend = endExtension(model, section, index);
    const xEnd = x1 + extend.dx;
    const yEnd = y1 + extend.dy;
    if (raked && slab) {
      out.push(band(x0, y0, xEnd, yEnd, base, base - depth, yOf, "hatch"));
    } else if (raked) {
      const housed = stringerDepth(section, base);
      out.push(band(x0, y0, xEnd, yEnd, base, base - housed, yOf, "structure"));
      out.push(steps(section, x0, y0, x1, y1, yOf));
    } else if (slab) {
      out.push(band(x0, y0, x1, y1, base, base - 160, yOf, "hatch"));
    } else if ((model.faceDownMm ?? 0) > 0 && !pitched) {
      out.push(deck(model, x0, x1, y0, yOf));
    } else {
      const board = model.deckingMm ?? 32;
      out.push(band(x0, y0, x1, y1, base, base - board, yOf, "structure"));
    }
    if (index === 0 && (model.startEnd === "building" || model.startEnd === "wall")) out.push(wallMark(model, x0 - font * 1.1, y0, yOf, font));
    if (index === model.sections.length - 1 && (model.finishEnd === "building" || model.finishEnd === "wall")) out.push(wallMark(model, x1, y1, yOf, font));
    x = x1;
    rise = y1;
  });
  void postW;
  void font;
  return out.join("\n  ");
}

function deck(model: DrawingModel, x0: number, x1: number, rise: number, yOf: (rise: number, up: number) => number): string {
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
  return `<rect class="structure" x="${n(x0)}" y="${n(yBoard)}" width="${n(span)}" height="${n(yJoist - yBoard)}" />
  <rect class="structure" x="${n(x0)}" y="${n(yTop)}" width="${n(span)}" height="${n(Math.max(yBoard - yTop, 1))}" />
  ${boards.join("\n  ")}`;
}

function band(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  upTop: number,
  upBottom: number,
  yOf: (rise: number, up: number) => number,
  cls: string,
): string {
  return `<polygon class="${cls}" points="${n(x0)},${n(yOf(y0, upTop))} ${n(x1)},${n(yOf(y1, upTop))} ${n(x1)},${n(yOf(y1, upBottom))} ${n(x0)},${n(yOf(y0, upBottom))}" />`;
}

function stepCount(section: SectionDrawing): number {
  if (Math.abs(section.pitchDeg) <= 0.5 || section.horizontalMm < 40) return 0;
  return section.stepCount && section.stepCount > 0 ? section.stepCount : Math.max(1, Math.round(section.horizontalMm / 250));
}

function stringerDepth(section: SectionDrawing, base: number): number {
  const count = stepCount(section);
  const riser = count > 0 ? Math.abs(section.riseMm) / count : 0;
  return Math.max(220, base + riser + 40);
}

function wallMark(
  model: DrawingModel,
  x: number,
  rise: number,
  yOf: (rise: number, up: number) => number,
  font: number,
): string {
  const top = (model.capTopMm ?? model.heightMm) + font;
  return `<rect class="hatch" x="${n(x)}" y="${n(yOf(rise, top))}" width="${n(font * 1.1)}" height="${n(font * 8)}" />`;
}

function steps(section: SectionDrawing, x0: number, y0: number, x1: number, y1: number, yOf: (rise: number, up: number) => number): string {
  const count = stepCount(section);
  if (!(count > 0)) return "";
  void x1;
  void y1;
  const going = section.horizontalMm / count;
  const riser = section.riseMm / count;
  const downhill = section.riseMm < 0;
  const pts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const nose = downhill ? i + 1 : i;
    const back = downhill ? i : i + 1;
    const xNose = x0 + going * nose;
    const riseNose = y0 + riser * nose;
    const xBack = x0 + going * back;
    const riseBack = y0 + riser * back;
    pts.push(line(xBack, yOf(riseNose, 0), xNose, yOf(riseNose, 0), "structure-line"));
    pts.push(line(xBack, yOf(riseNose, 0), xBack, yOf(riseBack, 0), "structure-line"));
  }
  return pts.join("\n  ");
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

function postMark(
  model: DrawingModel,
  x: number,
  rise: number,
  yOf: (rise: number, up: number) => number,
  postTop: number,
  base: number,
  faceDown: number,
  font: number,
  index: number,
  pitch: number,
): string {
  const postStart = faceDown > 0 ? -faceDown : base;
  const plate = model.fixing === "top" && (model.plateAlongMm ?? 0) > 0 ? plateMark(model, x, rise, yOf, base, pitch) : "";
  return `${plate}${line(x, yOf(rise, postStart), x, yOf(rise, postTop), "post")}<text class="dim" x="${n(x + 4)}" y="${n(yOf(rise, postTop) - font * 0.25)}">P${index}</text>`;
}

function plateMark(model: DrawingModel, x: number, rise: number, yOf: (rise: number, up: number) => number, base: number, pitch: number): string {
  const along = model.plateAlongMm ?? 90;
  const thick = Math.max(model.plateThickMm ?? 12, 8);
  const rad = (pitch * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const half = along / 2;
  const x0 = x - ux * half;
  const r0 = rise - uy * half;
  const x1 = x + ux * half;
  const r1 = rise + uy * half;
  const yTop = (r: number) => yOf(r, base + thick);
  const yBot = (r: number) => yOf(r, base);
  return `<polygon class="plate" points="${n(x0)},${n(yBot(r0))} ${n(x1)},${n(yBot(r1))} ${n(x1)},${n(yTop(r1))} ${n(x0)},${n(yTop(r0))}" />`;
}

function drawBay(
  parts: string[],
  model: DrawingModel,
  section: SectionDrawing,
  bay: BayDrawing,
  along: number,
  slope: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  yOf: (rise: number, up: number) => number,
  postTop: number,
  base: number,
  underGap: number,
): void {
  const railUp = base + (section.underspaceMm ?? underGap);
  if (bay.glass) {
    const g0 = (along + bay.glass.xMm) / slope;
    const g1 = (along + bay.glass.xMm + bay.glass.widthMm) / slope;
    const gx0 = x0 + (x1 - x0) * g0;
    const gy0 = y0 + (y1 - y0) * g0;
    const gx1 = x0 + (x1 - x0) * g1;
    const gy1 = y0 + (y1 - y0) * g1;
    parts.push(
      `<polygon class="glass" points="${n(gx0)},${n(yOf(gy0, railUp))} ${n(gx1)},${n(yOf(gy1, railUp))} ${n(gx1)},${n(yOf(gy1, railUp + bay.glass.heightMm))} ${n(gx0)},${n(yOf(gy0, railUp + bay.glass.heightMm))}" />`,
    );
  }
  for (const infill of bay.infill) {
    if (infill.axis === "across") {
      const u0 = along / slope;
      const u1 = (along + bay.widthMm) / slope;
      parts.push(line(x0 + (x1 - x0) * u0, yOf(y0 + (y1 - y0) * u0, infill.yMm ?? railUp), x0 + (x1 - x0) * u1, yOf(y0 + (y1 - y0) * u1, infill.yMm ?? railUp), "infill"));
    } else {
      const u = (along + infill.xMm) / slope;
      const ix = x0 + (x1 - x0) * u;
      const iy = y0 + (y1 - y0) * u;
      parts.push(line(ix, yOf(iy, railUp), ix, yOf(iy, postTop - 8), "infill"));
    }
  }
  void model;
}

function bottomRun(
  rails: string[],
  section: SectionDrawing,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  slope: number,
  yOf: (rise: number, up: number) => number,
  up: number,
  postW: number,
): void {
  const raked = Math.abs(section.pitchDeg) > 0.5 ? " raked" : "";
  let along = 0;
  if (section.bays.length === 0) {
    rails.push(line(x0, yOf(y0, up), x1, yOf(y1, up), `rail-bottom${raked}`));
    return;
  }
  for (const bay of section.bays) {
    const inset0 = bay.postAtStart ? postW / 2 : 0;
    const inset1 = bay.postAtEnd ? postW / 2 : 0;
    const a = pointAlong(x0, y0, x1, y1, slope, along + inset0);
    const b = pointAlong(x0, y0, x1, y1, slope, along + bay.widthMm - inset1);
    rails.push(line(a.x, yOf(a.rise, up), b.x, yOf(b.rise, up), `rail-bottom${raked}`));
    along += bay.widthMm;
  }
}

function pointAlong(x0: number, y0: number, x1: number, y1: number, slope: number, distance: number): { x: number; rise: number } {
  const t = slope === 0 ? 0 : distance / slope;
  return { x: x0 + (x1 - x0) * t, rise: y0 + (y1 - y0) * t };
}

function capExtend(section: SectionDrawing, model: DrawingModel, side: "start" | "end", index: number): number {
  const postW = model.postWidthMm ?? 50;
  const overhang = 25;
  const last = index === model.sections.length - 1;
  const first = index === 0;
  if (side === "start") {
    if (!first) return section.transitionAfter === "mitre" ? 0 : 0;
    if (model.startEnd === "wall" || model.startEnd === "existing" || model.startEnd === "corner") return 0;
    if (model.startPost === false) return 0;
    return postW / 2 + overhang;
  }
  if (!last) return 0;
  if (model.finishEnd === "wall" || model.finishEnd === "existing" || model.finishEnd === "corner") return 0;
  if (model.finishPost === false) return 0;
  return postW / 2 + overhang;
}

function sectionDim(
  section: SectionDrawing,
  index: number,
  model: DrawingModel,
  x0: number,
  x1: number,
  dimY: number,
  font: number,
): string {
  const typed = Math.round(section.typedLengthMm ?? section.lengthMm);
  const edgeHere = (index === model.sections.length - 1 && model.finishEnd === "edge") || (index === 0 && model.startEnd === "edge" && model.sections.length === 1);
  const edgeNote = edgeHere ? "to stringer end" : (section.measureNote ?? "");
  const label = `${typed} ${edgeNote}`.trim();
  const mid = (x0 + x1) / 2;
  return `${line(x0, dimY, x1, dimY, "dimline")}${tick(x0, dimY, font, false)}${tick(x1, dimY, font, false)}<text class="dim edit" data-edit="length" data-section="${index}" data-value="${typed}" x="${n(mid)}" y="${n(dimY - font * 0.35)}" text-anchor="middle">${xml(label)}</text>`;
}

function bayDims(
  rails: string[],
  section: SectionDrawing,
  sectionIndex: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  yOf: (rise: number, up: number) => number,
  font: number,
  structureDrop: number,
): void {
  const widths = section.bays.map((bay) => bay.widthMm);
  const y = yOf(Math.min(y0, y1), -structureDrop) + font * 1.15;
  let along = 0;
  const slope = section.lengthMm || 1;
  section.bays.forEach((bay, bayIndex) => {
    const a = pointAlong(x0, y0, x1, y1, slope, along);
    const b = pointAlong(x0, y0, x1, y1, slope, along + bay.widthMm);
    const mid = (a.x + b.x) / 2;
    const value = Math.round(bay.widthMm * 100) / 100;
    rails.push(
      `${line(a.x, y, b.x, y, "dimline")}${tick(a.x, y, font, false)}${tick(b.x, y, font, false)}<text class="dim edit" data-edit="bay" data-section="${sectionIndex}" data-bay="${bayIndex}" data-value="${value}" data-widths="${widths.join(",")}" data-auto="${bay.auto ? "1" : "0"}" x="${n(mid)}" y="${n(y + font)}" text-anchor="middle">${xml(String(Math.round(value)))}</text>`,
    );
    along += bay.widthMm;
  });
}

function legend(model: DrawingModel, font: number, y: number, x: number, underGap: number, base: number): string {
  const fixing = model.fixing === "face" ? "Face fix" : model.fixing === "top" ? "Top fix" : "";
  const plate = model.plateCode && model.plateCode !== "NONE" ? `${model.plateCode} ${model.plateAlongMm ?? ""}×${model.plateAcrossMm ?? ""}` : "";
  const ends = [model.startLabel, model.finishLabel].filter(Boolean).join(" to ");
  const title = [model.systemName, model.finishGroup, model.colourName, fixing, substrateLabel(model.substrate), plate, ends].filter(Boolean).join(" · ");
  const gap = Math.round(underGap);
  const gapText = `<text class="dim edit" data-edit="underspace" data-value="${gap}" x="${n(x)}" y="${n(y + font)}" text-anchor="start">${gap} mm to bottom rail</text>`;
  const stringer = base > 0 ? `<text class="dim edit" data-edit="base" data-value="${base}" x="${n(x + font * 16)}" y="${n(y + font)}" text-anchor="start">${Math.round(base)} mm stringer</text>` : "";
  const pitched = model.sections.some((section) => Math.abs(section.pitchDeg) > 0.5);
  const note = pitched ? "Rake is one straight line. Underlined dimensions edit the run." : "Underlined dimensions edit the run.";
  return `<rect class="structure" x="${n(x)}" y="${n(y - font * 0.8)}" width="${n(font)}" height="${n(font * 0.55)}" />
  <text class="note" x="${n(x + font * 1.3)}" y="${n(y)}" text-anchor="start">Structure</text>
  <rect x="${n(x + font * 7)}" y="${n(y - font * 0.8)}" width="${n(font)}" height="${n(font * 0.55)}" fill="#1e3a4c" />
  <text class="note" x="${n(x + font * 8.4)}" y="${n(y)}" text-anchor="start">Balustrade</text>
  <text class="note" x="${n(x + font * 16)}" y="${n(y)}" text-anchor="start">${xml(title)}</text>
  ${gapText}
  ${stringer}
  <text class="note" x="${n(x)}" y="${n(y + font * 2)}" text-anchor="start">${xml(note)}</text>`;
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

function tick(x: number, y: number, font: number, vertical: boolean): string {
  const t = Math.max(7, font * 0.28);
  return vertical ? line(x - t, y, x + t, y, "dimline") : line(x, y - t, x, y + t, "dimline");
}

function line(x1: number, y1: number, x2: number, y2: number, cls: string): string {
  return `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" />`;
}

function n(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return (Math.round(value * 10) / 10).toString();
}

function xml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
