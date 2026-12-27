import type { CapProfile, SystemBuild, SystemDef } from "./types";

/**
 * Clip-on top caps from the public Unex extrusion pages.
 * A cap is offered only when its insert list includes the style's inner rail.
 * Stock lengths are the price-book bar lengths, not a copied cutting table.
 */
const CAPS: CapProfile[] = [
  { code: "ART", label: "ART square", stockMm: 10000, inserts: ["DRI2", "DRH", "PZT"] },
  { code: "PRR", label: "PRR rectangular (phasing out, use VRR)", stockMm: 6000, inserts: ["DRI2", "DRH", "PZT"] },
  { code: "VRE", label: "VRE elliptical", stockMm: 6000, inserts: ["DRI2", "DRH", "PZT"] },
  { code: "VRR", label: "VRR rectangular", stockMm: 6000, inserts: ["DRI2", "DRH", "PZT", "CRF"] },
  { code: "VRT", label: "VRT outer", stockMm: 6000, inserts: ["DRI2", "DRH", "DZT3"] },
  { code: "CRT", label: "CRT postless outer", stockMm: 6000, inserts: ["CRH"] },
  { code: "DRO", label: "DRO offset", stockMm: 6000, inserts: ["DRS"] },
  { code: "HRT", label: "HRT Extreme X1500", stockMm: 6000, inserts: ["HRZ"] },
  { code: "ERT", label: "ERT Extreme X3000", stockMm: 6000, inserts: ["ERZ"] },
  // Opus S25, slots over the glass with no inner rail. Opus Section 2 p17: 5800 lengths.
  { code: "S25", label: "S25 stainless link rail (Opus)", stockMm: 5800, inserts: ["GLASS"] },
];

export function capsForInsert(inserts: string[]): CapProfile[] {
  return CAPS.filter((cap) => cap.inserts.some((insert) => inserts.includes(insert)));
}

export function capStockMm(code: string): number {
  return CAPS.find((cap) => cap.code === code)?.stockMm ?? 6000;
}

const SQUARE = ["VPM2", "VPH2", "VPE"];
const GLASS_SQUARE = ["VPC", "VPE2", "VPH2", "VPM2"];
const RECESS = ["APS2", "APE2", "APQ2"];

const FIX_FRAMED = [
  "Top fix: dry or wet timber on 65 or 90 mm joists, concrete or masonry with epoxy anchors, or steel.",
  "Side fix: screws or bolts into a 90 or 135 mm edge joist, or epoxy anchors into concrete or masonry. DKG2 is the gutter-bracket side fix.",
  "The bay cannot be longer than the shorter of the style span and the fixing-spec span.",
];

function build(partial: SystemBuild): SystemBuild {
  return partial;
}

