// Sales sketches only. Nothing from this module is a manufacturing design.
export const catalogue: Record<string, string[]> = {
  "Aluminium balustrades": [
    "Ascot",
    "Windsor",
    "Finline",
    "Topline",
    "Safa-Slat",
    "Keston",
    "Extreme",
    "DuraPanel Delta",
    "DuraPanel Vecta",
    "DuraPanel Polo",
    "DuraPanel Axis",
    "DuraPanel Titan",
    "DuraPanel Delta 35",
    "ModePanel Arc",
    "PicketPanel Atlas",
    "PicketPanel Juno",
    "PicketPanel Opus",
    "PicketPanel Rondo",
    "PicketPanel Forte",
    "Custom aluminium"
  ],
  "Glass balustrades": [
    "Panorama",
    "Arena-Points · 50 mm discs",
    "Edgetec mini posts",
    "Mini posts · top fix",
    "Mini posts · face fix",
    "Siena",
    "Spectra",
    "Avon",
    "Vetro",
    "Frameless glass",
    "Semi-frameless glass",
    "Framed glass",
    "Custom glass"
  ],
  "Fencing": [
    "DuraPanel Delta",
    "DuraPanel Vecta",
    "DuraPanel Polo",
    "DuraPanel Axis",
    "DuraPanel Titan",
    "DuraPanel Delta 35",
    "ModePanel Arc",
    "PicketPanel Atlas",
    "PicketPanel Juno",
    "PicketPanel Opus",
    "PicketPanel Rondo",
    "PicketPanel Forte",
    "SleekWall Slat · horizontal",
    "SleekWall Slat · vertical",
    "SleekWall Solid",
    "ColourPanel Classic",
    "ColourPanel Slat Top",
    "ColourSlat",
    "SmartWall Horizontal",
    "SmartWall Vertical",
    "Assure",
    "Custom fencing"
  ],
  "Pool fencing": [
    "Mini post glass",
    "Frameless glass",
    "Semi-frameless glass",
    "Spectra",
    "Finline",
    "Ascot",
    "DuraPanel Delta",
    "DuraPanel Vecta",
    "DuraPanel Polo",
    "DuraPanel Axis",
    "DuraPanel Delta 35",
    "ModePanel Arc",
    "Custom pool fence"
  ],
  "Handrails": [
    "Wall mounted",
    "Post mounted",
    "Stair handrail",
    "Double handrail",
    "Curved handrail",
    "Stainless steel",
    "Aluminium",
    "Custom handrail"
  ],
  "Privacy screens": [
    "Safa-Slat",
    "SleekWall Slat · horizontal",
    "SleekWall Slat · vertical",
    "SleekWall Solid",
    "Frosted glass",
    "Louvres",
    "Custom screen"
  ],
  "Gates": [
    "Pedestrian gate",
    "Driveway gate",
    "Double swing gate",
    "Sliding gate",
    "Glass pool gate",
    "Aluminium pool gate",
    "Custom gate"
  ],
  "Heat pump covers": [
    "AirScreen Louvre",
    "AirScreen Slat",
    "Custom cover"
  ],
  "Services & extras": [
    "Site measure",
    "Design",
    "Fabrication",
    "Installation",
    "Delivery",
    "Removal & disposal",
    "Hardware",
    "Powder coating",
    "Glazing",
    "Labour",
    "Custom item or service"
  ],
  "No product": [
    "House wall",
    "Open edge"
  ]
};
export const coverSizes = {
  "Small": [
    1025,
    425,
    725
  ],
  "Small Plus": [
    1025,
    425,
    875
  ],
  "Medium": [
    1100,
    500,
    875
  ],
  "Medium Plus": [
    1100,
    500,
    1025
  ],
  "Medium Extra": [
    1100,
    500,
    1175
  ],
  "Large": [
    1175,
    500,
    1475
  ]
};
export const sideNames = ["Front", "Right", "Back", "Left"];
export type Rate = number | null;
type Edge = {
  family: string; style: string; unit: string; rate: Rate;
  gate: string; width: number; gateRate: Rate;
  // Distance from the start of this edge to the gate opening, centred when omitted.
  offset?: number;
};
export type Area = {
  kind: string; name: string; colour: string; note: string; finish: string;
  x: number; y: number; z: number; w: number; d: number; h: number;
  rise: number; angle: number; qty: number; edges: Edge[];
  railSide?: "near" | "far" | "both";
  stairBasis?: "going" | "rake";
  // A record of the measurement used to resolve integer going and rise.
  pitch?: number;
};
export type Layout = { areas: Area[] };
type Sale = {
  description: string; unit: string; quantity: number; rate: Rate;
  gross: Rate; nett: Rate; gst: Rate; total: Rate;
};
export type Snapshot = {
  layout: Layout; lines: Sale[]; missing: number; discount: number; tax: number;
  gross: number; nett: number; gst: number; total: number;
};

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Check the dimensions, price or product selection.");
}
function range(value: number, min: number, max: number) {
  check(Number.isSafeInteger(value) && value >= min && value <= max);
}
function rate(value: Rate) {
  check(value === null || (Number.isFinite(value) && value > 0 && value <= 9999999 &&
    Math.abs(Math.round(value * 100) - value * 100) < 0.000001));
}
function round(n: number) { return Math.round((n + Number.EPSILON) * 100) / 100; }

