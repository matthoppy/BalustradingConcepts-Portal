/**
 * Unex maximum post centres "S max" (metres), from NZBAL-B12.0 style specifications that Matt
 * photographed (transcribed in project files unex/span-tables.md). Always take the lesser of this
 * figure and the fixing specification. Height is overall above the substrate; interpolate between
 * heights. Wind speed in m/s.
 */
import type { DesignInput, LoadingClass } from "./types";

export const N07_SPEEDS = [50, 52, 54, 56, 58, 60, 62, 64];
export const NPF_SPEEDS = [38, 40, 42, 44, 46, 48, 50, 52, 54, 56];

type Row = { h: number; post: string; glass?: number; n07: number[]; n03r: number; npf: number[] };
const r = (h: number, post: string, n07: string, n03r: number, npf: string, glass?: number): Row => ({
  h, post, glass, n07: n07.split(" ").map(Number), n03r, npf: npf.split(" ").map(Number),
});

const AVON: Row[] = [
  r(1.0, "VPM2", "1.10 1.10 1.10 1.10 1.02 0.96 0.89 0.84", 1.57, "1.57 1.57 1.57 1.57 1.57 1.50 1.38 1.27 1.18 1.10"),
  r(1.0, "VPH2", "1.38 1.38 1.38 1.37 1.28 1.20 1.12 1.05", 1.57, "1.57 1.57 1.57 1.57 1.57 1.57 1.57 1.57 1.48 1.37"),
  r(1.0, "VPE", "1.55 1.55 1.55 1.54 1.44 1.34 1.26 1.18", 1.57, "1.57 1.57 1.57 1.57 1.57 1.57 1.57 1.57 1.57 1.54"),
  r(1.1, "VPM2", "1.00 1.00 0.98 0.91 0.84 0.79 0.74 0.69", 1.57, "1.57 1.57 1.52 1.41 1.31 1.21 1.13 1.05 0.98 0.91"),
  r(1.1, "VPH2", "1.25 1.25 1.19 1.11 1.04 0.98 0.92 0.87", 1.57, "1.57 1.57 1.57 1.57 1.55 1.45 1.36 1.27 1.19 1.11"),
  r(1.1, "VPE", "1.41 1.41 1.37 1.27 1.19 1.11 1.04 0.97", 1.57, "1.57 1.57 1.57 1.57 1.57 1.57 1.55 1.46 1.37 1.27"),
  r(1.2, "VPM2", "0.81 0.75 0.70 0.65 0.61 0.57 0.53 0.50", 1.57, "1.36 1.24 1.13 1.04 0.95 0.88 0.81 0.75 0.70 0.65"),
  r(1.2, "VPH2", "1.00 0.93 0.87 0.81 0.75 0.70 0.66 0.62", 1.57, "1.57 1.49 1.38 1.27 1.17 1.08 1.00 0.93 0.87 0.81"),
  r(1.2, "VPE", "1.18 1.10 1.02 0.96 0.90 0.84 0.79 0.74", 1.57, "1.57 1.57 1.57 1.47 1.36 1.27 1.18 1.10 1.02 0.96"),
];

