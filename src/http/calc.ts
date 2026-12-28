import { capStockMm } from "../designer/unex";
import { optimiseCuts } from "../cutting";
import { getSystem } from "../designer/catalogue";
import { SEEDED_PARAMETERS } from "./seed-params";
import { design } from "../designer/engine";
import { parseSteps } from "../designer/stairs";
import type { DesignInput, DesignResult, SectionInput, SurfaceInput, SystemDef } from "../designer/types";
import { allocateBarCosts, priceBom, resolveDiscount, type MarkupSettings, type PricedQuote, type PriceLookup } from "../pricing";
import { many, one } from "./db";

export interface SettingsRow {
  gst: number;
  markup_aluminium: number;
  markup_hardware: number;
  markup_glass: number;
  markup_labour: number;
  max_discount: number;
  kerf_mm: number;
  min_offcut_mm: number;
  extrusion_cost_basis: string;
  edge_polish_per_m: number;
  quote_valid_days: number;
  xero_sales_account: string;
  deposit_pct: number;
}

interface SystemRow {
  definition_json: string;
}

export function markupsOf(settings: SettingsRow): MarkupSettings {
  return {
    aluminium: settings.markup_aluminium,
    hardware: settings.markup_hardware,
    glass: settings.markup_glass,
    labour: settings.markup_labour,
    gst: settings.gst,
    maxDiscount: settings.max_discount,
    edgePolishPerM: settings.edge_polish_per_m,
  };
}

export async function loadSettings(db: D1Database): Promise<SettingsRow> {
  const row = await one<SettingsRow>(db, "SELECT * FROM settings WHERE id = 1");
  if (!row) throw new Error("Settings row is missing. Apply migrations.");
  return row;
}

/**
 * Saved rows keep parameter edits. The rules come from the catalogue, so a
 * style saved before a formula change still calculates with the current rules.
 * Only real edits are kept: a row saved from the systems page lists them in
 * parameterEdits; an older row counts a value as edited only where it differs
 * from what migration 0003 seeded. Otherwise a catalogue change (for example a
 * Unex figure) would stay hidden behind the seeded copy.
 */
export function mergeStoredSystem(stored: SystemDef, known: SystemDef): SystemDef {
  const merged: SystemDef = {
    ...known,
    active: stored.active,
    parameters: { ...known.parameters },
    glassHeightByCap: known.glassHeightByCap ? { ...known.glassHeightByCap } : undefined,
  };
  const seed = SEEDED_PARAMETERS[known.code];
  const edits = stored.parameterEdits;
  const editedParam = (key: string, value: number) =>
    edits ? key in edits : !(seed && seed.parameters[key] === value);
  const applied: Record<string, number> = {};
  for (const [key, value] of Object.entries(edits ? edits : (stored.parameters ?? {}))) {
    if (key in merged.parameters && typeof value === "number" && Number.isFinite(value) && editedParam(key, value)) {
      merged.parameters[key] = value;
      applied[key] = value;
    }
  }
  merged.parameterEdits = applied;
  if (merged.glassHeightByCap && stored.glassHeightByCap) {
    for (const [key, value] of Object.entries(stored.glassHeightByCap)) {
      const seeded = seed?.glassHeightByCap?.[key] === value;
      if (key in merged.glassHeightByCap && typeof value === "number" && Number.isFinite(value) && !seeded) merged.glassHeightByCap[key] = value;
    }
  }
  return merged;
}

export async function loadSystem(db: D1Database, code: string): Promise<SystemDef> {
  const row = await one<SystemRow>(db, "SELECT definition_json FROM systems WHERE code = ?", code);
  const known = getSystem(code);
  if (row?.definition_json) {
    const parsed = JSON.parse(row.definition_json) as SystemDef;
    if (known && (!parsed.rules || parsed.rules.length === 0)) return known;
    if (known) return mergeStoredSystem(parsed, known);
    return parsed;
  }
  if (known) return known;
  return {
    code,
    name: code,
    family: "manual",
    active: true,
    completeness: "incomplete",
    postless: false,
    usesGlass: false,
    summary: "No rules for this code.",
    decisionNotes: "",
    sharedBlocks: [],
    defaults: {
      heightMm: 1000,
      gapMm: 0,
      fixing: "face",
      posts: 2,
      wallEnds: 0,
      plaMm: 0,
      capProfile: "",
      postProfile: "",
      glassCode: "",
      glassThicknessMm: 0,
      substrate: "concrete",
      finishGroup: "PC1",
    },
    parameters: {},
    rules: [],
  };
}

