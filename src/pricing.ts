import type { BomLine, LineCategory } from "./designer/types";

export interface MarkupSettings {
  aluminium: number;
  hardware: number;
  glass: number;
  labour: number;
  gst: number;
  maxDiscount: number;
  edgePolishPerM: number;
}

export interface PriceLookup {
  extrusionPerM(code: string, finish: string): number | null;
  componentEach(code: string): number | null;
  glassPerM2(code: string): number | null;
  labourPerHour(area: string): number;
}

export interface PricedLine {
  line: BomLine;
  category: LineCategory;
  unitCost: number | null;
  cost: number;
  sell: number;
  missingPrice: boolean;
}

export interface PricedQuote {
  lines: PricedLine[];
  cost: number;
  gross: number;
  discountPct: number;
  discountAmount: number;
  nett: number;
  gst: number;
  total: number;
}

const LABOUR_AREA: Record<string, string> = {
  FAB: "fabrication",
  INSTALL: "installation",
  GLAZE: "glazing",
  CUT: "cutting",
  MACHINE: "machining",
  DELIVER: "delivery",
  OUTWORK: "outwork",
};

export function money(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Manual discount replaces the class discount. It cannot exceed the configured cap. */
export function resolveDiscount(
  classPct: number,
  manualPct: number | null,
  maxDiscount: number,
): { pct: number; error?: string } {
  const pct = manualPct == null ? classPct : manualPct;
  if (pct < -1e-9) return { pct: 0, error: "Discount cannot be negative." };
  if (pct > maxDiscount + 1e-9) {
    return {
      pct,
      error: `Discount ${(pct * 100).toFixed(0)}% is above the maximum of ${(maxDiscount * 100).toFixed(0)}%.`,
    };
  }
  return { pct };
}

export function priceBom(
  lines: BomLine[],
  lookup: PriceLookup,
  markups: MarkupSettings,
  discountPct: number,
  finishGroup: string,
): PricedQuote {
  const priced = lines.filter((line) => line.group !== "note").map((line) => priceLine(line, lookup, markups, finishGroup));
  return totals(priced, discountPct, markups.gst);
}

function priceLine(line: BomLine, lookup: PriceLookup, markups: MarkupSettings, finishGroup: string): PricedLine {
  const category = line.category;
  let unitCost: number | null = null;
  let cost = 0;
  let missing = false;

  if (category === "aluminium" && line.lengthMm) {
    unitCost = lookup.extrusionPerM(line.code, finishGroup);
    if (unitCost == null) missing = true;
    else cost = line.qty * (line.lengthMm / 1000) * unitCost;
  } else if (category === "hardware") {
    unitCost = lookup.componentEach(line.code);
    if (unitCost == null) missing = true;
    else cost = line.qty * unitCost;
  } else if (category === "glass" && line.widthMm && line.heightMm) {
    unitCost = lookup.glassPerM2(line.code);
    if (unitCost == null) missing = true;
    else cost = line.qty * (line.widthMm / 1000) * (line.heightMm / 1000) * unitCost;
  } else if (category === "labour") {
    const area = LABOUR_AREA[line.code] ?? "fabrication";
    unitCost = lookup.labourPerHour(area);
    cost = (line.qty / 60) * unitCost;
  } else if (line.group === "edgework") {
    unitCost = markups.edgePolishPerM;
    cost = line.qty * unitCost;
    if (!unitCost) missing = true;
  }

  const sell = money(cost * markupFor(category, markups));
  return { line, category, unitCost, cost: money(cost), sell, missingPrice: missing };
}

/**
 * When extrusion_cost_basis is full_bars, replace cut-length aluminium cost
 * with the cost of the bars the optimiser opened, shared across the cuts
 * of that profile in proportion to cut length.
 */
export function allocateBarCosts(
  priced: PricedQuote,
  barCostByCode: Map<string, number>,
  markups: MarkupSettings,
): PricedQuote {
  const cutByCode = new Map<string, number>();
  for (const row of priced.lines) {
    if (row.category !== "aluminium" || !row.line.lengthMm) continue;
    cutByCode.set(row.line.code, (cutByCode.get(row.line.code) ?? 0) + row.line.qty * row.line.lengthMm);
  }
  const lines = priced.lines.map((row) => {
    const barCost = barCostByCode.get(row.line.code);
    if (row.category !== "aluminium" || barCost == null || !row.line.lengthMm) return row;
    const cut = cutByCode.get(row.line.code) ?? 0;
    if (cut <= 0) return row;
    const share = (row.line.qty * row.line.lengthMm) / cut;
    const cost = money(barCost * share);
    return { ...row, cost, sell: money(cost * markups.aluminium), missingPrice: false };
  });
  return totals(lines, priced.discountPct, markups.gst);
}

/**
 * Sell some items at a set price each instead of cost times markup,
 * for example the handrail wall bracket, which is priced against retail.
 */
export function applyFixedSell(priced: PricedQuote, sellEach: Record<string, number>, gstRate: number): PricedQuote {
  const lines = priced.lines.map((row) => {
    const each = sellEach[row.line.code];
    return each == null ? row : { ...row, sell: money(row.line.qty * each) };
  });
  return totals(lines, priced.discountPct, gstRate);
}

function totals(lines: PricedLine[], discountPct: number, gstRate: number): PricedQuote {
  const gross = money(lines.reduce((s, p) => s + p.sell, 0));
  const cost = money(lines.reduce((s, p) => s + p.cost, 0));
  const discountAmount = money(gross * discountPct);
  const nett = money(gross - discountAmount);
  const gst = money(nett * gstRate);
  return { lines, cost, gross, discountPct, discountAmount, nett, gst, total: money(nett + gst) };
}

function markupFor(category: LineCategory, markups: MarkupSettings): number {
  switch (category) {
    case "aluminium":
      return markups.aluminium;
    case "hardware":
      return markups.hardware;
    case "glass":
      return markups.glass;
    case "labour":
      return markups.labour;
    default:
      return 1;
  }
}