const S6 = "1.28 1.23 1.19 1.15 1.12 1.09 1.06 1.03 1.01 0.99";
const Z = "0 0 0 0 0 0 0 0";
const SPECTRA: Row[] = [
  ...["APR2", "APS"].flatMap((post) => [
    r(1.0, post, Z, 1.43, S6, 6),
    r(1.0, post, "1.15 1.15 1.15 1.15 1.15 1.15 1.13 1.06", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.41 1.37 1.34 1.31", 8),
    r(1.0, post, "1.39 1.39 1.39 1.38 1.29 1.20 1.13 1.06", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.38", 10),
    r(1.1, post, Z, 1.43, S6, 6),
    r(1.1, post, "1.15 1.15 1.15 1.14 1.06 0.99 0.93 0.87", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.39 1.30 1.22 1.14", 8),
    r(1.1, post, "1.26 1.26 1.22 1.14 1.06 0.99 0.93 0.87", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.39 1.30 1.22 1.14", 10),
    r(1.2, post, Z, 1.43, "1.28 1.23 1.19 1.15 1.12 1.09 1.03 0.96 0.89 0.83", 6),
    r(1.2, post, "1.03 0.96 0.89 0.83 0.78 0.73 0.68 0.64", 1.45, "1.45 1.45 1.41 1.30 1.20 1.11 1.03 0.96 0.89 0.83", 8),
    r(1.2, post, "1.03 0.96 0.89 0.83 0.78 0.73 0.68 0.64", 1.45, "1.45 1.45 1.41 1.30 1.20 1.11 1.03 0.96 0.89 0.83", 10),
  ]),
  ...[10, 12].flatMap((glass) => [
    r(1.0, "APE", "1.41 1.41 1.41 1.41 1.41 1.41 1.41 1.35", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45", glass),
    r(1.1, "APE", "1.41 1.41 1.41 1.41 1.36 1.27 1.19 1.11", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45 1.45", glass),
    r(1.2, "APE", "1.37 1.28 1.20 1.12 1.06 0.99 0.93 0.88", 1.45, "1.45 1.45 1.45 1.45 1.45 1.45 1.37 1.28 1.20 1.12", glass),
  ]),
];


/** NZBAL-C12.0 SS.35.00 'Vetro' (no rail), EVA toughened laminated glass (Matt's photo, unex/photos 95). APR2 = APS rows. */
const VETRO: Row[] = [
  ...["APR2", "APS"].flatMap((post) => [
    r(1.0, post, "1.39 1.39 1.39 1.38 1.29 1.20 1.13 1.06", 1.65, "1.50 1.50 1.50 1.50 1.50 1.50 1.50 1.50 1.49 1.38", 10),
    r(1.0, post, "1.39 1.39 1.39 1.38 1.29 1.20 1.13 1.06", 2.0, "1.80 1.80 1.80 1.80 1.80 1.80 1.73 1.60 1.49 1.38", 12),
    r(1.1, post, "1.26 1.26 1.22 1.14 1.06 0.99 0.93 0.87", 1.65, "1.50 1.50 1.50 1.50 1.50 1.48 1.39 1.30 1.22 1.14", 10),
    r(1.1, post, "1.26 1.26 1.22 1.14 1.06 0.99 0.93 0.87", 2.0, "1.80 1.80 1.80 1.69 1.59 1.48 1.39 1.30 1.22 1.14", 12),
    r(1.2, post, "1.03 0.96 0.89 0.83 0.78 0.73 0.68 0.64", 1.65, "1.50 1.50 1.41 1.30 1.20 1.11 1.03 0.96 0.89 0.83", 10),
    r(1.2, post, "1.03 0.96 0.89 0.83 0.78 0.73 0.68 0.64", 1.96, "1.66 1.53 1.41 1.30 1.20 1.11 1.03 0.96 0.89 0.83", 12),
  ]),
  r(1.0, "APE", "1.77 1.77 1.77 1.76 1.64 1.53 1.44 1.35", 2.0, "1.80 1.80 1.80 1.80 1.80 1.80 1.80 1.80 1.80 1.76", 12),
  r(1.0, "APE", "1.77 1.77 1.77 1.76 1.64 1.53 1.44 1.35", 2.0, "2.40 2.40 2.40 2.33 2.24 2.15 2.07 1.98 1.90 1.76", 15),
  r(1.1, "APE", "1.61 1.61 1.55 1.46 1.36 1.27 1.19 1.11", 2.0, "1.80 1.80 1.80 1.80 1.80 1.80 1.73 1.64 1.55 1.46", 12),
  r(1.1, "APE", "1.61 1.61 1.55 1.46 1.36 1.27 1.19 1.11", 2.0, "2.36 2.24 2.13 2.02 1.92 1.82 1.73 1.64 1.55 1.46", 15),
  r(1.2, "APE", "1.37 1.28 1.20 1.12 1.06 0.99 0.93 0.88", 2.0, "1.80 1.80 1.78 1.66 1.56 1.46 1.37 1.28 1.20 1.12", 12),
  r(1.2, "APE", "1.37 1.28 1.20 1.12 1.06 0.99 0.93 0.88", 2.0, "2.02 1.90 1.78 1.66 1.56 1.46 1.37 1.28 1.20 1.12", 15),
];

/** Vetro with the VRE side rail, NZBAL-C12.0 SS.35.08S (photo 96). Grade A toughened glass. */
const VETRO_SIDE: Row[] = [
  ...["APR2", "APS"].flatMap((post) => [10, 12].flatMap((glass) => [
    r(1.0, post, "1.13 1.13 1.13 1.13 1.13 1.13 1.13 1.06", 1.33, "1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33", glass),
    r(1.1, post, "1.13 1.13 1.13 1.13 1.06 0.99 0.93 0.87", 1.33, "1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.30 1.22 1.14", glass),
    r(1.2, post, "1.03 0.96 0.89 0.83 0.78 0.73 0.68 0.64", 1.33, "1.33 1.33 1.33 1.30 1.20 1.11 1.03 0.96 0.89 0.83", glass),
  ])),
  ...[12, 15].flatMap((glass) => [
    r(1.0, "APE", "1.13 1.13 1.13 1.13 1.13 1.13 1.13 1.13", 1.33, "1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33", glass),
    r(1.1, "APE", "1.13 1.13 1.13 1.13 1.13 1.13 1.13 1.11", 1.33, "1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.33", glass),
    r(1.2, "APE", "1.13 1.13 1.13 1.12 1.06 0.99 0.93 0.88", 1.33, "1.33 1.33 1.33 1.33 1.33 1.33 1.33 1.28 1.20 1.12", glass),
  ]),
];

export const SPAN_TABLES: Record<string, { spec: string; rows: Row[]; usesGlass: boolean }> = {
  avon: { spec: "SS.25.06T", rows: AVON, usesGlass: false },
  spectra: { spec: "SS.40.06T", rows: SPECTRA, usesGlass: true },
  vetro: { spec: "SS.35.00", rows: VETRO, usesGlass: true },
  "vetro-side": { spec: "SS.35.08S", rows: VETRO_SIDE, usesGlass: true },
};

export type SpanResult =
  | { ok: true; maxMm: number; spec: string; note: string }
  | { ok: false; reason: string; spec?: string };

function column(speeds: number[], speed: number): number {
  // Round the wind speed up to the next column, which is the safe side.
  const i = speeds.findIndex((s) => speed <= s + 1e-9);
  return i;
}

function valueAt(row: Row, cls: LoadingClass, speed: number): number | null {
  if (cls === "N03R") return row.n03r;
  const speeds = cls === "N07" ? N07_SPEEDS : NPF_SPEEDS;
  const values = cls === "N07" ? row.n07 : row.npf;
  const i = column(speeds, Math.max(speed, speeds[0]!));
  return i < 0 ? null : values[i]!;
}

/** S max for a system, post and glass at this height, loading class and wind speed. */
export function spanMax(code: string, input: DesignInput): SpanResult {
  const table = SPAN_TABLES[code === "vetro" && input.sideRail ? "vetro-side" : code];
  const cls = input.loadingClass;
  if (!table || !cls) return { ok: false, reason: "no table" };
  const speed = input.windSpeedMs ?? 0;
  if (cls !== "N03R" && !(speed > 0)) return { ok: false, reason: "Add the design wind speed to check the post centres.", spec: table.spec };
  const post = input.postProfile === "APS2" ? "APS" : input.postProfile === "APE2" ? "APE" : input.postProfile;
  let rows = table.rows.filter((row) => row.post === post);
  if (rows.length === 0) return { ok: false, reason: `Unex ${table.spec} has no post centres for ${input.postProfile} posts.`, spec: table.spec };
  if (table.usesGlass) {
    const t = input.glassThicknessMm;
    const glass = rows.map((row) => row.glass!).filter((g) => g <= t + 0.6).sort((a, b) => b - a)[0];
    if (glass === undefined) return { ok: false, reason: `Unex ${table.spec} has no ${input.postProfile} row for ${t} mm glass.`, spec: table.spec };
    rows = rows.filter((row) => row.glass === glass);
  }
  const h = input.heightMm / 1000;
  const heights = [...new Set(rows.map((row) => row.h))].sort((a, b) => a - b);
  if (h > heights[heights.length - 1]! + 1e-6) return { ok: false, reason: `Unex ${table.spec} stops at ${heights[heights.length - 1]} m high.`, spec: table.spec };
  const at = (hh: number) => valueAt(rows.find((row) => row.h === hh)!, cls, speed);
  let max: number | null;
  if (h <= heights[0]!) max = at(heights[0]!);
  else {
    const hi = heights.find((x) => x >= h - 1e-9)!;
    const lo = heights[heights.indexOf(hi) - 1] ?? hi;
    const a = at(lo);
    const b = at(hi);
    max = a === null || b === null ? null : hi === lo ? b : a + ((b - a) * (h - lo)) / (hi - lo);
  }
  if (max === null) return { ok: false, reason: `${speed} m/s is past the top of the Unex ${table.spec} table.`, spec: table.spec };
  const label = cls === "NPF" ? "not preventing falls" : cls;
  return { ok: true, maxMm: Math.round(max * 1000), spec: table.spec, note: `${input.postProfile}, ${label}${cls === "N03R" ? "" : ` at ${speed} m/s`}, ${input.heightMm} high` };
}