export async function buildLookup(db: D1Database): Promise<PriceLookup> {
  const profiles = await many<{ code: string; finish_group: string; cost_per_m: number | null }>(
    db,
    `SELECT p.code, pp.finish_group, pp.cost_per_m
     FROM profile_prices pp JOIN profiles p ON p.id = pp.profile_id
     WHERE pp.effective_to IS NULL OR pp.effective_to > date('now')`,
  );
  const byCode = new Map<string, Map<string, number>>();
  for (const row of profiles) {
    if (row.cost_per_m == null) continue;
    const finishes = byCode.get(row.code) ?? new Map<string, number>();
    finishes.set(row.finish_group, row.cost_per_m);
    byCode.set(row.code, finishes);
  }
  const components = await many<{ code: string; cost_each: number | null }>(
    db,
    `SELECT c.code, cp.cost_each FROM component_prices cp
     JOIN components c ON c.id = cp.component_id
     WHERE cp.effective_to IS NULL OR cp.effective_to > date('now')`,
  );
  const componentCost = new Map(components.filter((row) => row.cost_each != null).map((row) => [row.code, row.cost_each as number]));
  const fills = await many<{ code: string; cost_per_m2: number | null }>(
    db,
    "SELECT code, cost_per_m2 FROM fills WHERE unusable = 0",
  );
  const glassCost = new Map(fills.filter((row) => row.cost_per_m2 != null).map((row) => [row.code, row.cost_per_m2 as number]));
  const labour = await many<{ area: string; rate_per_hour: number }>(db, "SELECT area, rate_per_hour FROM labour_rates");
  const labourCost = new Map(labour.map((row) => [row.area, row.rate_per_hour]));

  return {
    extrusionPerM(code, finish) {
      const finishes = byCode.get(code);
      if (!finishes) return null;
      return finishes.get(finish) ?? finishes.get("LENGTH") ?? finishes.get("MILL") ?? null;
    },
    componentEach(code) {
      return componentCost.get(code) ?? null;
    },
    glassPerM2(code) {
      return glassCost.get(code) ?? null;
    },
    labourPerHour(area) {
      return labourCost.get(area) ?? labourCost.get("fabrication") ?? 0;
    },
  };
}

export async function priceDesign(
  db: D1Database,
  result: DesignResult,
  settings: SettingsRow,
  finishGroup: string,
  discountPct: number,
  manualSell: number | null,
): Promise<PricedQuote> {
  const lookup = await buildLookup(db);
  const markups = markupsOf(settings);
  const lines = [...result.lines];
  if (manualSell != null && manualSell > 0) {
    lines.push({
      group: "hardware",
      code: "MANUAL",
      description: "Manual price (entered as the sell price, no markup)",
      qty: 1,
      unit: "each",
      category: "other",
      notes: "Entered sell price. Use this for systems that do not calculate yet.",
    });
  }
  let priced = priceBom(lines, lookup, markups, discountPct, finishGroup);
  if (manualSell != null && manualSell > 0) {
    const manual = priced.lines.find((row) => row.line.code === "MANUAL");
    if (manual) {
      manual.cost = manualSell;
      manual.sell = manualSell;
      manual.unitCost = manualSell;
      manual.missingPrice = false;
    }
    const gross = round2(priced.lines.reduce((sum, row) => sum + row.sell, 0));
    const cost = round2(priced.lines.reduce((sum, row) => sum + row.cost, 0));
    const discountAmount = round2(gross * discountPct);
    const nett = round2(gross - discountAmount);
    const gst = round2(nett * settings.gst);
    priced = { lines: priced.lines, cost, gross, discountPct, discountAmount, nett, gst, total: round2(nett + gst) };
  }
  if (settings.extrusion_cost_basis === "full_bars") {
    const barCost = await barCostByCode(db, result, lookup, finishGroup, settings);
    priced = allocateBarCosts(priced, barCost, markups);
  }
  return priced;
}

