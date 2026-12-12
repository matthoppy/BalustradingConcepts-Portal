import type { DesignInput } from "./types";

/**
 * Unex profile sizes for drawing, in millimetres, W × H as drawn in the
 * fabrication manuals (W across the rail, H up).
 *
 * Source: /mnt/project-files/unex/profiles.md (compiled 11 Dec 2026 from
 * NZBAL-A13.1, B13.1, C13.1, D13.1, E13.0 and NZEXT-12.0 on
 * unex.co.nz/fabrication-manuals/), and the 2024 Unex Product Overview.
 * - Top rail = an outer cap clip-fitted over a 7 mm flat inner (DRH, DRI2,
 *   CRF) or a glazing inner (PZT 18 high, DZT3 28 high).
 * - Lower rail VRL3 is 36 × 28, mouth up, with a DIA adaptor for balusters.
 * - DTS3 is 19 × 16, 16 along the rail. DTH is 19 × 19.
 * - Base plates are 12 mm (16 mm for the offset stair plates).
 * Wall thickness is not published by Unex. Exact sections need the DWG/BIM
 * files from the Unex Tech Portal.
 */
export const LOWER_RAIL_SIZES: Record<string, { widthMm: number; heightMm: number }> = {
  VRL3: { widthMm: 36, heightMm: 28 },
  VRL2: { widthMm: 36, heightMm: 28 }, // NZBAL-B12.0: same section, pocket 19.6 x 26.3, supersedes DRL3
  ARN: { widthMm: 39, heightMm: 30 },
  VRW: { widthMm: 42, heightMm: 25 },
};

/** Inner rails, W × H. The outer cap clips over these. */
export const INNER_RAIL_SIZES: Record<string, { widthMm: number; heightMm: number }> = {
  DRH: { widthMm: 54, heightMm: 7 },
  DRI2: { widthMm: 54, heightMm: 7 },
  CRF: { widthMm: 54, heightMm: 7.2 },
  PZT: { widthMm: 54, heightMm: 18 },
  DZT3: { widthMm: 54, heightMm: 28 },
  CRH: { widthMm: 44, heightMm: 7 },
};

export interface CapSize {
  widthMm: number;
  heightMm: number;
  shape: "rect" | "ellipse" | "round";
}

export const CAP_SIZES: Record<string, CapSize> = {
  ART: { widthMm: 84, heightMm: 26, shape: "rect" },
  PRR: { widthMm: 68, heightMm: 24, shape: "rect" },
  VRE: { widthMm: 68, heightMm: 26, shape: "ellipse" },
  VRR: { widthMm: 64, heightMm: 30, shape: "rect" },
  VRT: { widthMm: 64, heightMm: 38, shape: "rect" },
  CRT: { widthMm: 50, heightMm: 16, shape: "rect" },
  CRR: { widthMm: 58, heightMm: 22, shape: "rect" },
  DRO: { widthMm: 87, heightMm: 40, shape: "rect" },
  ARN: { widthMm: 39, heightMm: 30, shape: "rect" },
  ERT: { widthMm: 100, heightMm: 50, shape: "rect" },
  HRT: { widthMm: 80, heightMm: 44, shape: "rect" },
  LRR: { widthMm: 44.5, heightMm: 44.5, shape: "round" },
};

export function capSize(code: string | undefined): CapSize {
  return (code && CAP_SIZES[code]) || { widthMm: 68, heightMm: 26, shape: "rect" };
}

/** Infill member width seen in elevation. */
export function infillWidthMm(input: Pick<DesignInput, "slatCode" | "slatAxis" | "heightMm">, system?: { code: string }): number {
  if (input.slatCode === "STH") return 70;
  if (input.slatCode === "SAF") return 50;
  void system;
  return 16;
}

export interface PowderCoat {
  name: string;
  hex: string;
}

/**
 * Unex Powdercoating Category 1 (P1) standard range, from
 * unex.co.nz/products/powder-coated-colours/ (Dec 2026). Unex gives no
 * colour values, so the hex codes are screen approximations for the drawing.
 * They are not colour matches.
 */
export const POWDER_COATS: PowderCoat[] = [
  { name: "Appliance White", hex: "#f1f1ec" },
  { name: "Arctic White", hex: "#f5f5f2" },
  { name: "Black", hex: "#1d1d1d" },
  { name: "Bond Rivergum", hex: "#8a8e7e" },
  { name: "Canvas Cloth", hex: "#cdc4b1" },
  { name: "Charcoal", hex: "#363839" },
  { name: "Desert Sand", hex: "#c9b597" },
  { name: "FlaxPod", hex: "#3a3c35" },
  { name: "Ghost Grey", hex: "#c8c9c4" },
  { name: "Gravel", hex: "#555654" },
  { name: "Grey Friars", hex: "#484b4e" },
  { name: "Gull Grey", hex: "#a2a6a3" },
  { name: "Ironsand", hex: "#413f3b" },
  { name: "Karaka", hex: "#3e4237" },
  { name: "Lichen", hex: "#9a9b86" },
  { name: "Lignite", hex: "#3d3530" },
  { name: "Metro Coal Dust", hex: "#3b3c3d" },
  { name: "Metro Silver Pearl", hex: "#b6b8b9" },
  { name: "New Denim Blue", hex: "#4a5a6c" },
  { name: "Off White", hex: "#ebe8dc" },
  { name: "Permanent Green", hex: "#2f4a3b" },
  { name: "Sandstone Grey", hex: "#8a877d" },
  { name: "Scoria", hex: "#6a3b30" },
  { name: "Thunder Grey", hex: "#5d5f60" },
  { name: "Titania", hex: "#dbd7cb" },
  { name: "Window Bronze", hex: "#4b4036" },
];

const MILL = "#b8bcbf";
const DEFAULT_COAT = "#2f3a42";

/** Screen colour for a finish. A hex code typed as the colour is used as is. */
export function colourHex(colourName: string | undefined, finishGroup: string | undefined): string {
  const name = (colourName ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(name)) return name.toLowerCase();
  const key = name.toLowerCase().replace(/\s+/g, " ");
  const hit = POWDER_COATS.find((coat) => coat.name.toLowerCase() === key) ?? POWDER_COATS.find((coat) => key && key.includes(coat.name.toLowerCase()));
  if (hit) return hit.hex;
  if ((finishGroup ?? "").startsWith("MILL") || (finishGroup ?? "").startsWith("ANO")) return MILL;
  return DEFAULT_COAT;
}