export const UNEX_BUILD: Record<string, SystemBuild> = {
  ascot: build({
    manual: "NZBAL-A13.1",
    insert: "DRI2",
    insertByCap: { ART: "DRI2 or DRH", PRR: "DRI2 or DRH", VRE: "DRI2 or DRH", VRR: "DRI2 or DRH", VRT: "DRI2 or DRH" },
    caps: capsForInsert(["DRI2", "DRH"]),
    capCut: "run",
    bottom: "VRL3",
    posts: SQUARE,
    infill: "DTS3 up to 1100 mm. DTH at 1200 mm when the barrier stops a fall.",
    residentialSpanMm: { VPM2: [990, 900, 740], VPH2: [1250, 1130, 930], VPE: [1500, 1360, 1110] },
    fixings: FIX_FRAMED,
    unknown: [
      "Baluster headroom of 23 mm is the remainder on quote 13158 (1000 − 68 − 24 − 885). It is not a labeled profile size.",
      "TR 1009, 1049, 39, 79 and POST 1004 are on the V6 sheet and are not reproduced as drill marks.",
      "A free end still overhangs the post by 25 mm. That is waiting on Matt.",
      "Crowd classes C1/C2, C5 and D are outside this sheet. Those jobs are Extreme.",
    ],
  }),
  windsor: build({
    manual: "NZBAL-A13.1",
    insert: "DRH",
    caps: capsForInsert(["DRH"]),
    capCut: "section",
    bottom: "VRL3",
    mid: "VRL2 with a DIA insert",
    posts: SQUARE,
    infill: "DTS3. The sheet does not switch Windsor to DTH at 1200 mm.",
    residentialSpanMm: { VPM2: [990, 900, 740], VPH2: [1250, 1130, 930], VPE: [1410, 1360, 1110] },
    fixings: FIX_FRAMED,
    unknown: [
      "The VD.05 height tables are for level runs on 12 mm base plates. Balusters on a slope are marked HOLD.",
      "The sheet names VRL2 and DIA. The price list has VRL3 and DIAP, so those are priced: VRL3 PU lower, plain VRL3 mid.",
      "The cap is still one length per section. It is not yet cut to each DRH piece.",
    ],
  }),
  "safa-slat": build({
    manual: "NZBAL-A13.1",
    insert: "DRH",
    caps: capsForInsert(["DRH"]),
    capCut: "section",
    posts: RECESS,
    infill: "SAF slat on an AIA insert. Published gap between slats is 0 to 15 mm.",
    residentialSpanMm: { APS2: [1280, 1150, 1040], APE2: [1280, 1280, 1280] },
    fixings: FIX_FRAMED,
    unknown: [
      "Spans above are the low-wind residential figures. Higher design wind speeds shorten them, and the designer does not ask for wind speed yet.",
      "The sheet's posts are APS2 and APE2, with APQ2 at corners. The quote still offers VPH2.",
      "Horizontal slat screw count and the kerf between pieces are not in the style span table.",
    ],
  }),
  keston: build({
    manual: "NZBAL-A13.1",
    insert: "CRF",
    caps: capsForInsert(["CRF"]),
    capCut: "section",
    bottom: "VRW with an AIW insert",
    posts: SQUARE,
    infill: "DTF2 fins",
    residentialSpanMm: { VPM2: [990, 900, 740], VPH2: [1250, 1130, 930], VPE: [1500, 1360, 1110] },
    fixings: FIX_FRAMED,
    unknown: [
      "Fin cut length is not in the span table, so the quote still does not cut fin bars.",
      "Only VRR is published on this style. Other caps that fit DRI2 are not listed for Keston.",
    ],
  }),
  hampton: build({
    manual: "NZBAL-A13.1",
    insert: "CRF",
    caps: capsForInsert(["CRF"]),
    capCut: "section",
    bottom: "VRL3 with AIR2, top fixed. Side fixed uses CRF and VRR as the lower pair.",
    posts: SQUARE,
    infill: "SAF used as a fin",
    fixings: ["Separate top-fix and side-fix style sheets. The same framed fixing families apply."],
    unknown: ["Span table was not loaded. Hampton is not a current BCL quote."],
  }),
  henley: build({
    manual: "NZBAL-A13.1",
    insert: "DRS",
    caps: capsForInsert(["DRS"]),
    capCut: "section",
    bottom: "DRS",
    posts: ["VPH2", "VPE"],
    infill: "Split DRS rails on the infill panels",
    fixings: FIX_FRAMED,
    unknown: ["Span table was not loaded. Henley is not a current BCL quote."],
  }),
  extreme: build({
    manual: "EX-BA.01",
    insert: "HRZ",
    insertByCap: { ERT: "ERZ" },
    caps: capsForInsert(["HRZ", "ERZ"]),
    capCut: "section",
    bottom: "ARN",
    posts: ["HPH", "HPU2", "EPE", "EPU2"],
    infill: "DTH balusters, 98 apart at the most",
    fixings: ["Top fix to concrete or steel. Side fix to concrete, steel, or timber with an EKT fascia plate."],
    unknown: ["AIA length in a recess post with balusters is not given. Full height is assumed.", "Labour is a placeholder at the Ascot rates."],
  }),
  "extreme-glass": build({
    manual: "EX-BA.01",
    insert: "HRZ",
    insertByCap: { ERT: "ERZ" },
    caps: capsForInsert(["HRZ", "ERZ"]),
    capCut: "section",
    bottom: "ARN",
    posts: ["HPU2", "EPU2"],
    infill: "8 mm toughened glass, held on 4 edges",
    fixings: ["Top fix to concrete or steel. Side fix to concrete, steel, or timber with an EKT fascia plate."],
    unknown: ["Labour is a placeholder at the Avon rates."],
  }),
  avon: build({
    manual: "NZBAL-B13.1",
    insert: "PZT",
    insertByCap: { VRT: "DZT3" },
    caps: capsForInsert(["PZT", "DZT3"]),
    capCut: "section",
    bottom: "VRL3",
    posts: GLASS_SQUARE,
    infill: "Toughened glass. Thickness comes from the wind and height table, not from a single default.",
    residentialSpanMm: { VPM2: [990, 900, 740], VPH2: [1250, 1130, 930], VPE: [1500, 1360, 1110] },
    fixings: FIX_FRAMED,
    unknown: [
      "Those spans are the low-wind end of the glass table. Wind speed columns reduce them, and the designer does not ask for wind speed.",
      "The sheet does not print a glass height deduction. The quote still uses the V6 drops: PRR 86, VRE 105, VRR 119.",
      "The cap is still one length per section, 20 mm short at each outer end. It is not yet matched to each PZT piece.",
    ],
  }),
  camden: build({
    manual: "NZBAL-B13.1",
    insert: "DRH",
    caps: capsForInsert(["DRH"]),
    capCut: "section",
    bottom: "VRL3",
    posts: GLASS_SQUARE,
    infill: "Toughened glass with a gap under the top rail",
    fixings: FIX_FRAMED,
    unknown: ["Span and glass-thickness tables were not loaded into the quote. Camden is inactive."],
  }),
  spectra: build({
    manual: "NZBAL-B13.1",
    insert: "DRH",
    caps: capsForInsert(["DRH"]),
    capCut: "section",
    posts: RECESS,
    infill: "Toughened glass, recessed into the posts, with a gap under the top rail",
    fixings: FIX_FRAMED,
    unknown: [
      "DRH length still reuses the glazing-rail end formula.",
      "Fabrication and install minutes are Avon placeholders.",
      "The cap is still one length per section.",
    ],
  }),
  siena: build({
    manual: "NZBAL-B13.1",
    insert: "PZT",
    insertByCap: { VRT: "DZT3" },
    caps: capsForInsert(["PZT", "DZT3"]),
    capCut: "section",
    posts: RECESS,
    infill: "Toughened glass running up into the top rail, held with bubble rubber",
    fixings: FIX_FRAMED,
    unknown: [
      "Glass height is still the V6 drop of 86 mm.",
      "The cap is still one length per section, not each PZT piece.",
    ],
  }),
  finline: build({
    manual: "NZBAL-E13.0",
    insert: "CRH",
    caps: capsForInsert(["CRH"]),
    capCut: "section",
    posts: ["APQ2 at a free end"],
    infill: "CTL fins. CSL 40 x 12 solid fins at a free end: none at 1000 mm, two at 1100 mm, four at 1200 mm.",
    residentialSpanMm: { CTL: [110, 100, 75] },
    fixings: ["Side fix only, into the framed side-fix specifications. Channel is CBC inside and CFC outside."],
    unknown: ["The quote does not add the solid CSL fins at a free end."],
  }),
  topline: build({
    manual: "NZBAL-E13.0",
    insert: "CRH",
    caps: capsForInsert(["CRH"]),
    capCut: "section",
    infill: "CTL fins on a CBB75 or CBB90 mounting rail. Same solid-fin rule as Finline at a free end.",
    posts: [],
    residentialSpanMm: { CTL: [110, 100, 75] },
    fixings: ["Top fix only. The mounting rail and the packer depend on the fixing detail."],
    unknown: ["Labour is a placeholder at the Finline per-fin rates.", "Wet timber (TASG on the coach screws) is not a separate choice."],
  }),
  vetro: build({
    manual: "NZBAL-C13.1",
    insert: "",
    caps: [],
    capCut: "none",
    posts: RECESS,
    infill: "Glass in the post recesses. No top rail.",
    fixings: ["Top fix and side fix. Face fix on a double joist uses a base plate; other face fix does not."],
    unknown: [
      "The VRE side rail (AS.35.08S) is in the parts, with its lengths on HOLD. The LRR side rail (AS.35.14S, LRWN8) is not generated: its bracket height and post centres are not on the pages we have.",
    ],
  }),
  panorama: build({
    manual: "NZBAL-D13.1",
    insert: "PZT",
    caps: [...capsForInsert(["GLASS"]), ...capsForInsert(["PZT"]).filter((cap) => ["VRE", "ART", "PRR"].includes(cap.code))],
    capCut: "section",
    posts: [],
    infill: "Glass clamped in an AZS3 side channel. No posts. SentryGlas when there is no rail, toughened with a top or side rail.",
    fixings: [
      "Side fix. Clamps are double-fixed to timber and centre-fixed to concrete, masonry or steel.",
      "Glass thickness picks the clamp: 12, 13.52, 14.28, 15 or 16.28 mm.",
    ],
    unknown: [
      "There is no Unex height page for the side rail, or for ART and PRR top rails. Those glass heights are on HOLD.",
      "How far the glass goes up into the Opus S25 link rail is not published, so its glass height is on HOLD. Its bracket and corner sizes are not known either.",
      "Corners and slopes are on HOLD.",
    ],
  }),
  metropolis: build({
    manual: "NZBAL-D13.1",
    insert: "PZT",
    caps: capsForInsert(["PZT"]),
    capCut: "section",
    posts: [],
    infill: "Glass in a top-fixed AZM2 channel. A VRR cap is optional. Q25 and Q40 are glass top rails, not clip-on caps.",
    fixings: ["Top-fixed channel."],
    unknown: ["Span table was not loaded. Metropolis is inactive. Q25 and Q40 are not in the cap list."],
  }),
};

export function capsForSystem(system: SystemDef): CapProfile[] {
  return system.build?.caps ?? [];
}