// Rebuild quantities and prices from the dimensions on the server. Blank rates
// stay null, even for a partially priced job. Discounts apply once per line.
export function priceLayout(layout: Layout, discount: number, tax: number): Snapshot {
  check(layout && Array.isArray(layout.areas) && layout.areas.length <= 60);
  check(discount >= 0 && discount <= 1 && tax >= 0 && tax <= 1);
  const lines: Sale[] = [];
  function add(description: string, unit: string, quantity: number, price: Rate) {
    const gross = price === null ? null : round(quantity * price);
    const nett = gross === null ? null : round(gross - round(gross * discount));
    const gst = nett === null ? null : round(nett * tax);
    const total = nett === null || gst === null ? null : round(nett + gst);
    lines.push({ description, unit, quantity, rate: price, gross, nett, gst, total });
  }
  for (const a of layout.areas) {
    check(a && ["deck","pool","run","stairs","cover","gate","extra"].includes(a.kind));
    check([a.name,a.note,a.finish,a.colour].every(s => typeof s === "string" && s.length <= 160));
    check(a.name.trim() && a.name.length <= 60 && /^#[a-f0-9]{6}$/i.test(a.colour));
    for (const n of [a.x,a.y,a.z]) range(n,-500000,500000);
    for (const n of [a.w,a.h,a.d]) range(n,100,100000);
    range(a.rise,-20000,20000);
    check(Number.isFinite(a.angle) && Math.abs(a.angle) <= 360 && Math.abs(Math.round(a.angle*100)-a.angle*100)<1e-6);
    if (a.railSide !== undefined) check(a.kind==="stairs" && ["near","far","both"].includes(a.railSide));
    if (a.stairBasis !== undefined) check(a.kind==="stairs" && ["going","rake"].includes(a.stairBasis));
    if (a.pitch !== undefined) check(a.kind==="stairs" && Number.isFinite(a.pitch) && a.pitch>=0 && a.pitch<90 &&
      Math.abs(a.pitch - Math.atan2(Math.abs(a.rise),a.w)*180/Math.PI) <= 0.5);
    range(a.qty,1,999);
    const perimeter = a.kind === "deck" || a.kind === "pool";
    check(Array.isArray(a.edges) && a.edges.length === (perimeter ? 4 : 1));
    for (const [i,e] of a.edges.entries()) {
      check(typeof e.family === "string" && Object.hasOwn(catalogue,e.family) && catalogue[e.family].includes(e.style));
      const grouped: Record<string,string> = { cover: "Heat pump covers", gate: "Gates", extra: "Services & extras" };
      if (grouped[a.kind]) check(grouped[a.kind] === e.family);
      else check(!Object.values(grouped).includes(e.family));
      check(e.family !== "No product" || perimeter);
      rate(e.rate);
      rate(e.gateRate);
      range(e.width,100,20000);
      const span = a.kind === "stairs" ? Math.round(Math.hypot(a.w, a.rise)) : (i%2 ? a.d : a.w);
      check(!e.gate ? e.gate === "" : catalogue.Gates.includes(e.gate) && e.width < span &&
        !grouped[a.kind] && a.kind !== "stairs" && !["Handrails","No product"].includes(e.family));
      if (e.offset !== undefined) {
        check(!!e.gate);
        range(e.offset, 0, span - e.width);
      }
      if (e.family === "No product") continue;
      const length = span - (e.gate ? e.width : 0);
      const units = a.kind === "extra" ? ["each","hour","job","m","m²"] :
        grouped[a.kind] ? ["each","job"] : ["m","m²","job"];
      check(units.includes(e.unit));
      const factor = a.kind==="stairs" && a.railSide==="both" ? 2 : 1;
      const quantity = e.unit === "job" ? 1 : grouped[a.kind] ? a.qty :
        e.unit === "m²" ? length * factor * a.h / 1e6 : length * factor / 1000;
      const position = a.name + (perimeter ? " / " + sideNames[i] : "");
      const size = a.kind === "cover" ? [a.w,a.d,a.h].join(" × ") + " mm" :
        a.kind === "extra" ? "" : length + " × " + a.h + " mm";
      const stair = a.kind==="stairs" ? [a.w+" mm going",Math.abs(a.rise)+" mm "+(a.rise<0?"down":"up"),
        (a.pitch ?? Math.atan2(Math.abs(a.rise),a.w)*180/Math.PI).toFixed(2)+"°",factor===2?"both sides":a.railSide==="far"?"far side":"near side"].join(" · ") : "";
      add([position,e.style,size,stair,a.kind === "extra" ? "" : a.finish,a.note].filter(Boolean).join(" · "),e.unit,quantity,e.rate);
      if (e.gate) add(position + " · " + e.gate + " · " + e.width + " mm", "each",1,e.gateRate);
    }
  }
  const sum = (key: "gross"|"nett"|"gst"|"total") => round(lines.reduce((n,l) => n + (l[key] ?? 0), 0));
  return { layout, discount, tax, lines, missing: lines.filter(l => l.rate === null).length,
    gross: sum("gross"), nett: sum("nett"), gst: sum("gst"), total: sum("total") };
}
