import type { DrawingModel } from "./types";

/**
 * Elevation to scale. X is horizontal millimetres, Y is vertical.
 * Flat landings stay level. Stair segments rise at their pitch.
 * The top rail sits one barrier-height above the pitch line.
 */
export function renderElevation(model: DrawingModel): string {
  const height = model.heightMm;
  let horizontal = 0;
  let rise = 0;
  for (const section of model.sections) {
    horizontal += section.horizontalMm;
    rise += section.riseMm;
  }
  if (horizontal <= 0) horizontal = 1;
  const margin = 70;
  const width = horizontal + margin * 2;
  const top = rise + height + margin * 2;
  const parts: string[] = [];
  const yOf = (riseAt: number, up: number) => top - margin - (riseAt + up);

  let x = margin;
  let yRise = 0;
  let postIndex = 0;
  model.sections.forEach((section, sectionIndex) => {
    const x0 = x;
    const y0 = yRise;
    const x1 = x + section.horizontalMm;
    const y1 = yRise + section.riseMm;
    // Pitch line
    parts.push(line(x0, yOf(y0, 0), x1, yOf(y1, 0), "pitch"));
    // Top rail, vertical offset H
    parts.push(line(x0, yOf(y0, height), x1, yOf(y1, height), "rail"));
    // Bottom rail at the system's nominal underspace, drawn at 70 mm if we only know H
    const under = Math.min(90, height * 0.08);
    parts.push(line(x0, yOf(y0, under), x1, yOf(y1, under), "rail-bottom"));

    let along = 0;
    const slope = section.lengthMm || 1;
    section.bays.forEach((bay, bayIndex) => {
      const t0 = along / slope;
      const t1 = (along + bay.widthMm) / slope;
      const bx0 = x0 + (x1 - x0) * t0;
      const by0 = y0 + (y1 - y0) * t0;
      const drawPost = bayIndex === 0 || !model.postless;
      if (drawPost && !model.postless) {
        parts.push(line(bx0, yOf(by0, 0), bx0, yOf(by0, height), "post"));
        parts.push(`<text class="dim" x="${bx0 + 4}" y="${yOf(by0, height) - 6}">P${++postIndex}</text>`);
      }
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
          `<polygon class="glass" points="${gx0},${yOf(gy0, under)} ${gx1},${yOf(gy1, under)} ${gx1},${yOf(gy1, under + gh)} ${gx0},${yOf(gy0, under + gh)}" />`,
        );
      }
      for (const infill of bay.infill) {
        if (infill.axis === "across") {
          const y = infill.yMm ?? under;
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
          parts.push(line(ix, yOf(iy, under), ix, yOf(iy, height - 8), "infill"));
        }
      }
      along += bay.widthMm;
    });
    if (!model.postless && sectionIndex === model.sections.length - 1) {
      parts.push(line(x1, yOf(y1, 0), x1, yOf(y1, height), "post"));
      parts.push(`<text class="dim" x="${x1 + 4}" y="${yOf(y1, height) - 6}">P${++postIndex}</text>`);
    }
    const labelX = (x0 + x1) / 2;
    const labelY = yOf((y0 + y1) / 2, height) - 16;
    const pitchLabel = Math.abs(section.pitchDeg) < 0.05 ? "level" : `${section.pitchDeg.toFixed(2)}°`;
    parts.push(
      `<text class="dim" x="${labelX}" y="${labelY}" text-anchor="middle">slope ${Math.round(section.lengthMm)} mm · ${pitchLabel}</text>`,
    );
    if (section.transitionAfter === "mitre") {
      parts.push(`<text class="dim" x="${x1 + 6}" y="${yOf(y1, height / 2)}">mitre ${section.cutEndDeg.toFixed(1)}°</text>`);
    }
    x = x1;
    yRise = y1;
  });

  // Barrier height dimension at the start
  parts.push(line(margin - 28, yOf(0, 0), margin - 28, yOf(0, height), "dimline"));
  parts.push(
    `<text class="dim" x="${margin - 32}" y="${yOf(0, height / 2)}" text-anchor="end" transform="rotate(-90 ${margin - 32} ${yOf(0, height / 2)})">H ${Math.round(height)} mm from pitch line</text>`,
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(width)} ${Math.ceil(top)}" role="img" aria-label="Balustrade elevation">
  <style>
    .pitch { stroke: #8a8175; stroke-width: 1; stroke-dasharray: 6 4; fill: none; }
    .rail { stroke: #1e3a4c; stroke-width: 3; fill: none; }
    .rail-bottom { stroke: #1e3a4c; stroke-width: 2; fill: none; }
    .post { stroke: #1e3a4c; stroke-width: 4; }
    .infill { stroke: #a24b2a; stroke-width: 2; }
    .glass { fill: #d5e4ea; stroke: #3d6d82; stroke-width: 1; opacity: 0.85; }
    .dim, .dimline { stroke: #8a8175; fill: #3f3a34; font: 12px sans-serif; }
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
