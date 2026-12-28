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
  S25: { widthMm: 25, heightMm: 21, shape: "rect" },
  LRR: { widthMm: 44.5, heightMm: 44.5, shape: "round" },
};

export function capSize(code: string | undefined): CapSize {
  return (code && CAP_SIZES[code]) || { widthMm: 68, heightMm: 26, shape: "rect" };
}

/** Infill member width seen in elevation. */
export function infillWidthMm(input: Pick<DesignInput, "slatCode" | "slatAxis" | "heightMm">, system?: { code: string }): number {
  if (input.slatCode === "STH") return 70;
  if (input.slatCode === "SAF") return 50;
  if (system?.code === "extreme") return 19; // DTH
  return 16;
}

export interface PowderCoat {
  name: string;
  hex: string;
  /** Dulux code from the Unex Powdercoat Colour List (1 Oct 2026). */
  code: string;
  finish: string;
  /** Unex price category: PC1 = P1 standard, PC2 = P2, PC3 = P3. */
  category: "PC1" | "PC2" | "PC3";
}

/**
 * Unex Powdercoat Colour List, 1 October 2026 (Surface Finishing Categories).
 * P1 is the standard range. Colours or finishes not listed are POA.
 * Unex gives no colour values, so the hex codes are screen approximations for
 * the drawing. They are not colour matches.
 */
