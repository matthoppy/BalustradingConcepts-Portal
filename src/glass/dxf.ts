import type { GlassPane } from "../designer/types";

/**
 * ASCII DXF, 1:1 millimetres (INSUNITS = 4).
 * Layers: CUT, HOLES, CUTOUTS, TEXT. TEXT can be turned off at the cutter.
 */
export function paneToDxf(pane: GlassPane, label: string): string {
  const lines: string[] = [];
  const push = (...rows: string[]) => lines.push(...rows);
  push("0", "SECTION", "2", "HEADER");
  push("9", "$INSUNITS", "70", "4");
  push("9", "$MEASUREMENT", "70", "1");
  push("0", "ENDSEC");
  push("0", "SECTION", "2", "TABLES");
  push("0", "TABLE", "2", "LAYER", "70", "4");
  for (const [name, colour] of [
    ["CUT", "7"],
    ["HOLES", "1"],
    ["CUTOUTS", "3"],
    ["TEXT", "4"],
  ] as const) {
    push("0", "LAYER", "2", name, "70", "0", "62", colour, "6", "CONTINUOUS");
  }
  push("0", "ENDTAB", "0", "ENDSEC");
  push("0", "SECTION", "2", "ENTITIES");

  const outline = pane.outline.length >= 4 ? pane.outline : rectangle(pane.widthMm, pane.heightMm);
  push("0", "LWPOLYLINE", "8", "CUT", "90", String(outline.length), "70", "1");
  for (const point of outline) {
    push("10", num(point.x), "20", num(point.y));
  }

  for (const hole of pane.holes) {
    push("0", "CIRCLE", "8", "HOLES", "10", num(hole.xMm), "20", num(hole.yMm), "40", num(hole.diameterMm / 2));
  }
  for (const cut of pane.cutouts) {
    push("0", "LWPOLYLINE", "8", "CUTOUTS", "90", "4", "70", "1");
    const pts = [
      [cut.xMm, cut.yMm],
      [cut.xMm + cut.widthMm, cut.yMm],
      [cut.xMm + cut.widthMm, cut.yMm + cut.heightMm],
      [cut.xMm, cut.yMm + cut.heightMm],
    ];
    for (const [x, y] of pts) push("10", num(x!), "20", num(y!));
  }

  const shape = pane.shape === "parallelogram" ? `raked ${pane.pitchDeg} deg` : "rectangle";
  push("0", "TEXT", "8", "TEXT", "10", "10", "20", "10", "40", "25", "1", sanitize(`${label} ${shape}`));
  push("0", "ENDSEC", "0", "EOF");
  return lines.join("\n") + "\n";
}

export function dxfFilename(jobNumber: string, pane: GlassPane): string {
  const w = Math.round(pane.widthMm);
  const h = Math.round(pane.heightMm);
  const code = pane.glassCode.replace(/[^\w.+-]+/g, "");
  return `${pane.hold ? "HOLD_" : ""}${jobNumber}_${pane.id}_${w}x${h}_${code}.dxf`;
}

function rectangle(width: number, height: number): Array<{ x: number; y: number }> {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

function num(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

function sanitize(value: string): string {
  return value.replace(/[\r\n]/g, " ").slice(0, 120);
}