async function barCostByCode(
  db: D1Database,
  result: DesignResult,
  lookup: PriceLookup,
  finishGroup: string,
  settings: SettingsRow,
): Promise<Map<string, number>> {
  const costs = new Map<string, number>();
  const groups = new Map<string, Array<{ lengthMm: number; qty: number }>>();
  for (const line of result.lines) {
    if (line.category !== "aluminium" || !line.lengthMm) continue;
    const list = groups.get(line.code) ?? [];
    list.push({ lengthMm: line.lengthMm, qty: line.qty });
    groups.set(line.code, list);
  }
  for (const [code, pieces] of groups) {
    const rate = lookup.extrusionPerM(code, finishGroup);
    if (rate == null) continue;
    const profile = await one<{ stock_length_mm: number }>(db, "SELECT stock_length_mm FROM profiles WHERE code = ?", code);
    const stock = profile?.stock_length_mm ?? capStockMm(code);
    const offcuts = await many<{ id: number; length_mm: number }>(
      db,
      "SELECT id, length_mm FROM offcuts WHERE profile_code = ? AND status = 'available' ORDER BY length_mm",
      code,
    );
    const plan = optimiseCuts({
      stockLengthMm: stock,
      kerfMm: settings.kerf_mm,
      minOffcutMm: settings.min_offcut_mm,
      offcuts: offcuts.map((row) => ({ id: row.id, lengthMm: row.length_mm })),
      pieces,
    });
    const bars = plan.bars.filter((bar) => bar.source === "bar").length;
    costs.set(code, round2(bars * (stock / 1000) * rate));
  }
  return costs;
}

