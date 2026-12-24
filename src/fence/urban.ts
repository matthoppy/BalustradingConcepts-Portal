import type { FenceRangeDef } from "./engine";

/**
 * Urban Group fencing (24 Dec 2026). Sizes are from the printed brochure Matt photographed,
 * checked against Urban's spec sheets, data sheets and PS1s on urbangroup.co.nz. Copies are in
 * the project files under fencing/urban-group.
 *
 * Post centres for a pool or balustrade are only entered where Urban publishes them:
 * - StabiFence Classic: PS1 055-193, 13 Jul 2026. Fresno: PS1 055-170, 16 Jun 2026.
 *   Both give shorter centres for base plated posts than for posts in the ground.
 * - The aluminium panels: the data sheets, which say F4 without naming the load. That covers the
 *   lightest barrier load (0.35 kN/m) at least, so decks (0.75) stay off until the aluminium PS1 is here.
 * Where Urban only says "yes" with no centres, or its own documents disagree, `notRated` says why.
 */
const DECK_NEEDS_PS1 =
  "can't go on a deck yet. Urban's data sheet gives F4 centres but not the load, so decks (0.75 kN/m) have to wait for their aluminium PS1";
const DATA_SHEET_CENTRES =
  "These centres are from Urban's data sheet, which has no separate figure for base plated posts. Their other PS1s bring plated posts in by a third or more, so get the aluminium PS1 before you quote or build a pool fence or balustrade.";
const DATA_SHEET_WIND = "Up to Very High wind zones (2023 data sheet)";
/** Plain fences are sold at full panel centres, but the 2026 PS1 brings pool fences of the same board in closer. */
const SOLID_FENCE_NOTES = {
  1600: "Urban sells this as a plain fence at full panel centres, but their 2026 PS1 brings a 1600 pool fence in to 1400. Ask which wind zone full centres are good for.",
  1800: "Urban sells this as a plain fence at full panel centres, but their 2026 PS1 brings an 1800 pool fence in to 937. Ask which wind zone full centres are good for.",
  2000: "Urban sells this as a plain fence at full panel centres, but their 2026 PS1 brings an 1800 pool fence in to 937. Ask which wind zone full centres are good for.",
};
const PS1_SCHEDULE =
  "The PS1 schedule lists Assure HD and Secura drawings instead of this product's. Ask Urban for a corrected PS1 before it goes to council.";
const STEEL_GATE_POST = "Hang the gate off a steel post, 65 x 65 x 2.5 SHS minimum. That post is not in the price below.";
export const URBAN_PLAIN_FENCE_NOTE =
  "Full post centres are for posts in the ground. Urban gives no figure for base plated posts on a plain fence, so ask them before plating any.";
const LOAD_NOT_GIVEN = "The data sheet says F4 at these centres but doesn't give the load. We have taken it as 0.35 kN/m, the lowest.";
const HD_GAP =
  "is held back for pools and balustrades. Its bars are 100 mm apart, right on the Building Code limit, Urban only offers a site-specific PS1, and their website says it is not for pools";

const STABI_POSTS = "65 x 65 aluminium channel, 1900, 2700 or 3000 long, in ground or base plated";
const STABI_HEIGHTS = [1200, 1400, 1600, 1800, 2000];

