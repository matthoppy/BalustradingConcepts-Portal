import type { DrawingModel } from "./types";

/**
 * Elevation to scale. X is horizontal millimetres, Y is vertical.
 * Flat landings stay level. Stair segments rise at their pitch.
 * The top rail sits one barrier-height above the pitch line.
 */
export function renderElevation(model: DrawingModel): string {
  const postTop = model.postTopMm ?? model.heightMm;
  const capTop = model.capTopMm ?? postTop + (model.capAboveMm ?? 0);
  const base = model.bare ? 0 : (model.baseAboveMm ?? 0);
  const underGap = model.bare ? 0 : (model.underspaceMm ?? 68);
  const under = base + underGap;
  const faceDown = model.bare ? 0 : (model.faceDownMm ?? 0);
  const postStart = faceDown > 0 ? -faceDown : base;
  let horizontal = 0;
  let rise = 0;
  for (const section of model.sections) {
    horizontal += section.horizontalMm;
    rise += section.riseMm;
  }
  if (horizontal <= 0) horizontal = 1;
  const font = Math.max(14, Math.round(horizontal / 70));
  const heightLabel = model.heightDatum === "cap" ? `${Math.round(model.heightMm)} mm to top of cap` : `${Math.round(model.heightMm)} mm to top of post`;
  const margin = Math.max(70, Math.ceil(font * 2.2), horizontal * 0.04);
  const width = horizontal + margin * 2;
  const drawnHeight = model.bare ? 0 : Math.max(capTop, postTop);
  const top = rise + drawnHeight + faceDown + margin * 2;
  const parts: string[] = [];
  const yOf = (riseAt: number, up: number) => top - margin - faceDown - (riseAt + up);

  let x = margin;
  let yRise = 0;
  let postIndex = 0;
  model.sections.forEach((section, sectionIndex) => {
    const x0 = x;
    const y0 = yRise;
    const x1 = x + section.horizontalMm;
    const y1 = yRise + section.riseMm;
    parts.push(line(x0, yOf(y0, 0), x1, yOf(y1, 0), "pitch"));
    if (model.bare) {
      x = x1;
      yRise = y1;
      return;
    }
    const raked = Math.abs(section.pitchDeg) > 0.5 ? " raked" : "";
    const railUp = base + (section.underspaceMm ?? underGap);
    parts.push(line(x0, yOf(y0, postTop), x1, yOf(y1, postTop), `rail${raked}`));
    if (capTop > postTop) parts.push(line(x0, yOf(y0, capTop), x1, yOf(y1, capTop), `cap${raked}`));
    if (base > 0) parts.push(line(x0, yOf(y0, base), x1, yOf(y1, base), "stringer"));
    parts.push(line(x0, yOf(y0, railUp), x1, yOf(y1, railUp), `rail-bottom${raked}`));

    let along = 0;
    const slope = section.lengthMm || 1;
    section.bays.forEach((bay, bayIndex) => {
      const t0 = along / slope;
      const t1 = (along + bay.widthMm) / slope;
      const bx0 = x0 + (x1 - x0) * t0;
      const by0 = y0 + (y1 - y0) * t0;
      const atRunStart = sectionIndex === 0 && bayIndex === 0;
      const drawPost = !model.postless && (!atRunStart || model.startPost !== false);
      if (drawPost) {
        parts.push(line(bx0, yOf(by0, postStart), bx0, yOf(by0, postTop), "post"));
        postIndex += 1;
        parts.push(`<text class="dim" x="${bx0 + 4}" y="${yOf(by0, postTop) - font}">P${postIndex} ${Math.round(bx0 - margin)}</text>`);
      }
      const mid = (t0 + t1) / 2;
      const mx = x0 + (x1 - x0) * mid;
      const my = y0 + (y1 - y0) * mid;
      parts.push(`<text class="dim" x="${n(mx)}" y="${n(yOf(my, 0) + font)}" text-anchor="middle">${Math.round(bay.widthMm)}</text>`);
      if (bay.glass) {
        const g0 = along + bay.glass.xMm;
        const g1 = g0 + bay.glass.widthMm;
        const u0 = g0 / slope;
        const u1 = g1 / slope;
        const gx0 = x0 + (x1 - x0) * u0;
        const gy0 = y0 + (y1 - y0) * u0;
        const gx1 = x0 + (x1 - x0) * u1;
        const gy1 = y0 + (y1 - y0) * u1;
        const gh = bay.glass.heightMm;
        parts.push(
          `<polygon class="glass" points="${gx0},${yOf(gy0, railUp)} ${gx1},${yOf(gy1, railUp)} ${gx1},${yOf(gy1, railUp + gh)} ${gx0},${yOf(gy0, railUp + gh)}" />`,
        );
      }
      for (const infill of bay.infill) {
        if (infill.axis === "across") {
          const y = infill.yMm ?? railUp;
          const u0 = along / slope;
          const u1 = (along + bay.widthMm) / slope;
          const sx0 = x0 + (x1 - x0) * u0;
          const sy0 = y0 + (y1 - y0) * u0;
          const sx1 = x0 + (x1 - x0) * u1;
          const sy1 = y0 + (y1 - y0) * u1;
          parts.push(line(sx0, yOf(sy0, y), sx1, yOf(sy1, y), "infill"));
        } else {
          const u = (along + infill.xMm) / slope;
          const ix = x0 + (x1 - x0) * u;
          const iy = y0 + (y1 - y0) * u;
          parts.push(line(ix, yOf(iy, railUp), ix, yOf(iy, postTop - 8), "infill"));
        }
      }
      along += bay.widthMm;
    });
    if (!model.postless && model.finishPost !== false && sectionIndex === model.sections.length - 1) {
      parts.push(line(x1, yOf(y1, postStart), x1, yOf(y1, postTop), "post"));
      postIndex += 1;
      parts.push(`<text class="dim" x="${x1 + 4}" y="${yOf(y1, postTop) - font}">P${postIndex} ${Math.round(x1 - margin)}</text>`);
    }
    const labelX = (x0 + x1) / 2;
    const labelY = yOf((y0 + y1) / 2, postTop) - font;
    const pitchLabel = Math.abs(section.pitchDeg) < 0.05 ? "level" : `${section.pitchDeg.toFixed(2)}°`;
    const measured = section.measureNote ? ` · ${section.measureNote}` : "";
    parts.push(
      `<text class="dim" x="${labelX}" y="${labelY}" text-anchor="middle">slope ${Math.round(section.lengthMm)} mm · ${pitchLabel}${measured}</text>`,
    );
    if (sectionIndex === 0 && model.startLabel) {
      parts.push(`<text class="dim" x="${x0}" y="${yOf(y0, 0) + font * 2}">${model.startLabel}</text>`);
    }
    if (sectionIndex === model.sections.length - 1 && model.finishLabel) {
      parts.push(`<text class="dim" x="${x1}" y="${yOf(y1, 0) + font * 2}" text-anchor="end">${model.finishLabel}</text>`);
    }
    if (section.transitionAfter === "mitre") {
      parts.push(`<text class="dim" x="${x1 + 6}" y="${yOf(y1, postTop / 2)}">mitre ${section.cutEndDeg.toFixed(1)}°</text>`);
    }
    x = x1;
    yRise = y1;
  });

  if (!model.bare) {
    const dimTop = model.heightDatum === "cap" ? capTop : postTop;
    const dimX = font + 8;
    const dimY = yOf(0, dimTop / 2);
    parts.push(line(dimX + font, yOf(0, 0), dimX + font, yOf(0, dimTop), "dimline"));
    parts.push(
      `<text class="dim" x="${dimX}" y="${dimY}" text-anchor="middle" transform="rotate(-90 ${dimX} ${dimY})">${heightLabel}</text>`,
    );
    parts.push(`<text class="dim" x="${margin}" y="${yOf(0, 0) + font}">${base > 0 ? "Pitch line" : "FFL"}</text>`);
    if (base > 0) parts.push(`<text class="dim" x="${margin + 8}" y="${yOf(0, base) + font}">${Math.round(base)} mm stringer</text>`);
    parts.push(`<text class="dim" x="${margin + 8}" y="${yOf(0, under) - 4}">${Math.round(underGap)} mm to bottom rail</text>`);
    if (faceDown > 0) {
      parts.push(`<text class="dim" x="${margin + 8}" y="${yOf(0, -faceDown / 2)}">${Math.round(faceDown)} mm below FFL</text>`);
    }
  }

  const boxW = Math.ceil(width);
  const boxH = Math.ceil(top);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" class="elevation" viewBox="0 0 ${boxW} ${boxH}" width="100%" preserveAspectRatio="xMidYMid meet" style="aspect-ratio:${boxW} / ${boxH}" role="img" aria-label="Balustrade elevation">
  <style>
    .pitch { stroke: #8a8175; stroke-width: 1; stroke-dasharray: 6 4; fill: none; }
    .rail, .cap, .stringer { stroke: #1e3a4c; stroke-width: 3; fill: none; }
    .stringer { stroke-width: 2; stroke-dasharray: 2 3; }
    .cap { stroke-width: 5; }
    .rail-bottom { stroke: #1e3a4c; stroke-width: 2; fill: none; }
    .post { stroke: #1e3a4c; stroke-width: 4; }
    .infill { stroke: #a24b2a; stroke-width: 2; }
    .glass { fill: #d5e4ea; stroke: #3d6d82; stroke-width: 1; opacity: 0.85; }
    .dim, .dimline { stroke: #8a8175; fill: #3f3a34; font: ${font}px sans-serif; }
    .dimline { fill: none; }
  </style>
  <rect width="100%" height="100%" fill="#f7f4ee" />
  ${parts.join("\n  ")}
</svg>`;
}

function line(x1: number, y1: number, x2: number, y2: number, cls: string): string {
  return `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" />`;
}

function n(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}