export function parseDesignForm(body: Record<string, string>): { input: DesignInput; description: string; manualSell: number | null; error?: string } {
  const sections: SectionInput[] = [];
  for (let i = 0; i < 16; i += 1) {
    const prefix = `s${i}_`;
    const kind = body[prefix + "kind"];
    const present = kind != null || body[prefix + "length"] != null || body[prefix + "steps"] != null || body[prefix + "pitch_entry"] != null;
    if (!present) continue;
    const typedEntry = body[prefix + "pitch_entry"];
    const surfaceMode = kind !== "flat" && (typedEntry === "each_step" || typedEntry === "rise_going") ? typedEntry : null;
    const entry = kind === "flat" ? "angle" : typedEntry === "steps" ? "steps" : "angle";
    const section: SectionInput = {
      lengthMm: num(body[prefix + "length"]),
      lengthKind: kind === "flat" ? "horizontal" : body[prefix + "length_kind"] === "horizontal" ? "horizontal" : "slope",
      pitchEntry: entry,
      pitchDeg: kind === "flat" ? 0 : signedPitch(body[prefix + "pitch"], body[prefix + "down"]),
      descends: kind !== "flat" && descends(body[prefix + "pitch"], body[prefix + "down"]),
      stepCount: kind === "flat" ? 0 : num(body[prefix + "steps"]),
      riserMm: kind === "flat" ? 0 : num(body[prefix + "riser"]),
      treadMm: kind === "flat" ? 0 : num(body[prefix + "tread"]),
      transitionAfter: body[prefix + "transition"] === "mitre" ? "mitre" : "post",
      cornerAfter: ["1", "left", "right"].includes(body[prefix + "corner"] ?? ""),
      measure: measureOf(body[prefix + "measure"]),
    };
    if (entry === "angle" && !surfaceMode) {
      section.stepCount = 0;
      section.riserMm = 0;
      section.treadMm = 0;
    }
    if (kind === "flat" && body[prefix + "top_rake"] === "1") section.topRake = true;
    const cornerDeg = num(body[prefix + "corner_deg"]);
    if (section.cornerAfter && cornerDeg > 0 && Math.abs(cornerDeg - 90) > 0.01) section.cornerDeg = cornerDeg;
    const cornerTurn = body[prefix + "corner"];
    if (cornerTurn === "left" || cornerTurn === "right") section.cornerTurn = cornerTurn;
    if (section.cornerAfter && body[prefix + "corner_through"] === "next") section.cornerThrough = "next";
    if (surfaceMode === "each_step") {
      section.surface = { mode: "each_step", steps: parseSteps(body[prefix + "each"] ?? "") };
    } else if (surfaceMode === "rise_going") {
      const count = num(body[prefix + "rg_steps"]);
      section.surface = {
        mode: "rise_going",
        riseMm: num(body[prefix + "total_rise"]),
        goingMm: num(body[prefix + "total_going"]),
        ...(count > 0 ? { stepCount: count } : {}),
      };
    }
    const widths = (body[prefix + "widths"] ?? "")
      .split(",")
      .map((part) => Number(part.trim()))
      .filter((value) => value > 0);
    if (widths.length) section.bayWidthsMm = widths;
    const bays = body[prefix + "bays"]?.trim();
    if (bays && !section.bayWidthsMm) section.bays = num(bays);
    if (section.surface ? surfaceHasSize(section.surface) : entry === "steps" ? (section.stepCount ?? 0) > 0 : section.lengthMm > 0) sections.push(section);
  }
  if (sections.length === 0) {
    return { input: blankInput(), description: "", manualSell: null, error: "Add a length, or the number of steps with a riser and tread." };
  }
  const input: DesignInput = {
    heightMm: num(body.height) || 1000,
    sides: body.sides === "2" ? 2 : 1,
    loadingClass: (["N07", "N03R", "NPF", "N15", "N20", "N30"] as const).find((name) => name === body.loading_class),
    windSpeedMs: num(body.wind_speed) || undefined,
    fixingSpec: (body.fixing_spec ?? "").trim() || undefined,
    fixingDetail: (body.fixing_detail ?? "").trim() || undefined,
    heightDatum: body.height_to === "cap" ? "cap" : "post",
    baseAbovePitchMm: (body.base_above ?? "").trim() ? num(body.base_above) : 0,
    fixing: body.fixing === "top" ? "top" : "face",
    substrate: body.substrate || "concrete",
    posts: Math.max(0, num(body.posts)),
    wallEnds: Math.max(0, num(body.wall_ends)),
    gapMm: num(body.gap),
    plaMm: num(body.pla),
    capProfile: (body.cap || "").trim(),
    postProfile: (body.post || "").trim(),
    glassCode: (body.glass || "").trim(),
    glassThicknessMm: num(body.thickness),
    glassLaminated: body.laminated === "1",
    glassInterlayer: body.interlayer || "none",
    sideRail: body.side_rail === "1",
    finishGroup: body.finish || "PC1",
    occupancy: "housing",
    childrenPresent: true,
    slatCode: body.slat_code === "STH" ? "STH" : body.slat_code === "SAF" ? "SAF" : undefined,
    slatAxis: body.slat_axis === "vertical" ? "vertical" : body.slat_axis === "horizontal" ? "horizontal" : undefined,
    colourName: body.colour || "",
    edgework: body.edgework || "flat polish",
    sections,
    holes: parseHoles(body.holes || ""),
    cutouts: parseCutouts(body.cutouts || ""),
    startEnd: endOf(body.start_end),
    finishEnd: endOf(body.finish_end),
  };
  if (body.start_end === "run") input.startOnRun = true;
  if (body.finish_end === "run") input.finishOnRun = true;
  if (body.start_end === "flush") input.startCapFlush = true;
  if (body.finish_end === "flush") input.finishCapFlush = true;
  const turned = [...new Set((body.turned_posts ?? "").match(/\d+/g)?.map(Number) ?? [])].filter((p) => p > 0).sort((a, b) => a - b);
  if (turned.length) input.turnedPosts = turned;
  if (body.start_end === "stair") input.startStairHere = true;
  if (body.finish_end === "stair") input.finishStairHere = true;
  if ((input.startOnRun || input.finishOnRun) && num(body.landing_run_height) > 0) input.landingRunHeightMm = num(body.landing_run_height);
  if ((body.wall_setoff ?? "").trim()) input.wallSetoffMm = num(body.wall_setoff);
  if ((body.building_clearance ?? "").trim()) input.buildingEndClearanceMm = num(body.building_clearance);
  if ((body.decking ?? "").trim()) input.deckingMm = num(body.decking);
  if ((body.joist ?? "").trim()) input.joistMm = num(body.joist);
  if ((body.channel_packing ?? "").trim()) input.channelPackingMm = Math.max(0, num(body.channel_packing));
  if (body.channel_epdm === "washer") input.channelEpdm = "washer";
  if ((body.plate_clearance ?? "").trim()) input.plateClearanceMm = num(body.plate_clearance);
  if (num(body.set_back) > 0) input.setBackMm = num(body.set_back);
  if ((body.underspace ?? "").trim()) input.underspaceMm = num(body.underspace);
  if ((body.bottom_deduct ?? "").trim()) input.bottomDeductMm = num(body.bottom_deduct);
  if ((body.inner_deduct ?? "").trim()) input.innerDeductMm = num(body.inner_deduct);
  if ((body.plate ?? "").trim()) input.basePlateOverride = body.plate.trim();
  const manualRaw = body.manual_sell?.trim();
  const manualSell = manualRaw ? num(manualRaw) : null;
  return { input, description: (body.description || "").trim(), manualSell };
}