export const POWDER_COATS: PowderCoat[] = [
  { name: "Appliance White", hex: "#f1f1ec", code: "9151274M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Arctic White", hex: "#f5f5f2", code: "91558851", finish: "Satin, Duralloy", category: "PC1" },
  { name: "Black", hex: "#1d1d1d", code: "9159041M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Bond Rivergum", hex: "#8a8e7e", code: "91552027", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Canvas Cloth", hex: "#cdc4b1", code: "9157327M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Charcoal", hex: "#363839", code: "9159058M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Desert Sand", hex: "#c9b597", code: "9153065M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "FlaxPod", hex: "#3a3c35", code: "9159145M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Ghost Grey", hex: "#c8c9c4", code: "9157401M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Gravel", hex: "#555654", code: "9157404M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Grey Friars", hex: "#484b4e", code: "9157167M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Gull Grey", hex: "#a2a6a3", code: "9157511M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Ironsand", hex: "#413f3b", code: "9158096M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Karaka", hex: "#3e4237", code: "9156064M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Lichen", hex: "#9a9b86", code: "9156101M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Lignite", hex: "#3d3530", code: "9158033M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Metro Coal Dust", hex: "#3b3c3d", code: "12P9069M", finish: "Kinetic matt, Duralloy", category: "PC1" },
  { name: "Metro Silver Pearl", hex: "#b6b8b9", code: "12P7113S", finish: "Kinetic satin", category: "PC1" },
  { name: "New Denim Blue", hex: "#4a5a6c", code: "9156063M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Off White", hex: "#ebe8dc", code: "9153144M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Permanent Green", hex: "#2f4a3b", code: "9156102M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Sandstone Grey", hex: "#8a877d", code: "9157217M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Scoria", hex: "#6a3b30", code: "9154114M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Thunder Grey", hex: "#5d5f60", code: "9157324M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Titania", hex: "#dbd7cb", code: "9152068M", finish: "Matt, Duralloy", category: "PC1" },
  { name: "Window Bronze", hex: "#4b4036", code: "12P8068M", finish: "Kinetic matt, Duralloy", category: "PC1" },
  { name: "Anotec Mid Bronze", hex: "#5a4a3a", code: "91558751", finish: "Matt, Duralloy", category: "PC2" },
  { name: "Appliance White PTX", hex: "#f1f1ec", code: "20T1274F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Arctic White PTX", hex: "#f5f5f2", code: "20T1342F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Black PTX", hex: "#1d1d1d", code: "20T9215F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Black Satin", hex: "#1d1d1d", code: "91558651", finish: "Satin, Duralloy", category: "PC2" },
  { name: "Charcoal PTX", hex: "#363839", code: "20T9081F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Cloud", hex: "#e6e4dc", code: "9159712S", finish: "Satin, Duralloy", category: "PC2" },
  { name: "FlaxPod PTX", hex: "#3a3c35", code: "20T9225F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Flint", hex: "#6d6e6a", code: "9157484M", finish: "Matt, Duralloy", category: "PC2" },
  { name: "Grey Friars PTX", hex: "#484b4e", code: "20T7167F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Ironsand PTX", hex: "#413f3b", code: "20T8406F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Metro Warm White Pearl", hex: "#ece7dc", code: "12P2075S", finish: "Kinetic satin, Duralloy", category: "PC2" },
  { name: "Metropolis Electric Cow", hex: "#2c2d30", code: "12P8028M", finish: "Kinetic matt, Duralloy", category: "PC2" },
  { name: "Mist Green", hex: "#9fa894", code: "9156103M", finish: "Matt, Duralloy", category: "PC2" },
  { name: "Rivergum Beige", hex: "#b8ad94", code: "9153143M", finish: "Matt, Duralloy", category: "PC2" },
  { name: "Sandstone Grey PTX", hex: "#8a877d", code: "20T7156F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Silver Star", hex: "#c3c5c6", code: "12P7043S", finish: "Kinetic satin, Duralloy", category: "PC2" },
  { name: "Titania PTX", hex: "#dbd7cb", code: "20T2068F", finish: "Protexture flat, Duralloy Plus", category: "PC2" },
  { name: "Warm White Pearl Kinetic", hex: "#ede8dc", code: "12P1176M", finish: "Kinetic matt, Duralloy", category: "PC2" },
  { name: "Appliance White Duratec", hex: "#f1f1ec", code: "90Z1274M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Black Duratec", hex: "#1d1d1d", code: "90Z9238M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Charcoal Duratec", hex: "#363839", code: "90Z9081M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Dark Bronze", hex: "#3a3028", code: "9068184F", finish: "Kinetic flat, Electro", category: "PC3" },
  { name: "FlaxPod Duratec", hex: "#3a3c35", code: "90Z9283M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Grey Friars Duratec", hex: "#484b4e", code: "90Z7A24M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Gunmetal Metallic", hex: "#54575a", code: "21P8391M", finish: "Kinetic matt, Duralloy Plus", category: "PC3" },
  { name: "Ironsand Duratec", hex: "#413f3b", code: "90Z8531M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Metro Coal Dust Duratec", hex: "#3b3c3d", code: "91T9221M", finish: "Kinetic matt, Duratec", category: "PC3" },
  { name: "Metro Silver Pearl Duratec", hex: "#b6b8b9", code: "91T7831S", finish: "Kinetic satin, Duratec", category: "PC3" },
  { name: "Electric Cow Duratec", hex: "#2c2d30", code: "91T8153M", finish: "Kinetic matt, Duratec", category: "PC3" },
  { name: "Palladium Silver", hex: "#a9abab", code: "12P7136S", finish: "Kinetic satin, Duralloy", category: "PC3" },
  { name: "Sandstone Grey Duratec", hex: "#8a877d", code: "90Z7A23M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Slate", hex: "#50545a", code: "9157589M", finish: "Matt, Duralloy", category: "PC3" },
  { name: "Titania Duratec", hex: "#dbd7cb", code: "90Z2332M", finish: "Matt, Duratec", category: "PC3" },
  { name: "Tui Tuft", hex: "#4a5747", code: "9151266M", finish: "Matt, Duralloy", category: "PC3" },
  { name: "Window Bronze Duratec", hex: "#4b4036", code: "91T8068M", finish: "Kinetic matt, Duratec", category: "PC3" },
  { name: "Windsor Grey", hex: "#5c6164", code: "9157590M", finish: "Matt, Duralloy", category: "PC3" },
];

/** Price category of a named colour, or undefined when it is not on the Unex list. */
export function coatCategory(colourName: string | undefined): PowderCoat["category"] | undefined {
  const key = (colourName ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return POWDER_COATS.find((coat) => coat.name.toLowerCase() === key)?.category;
}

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