export const URBAN_RANGES: FenceRangeDef[] = [
  {
    company: "Urban Group", id: "ug-stabifence", code: "SFCLASSIC", name: "StabiFence Classic",
    heights: STABI_HEIGHTS, uses: ["boundary", "pool", "balustrade"], panelMm: 1875, priceBy: "metre", gateCode: "STABI",
    basis: "PS1", ps1Wind: { 1200: "up to Very High", 1600: "up to High", 1800: "up to High" },
    boundaryNotes: SOLID_FENCE_NOTES,
    poolCentresMm: { 1200: 1875, 1600: 1400, 1800: 937 },
    pathCentresMm: { 1200: 1875, 1600: 1400, 1800: 937 },
    deckCentresMm: { 1200: 1600, 1600: 1400, 1800: 937 },
    plated: {
      pool: { 1200: 1150, 1600: 937, 1800: 625 },
      path: { 1200: 1150, 1600: 937, 1800: 625 },
      deck: { 1200: 937, 1600: 937, 1800: 625 },
    },
    balustradeNotes: [
      "Urban's website and 2023 data sheet say StabiFence is not for balustrades, but their July 2026 PS1 and new brochure say it is. Get that in writing from Urban before using it as one.",
    ],
    ratedNotes: [
      PS1_SCHEDULE,
    ],
    gateNote: STEEL_GATE_POST,
    spec: {
      infill: "Solid 200 x 19 composite boards laid flat, 1830 long",
      colours: "Black, Grey, Mahogany. Posts and rails black",
      posts: STABI_POSTS,
      gate: "1800 x 1200, other sizes made to order",
      wind: DATA_SHEET_WIND,
      rake: "Step the panels, or cut the boards and close up the posts",
      panelCodes: { 1200: "SFP-1200B", 1400: "SFP-1400B", 1600: "SFP-1600B", 1800: "SFP-1800B", 2000: "SFP-2000B" },
      codeNote: "B is black. The brochure shows grey as SFP-1800G",
      check: "Post centres: 1875 on the brochure, PS1 and 2026 spec sheet. The website says 1865, or 1700 for a pool. This uses the PS1.",
    },
  },
  {
    company: "Urban Group", id: "ug-stabifence-vertical", code: "SFVERT", name: "StabiFence Vertical",
    heights: STABI_HEIGHTS, uses: ["boundary"], panelMm: 1845, priceBy: "metre", gateCode: "STABI",
    notRated: {
      pool: "is only drawn with horizontal boards in Urban's PS1. Ask Urban for vertical boards",
      balustrade: "is only drawn with horizontal boards in Urban's PS1. Ask Urban for vertical boards",
    },
    boundaryNotes: SOLID_FENCE_NOTES,
    gateNote: STEEL_GATE_POST,
    spec: {
      infill: "Solid 200 x 19 composite boards, set upright",
      colours: "Black, Grey, Mahogany. Posts and rails black",
      posts: STABI_POSTS,
      gate: "1800 x 1200, other sizes made to order",
      wind: DATA_SHEET_WIND,
      rake: "Step the panels, or cut the boards and close up the posts",
      panelCodes: { 1800: "SFVP-1800G" },
      codeNote: "Grey 1800 is the only code in the brochure",
    },
  },
  {
    company: "Urban Group", id: "ug-groove", code: "SFGROOVE", name: "StabiFence Groove",
    heights: STABI_HEIGHTS, uses: ["boundary"], panelMm: 1875, priceBy: "metre", gateCode: "SFGROOVE",
    notRated: {
      pool: "is listed as pool compliant, but Urban's PS1 only covers the flat Classic board. Ask Urban for a Groove PS1",
      balustrade: "is not in Urban's PS1, which only covers the flat Classic board, and their website says it is not for balustrades",
    },
    boundaryNotes: SOLID_FENCE_NOTES,
    gateNote: STEEL_GATE_POST,
    spec: {
      infill: "Grooved 200 x 19 composite boards, 1830 long. Vertical boards go at 1845 centres",
      colours: "Black",
      posts: STABI_POSTS,
      gate: "1800 x 1200, other sizes made to order",
      wind: DATA_SHEET_WIND,
      rake: "Step the panels, or cut the boards and close up the posts",
      panelCodes: { 1800: "SFGP-1800G" },
      codeNote: "Vertical is SFGVP-1800G",
    },
  },
  {
    company: "Urban Group", id: "ug-stabi-slat", code: "SFSLAT", name: "StabiFence Slat",
    heights: STABI_HEIGHTS, uses: ["boundary"], panelMm: 1865, priceBy: "metre", gateCode: "SFSLAT",
    gateNote: STEEL_GATE_POST,
    spec: {
      infill: "78 x 20 composite slats, 1830 long",
      colours: "Black, Grey, Mahogany. Posts and rails black",
      posts: STABI_POSTS,
      gate: "Made to order",
      wind: DATA_SHEET_WIND,
      rake: "Step the panels, or cut the slats and close up the posts",
      codeNote: "On Urban's website, not in the brochure",
    },
  },
  {
    company: "Urban Group", id: "ug-stabi-slat-top", code: "SFSLATTOP", name: "StabiFence Slat Top",
    heights: STABI_HEIGHTS, uses: ["boundary"], panelMm: 1875, priceBy: "metre", gateCode: "STABI",
    boundaryNotes: SOLID_FENCE_NOTES,
    gateNote: STEEL_GATE_POST,
    spec: {
      infill: "Solid 200 mm boards with 78 mm slats at the top",
      colours: "Black, Grey, Mahogany. Posts and rails black",
      posts: STABI_POSTS,
      gate: "1800 x 1200, other sizes made to order",
      wind: DATA_SHEET_WIND,
      rake: "Step the panels, or cut the boards and close up the posts",
      codeNote: "On Urban's website, not in the brochure",
    },
  },
  {
    company: "Urban Group", id: "ug-colourfence", code: "COLOURFENCE", name: "ColourFence (steel)",
    // Drawing says 2365 panel at 2430 centres, the tables say 2356 for both. The lower one never under-counts.
    heights: [1200, 1500, 1800], uses: ["boundary"], panelMm: 2356, priceBy: "metre", gateCode: "COLOURFENCE",
    notRated: {
      pool: "is listed as pool compliant, but Urban has no PS1 or post centres for it. Ask Urban first",
      balustrade: "is listed as balustrade compliant, but Urban has no PS1 or post centres for it. Ask Urban first",
    },
    spec: {
      infill: "Roll-formed steel sheets, 800 wide",
      colours: "Satin Black, Gunmetal Grey",
      posts: "69 x 43 steel channel, 1800, 2100, 2500 or 2700 long. 65 steel posts in high wind",
      gate: "890 wide, 1200, 1500 or 1800 high, put together on site",
      wind: "Urban gives no wind zone. Ask on an exposed site",
      rake: "Yes, step it or cut the sheets",
      panelCodes: { 1200: "CFB12SBLK", 1500: "CFB15SBLK", 1800: "CFB18SBLK" },
      codeNote: "Codes are for Satin Black",
      check: "Post centres: 2430 on the drawing, 2356 in the table. This uses 2356.",
    },
  },
  {
    company: "Urban Group", id: "ug-fresno", code: "FRESNO", name: "Fresno slat",
    heights: [1200, 1500, 1800], uses: ["boundary", "pool", "balustrade"], panelMm: 2400, priceBy: "metre", gateCode: "FRESNO",
    // The 1200 deck drawing says Extra High. The pool and path ones say Very High, so this uses that.
    basis: "PS1", ps1Wind: { 1200: "up to Very High", 1500: "up to High", 1800: "up to High" },
    poolCentresMm: { 1200: 1900, 1500: 1600, 1800: 1200 },
    pathCentresMm: { 1200: 1700, 1500: 1600, 1800: 1200 },
    deckCentresMm: { 1200: 1600, 1500: 1600, 1800: 1200 },
    plated: {
      pool: { 1200: 1200, 1500: 1000, 1800: 800 },
      // The PS1 gives no base plated figure for 1200 at 0.35 kN/m, so this uses the 0.75 one, which is stricter.
      path: { 1200: 1000, 1500: 1000, 1800: 700 },
      deck: { 1200: 1000, 1500: 1000, 1800: 700 },
    },
    balustradeNotes: [
      "Urban's website says Fresno is not for balustrades, but their June 2026 PS1 and new brochure say it is. Get that in writing from Urban before using it as one.",
    ],
    ratedNotes: [
      "Order the 10 mm gap version: UFSLAT1224B at 1200, UFSLAT1524B at 1500, UFSLAT1824B at 1800. A 22 mm gap is not allowed for pools or balustrades.",
      PS1_SCHEDULE,
    ],
    spec: {
      infill: "100 x 20 aluminium slats, 22 or 10 mm gaps",
      colours: "Matt Black, Titania White. Other colours to order",
      posts: "65 x 65 aluminium, 2500 in ground or 2000 base plated",
      gate: "1800 high in stock, others to order. Width is 1000 in the brochure, 1200 on the spec sheet",
      wind: DATA_SHEET_WIND,
      rake: "Brochure says no, website says yes. Ask Urban",
      codeNote: "Only 1800 is in stock, other heights are made by leaving out slats. 10 mm gap codes: UFSLAT1224B, UFSLAT1524B, UFSLAT1824B. Ask Urban for the white ones",
      check: "Slat gap: the brochure drawing says 22, its table says 10 with 20 as the wider option, so name the gap when you order. Slat length: 2367 in the brochure, 2337 on the website, so measure before cutting.",
    },
  },
  {
    company: "Urban Group", id: "ug-aventis", code: "AVENTIS", name: "Aventis batten",
    heights: [1000, 1200, 1500, 1800], uses: ["boundary", "pool", "balustrade"], panelMm: 2470, priceBy: "metre", gateCode: "AVENTIS",
    basis: "Data sheet",
    poolCentresMm: { 1200: 2465, 1500: 2465, 1800: 2465 }, pathCentresMm: 1265,
    notRated: { deck: DECK_NEEDS_PS1 },
    balustradeNotes: [LOAD_NOT_GIVEN],
    ratedNotes: [DATA_SHEET_CENTRES],
    spec: {
      infill: "65 x 16 upright battens, 30 or 65 mm gaps, 2405 panel",
      colours: "Matt Black, Matt Appliance White. Other colours to order",
      posts: "65 x 65 aluminium, in ground or base plated",
      gate: "1175 wide with 30 gaps, 1205 with 65 gaps, all four heights",
      wind: DATA_SHEET_WIND,
      rake: "Yes, raking panels. Angle not given",
      codeNote: "Urban's sheets still say TBC for the codes",
    },
  },
  {
    company: "Urban Group", id: "ug-paladin", code: "PALADIN", name: "Paladin fin",
    // Brochure and website say 1200 as a balustrade; the older data sheet says 1265.
    heights: [1200, 1500, 1800], uses: ["boundary", "pool", "balustrade"], panelMm: 2465, priceBy: "metre", gateCode: "PALADIN",
    basis: "Data sheet",
    poolCentresMm: 2465, pathCentresMm: 1200,
    notRated: { deck: DECK_NEEDS_PS1 },
    balustradeNotes: [LOAD_NOT_GIVEN],
    ratedNotes: [DATA_SHEET_CENTRES],
    spec: {
      infill: "65 x 16 upright fins, 90 mm gaps, 2400 panel",
      colours: "Black, White. Other colours to order",
      posts: "100 x 25 fin post or 65 x 65, in ground or base plated",
      gate: "1200, 1500 or 1800 high. Width is 1000 in the brochure, 960 on the website",
      wind: DATA_SHEET_WIND,
      rake: "Yes, made to order",
      panelCodes: { 1200: "UFFIN12", 1500: "UFFIN15", 1800: "UFFIN18" },
    },
  },
  {
    company: "Urban Group", id: "ug-premier", code: "PREMIER", name: "Premier",
    heights: [1000, 1200], uses: ["boundary", "pool", "balustrade"], panelMm: 2465, priceBy: "metre", gateCode: "PREMIER",
    basis: "Data sheet",
    poolCentresMm: { 1200: 2465 }, pathCentresMm: 2465,
    notRated: { deck: "is only rated for a path, stair or wall at one house (residential occupancy type A), not a deck" },
    ratedNotes: [DATA_SHEET_CENTRES],
    spec: {
      infill: "19 x 19 upright bars, 91 mm gaps, 2400 panel",
      colours: "Satin Black. Other colours to order",
      posts: "65 x 65 aluminium, 1800 in ground or 1300 base plated",
      gate: "960 wide, 1000 or 1200 high",
      wind: DATA_SHEET_WIND,
      rake: "Yes, raking panel UFPRER10 or UFPRER12",
      panelCodes: { 1000: "UFPRE10", 1200: "UFPRE12" },
      check: "Rake: 22 degrees on the spec sheet, 33 in the brochure. Ask Urban if it is steeper than 22.",
    },
  },
  {
    company: "Urban Group", id: "ug-maximus", code: "MAXIMUS", name: "Maximus",
    heights: [1200], uses: ["boundary", "pool", "balustrade"], panelMm: 2465, priceBy: "metre", gateCode: "PREMIER",
    basis: "Data sheet",
    poolCentresMm: 2465, pathCentresMm: 2465,
    notRated: { deck: DECK_NEEDS_PS1 },
    balustradeNotes: [LOAD_NOT_GIVEN],
    ratedNotes: ["Pool and balustrade ratings need Urban's steel posts.", DATA_SHEET_CENTRES],
    spec: {
      infill: "19 x 19 upright bars, 91 mm gaps, 50 x 50 top rail, 2400 panel",
      colours: "Satin Black. Other colours to order",
      posts: "65 x 65 steel, 2000 in ground or 1300 base plated",
      gate: "None in stock. Use the Premier gate",
      wind: DATA_SHEET_WIND,
      rake: "Up to 30 degrees, panel UFMAXR12",
      panelCodes: { 1200: "UFMAX12" },
      check: "Rake: one line in the brochure says 33 degrees. Every other sheet says 30.",
    },
  },
  {
    company: "Urban Group", id: "ug-assure", code: "ASSURE", name: "Assure",
    heights: [1200, 1500, 1750], uses: ["boundary", "pool", "balustrade"], panelMm: 2465, priceBy: "metre", gateCode: "ASSURE",
    basis: "Data sheet",
    poolCentresMm: 2465, pathCentresMm: 1265,
    notRated: { deck: DECK_NEEDS_PS1 },
    balustradeNotes: [LOAD_NOT_GIVEN],
    ratedNotes: [DATA_SHEET_CENTRES],
    spec: {
      infill: "19 x 19 upright bars, 80 mm gaps, 2400 panel",
      colours: "Satin Black. Other colours to order",
      posts: "65 x 65 aluminium, up to 2500 in ground or 2000 base plated",
      gate: "1170 wide, or 4000 double swing, all three heights",
      wind: DATA_SHEET_WIND,
      rake: "Up to 30 degrees",
      panelCodes: { 1200: "UFASS12", 1500: "UFASS15", 1750: "UFASS18" },
      codeNote: "Raking panels are UFASSR12, UFASSR15 and UFASSR18",
    },
  },
  {
    company: "Urban Group", id: "ug-assure-hd", code: "ASSUREHD", name: "Assure HD",
    heights: [1500, 1800], uses: ["boundary"], panelMm: 2415, priceBy: "metre", gateCode: "ASSUREHD",
    notRated: { pool: HD_GAP, balustrade: HD_GAP },
    spec: {
      infill: "25 x 25 upright bars, 100 mm gaps, 2350 panel",
      colours: "Satin Black. Other colours to order",
      posts: "65 x 65 aluminium, up to 2500 in ground or 2000 base plated",
      gate: "1200 wide, 1500 or 1800 high",
      wind: DATA_SHEET_WIND,
      rake: "Up to 20 degrees",
      panelCodes: { 1500: "UFASH15", 1800: "UFASH18" },
      codeNote: "Raking panels are UFASHR15 and UFASHR18",
      check: "The brochure page shows the standard Assure drawing. These sizes are from the HD spec sheet.",
    },
  },
  {
    company: "Urban Group", id: "ug-secura", code: "SECURA", name: "Secura (spiked)",
    heights: [1800, 2100], uses: ["boundary"], panelMm: 2415, priceBy: "metre", gateCode: "SECURA",
    notRated: { pool: HD_GAP, balustrade: HD_GAP },
    spec: {
      infill: "25 x 25 upright bars with spiked tops, 100 mm gaps, 2350 panel",
      colours: "Satin Black. Other colours to order",
      posts: "65 x 65 aluminium, up to 2500 in ground or 2000 base plated",
      gate: "1200 wide, 1800 or 2100 high",
      wind: DATA_SHEET_WIND,
      rake: "Up to 20 degrees",
      panelCodes: { 1800: "UFSEC18", 2100: "UFSEC21" },
      codeNote: "Raking panels are UFSECR18 and UFSECR21",
    },
  },
];