function surfaceHasSize(surface: SurfaceInput): boolean {
  if (surface.mode === "each_step") return (surface.steps ?? []).length > 0;
  return (surface.riseMm ?? 0) > 0 && (surface.goingMm ?? 0) > 0;
}

function parseHoles(text: string): DesignInput["holes"] {
  const holes = [];
  for (const line of text.split("\n")) {
    const [x, y, d] = line.split(",").map((part) => Number(part.trim()));
    if (x && y && d) holes.push({ xMm: x, yMm: y, diameterMm: d });
  }
  return holes;
}

function parseCutouts(text: string): DesignInput["cutouts"] {
  const cutouts = [];
  for (const line of text.split("\n")) {
    const [x, y, w, h] = line.split(",").map((part) => Number(part.trim()));
    if ([x, y, w, h].every((n) => Number.isFinite(n) && n !== 0)) cutouts.push({ xMm: x!, yMm: y!, widthMm: w!, heightMm: h! });
  }
  return cutouts;
}

function measureOf(value: string | undefined): DesignInput["sections"][number]["measure"] {
  if (value === "post_face" || value === "plate_edge" || value === "wall_face" || value === "wall_to_wall" || value === "deck_edge" || value === "centres") return value;
  return undefined;
}

function endOf(value: string | undefined): DesignInput["startEnd"] {
  if (value === "run") return "corner";
  if (value === "stair" || value === "flush") return "post";
  if (value === "post" || value === "wall" || value === "building" || value === "corner" || value === "existing" || value === "open" || value === "edge") return value;
  return undefined;
}

function descends(pitch: string | undefined, down: string | undefined): boolean {
  if (down === "1") return true;
  if (down === "0") return false;
  return num(pitch) < 0;
}

function signedPitch(pitch: string | undefined, down: string | undefined): number {
  const magnitude = Math.abs(num(pitch));
  return descends(pitch, down) ? -magnitude : magnitude;
}

function num(value: string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function blankInput(): DesignInput {
  return {
    heightMm: 1000,
    fixing: "top",
    substrate: "concrete",
    posts: 2,
    wallEnds: 0,
    gapMm: 115,
    plaMm: 0,
    capProfile: "",
    postProfile: "",
    glassCode: "",
    glassThicknessMm: 0,
    glassLaminated: false,
    glassInterlayer: "none",
    finishGroup: "PC1",
    occupancy: "housing",
    childrenPresent: true,
    edgework: "flat polish",
    sections: [{ lengthMm: 0 }],
  };
}

export function designItem(system: SystemDef, input: DesignInput): DesignResult {
  return design(system, input);
}

export { resolveDiscount };
