import type { Rule, SystemDef } from "./types";
import { UNEX_BUILD } from "./unex";

const POST_LEN = "postLength";

const CAP_LEN = "sectionLength - (isFirstSection ? capEndStart : 0) - (isLastSection ? capEndFinish : 0)";

/**
 * Glazing gasket and wedge by glass thickness, from Unex NZBAL-B12.0 p52 "Typical wedges for
 * various glass thicknesses" (Matt: the manual is the source of truth). 6 and 8 mm take SRG70,
 * 10 to 12 mm take SRG40, 15 mm has no gasket and takes SWL15 on both sides.
 */
function glazingSeals(prefix: string, qty: string, where: string): Rule[] {
  const g = (code: string, description: string, when: string, times = ""): Rule => ({ id: `${prefix}-${code.toLowerCase()}`, scope: "run", group: "hardware", code, description: `${description}, ${where}`, qty: times ? `${times} * ${qty}` : qty, when, unit: "m" });
  return [
    g("SRG70", "Retained gasket, outer face (6/8 mm glass)", "glassT < 9"),
    g("SRG40", "Retained gasket, outer face (10-12 mm glass)", "glassT >= 9 && glassT < 13.5"),
    g("SWE70", "Wedge, white stripe, 6 mm glass", "glassT < 7"),
    g("SWE50", "Wedge, purple stripe, 8 mm glass", "(glassT >= 7 && glassT < 9) || (glassT >= 10.9 && glassT < 11.6)"),
    g("SWE55", "Wedge, red stripe, 10 mm glass", "glassT >= 9 && glassT < 10.9"),
    g("SWE35", "Wedge, brown stripe, 12 mm glass", "glassT >= 11.6 && glassT < 13.5"),
    g("SWL15", "Wedge both sides, 15 mm glass", "glassT >= 13.5", "2"),
  ];
}

function ends(param: string): string {
  return `sectionLength - (isFirstSection ? ${param} / 2 : 0) - (isLastSection ? ${param} / 2 : 0)`;
}

const POST_PARAMS = {
  capDeduct: 40,
  postTopDropVph: 37,
  postTopDropVpe: 38,
  postFaceDeduct: 25,
  underspace: 68,
  /** Building face to the outside face of a post set off the wall. */
  wallSetoffMm: 55,
  /** Taken off the post so the cap can sit on it. Quote 13158 uses 26 mm. */
  postCapDeductMm: 26,
  /** Top-fix base plate. Concrete or masonry stairs use the stair plate. */
  basePlateMm: 12,
  stairPlateMm: 16,
  /** Face fix, measured down from FFL. 20 mm decking plus a 190 mm joist. */
  deckingMm: 20,
  joistMm: 190,
  /** Cap stops this far short of a building. */
  buildingEndClearanceMm: 20,
  /** Top rail stops this much closer to the wall than the cap. Quote 13158 is 1 mm. */
  railClearanceTightMm: 1,
  faceScrewTopMm: 30,
  faceScrewPitchMm: 40,
  faceScrewPastMm: 40,
  /** 1 = posts on a raked segment get an angled top cut. 0 = square tops. */
  stairPostTopFollowsPitch: 1,
};

const S_MAX_ASCOT: SystemDef["sMaxMm"] = {
  VPH2: [[1000, 1250], [1100, 1130], [1200, 930]],
  VPE: [[1000, 1500], [1100, 1360], [1200, 1110]],
  VPM2: [[1000, 990], [1100, 900], [1200, 740]],
};

const S_MAX_WINDSOR: SystemDef["sMaxMm"] = {
  VPM2: [[1000, 990], [1100, 900], [1200, 740]],
  VPH2: [[1000, 1250], [1100, 1130], [1200, 930]],
  VPE: [[1000, 1410], [1100, 1360], [1200, 1110]],
};

function plates(): Rule[] {
  return [
    { id: "plate-same", scope: "run", group: "hardware", productFrom: "inlinePlate", description: "Base plate", qty: "posts", when: 'inlinePlate != "NONE" && inlinePlate == cornerPlate', unit: "each" },
    { id: "plate-inline", scope: "run", group: "hardware", productFrom: "inlinePlate", description: "Base plate", qty: "posts - corners", when: 'inlinePlate != "NONE" && inlinePlate != cornerPlate && (posts - corners) > 0', unit: "each" },
    { id: "plate-corner", scope: "run", group: "hardware", productFrom: "cornerPlate", description: "Corner base plate", qty: "corners", when: 'cornerPlate != "NONE" && cornerPlate != inlinePlate && corners > 0', unit: "each" },
    // Matt (12 Dec 2026): into concrete is always chemset. Face fix: 2 studs per post. Top fix: one per plate hole (2 or 4).
    // Unex epoxy page: 1 cartridge does about 40 M10 studs (assumed for TEC5), 2 nozzles per cartridge.
    { id: "chem-cartridge", scope: "run", group: "hardware", code: "TEC5", description: "Chemset: Epcon G5 Xtrem 600 ml epoxy cartridge, M10 studs into concrete", qty: "ceil(plateStuds * posts / 40)", when: 'fixing == "top" && substrate == "concrete" && inlinePlate != "NONE"', unit: "each", notes: "Studs = plate holes x posts. About 40 studs per cartridge (assumed)." },
    { id: "chem-nozzle", scope: "run", group: "hardware", code: "TEN2", description: "Chemset mixing nozzle (TEC2/3/5)", qty: "2 * ceil(plateStuds * posts / 40)", when: 'fixing == "top" && substrate == "concrete" && inlinePlate != "NONE"', unit: "each" },
    { id: "chem-cartridge-face", scope: "run", group: "hardware", code: "TEC5", description: "Chemset: Epcon G5 Xtrem 600 ml epoxy cartridge, M10 studs into concrete", qty: "ceil(2 * posts / 40)", when: 'fixing == "face" && substrate == "concrete"', unit: "each", notes: "Face fix: 2 studs per post (Matt). About 40 studs per cartridge (assumed)." },
    { id: "chem-nozzle-face", scope: "run", group: "hardware", code: "TEN2", description: "Chemset mixing nozzle (TEC2/3/5)", qty: "2 * ceil(2 * posts / 40)", when: 'fixing == "face" && substrate == "concrete"', unit: "each" },
    // Unex NZBAL-B12.0 side fixed post connections: the post foot is closed with a blank (5 mm drain hole).
    { id: "blank-vam", scope: "run", group: "hardware", code: "VAM", description: "Post blank (side fixed, 5 mm drain hole)", qty: "posts", when: 'fixing == "face" && inlinePlate == "NONE" && postProfile == "VPM2"', unit: "each", notes: "Unex side fixed post connections: VAM blank, 2 x FV10-19.T1." },
    { id: "blank-vap", scope: "run", group: "hardware", code: "VAP", description: "Post blank (side fixed, 5 mm drain hole)", qty: "posts", when: 'fixing == "face" && inlinePlate == "NONE" && (postProfile == "VPH2" || postProfile == "VPE")', unit: "each", notes: "Unex side fixed post connections and DKF page: VAP blank for VPH2 and VPE, 2 x FV10-19.T1." },
    { id: "blank-vap-screw", scope: "run", group: "hardware", code: "SCREW-10G-CSK-25", description: "10G x 1in CSK self tapper (Anzor), post blank", qty: "2 * posts", when: 'fixing == "face" && inlinePlate == "NONE" && (postProfile == "VPM2" || postProfile == "VPH2" || postProfile == "VPE")', unit: "each" },
    { id: "blank-aaps", scope: "run", group: "hardware", code: "AAPS", description: "Post blank (side mounted recess post, carries the AIA insert)", qty: "posts", when: 'fixing == "face" && inlinePlate == "NONE" && (postProfile == "APS" || postProfile == "APS2")', unit: "each", notes: "Unex p165: AAPS must be fixed with 4 screws. Mill two 5 x 5 drain slots in the post webbing at blank level." },
    { id: "blank-aaps-screw", scope: "run", group: "hardware", code: "SCREW-10G-CSK-25", description: "10G x 1in CSK self tapper (Anzor), AAPS post blank (4 per blank)", qty: "4 * posts", notes: "Unex p154 shows FV10-45.T1. BCL uses the same 10G x 1in self drilling self tapper as the top rails (Matt, 27 Dec 2026).", when: 'fixing == "face" && inlinePlate == "NONE" && (postProfile == "APS" || postProfile == "APS2")', unit: "each" },
  ];
}

const ascot: SystemDef = {
  code: "ascot",
  name: "Ascot",
  family: "framed_baluster",
  active: true,
  completeness: "complete",
  postless: false,
  usesGlass: false,
  summary: "Square balusters in a punched rail between posts. 115 mm centres, pattern centred so both end gaps match.",
  decisionNotes: "Quote 13158 v2 is the workshop check. Bottom rail and the AIR clip are the clear gap between posts. The cap is one length, 20 mm off each building. The top rail is 19 mm off each building. The post is the FFL height, minus 26 mm for the cap, plus 210 mm below FFL on a face fix. Baluster length is height minus 68 mm, minus 24 mm, minus 23 mm. The 23 mm is the remainder on that sheet, not a labeled profile size.",
  sharedBlocks: ["posted-cap-40", "post-family", "punched-115", "base-plate-matrix"],
  defaults: { heightMm: 1000, gapMm: 115, fixing: "face", posts: 3, wallEnds: 0, plaMm: 200, capProfile: "VRR", postProfile: "VPH2", glassCode: "", glassThicknessMm: 0, substrate: "concrete", finishGroup: "PC1" },
  parameters: {
    ...POST_PARAMS,
    bottomDeduct: 130,
    innerDeduct: 42,
    balusterDrop: 117,
    punchedPitch: 115,
    balusterWidth: 16,
    maxClearGap: 100,
    endGapMin: 55,
    endGapMax: 100,
    postWidthForCount: 50,
    /** Past the outside face of an end post. The top rail passes the post centre by half the post plus this. */
    railEndOverhangMm: 25,
    vreFreeOverhangMm: 35,
    /** Each top rail stops this far short of a joining-post centre. Two rails leave twice this, centred on the post. */
    railJointGapMm: 3,
    /** Unex DRI2. Overall width, inner width, screw-pipe centres, overall height. */
    dri2WidthMm: 54,
    dri2InnerMm: 40,
    dri2ScrewpipeCentresMm: 24,
    dri2HeightMm: 7,
    /** Recess the baluster sits in. Depth is also the distance to the screw-pipe centre. */
    dri2RecessWidthMm: 16,
    dri2RecessDepthMm: 4,
    /** 1 = bottom rail is the centre-to-centre bay. 0 = the clear gap between the posts. Quote 13158 is the clear gap. */
    bottomRailCentres: 0,
    /** Matt's 24 mm on the 885 mm baluster. A figure on the VRL3 sketch, not a confirmed overall height. */
    vrl3AboveGapMm: 24,
    /** Remainder of 1000 − 68 − 24 − 885. Not a labeled extrusion dimension. */
    balusterHeadroomMm: 23,
  },
  sMaxMm: S_MAX_ASCOT,
  rules: [
    { id: "ascot-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Rail Elliptical Top Outer", qty: "1", length: "capLength", unit: "mm", role: "cap", notes: "One length over a straight section. Split only when it is longer than the bar. A building end stops 20 mm off the wall." },
    { id: "ascot-dri2", scope: "bay", group: "cut", code: "DRI2 P", description: "Rail Inner Top Punched 115mm Centres", qty: "1", length: "railWorkshop ? railLength : bay - innerDeduct", unit: "mm", role: "topInner", notes: "A building end stops 19 mm off the wall. Free ends follow the cap overhang. A joining post stops short by the joint gap." },
    { id: "ascot-bottom", scope: "bay", group: "cut", code: "VRL3 PU", description: "Rail Lower Punched 115mm Centres", qty: "1", length: "bottomRailCentres ? bay : bay - bayPostDeduct", unit: "mm", role: "bottomRail", exportAs: "bottomRail", notes: "The clear gap between the posts. A mitre end has no post, so that end is not deducted. Joined by spigots. Set bottomRailCentres to 1 for a centre-to-centre bay. The old bay minus 130 figure was not stable across the fleet." },
    { id: "ascot-air", scope: "bay", group: "cut", code: "AIR", description: "Infill Clip Concealed", qty: "1", length: "bottomRail", unit: "mm" },
    { id: "ascot-bal", scope: "bay", group: "cut", code: "DTS3", description: "Baluster Standard", qty: "punchedCount((bottomRail + wallPlates) * rakeCos, punchedPitch * rakeCos, balusterWidth, maxClearGap, extraBaluster)", length: "H - underspace - vrl3AboveGapMm - balusterHeadroomMm", unit: "mm", role: "infill", draw: "punched", notes: "885 mm on quote 13158 is 1000 minus 68 minus 24 minus 23. H is the top of the post above the fixing surface. The 23 mm is not a labeled profile size." },
    { id: "ascot-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Post", qty: "posts", length: POST_LEN, unit: "mm", role: "post", notes: "Face fix is the FFL height, minus 26 mm for the cap, plus decking and joist. Top fix subtracts the base plate instead of adding the drop." },
    ...plates(),
    { id: "ascot-coach", scope: "run", group: "hardware", code: "BCSM608165", description: "M8 x 165 coach screw", qty: "4 * posts", unit: "each", notes: "The top-fix worked example still carries coach screws. Confirm before switching concrete top-fix to rod." },
    { id: "ascot-washer", scope: "run", group: "hardware", code: "WASHER-M8", description: "Neo washer", qty: "4 * posts", unit: "each" },
    { id: "ascot-cap-end", scope: "run", group: "hardware", productFrom: "endCapCode", description: "Top rail end cap", qty: "endCaps", unit: "each" },
    { id: "ascot-grub", scope: "run", group: "hardware", code: "ANGG", description: "Grub screw", qty: "2 * panelCount - railsOnWall", unit: "each" },
    { id: "ascot-screw", scope: "run", pass: 2, group: "hardware", code: "SCREW-6G-CSK", description: "Baluster screw", qty: "2 * infillCount", unit: "each" },
    { id: "ascot-drill", scope: "run", pass: 2, group: "milling", code: "DRILL-HOLE-BAL", description: "Drill baluster hole", qty: "2 * infillCount", unit: "each" },
    { id: "ascot-fab", scope: "run", pass: 2, group: "labour", code: "FAB", description: "Fabrication", qty: "8 * infillCount - 7 * posts", unit: "min", notes: "Approximate. Placeholder rate." },
    { id: "ascot-install", scope: "run", pass: 2, group: "labour", code: "INSTALL", description: "Installation", qty: "10 * infillCount - 14 * posts", unit: "min", notes: "Approximate. Placeholder rate." },
  ],
};

const avon: SystemDef = {
  code: "avon",
  name: "Avon",
  family: "framed_glass",
  active: true,
  completeness: "complete",
  postless: false,
  usesGlass: true,
  summary: "Framed glass. Bottom rail and glazing bead between posts. Glass height depends on the top rail.",
  decisionNotes: "Glass height from the Unex VD.25.06T geometry (Matt, 12 Dec): H is the post top above FFL; the glass goes 7 into the top rail above the post top and 7 into the 28 mm VRL2 lower rail, which sits at the underspace (88 Unex nominal). Glass = H − underspace − 14 (898 at 1000), whatever the cap. Glass width: 20 mm gap from each post face to the glass (filled by the AIR infill in the rails), less 2 mm clearance (Matt, 12 Dec). Bottom rail is bay − 61 face fix and bay − 90 top fix. PZT is bay − 42 internal and bay + 18 at the run ends. On stairs the glass is a parallelogram: width along the slope, height vertical.",
  sharedBlocks: ["posted-cap-40", "post-family", "glazing-inner-end", "base-plate-matrix"],
  defaults: { heightMm: 1000, gapMm: 0, fixing: "face", posts: 5, wallEnds: 0, plaMm: 200, capProfile: "VRR", postProfile: "VPH2", glassCode: "06CLTGH", glassThicknessMm: 6, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, bottomDeductFace: 61, bottomDeductTop: 90, innerDeduct: 42, innerEndAdd: 18, underspace: 88, glassBite: 7, lowerRailHeight: 28, glassSideGap: 20, glassClearance: 2 },
  rules: [
    { id: "avon-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: CAP_LEN, unit: "mm", role: "cap" },
    { id: "avon-bottom", scope: "bay", group: "cut", code: "VRL2", description: "Lower rail", qty: "1", length: 'bay - (2 - wallSides) * (fixing == "face" ? bottomDeductFace : bottomDeductTop) / 2 - wallPlates', unit: "mm", role: "bottomRail", exportAs: "bottomRail" },
    { id: "avon-pzt", scope: "bay", group: "cut", code: "PZT", description: "Glazing inner top rail", qty: "1", length: "wallSides > 0 ? bay - wallPlates - (2 - wallSides) * (isFirst && isLast ? 0 - innerEndAdd - innerDeduct / 2 : innerDeduct / 2) : isEnd ? bay + innerEndAdd : bay - innerDeduct", unit: "mm", role: "topInner", exportAs: "topInner" },
    { id: "avon-glass", scope: "bay", group: "glass", productFrom: "glassCode", description: "Glass pane", qty: "1", width: "bay - (2 - wallSides) * postAlong / 2 - 2 * glassSideGap - glassClearance", height: "H - underspace - lowerRailHeight + 2 * glassBite", unit: "pane", draw: "glass", notes: "Post top H above FFL. Glass top 7 above the post top (into the top rail), glass bottom 7 down into the VRL2 at the underspace." },
    { id: "avon-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Post", qty: "posts", length: POST_LEN, unit: "mm", role: "post" },
    { id: "avon-air", scope: "bay", group: "hardware", code: "AIR", description: "Infill clip", qty: "2", unit: "each" },
    ...plates(),
    { id: "avon-rod", scope: "run", group: "hardware", code: "SDSM610150", description: "M10 threaded rod", qty: "2 * posts", when: 'fixing == "top"', unit: "each" },
    { id: "avon-dome", scope: "run", group: "hardware", code: "NTDM610", description: "M10 dome nut", qty: "2 * posts", when: 'fixing == "top"', unit: "each" },
    { id: "avon-washer10", scope: "run", group: "hardware", code: "WASHER-M10", description: "M10 washer", qty: "2 * posts", when: 'fixing == "top"', unit: "each" },
    { id: "avon-coach", scope: "run", group: "hardware", code: "BCSM608165", description: "M8 x 165 coach screw", qty: "4 * posts", when: 'fixing == "face"', unit: "each" },
    { id: "avon-washer8", scope: "run", group: "hardware", code: "WASHER-M8", description: "Neo washer", qty: "4 * posts", when: 'fixing == "face"', unit: "each" },
    { id: "avon-ang", scope: "run", group: "hardware", code: "ANG", description: "Lower rail connector", qty: "2 * panelCount - railsOnWall", unit: "each", notes: "Unex AS.25.06T: ANG connector each end of the lower rail, 2 x FT10-32.T1 screws into the post." },
    { id: "avon-sbh", scope: "run", group: "hardware", code: "SBH", description: "Setting block, 30 mm from the lower rail ends", qty: "2 * panelCount", unit: "each" },
    { id: "avon-end", scope: "run", group: "hardware", productFrom: "endCapCode", description: "Top rail end cap", qty: "endCaps", unit: "each" },
    { id: "avon-end-rivet", scope: "run", group: "hardware", code: "FS4-6", description: "Rivet, end cap (one side of the top rail only)", qty: "endCaps", when: "endCaps > 0", unit: "each", notes: "Unex p191-192: 1 x FS4-6 per end cap, one side only, or glue." },
    ...glazingSeals("avon", "sumBottomRail / 1000", "lower rail"),
    { id: "avon-srd", scope: "run", group: "hardware", code: "SRD", description: "Retained double seal", qty: "2 * sumTopInner / 1000", unit: "m", notes: "V6 was about 4% under 2 × the PZT length on the worked example." },
    { id: "avon-edge", scope: "run", group: "edgework", code: "EWORK-FP", description: "Flat polish, two vertical edges", qty: "2 * (H - underspace - lowerRailHeight + 2 * glassBite) * panelCount / 1000", unit: "m" },
    { id: "avon-fv10", scope: "run", group: "hardware", code: "SCREW-10G-CSK-25", description: "Screw, inner top rail to post (drill 5.5)", qty: "4 * posts", unit: "each", notes: "Unex AS.25.06T: 4 per post." },
    { id: "avon-rivet", scope: "bay", group: "hardware", code: "FS4-4", description: "Rivet, inner rail to top rail (pair within 150 of each panel end, 1000 max between)", qty: "2 * (1 + max(1, ceil((bay - 300) / 1000)))", unit: "each", notes: "Unex AS.25.06T: FS4-4, drill 3.3. Add a pair either side of any top rail joint." },
    { id: "avon-10g", scope: "run", group: "hardware", code: "SCREW-10G-PAN", description: "10G pan screw (FT10-32.T1, connectors to posts)", qty: "4 * panelCount - 2 * railsOnWall", unit: "each" },
    { id: "avon-polish-l", scope: "run", group: "milling", code: "POLISH-L", description: "Polish left edge", qty: "panelCount", unit: "each" },
    { id: "avon-polish-r", scope: "run", group: "milling", code: "POLISH-R", description: "Polish right edge", qty: "panelCount", unit: "each" },
    { id: "avon-drill-bot", scope: "run", group: "milling", code: "DRILL-HOLE-BOT", description: "Drill bottom rail", qty: "4 * panelCount - 2 * railsOnWall", unit: "each" },
    { id: "avon-glaze", scope: "run", group: "labour", code: "GLAZE", description: "Glazing", qty: "10 * panelCount", unit: "min" },
    { id: "avon-fab", scope: "run", group: "labour", code: "FAB", description: "Fabrication", qty: "45 * panelCount - 5 * posts", unit: "min", notes: "Approximate." },
    { id: "avon-install", scope: "run", group: "labour", code: "INSTALL", description: "Installation", qty: "71 * panelCount - 15.5 * posts", unit: "min", notes: "Approximate." },
  ],
};

/** Mitred inner rails are held by a gusset on top, riveted from below (Unex NZBAL-E13.0 p47). */
const FIN_GUSSETS: SystemDef["rules"] = [
  { id: "fin-dnp90", scope: "run", group: "hardware", code: "DNP90", description: "Corner gusset for the CRH inner rail, 90°", qty: "cornersSquare", when: "cornersSquare > 0", unit: "each", notes: "Unex p47." },
  { id: "fin-dnp135", scope: "run", group: "hardware", code: "DNP135", description: "Corner gusset for the CRH inner rail, DNP135 or similar to suit the angle", qty: "corners - cornersSquare", when: "corners > cornersSquare", unit: "each", notes: "Unex p47." },
  { id: "fin-fs510", scope: "run", group: "hardware", code: "FS5-10", description: "Rivet, corner gusset to inner rail (drill 4.1), 4 a corner", qty: "4 * corners", when: "corners > 0", unit: "each", notes: "Unex p47." },
];

const finline: SystemDef = {
  code: "finline",
  name: "Finline",
  family: "postless_fin",
  active: true,
  completeness: "complete",
  postless: true,
  usesGlass: false,
  summary: "Side-fixed channel and a row of fins. The old V6 name was Postless. Not the same system as Topline.",
  decisionNotes: "Fin length defaults to the V6 figure: H + 173 side fix, H − 8 top fix. The supplier sheet is H + 164. finAddFace and finAddTop are settings. One end is often a wall, so extrusion posts are posts minus wall ends.",
  sharedBlocks: ["equal-gap-count", "fin-centres"],
  defaults: { heightMm: 1100, gapMm: 100, fixing: "face", posts: 2, wallEnds: 1, plaMm: 0, capProfile: "CRT", postProfile: "APQ2", glassCode: "", glassThicknessMm: 0, substrate: "double_joist", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, capDeduct: 0, finAddFace: 173, finAddTop: -8, channelDeduct: 50, endGapMin: 55, endGapMax: 100, postWidthForCount: 50, finWidth: 12 },
  finCentresMax: [[1000, 110], [1100, 100], [1200, 75]],
  rules: [
    { id: "fin-crt", scope: "section", group: "cut", code: "CRT", description: "Top rail, outer", qty: "1", length: "sectionLength", unit: "mm", role: "cap" },
    { id: "fin-crh", scope: "section", group: "cut", code: "CRH", description: "Top rail, inner", qty: "1", length: "sectionLength", unit: "mm" },
    { id: "fin-cbc", scope: "section", group: "cut", code: "CBC", description: "Backing channel", qty: "1", length: ends("channelDeduct"), unit: "mm" },
    { id: "fin-cfc", scope: "section", group: "cut", code: "CFC", description: "Front cover channel", qty: "1", length: ends("channelDeduct"), unit: "mm" },
    { id: "fin-ctl", scope: "bay", group: "cut", code: "CTL", description: "Fin", qty: "finCount", length: 'H + (fixing == "face" ? finAddFace : finAddTop)', unit: "mm", role: "infill", draw: "even" },
    ...FIN_GUSSETS,
    { id: "fin-ccc", scope: "run", group: "hardware", code: "CCC", description: "Channel end cap, 6 thick, on the open end of the channel that runs through a corner", qty: "corners", when: "corners > 0", unit: "each", notes: "Unex p17." },
    { id: "fin-ccc-screw", scope: "run", group: "hardware", code: "FV8-19", description: "Screw, channel end cap to the CFC, 2 a cap", qty: "2 * corners", when: "corners > 0", unit: "each", notes: "Unex p17." },
    { id: "fin-post", scope: "run", group: "cut", code: "APQ2", description: "End post", qty: "extrusionPosts", length: "H + pla", unit: "mm", role: "post" },
    { id: "fin-air", scope: "run", group: "cut", code: "AIR", description: "Post insert", qty: "extrusionPosts", length: "H", unit: "mm" },
    { id: "fin-zpr", scope: "run", pass: 2, group: "hardware", code: "ZPR", description: "Punch rail", qty: "2 * infillCount", unit: "each" },
    { id: "fin-10g", scope: "run", pass: 2, group: "hardware", code: "SCREW-10G", description: "10G screw", qty: "2 * infillCount", unit: "each" },
    { id: "fin-coach", scope: "run", group: "hardware", code: "BCSM608165", description: "M8 x 165 coach screw", qty: "4 * extrusionPosts", unit: "each" },
    { id: "fin-washer", scope: "run", group: "hardware", code: "WASHER-M8", description: "Neo washer", qty: "4 * extrusionPosts", unit: "each" },
    { id: "fin-fab", scope: "run", pass: 2, group: "labour", code: "FAB", description: "Fabrication", qty: "19.6 * posts + 4.8 * infillCount", unit: "min", notes: "Approximate. Uses the stated post count, including a wall end." },
    { id: "fin-install", scope: "run", pass: 2, group: "labour", code: "INSTALL", description: "Installation", qty: "36.5 * posts + 5 * infillCount", unit: "min", notes: "Approximate." },
  ],
};

const siena: SystemDef = {
  code: "siena",
  name: "Siena",
  family: "framed_glass",
  active: true,
  completeness: "complete",
  postless: false,
  usesGlass: true,
  summary: "Glass runs up into the top rail and is held by bubble rubber. Unex spelling is Siena; V6 said Sienna.",
  decisionNotes: "Glass height defaults to the V6 figure H − 86, which includes the bite into the top rail. Width is bay − 56. Bubble rubber (SRD) is 2 × the inner top rail. Post length for the recess posts is H + the post-length adjustment — confirm.",
  sharedBlocks: ["posted-cap-40", "glazing-inner-end", "base-plate-matrix"],
  defaults: { heightMm: 1000, gapMm: 0, fixing: "face", posts: 4, wallEnds: 0, plaMm: 0, capProfile: "VRR", postProfile: "APS", glassCode: "08CLTGH", glassThicknessMm: 8, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, innerDeduct: 42, innerEndAdd: 18, glassWidthDeduct: 56, glassHeightDrop: 86 },
  rules: [
    { id: "siena-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: CAP_LEN, unit: "mm", role: "cap" },
    { id: "siena-pzt", scope: "bay", group: "cut", code: "PZT", description: "Glazing inner top rail", qty: "1", length: "isEnd ? bay + innerEndAdd : bay - innerDeduct", unit: "mm", role: "topInner", exportAs: "topInner" },
    { id: "siena-glass", scope: "bay", group: "glass", productFrom: "glassCode", description: "Glass pane, into the top rail", qty: "1", width: "bay - glassWidthDeduct", height: "H - glassHeightDrop", unit: "pane", draw: "glass" },
    { id: "siena-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Recess post", qty: "posts", length: POST_LEN, unit: "mm", role: "post" },
    { id: "siena-srd", scope: "run", group: "hardware", code: "SRD", description: "Bubble rubber, both sides of the glass", qty: "2 * sumTopInner / 1000", unit: "m" },
    ...glazingSeals("siena", "posts * H / 1000", "post recess"),
    ...plates(),
    { id: "siena-end", scope: "run", group: "hardware", productFrom: "endCapCode", description: "Top rail end cap", qty: "endCaps", unit: "each" },
    { id: "siena-glaze", scope: "run", group: "labour", code: "GLAZE", description: "Glazing", qty: "10 * panelCount", unit: "min", notes: "Placeholder, same minutes as Avon. Not a V6 fit for Siena." },
  ],
};

const spectra: SystemDef = {
  code: "spectra",
  name: "Spectra",
  family: "framed_glass",
  active: true,
  completeness: "partial",
  postless: false,
  usesGlass: true,
  summary: "Glass with a gap under the top rail. The top rail has an infill; the glass does not run up into it.",
  decisionNotes: "Glass goes into the post recess both sides (Unex glazing cover past the post face: APS 7.5, APE/APR2/APQ2 10.5, less 2 mm clearance), no bottom rail, gap under the top rail (Matt, 12 Dec). Glass height per Unex VD.40.06T from the post top: H − underspace (88) − top space (90, Matt; Unex 99) − 2 mm clearance = 820 at 1000, replacing V6 H − 196. An AIR infill is generated for the top rail because that is the Spectra detail; V6 did not count a horizontal AIR piece. DRH joins over the middle of each post, as Windsor. Parts per Unex AS.40.06T: AIR infill and AIA insert in the post recess (above and below the glass), AKS2 bracket, SRG70/SRG40 + SWE wedge, FS4-4 rivets, FV10-19 screws. Setting blocks come from the Chapter 5 table (not yet sent).",
  sharedBlocks: ["posted-cap-40", "base-plate-matrix"],
  defaults: { heightMm: 1030, gapMm: 0, fixing: "top", posts: 3, wallEnds: 0, plaMm: 0, capProfile: "VRE", postProfile: "APS", glassCode: "08CLTGH", glassThicknessMm: 8, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, innerDeduct: 3, innerEndShort: 10, underspace: 88, topSpace: 90, glassClearance: 2, glazingCover: 10.5, glazingCoverAps: 7.5 },
  rules: [
    { id: "spectra-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: CAP_LEN, unit: "mm", role: "cap" },
    { id: "spectra-drh", scope: "bay", group: "cut", code: "DRH", description: "Inner top rail", qty: "1", length: "bay - innerDeduct - (isFirst ? capEndStart + innerEndShort : 0) - (isLast ? capEndFinish + innerEndShort : 0)", unit: "mm", role: "topInner", notes: "Unex AS.40.06T and p173: the pieces join over the middle of the post, 2 screws in each. Stops 11.5 short of each end of the top rail, as Windsor." },
    { id: "spectra-air", scope: "bay", group: "cut", code: "AIR", description: "Infill in the post recess above the glass", qty: "2", length: "topSpace - 1", unit: "mm", notes: "Unex VD.40.06T: insert length top ILT = T - 1 (Unex 98 at T 99; 89 at our 90). Some corner posts 3 less (VAPU)." },
    { id: "spectra-glass", scope: "bay", group: "glass", productFrom: "glassCode", description: "Glass pane, gap under the top rail", qty: "1", width: 'bay - postAlong + 2 * (postProfile == "APS" ? glazingCoverAps : glazingCover) - glassClearance', height: "H - underspace - topSpace - glassClearance", unit: "pane", draw: "glass", notes: "Unex VD.40.06T: H is the post top above FFL; glass stops topSpace under the post top (Unex 99; Matt 12 Dec: use 90 for margin) and stands on the AIA at the underspace (88), less 2 mm glassClearance so it drops in (Matt, 12 Dec). 820 at 1000." },
    { id: "spectra-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Recess post", qty: "posts", length: POST_LEN, unit: "mm", role: "post" },
    ...plates(),
    { id: "spectra-aia", scope: "bay", group: "cut", code: "AIA", description: "Insert under the glass in the post recess, carries the glass to the base plate", qty: "2", length: 'fixing == "face" ? underspace - 6 + faceDown : underspace - 18', unit: "mm", notes: "Unex VD.40.06T: insert length lower ILL = U - 18 = 70 (underspace 88) standing on a 12 mm base plate. Side fixed, it runs down to the blank at the post foot (p154), so add the 12 back and the post below the deck." },
    { id: "spectra-aks", scope: "bay", group: "hardware", code: "AKS2", description: "Glass support bracket, press fit on the AIA insert", qty: "2", unit: "each" },
    ...glazingSeals("spectra", "2 * panelCount * (H - underspace - topSpace - glassClearance) / 1000", "post recess"),
    { id: "spectra-fv10", scope: "run", group: "hardware", code: "SCREW-10G-CSK-25", description: "Screw, inner top rail to post (drill 5.5)", qty: "4 * posts", unit: "each", notes: "Unex AS.40.06T: 4 per post." },
    { id: "spectra-rivet", scope: "bay", group: "hardware", code: "FS4-4", description: "Rivet, inner rail to top rail (pair within 150 of each panel end, 1000 max between)", qty: "2 * (1 + max(1, ceil((bay - 300) / 1000)))", unit: "each", notes: "Unex AS.40.06T: FS4-4, drill 3.3. Add a pair either side of any top rail joint." },
    { id: "spectra-end", scope: "run", group: "hardware", productFrom: "endCapCode", description: "Top rail end cap", qty: "endCaps", unit: "each" },
    { id: "spectra-end-rivet", scope: "run", group: "hardware", code: "FS4-6", description: "Rivet, end cap (one side of the top rail only)", qty: "endCaps", when: "endCaps > 0", unit: "each", notes: "Unex p191-192: 1 x FS4-6 per end cap, one side only, or glue." },
    { id: "spectra-air-end", scope: "run", group: "cut", code: "AIR", description: "Infill, full height in the open recess of each end post", qty: "endCaps", length: "H", unit: "mm", when: "endCaps > 0", notes: "Unex p191-192: Spectra end posts need an AIR infill full height on the open side." },
    { id: "spectra-coach", scope: "run", group: "hardware", code: "BCSM608165", description: "M8 x 165 coach screw", qty: "4 * posts", when: 'fixing == "face"', unit: "each" },
    { id: "spectra-washer8", scope: "run", group: "hardware", code: "WASHER-M8", description: "Neo washer", qty: "4 * posts", when: 'fixing == "face"', unit: "each" },
    { id: "spectra-fab", scope: "run", group: "labour", code: "FAB", description: "Fabrication", qty: "45 * panelCount - 5 * posts", unit: "min", notes: "Placeholder: Avon minutes." },
    { id: "spectra-install", scope: "run", group: "labour", code: "INSTALL", description: "Installation", qty: "71 * panelCount - 15.5 * posts", unit: "min", notes: "Placeholder: Avon minutes." },
    { id: "spectra-glaze", scope: "run", group: "labour", code: "GLAZE", description: "Glazing", qty: "20 * panelCount", unit: "min" },
  ],
};

const windsor: SystemDef = {
  code: "windsor",
  name: "Windsor",
  family: "framed_baluster",
  active: true,
  completeness: "partial",
  postless: false,
  usesGlass: false,
  summary: "Balusters with a mid-rail adaptor. Punched at 115 mm like Ascot. Bottom rail defaults to bay − 90.",
  decisionNotes: "Parts and hardware follow Unex AS.05.06T (Matt's A12.0 photo): top rail on DRH, lower and mid rail on ANG connectors, DIA in the mid rail only, DTS3 balusters between them. Rails stop at the post faces. The inner top rail joins over the centre of each post. Heights follow Unex VD.05.04T, 05T, 06T, 08T and 12T (Matt's A12.0 photos, 27 Dec 2026): the post is H less the top rail height less the 12 plate, 99 clear under the top rail, 87 under the lower rail, and the baluster is what is left less 52. Still partial: the workshop and install minutes are placeholders, and the Unex tables are for level runs only.",
  sharedBlocks: ["posted-cap-40", "post-family", "punched-115", "base-plate-matrix"],
  defaults: { heightMm: 1100, gapMm: 115, fixing: "top", posts: 5, wallEnds: 0, plaMm: 0, capProfile: "VRR", postProfile: "VPH2", glassCode: "", glassThicknessMm: 0, substrate: "concrete", finishGroup: "PC1" },
  parameters: {
    ...POST_PARAMS,
    bottomDeduct: 90,
    /** Inner top rail: joins over the post centre with a 3 gap (Unex AS.05), and stops 11.5 short of each end of the top rail. */
    innerDeduct: 3,
    innerEndShort: 10,
    /** Unex VD.05 tables: clear space between the top rail and the mid rail, and under the lower rail. */
    topSpace: 99,
    underspace: 87,
    /** Lower rail 28, plus the mid rail 28 less the 4 the baluster goes up into it. */
    balusterRailsMm: 52,
    capAllowanceFromRail: 1,
    punchedPitch: 115,
    balusterWidth: 16,
    maxClearGap: 100,
    /** Unex DRH, stored for reference. Not used in the Windsor length yet. */
    drhWidthMm: 54,
    drhInnerMm: 40,
    drhScrewpipeCentresMm: 24,
    drhHeightMm: 7,
    drhRecessWidthMm: 19,
    drhRecessDepthMm: 1,
    drhScrewpipeFromRecessTopMm: 4,
  },
  sMaxMm: S_MAX_WINDSOR,
  rules: [
    { id: "wind-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: CAP_LEN, unit: "mm", role: "cap" },
    { id: "wind-drh", scope: "bay", group: "cut", code: "DRH", description: "Inner top rail", qty: "1", length: "bay - innerDeduct - (isFirst ? capEndStart + innerEndShort : 0) - (isLast ? capEndFinish + innerEndShort : 0)", unit: "mm", notes: "Unex AS.05.06T: the joint sits over the middle of the post, 2 screws in each piece." },
    { id: "wind-bottom", ownName: true, scope: "bay", group: "cut", code: "VRL3 PU", description: "Lower rail, punched, mouth down", qty: "1", length: "bay - bayPostDeduct", unit: "mm", role: "bottomRail", exportAs: "bottomRail", holes: true, notes: "Unex AS.05.06T: lower rail (VRL2 on the sheet, VRL3 in the price list) on ANG connectors. Stops at the post faces (Matt), replacing the V6 bay - 90." },
    { id: "wind-mid", ownName: true, scope: "bay", group: "cut", code: "VRL3", description: "Mid rail, plain, mouth down", qty: "1", length: "bottomRail", unit: "mm", role: "midRail", notes: "Unex AS.05.06T: VRL2 mid rail (VRL3 in the price list) on ANG connectors, the DIA slides into it, so it needs no baluster holes. Set-out (VD.05): post top down to the connector screws is 112, which leaves 99 clear under the top rail." },
    { id: "wind-diap-mid", scope: "bay", group: "cut", code: "DIAP", description: "Infill adaptor, punched (slides in the mid rail, recessed side to the balusters)", qty: "1", length: "bottomRail", unit: "mm", holes: true, notes: "Unex AS.05.06T: the recessed side of the DIA takes the DTS3 baluster." },
    { id: "wind-bal", ownName: true, scope: "bay", group: "cut", code: "DTS3", description: "Baluster, lower rail to mid rail", qty: "punchedCount((bottomRail + wallPlates) * rakeCos, punchedPitch * rakeCos, balusterWidth, maxClearGap, extraBaluster)", length: "H - underspace - topSpace - balusterRailsMm", when: "pitch == 0", unit: "mm", role: "infill", draw: "punched", notes: "Unex VD.05: lower rail set-out less mid rail set-out less 24. H here is the post top. 732 / 832 / 932 at 1000 / 1100 / 1200 overall with a VRR top rail." },
    { id: "wind-bal-rake", ownName: true, scope: "bay", group: "cut", code: "DTS3", description: "Baluster, lower rail to mid rail (HOLD, slope)", qty: "punchedCount(bottomRail * rakeCos, punchedPitch * rakeCos, balusterWidth, maxClearGap, extraBaluster)", length: "H - underspace - topSpace - balusterRailsMm / rakeCos", when: "pitch != 0", unit: "mm", role: "infill", draw: "punched", notes: "HOLD, DON'T CUT: the Unex VD.05 tables are for level runs. This allows for the rails being on the slope but needs checking on the job." },
    { id: "wind-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Post", qty: "posts", length: POST_LEN, unit: "mm", role: "post" },
    ...plates(),
    { id: "wind-coach", scope: "run", group: "hardware", code: "BCSM608165", description: "M8 x 165 coach screw", qty: "4 * posts", unit: "each", notes: "Same as Ascot." },
    { id: "wind-washer", scope: "run", group: "hardware", code: "WASHER-M8", description: "Neo washer", qty: "4 * posts", unit: "each" },
    { id: "wind-ang", scope: "run", group: "hardware", code: "ANGG", description: "Rail connector, lower and mid rail", qty: "4 * panelCount - 2 * railsOnWall", unit: "each", notes: "Unex AS.05.06T: an ANG connector at each end of the lower and mid rails." },
    { id: "wind-ang-screw", scope: "run", group: "hardware", code: "SCREW-10G-PAN", description: "10G pan screw (FT10-32.T1), connectors to posts, drill 4.1", qty: "8 * panelCount", unit: "each", notes: "Unex AS.05.06T: 2 per connector." },
    { id: "wind-fv10", scope: "run", group: "hardware", code: "SCREW-10G-CSK-25", description: "Screw, inner top rail to post (drill 5.5)", qty: "4 * posts", unit: "each", notes: "Unex AS.05.06T: 4 per post. BCL uses the Anzor 10G x 1in CSK (Matt)." },
    { id: "wind-rivet", scope: "bay", group: "hardware", code: "FS4-4", description: "Rivet, inner rail to top rail (pair within 150 of each panel end, 1000 max between)", qty: "2 * (1 + max(1, ceil((bay - 300) / 1000)))", unit: "each", notes: "Unex AS.05.06T: FS4-4, drill 3.3. Add a pair either side of any top rail joint." },
    { id: "wind-cap-end", scope: "run", group: "hardware", productFrom: "endCapCode", description: "Top rail end cap", qty: "endCaps", unit: "each" },
    { id: "wind-end-rivet", scope: "run", group: "hardware", code: "FS4-6", description: "Rivet, end cap (one side of the top rail only)", qty: "endCaps", when: "endCaps > 0", unit: "each", notes: "Unex p191-192: 1 x FS4-6 per end cap, one side only, or glue." },
    { id: "wind-screw", scope: "run", pass: 2, group: "hardware", code: "SCREW-6G-CSK", description: "Baluster screw (FV6-19, drill 4.1)", qty: "2 * infillCount", unit: "each", notes: "Unex AS.05.06T: 1 per DTS3 end." },
    { id: "wind-drill", scope: "run", pass: 2, group: "milling", code: "DRILL-HOLE-BAL", description: "Drill baluster hole", qty: "2 * infillCount", unit: "each" },
    { id: "wind-fab", scope: "run", pass: 2, group: "labour", code: "FAB", description: "Fabrication", qty: "8 * infillCount - 4 * posts", unit: "min", notes: "Ascot minutes plus 3 a post. Matt, 27 Dec 2026: not much longer than Ascot, just another spigot in the post, and the panels take pretty much the same time. The 3 is an estimate." },
    { id: "wind-install", scope: "run", pass: 2, group: "labour", code: "INSTALL", description: "Installation", qty: "10 * infillCount - 14 * posts", unit: "min", notes: "Same as Ascot (Matt, 27 Dec 2026)." },
  ],
};

// Topline (Unex NZBAL-E13.0). Timber decks take CBBN90 and coach screws; everything else CBBN75. The N rails and CRHP come drilled (Matt, 27 Dec 2026).
const TOPLINE_TIMBER = 'substrate == "timber" || substrate == "single_joist" || substrate == "double_joist" || substrate == "triple_joist"';
const TOPLINE_NOT_TIMBER = 'substrate != "timber" && substrate != "single_joist" && substrate != "double_joist" && substrate != "triple_joist"';
const TOPLINE_CSL = "(H > 1100 ? 4 : (H > 1000 ? 2 : 0))";
const TOPLINE_CSL_HERE = `((isFirst ? startOpen : 0) + (isLast ? finishOpen : 0)) * ${TOPLINE_CSL}`;
const TOPLINE_GAPS = "max(0, finCount - 1)";
// SS.74.15T: rows between fins 1-2 and 2-3 at each end, then every 2nd gap (every 3rd at 1.2 m).
const TOPLINE_ROWS = `(min(${TOPLINE_GAPS}, 4) + max(0, floor((${TOPLINE_GAPS} - 4) / (H > 1100 ? 3 : 2))))`;

const topline: SystemDef = {
  code: "topline",
  name: "Topline",
  family: "postless_fin",
  active: true,
  completeness: "partial",
  postless: true,
  usesGlass: false,
  summary: "Top-fixed fin system on a mounting rail. Fins stop at the rail. Different from Finline, which is side-fixed.",
  decisionNotes: "Built from Unex NZBAL-E13.0 (Matt's scans, 27 Dec 2026). Fin is H − 38 (VD.74.15T), replacing the V6 H − 8. CBB90 mounting rail and double hole packers on timber, CBB75 and single hole packers on concrete, masonry and steel (FS.1T.20.74, FS.3T.19.74, FS.5T.17.74). Fixing rows per SS.74.15T: centred between fins 1 and 2 and fins 2 and 3 at each end, then every 2nd gap (every 3rd at 1.2 m). Solid CSL fins at each free end: none at 1.0 m, 2 at 1.1 m, 4 at 1.2 m. Labour is a placeholder at the Finline per-fin rates.",
  sharedBlocks: ["equal-gap-count", "fin-centres"],
  defaults: { heightMm: 1000, gapMm: 100, fixing: "top", posts: 0, wallEnds: 0, plaMm: 0, capProfile: "CRT", postProfile: "", glassCode: "", glassThicknessMm: 0, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, finDrop: 38, angleDeduct: 25, endGapMin: 55, endGapMax: 100, postWidthForCount: 50, finWidth: 12, cornerFinClearMm: 2 },
  finCentresMax: [[1000, 110], [1100, 100], [1200, 75]],
  rules: [
    { id: "top-crt", scope: "section", group: "cut", code: "CRT", description: "Top rail, outer", qty: "1", length: "sectionLength", unit: "mm", role: "cap" },
    { id: "top-crh", scope: "section", group: "cut", code: "CRHP", description: "Top rail, inner, drilled for the fins", qty: "1", length: "sectionLength", unit: "mm" },
    { id: "top-cbb90", scope: "section", group: "cut", code: "CBBN90", description: "Mounting rail 90 x 12, drilled for the fins (timber)", qty: "1", length: ends("angleDeduct"), when: TOPLINE_TIMBER, unit: "mm", notes: "Unex FS.1T.20.74." },
    { id: "top-cbb75", scope: "section", group: "cut", code: "CBBN75", description: "Mounting rail 75 x 12, drilled for the fins (concrete or steel)", qty: "1", length: ends("angleDeduct"), when: TOPLINE_NOT_TIMBER, unit: "mm", notes: "Unex FS.3T.19.74 / FS.5T.17.74." },
    { id: "top-fin", scope: "bay", group: "cut", code: "CTL", description: "Fin, light", qty: `max(0, finCount - ${TOPLINE_CSL_HERE})`, length: "H - finDrop", unit: "mm", role: "infill", draw: "even", notes: "Unex VD.74.15T: FH = H − 38." },
    { id: "top-csl", scope: "bay", group: "cut", code: "CSL", description: "Fin, solid 40 x 12, at a free end", qty: TOPLINE_CSL_HERE, length: "H - finDrop", unit: "mm", notes: "Unex SS.74.15T: 2 at 1.1 m, 4 at 1.2 m at each free end. Drill per p51 (2 x 4.3 blind 20 deep top, 2 x 4.3 blind 43 deep bottom)." },
    { id: "top-packer-j", scope: "bay", group: "hardware", code: "PK090-100BTJ", description: "Packer 90 x 100 x 10, 2 holes (timber), centred on each pair of coach screws", qty: TOPLINE_ROWS, when: TOPLINE_TIMBER, exportAs: "fixRows", unit: "each", notes: "Manual calls it PK090-090BTJ; the price list has PK090-100BTJ." },
    { id: "top-coach", scope: "bay", group: "hardware", code: "BCSM608165", description: "M8 x 165 coach screw, 2 per fixing row", qty: `2 * ${TOPLINE_ROWS}`, when: TOPLINE_TIMBER, unit: "each", notes: "Unex FC8-165 (FS.1T.20.74). BCL buys coach screws from Anzor." },
    { id: "top-coach-washer", scope: "bay", group: "hardware", code: "WASHER-M8", description: "Washer for the coach screw", qty: `2 * ${TOPLINE_ROWS}`, when: TOPLINE_TIMBER, unit: "each" },
    { id: "top-packer-w", scope: "bay", group: "hardware", code: "PK075-090BTW", description: "Packer 75 x 90 x 10, 1 hole (concrete or steel), at each fixing", qty: TOPLINE_ROWS, when: TOPLINE_NOT_TIMBER, exportAs: "fixRows", unit: "each" },
    { id: "top-dome", scope: "bay", group: "hardware", code: "NTDM610", description: "M10 dome nut on the threaded rod", qty: TOPLINE_ROWS, when: 'substrate == "concrete" || substrate == "masonry"', unit: "each", notes: "Unex FS.3T.19.74: M10 rod 90 min embedment (FE10-125 typical), FW10-21 + FWP10-22G washers." },
    { id: "top-washer10", scope: "bay", group: "hardware", code: "WASHER-M10", description: "M10 washer", qty: TOPLINE_ROWS, when: 'substrate == "concrete" || substrate == "masonry"', unit: "each" },
    { id: "top-chem", scope: "run", pass: 2, group: "hardware", code: "TEC5", description: "Chemset: Epcon G5 Xtrem 600 ml epoxy cartridge, M10 rods into concrete", qty: "ceil(sumFixRows / 40)", when: 'substrate == "concrete" || substrate == "masonry"', unit: "each" },
    { id: "top-chem-nozzle", scope: "run", pass: 2, group: "hardware", code: "TEN2", description: "Chemset mixing nozzle", qty: "2 * ceil(sumFixRows / 40)", when: 'substrate == "concrete" || substrate == "masonry"', unit: "each" },
    { id: "top-bolt", scope: "bay", group: "hardware", code: "FB10-60", description: "M10 x 60 S/S bolt through the steel flange", qty: TOPLINE_ROWS, when: 'substrate == "steel"', unit: "each", notes: "Unex FS.5T.17.74." },
    { id: "top-nyloc", scope: "bay", group: "hardware", code: "FN10N", description: "M10 nyloc nut", qty: TOPLINE_ROWS, when: 'substrate == "steel"', unit: "each" },
    { id: "top-fw10", scope: "bay", group: "hardware", code: "FW10-21", description: "M10 S/S washer, 21 OD (bolt head and nut)", qty: `2 * ${TOPLINE_ROWS}`, when: 'substrate == "steel"', unit: "each" },
    { id: "top-fwp10", scope: "bay", group: "hardware", code: "FWP10-22G", description: "M10 polymer washer, 22 OD, under the S/S washer on the rail", qty: TOPLINE_ROWS, when: 'substrate == "steel"', unit: "each" },
    { id: "top-tape", scope: "run", group: "hardware", code: "TSS75", description: "Separation tape 75 mm x 25 m, rail to steel", qty: "ceil(L / 25000)", when: 'substrate == "steel"', unit: "each", notes: "Rolls of 25 m." },
    { id: "top-fv10", scope: "run", pass: 2, group: "hardware", code: "FV10-19.T1", description: "Screw, inner top rail to fin (drill 5.5 in the rail)", qty: "2 * infillCount", unit: "each", notes: "Unex AS.74.15T: 2 per fin." },
    { id: "top-fvht", scope: "run", pass: 2, group: "hardware", code: "FVHT10-50.T1", description: "Screw, mounting rail to fin (5.5 clearance hole in the rail)", qty: "2 * infillCount", unit: "each", notes: "Unex AS.74.15T / p48: 2 per fin, Unex screws only." },
    { id: "top-rivet", scope: "section", group: "hardware", code: "FS4-4", description: "Rivet, outer top rail to inner (drill 3.3)", qty: "2 * (1 + max(1, ceil((sectionLength - 300) / 1000)) + cornerEnds)", unit: "each", notes: "Unex AS.74.15T: a pair within 150 of each end, 2 pairs at a corner end (p47) and at 1000 max between. Add a pair each side of any joint." },
    { id: "top-cct", scope: "run", group: "hardware", productFrom: "endCapCode", description: "End cap for the CRT top rail", qty: "endCaps", when: "endCaps > 0", unit: "each" },
    ...FIN_GUSSETS,
    { id: "top-fab", scope: "run", pass: 2, group: "labour", code: "FAB", description: "Fabrication", qty: "3 * infillCount", unit: "min", notes: "Estimate. Matt, 27 Dec 2026: the rails come drilled, so it is cut the fins and put the screws in, probably the easiest style to make. About half the Ascot minutes a metre." },
    { id: "top-install", scope: "run", pass: 2, group: "labour", code: "INSTALL", description: "Installation", qty: "5 * infillCount + 5 * sumFixRows", unit: "min", notes: "Placeholder: Finline per-fin rate plus 5 min a fixing." },
  ],
};

const keston: SystemDef = {
  code: "keston",
  name: "Keston",
  family: "fin_style",
  active: true,
  completeness: "partial",
  postless: false,
  usesGlass: false,
  summary: "40 × 16 mm fins between posts, with a smaller gap under the bottom rail.",
  decisionNotes: "Fin count uses the equal-gap rule. Fin cut length is not confirmed, so no fin bars are generated — only the count, as a note.",
  sharedBlocks: ["posted-cap-40", "post-family", "equal-gap-count", "base-plate-matrix"],
  defaults: { heightMm: 1030, gapMm: 100, fixing: "face", posts: 3, wallEnds: 0, plaMm: 200, capProfile: "VRR", postProfile: "VPH2", glassCode: "", glassThicknessMm: 0, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, endGapMin: 55, endGapMax: 100, postWidthForCount: 50 },
  rules: [
    { id: "kes-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: CAP_LEN, unit: "mm", role: "cap" },
    { id: "kes-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Post", qty: "posts", length: POST_LEN, unit: "mm", role: "post" },
    { id: "kes-fins", scope: "bay", group: "note", code: "DTF", description: "Fins — length not confirmed", qty: "balusterCount(bay, postWidthForCount, gap, endGapMin, endGapMax)", unit: "each" },
    ...plates(),
  ],
};

const vetro: SystemDef = {
  code: "vetro",
  name: "Vetro",
  family: "semi_frameless",
  active: true,
  completeness: "partial",
  postless: false,
  usesGlass: true,
  summary: "Semi-frameless. Rail-free Vetro takes toughened laminated glass (EVA or SentryGlas). With a side rail it takes toughened.",
  decisionNotes: "Parts follow Unex AS.35.00 (NZBAL-C12.0, Matt's photos): recess posts, AIA + AKS2 under the glass, SRG/SWE glazing seals, structural silicone on both vertical edges, ACPR/ACPE post caps. Post centres check against SS.35.00 and the Vetro-only fixing pages. Cut sizes follow VD.35.00. The VRE side rail follows AS.35.08S and VD.35.08S. Still partial: the side rail lengths are on HOLD (how far it runs past the end posts and round corners is not printed), and the LRR side rail is not generated. SS.35.00 asks for EVA toughened laminated glass.",
  sharedBlocks: ["base-plate-matrix"],
  defaults: { heightMm: 1030, gapMm: 0, fixing: "face", posts: 4, wallEnds: 0, plaMm: 0, capProfile: "", postProfile: "APS", glassCode: "13.2SGP", glassThicknessMm: 13.2, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...POST_PARAMS, underspace: 88, glassHeightDrop: 88, topExtension: 2, glassClearance: 2, glazingCover: 21, glazingCoverAps: 16 },
  rules: [
    { id: "vetro-glass", scope: "bay", group: "glass", productFrom: "glassCode", description: "Glass pane", qty: "1", width: 'bay - postAlong + 2 * (postProfile == "APS" || postProfile == "APS2" ? glazingCoverAps : glazingCover) - glassClearance', height: "H - underspace", unit: "pane", draw: "glass", notes: "Unex VD.35.00: GH = H - U (U 88). Width runs into each post recess by the glazing cover (APS 16, APE/APR2/APQ2 21), less 2 mm clearance as on Spectra. With no rail SS.35.00 asks for EVA toughened laminated; with the VRE side rail SS.35.08S asks for Grade A toughened. Flat polish the edges that show." },
    { id: "vetro-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Recess post", qty: "posts", length: 'fixing == "top" ? H + topExtension - basePlateMm : H + topExtension + faceDown + pla', unit: "mm", role: "post", notes: "Unex VD.35.00: PH = H + TE - 12 on a 12 mm base plate (TE 2). Face fix adds decking plus joist, and any extra post length typed." },
    { id: "vetro-aia", scope: "bay", group: "cut", code: "AIA", description: "Insert in the post recess under the glass, carries it to the base plate", qty: "2", length: 'fixing == "face" ? underspace - 6 + faceDown + pla : underspace - 18', unit: "mm", notes: "Unex VD.35.00: ILL = U - 18 = 70 on a 12 mm base plate. Side fixed, it runs down to the AAPS blank at the post foot (p154), so add the 12 back and the post below the deck. AKS2 press fits on top." },
    ...plates(),
    { id: "vetro-aks", scope: "bay", group: "hardware", code: "AKS2", description: "Glass support plate, push fit on the AIA insert", qty: "2", when: "abs(pitch) < 0.5", unit: "each", notes: "Unex AS.35.00, p153-154." },
    { id: "vetro-aksv", scope: "bay", group: "hardware", code: "AKSVS.BK", description: "Stair glass support kit (AKSV plate with SBC setting block), glued on top of the AIA", qty: "2", when: "abs(pitch) >= 0.5", unit: "each", notes: "Unex p155: 40° maximum. Cut the AIA top to the stair angle. The AIA each side of a post differs in length so the glass bottoms line up. Glue the AKSV with Terostat MS 930 or MS 939." },
    { id: "vetro-cap-aps", scope: "run", group: "hardware", code: "ACPR", description: "Post cap, machined, 50 x 50 post", qty: "posts", when: 'postProfile != "APE" && postProfile != "APE2"', unit: "each", notes: "Unex AS.35.00: push fit after glazing, a little silicone on the prongs." },
    { id: "vetro-cap-ape", scope: "run", group: "hardware", code: "ACPE", description: "Post cap, machined, 50 x 60 post", qty: "posts", when: 'postProfile == "APE" || postProfile == "APE2"', unit: "each", notes: "Unex AS.35.00." },
    ...glazingSeals("vetro", "2 * panelCount * (H - glassHeightDrop) / 1000", "post recess"),
    { id: "vetro-silicone", scope: "run", group: "hardware", code: "TASV60C", description: "Structural glazing silicone (Bostik V60), both vertical glass edges full height", qty: "ceil(2 * panelCount * (H - glassHeightDrop) / 1000 / 4)", when: "sideRail == 0", unit: "each", notes: "Unex SS.35.00 note 4 and AS.35.00. The side rail version (AS.35.08S) does not list it. About 4 m of edge per cartridge is my estimate, not a Unex figure." },
    { id: "vetro-side", scope: "section", group: "cut", code: "VRE", ownName: true, description: "Side rail (HOLD, DON'T CUT: end post to end post only, what it runs past them is not set)", qty: "1", length: "sectionLength", when: "sideRail == 1", unit: "mm", notes: "Unex VD.35.08S: top of the rail level with the top of the glass, outside the posts on LBWN8 brackets." },
    { id: "vetro-side-drh", scope: "section", group: "cut", code: "DRH", ownName: true, description: "Inner side rail (HOLD, DON'T CUT: end post to end post only, what it runs past them is not set)", qty: "1", length: "sectionLength", when: "sideRail == 1", unit: "mm", notes: "Unex AS.35.08S." },
    { id: "vetro-lbwn-pc", scope: "run", group: "hardware", code: "LBWN.P1", description: "Side rail bracket kit LBWN8 with post insert, powder coated, fixed 82 down from the post top", qty: "posts", when: "sideRail == 1 && coated == 1", unit: "each", notes: "Unex VD.35.08S: HF = TE + 80 = 82, on the centre of the post." },
    { id: "vetro-lbwn", scope: "run", group: "hardware", code: "LBWN.PF", description: "Side rail bracket kit LBWN8 with post insert, polished, fixed 82 down from the post top", qty: "posts", when: "sideRail == 1 && coated == 0", unit: "each", notes: "Unex VD.35.08S: HF = TE + 80 = 82, on the centre of the post." },
    { id: "vetro-side-screw", scope: "run", group: "hardware", code: "FV10-19TR.T1", description: "Screw, bracket to inner side rail (drill 4.1)", qty: "2 * posts", when: "sideRail == 1", unit: "each", notes: "Unex AS.35.08S draws 2 a bracket." },
    { id: "vetro-side-rivet", scope: "section", group: "hardware", code: "FS4-4B", description: "Rivet, inner rail to side rail (pair 150 from each end, 1000 max between, drill 3.3)", qty: "2 * (1 + max(1, ceil((sectionLength - 300) / 1000)))", when: "sideRail == 1", unit: "each", notes: "Unex AS.35.08S: pairs at 1000 max. The 150 is from the Panorama rail." },
    { id: "vetro-side-cap", scope: "run", group: "hardware", code: "VECT", description: "Side rail end cap", qty: "endCaps", when: "sideRail == 1", unit: "each" },
    { id: "vetro-glaze", scope: "run", group: "labour", code: "GLAZE", description: "Glazing", qty: "20 * panelCount", unit: "min" },
  ],
};

/** Panorama lengths and glass that can't be cut yet print HOLD: rails at a corner, corners that are not square, or where Unex has no height for it. */
function holdWhen(rule: Rule, hold: string, why: string): Rule[] {
  const and = (extra: string) => (rule.when ? `(${rule.when}) && ${extra}` : extra);
  return [
    { ...rule, ownName: true, when: and(`${hold} == 0`) },
    { ...rule, ownName: true, id: `${rule.id}-hold`, when: and(`${hold} > 0`), description: `${rule.description} (HOLD, DON'T CUT: ${why})` },
  ];
}

const PAN_TIMBER = 'substrate == "timber" || substrate == "single_joist" || substrate == "double_joist" || substrate == "triple_joist"';
const PAN_CONCRETE = 'substrate == "concrete" || substrate == "masonry"';

function panoramaRules(): Rule[] {
  const each = (id: string, code: string, description: string, qty: string, when?: string, notes?: string, pass?: 2): Rule => ({ id: `pan-${id}`, scope: "run", group: "hardware", code, description, qty, unit: "each", when, notes, ...(pass ? { pass } : {}) });
  const clamp = (size: number, when: string): Rule[] => (["C", "D"] as const).map((type) => ({
    id: `pan-clamp-${size}${type.toLowerCase()}`, scope: "bay", group: "hardware", code: `AGS-${size}-020${type}`,
    description: `Glass clamp set, ${type === "C" ? "one centre fixing" : "two fixings"}`, qty: "clampCount", unit: "each",
    when: `${when} && ${type === "D" ? `(${PAN_TIMBER})` : `(${PAN_CONCRETE} || substrate == "steel")`}`, exportAs: "clamps",
    notes: "Unex guide 3.3: first and last clamp 200 from the ends of the pane, the rest even. Unex pp90-93: D sets on timber, C sets on concrete and steel.",
  }));
  // Seals run in the channel, and again in a top rail. Priced by the 25 m roll.
  const roll = (code: string, description: string, when: string): Rule => each(code.toLowerCase(), code, `${description}, 25 m roll`, "ceil(L * (railTop ? 2 : 1) / 25000)", when, "Unex AS.61 and guide 5.3. The wedge goes on the deck side.");
  return [
    ...holdWhen({ id: "pan-back", scope: "section", group: "cut", code: "ABS150-13R", description: "Back channel, pre-drilled", qty: "1", length: "sectionLength", unit: "mm", notes: "Unex guide 2.1: place the cuts so the clamps land on the drilled holes, or drill new ones at the clamp centres." }, "cornerHold", "corner end"),
    ...holdWhen({ id: "pan-cover", scope: "section", group: "cut", code: "AVS150-13", description: "Front cover", qty: "1", length: "sectionLength", unit: "mm", notes: "Unex p152: AVS150-13 is the front, ABS150-13R the back." }, "cornerHold", "corner end"),
    ...holdWhen({ id: "pan-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: "sectionLength", when: "railTop == 1", unit: "mm", role: "cap", notes: "Unex guide 1.6: keep its joins away from joins in the inner rail." }, "cornerEnds", "corner end"),
    { id: "pan-link", scope: "section", group: "cut", code: "S25", description: "Link rail, stainless (HOLD, DON'T CUT: bracket and corner sizes not known)", qty: "1", length: "sectionLength", when: "railLink == 1", unit: "mm", role: "cap", ownName: true, notes: "Opus S25-SS, 25 x 21, 2205 stainless, 5800 lengths. Satin is assumed. S25-PS is polished, S25-BK black." },
    ...holdWhen({ id: "pan-pzt", scope: "section", group: "cut", code: "PZT", description: "Inner top rail, siliconed to the glass", qty: "1", length: "sectionLength", when: "railTop == 1", unit: "mm" }, "cornerEnds", "corner end"),
    ...holdWhen({ id: "pan-side", scope: "section", group: "cut", code: "VRE", description: "Side rail", qty: "1", length: "sectionLength", when: "railSide == 1", unit: "mm" }, "cornerEnds", "corner end"),
    ...holdWhen({ id: "pan-side-drh", scope: "section", group: "cut", code: "DRH", description: "Inner side rail", qty: "1", length: "sectionLength", when: "railSide == 1", unit: "mm" }, "cornerEnds", "corner end"),
    ...holdWhen({ id: "pan-glass", scope: "bay", group: "glass", productFrom: "glassCode", description: "Glass pane, into the channel", qty: "1", width: "paneWidth", height: "H + glassInChannel - railTopDrop", unit: "pane", draw: "glass", notes: "Unex VD.61.00 and VD.61.08T: H + 98 with no rail, H + 98 - 12 under a VRE top rail. H is from the top of the channel." }, "glassHold", "see the notes"),
    ...clamp(12, "glassT < 13"),
    ...clamp(13, "glassT >= 13 && glassT < 14"),
    ...clamp(14, "glassT >= 14 && glassT < 14.8"),
    ...clamp(15, "glassT >= 14.8 && glassT < 15.8"),
    ...clamp(16, "glassT >= 15.8"),
    each("screw", "FCP8-165", "M8 x 165 S/S coach screw kit, clamps to the edge joist", "2 * sumClamps", PAN_TIMBER, "Unex p90 and p91: 2 a clamp, 60 below the top of the channel. Edge joist 90 minimum dry with 86 of thread in, 135 minimum wet with 100 of thread in and Sika Supergrip 2 hour. M8 rod right through is the other way.", 2),
    each("stud", "FE12-150", "M12 x 150 S/S stud, clamps to the slab", "sumClamps", PAN_CONCRETE, "Unex p92: 1 a clamp, 110 into the concrete, 60 below the top, slab 130 minimum. Sticks out 24 at most. The 11.5 packing leaves room: 150 less 24 less 11.5 is 114 in. Longer if there is anything else between the channel and the concrete.", 2),
    each("stud-nut", "FN12", "M12 nut", "sumClamps", PAN_CONCRETE, undefined, 2),
    each("epoxy", "TEC5", "Chemset: Epcon G5 Xtrem 600 ml epoxy cartridge, M12 studs", "ceil(sumClamps / 27)", PAN_CONCRETE, "Unex p92 names Epcon C6 Plus (TEC2), which is not in the price list. 27 studs a cartridge is the Extreme manual's figure for M12 x 150.", 2),
    each("nozzle", "TEN2", "Chemset mixing nozzle", "2 * ceil(sumClamps / 27)", PAN_CONCRETE, undefined, 2),
    each("bolt", "FB12-40", "M12 x 40 S/S bolt, clamps to the steel", "sumClamps", 'substrate == "steel"', "Unex p93: 1 a clamp, 60 minimum below the top of a PFC at least 150 deep.", 2),
    each("bolt-nut", "FN12N", "M12 nyloc nut", "sumClamps", 'substrate == "steel"', undefined, 2),
    each("tape", "TSS90", "Separation tape 90 mm, channel to steel", "ceil(L / 25000)", 'substrate == "steel"', "Unex p93. A 25 m roll is assumed."),
    each("washer", "FW12-24", "M12 S/S washer", 'sumClamps * (substrate == "steel" ? 2 : 1)', `${PAN_CONCRETE} || substrate == "steel"`, undefined, 2),
    each("washer-p", "FWP12-24G", "M12 polymer washer", "sumClamps", `${PAN_CONCRETE} || substrate == "steel"`, "Unex p92 and p93: under the S/S washer on the clamp.", 2),
    each("packer", "PK100-120BSY", "Packer 100 x 120 x 10 behind the channel, one a clamp", "sumClamps", PAN_CONCRETE, "Unex D13.0 components page: PK100-120BSY is the concrete packer, 1 a clamp (p92 draws a PK050-120BSY, which is not in the price list). None on dry timber (Matt, 27 Dec 2026), where Unex p90 has two PK050-120BSV and a gasket.", 2),
    each("packer-rivet", "FS4-4", "Rivet, packer to the back channel", "sumClamps", PAN_CONCRETE, "Unex D13.0 components page: 1 a packer through the small hole, from inside the channel, so it can't turn on site.", 2),
    each("gasket", "SG120-12", "Neoprene gasket strip 120 wide x 1200 x 1.5, packers to the slab", "ceil(sumClamps / 12)", PAN_CONCRETE, "Unex D13.0 components page: self adhesive, no holes, cut to size between the packers and the slab. 100 a packer gives 12 from a strip.", 2),
    each("epdm-washer", "EPDM-WASHER", "EPDM washer behind the channel, one a coach screw (Anzor)", "2 * sumClamps", 'substrate == "triple_joist" && epdmStrip == 0 && channelPacking > 0', "Matt, 27 Dec 2026: the strip is better, washers move and don't sit flat. One a screw is our count. The Anzor code and price are still to come.", 2),
    { id: "pan-epdm-strip", scope: "run", group: "hardware", code: "EPDM-STRIP", description: "EPDM strip behind the channel, full length", qty: "L / 1000", unit: "m", when: 'substrate == "triple_joist" && epdmStrip == 1 && channelPacking > 0', notes: "Matt, 27 Dec 2026: EPDM on wet timber, about 2 thick. Price still to come." },
    roll("SRG40-25", "Retained gasket, 12 mm glass", "glassT < 13"),
    roll("SRG30-25", "Retained gasket, 13.52 and 14.28 mm glass", "glassT >= 13 && glassT < 14.8"),
    roll("SRG20-25", "Retained gasket, 15 and 16.28 mm glass", "glassT >= 14.8"),
    roll("SWE35-25", "Wedge, 12 mm glass", "glassT < 13"),
    roll("SWE30-25", "Wedge, 13.52 mm glass", "glassT >= 13 && glassT < 14"),
    roll("SWE25-25", "Wedge, 14.28 and 15 mm glass", "glassT >= 14 && glassT < 15.8"),
    roll("SWE20-25", "Wedge, 16.28 mm glass", "glassT >= 15.8"),
    { id: "pan-sbc", scope: "bay", group: "hardware", code: "SBC", description: "Setting block in the top rail, 500 centres", qty: "ceil(bay / 500) + 1", when: "railTop == 1", unit: "each", notes: "Unex AS.61.08T." },
    { id: "pan-link-rubber", scope: "run", group: "hardware", code: "S25GR", description: "S25 glass rubber, 12 to 13.5 mm glass", qty: "ceil(L / 1000)", when: "railLink == 1", unit: "m", notes: "Opus, sold by the metre." },
    each("link-corner", "S25J90-SS", "S25 fixed 90° corner", "cornersSquare", "railLink == 1 && cornersSquare > 0", "Opus."),
    each("link-corner-adj", "S25HAJ-SS", "S25 horizontal adjustable joiner", "corners - cornersSquare", "railLink == 1 && corners > cornersSquare", "Opus."),
    { id: "pan-link-join", scope: "section", group: "hardware", code: "S25J180-SS", description: "S25 inline joiner", qty: "ceil(sectionLength / 5800) - 1", when: "railLink == 1 && sectionLength > 5800", unit: "each", notes: "Opus." },
    each("link-wall-l", "S25WAL-SS", "S25 wall bracket, left hand", "1", "railLink == 1 && wallStart == 1", "Opus. Start of the run taken as the left hand end. Check the hand."),
    each("link-wall-r", "S25WAR-SS", "S25 wall bracket, right hand", "1", "railLink == 1 && wallFinish == 1", "Opus. End of the run taken as the right hand end. Check the hand."),
    each("link-end", "S25EC-SS", "S25 end cap", "endCaps", "railLink == 1 && endCaps > 0", "Opus."),
    { id: "pan-lbwg", scope: "bay", group: "hardware", code: "LBWG.PF", description: "Side rail bracket, 150 in from each end of the pane", qty: "2", when: "railSide == 1", unit: "each", notes: "Unex guide 5.2: at least 2 a pane." },
    { id: "pan-lbwg-screw", scope: "bay", group: "hardware", code: "SCREW-10G-CSK-25", description: "Screw, bracket to inner side rail (drill 4.1)", qty: "4", when: "railSide == 1", unit: "each", notes: "Unex AS.61.08S: 2 a bracket." },
    { id: "pan-rivet", scope: "section", group: "hardware", code: "FS4-4", description: "Rivet, inner rail to rail (pair 150 from each end, 1000 max between)", qty: "2 * (1 + max(1, ceil((sectionLength - 300) / 1000)))", when: "railTop == 1 || railSide == 1", unit: "each", notes: "Unex AS.61: drill 3.3." },
    { id: "pan-cover-screw", scope: "section", group: "hardware", code: "FTH10-19", description: "Self drilling screw, front cover, 1000 centres between clamps", qty: "ceil(sectionLength / 1000) + 1", unit: "each", notes: "Unex guide 5.1." },
    { id: "pan-joiner", scope: "section", group: "hardware", code: "AIVS3-02", description: "Front cover joiner", qty: "ceil(sectionLength / 6000) - 1", when: "sectionLength > 6000", unit: "each", notes: "Unex guide 5.1 calls it AVIS-02." },
    each("end", "ACS-13", "Channel end cap", "endCaps", "endCaps > 0", "Unex guide 5.4: every free end."),
    each("end-screw", "FV8-19", "Screw, end cap", "2 * endCaps", "endCaps > 0", "Unex guide 5.4: 2 an end cap."),
    each("silicone", "TASV60C", "Structural silicone (Bostik V60), top rail bead", "ceil(L / 1000 / 4)", "railTop == 1", "Unex guide 5.2. The gaps between panes are open. About 4 m a cartridge is our estimate."),
    { id: "pan-fab", scope: "run", group: "labour", code: "FAB", description: "Fabrication", qty: "20 * panelCount", unit: "min", notes: "Placeholder until Matt gives a time." },
    { id: "pan-install", scope: "run", pass: 2, group: "labour", code: "INSTALL", description: "Installation, channel, clamps and glass", qty: "10 * sumClamps + 20 * panelCount", unit: "min", notes: "Placeholder until Matt gives a time." },
  ];
}

const panorama: SystemDef = {
  code: "panorama",
  name: "Panorama",
  family: "postless_glass",
  active: true,
  completeness: "partial",
  postless: true,
  usesGlass: true,
  summary: "Frameless glass clamped in a side fixed channel (Unex AZS3). No posts. With no rail, or a top rail or side rail on the glass.",
  decisionNotes: "Built from Unex NZBAL-D13.0 (Matt's photos, 27 Dec 2026). The height is overall, above the deck. Glass is H + 98 with no rail (VD.61.00) and H + 86 under a VRE top rail (VD.61.08T), replacing the V6 H + 93. Clamps go 200 in from each end of a pane, then even, inside the Unex centres for the height and wind. Panes have a 20 mm open gap, along the run and at a square corner, where one pane runs past the other (Matt, 27 Dec 2026). The channel and cover are mitred at a square corner (Matt). Still partial: rail lengths at corners, slopes, the side rail glass height and ART and PRR heights are on HOLD, and the workshop and install minutes are placeholders.",
  sharedBlocks: [],
  defaults: { heightMm: 1000, gapMm: 0, fixing: "face", posts: 0, wallEnds: 0, plaMm: 0, capProfile: "", postProfile: "", glassCode: "013.52  SEN TGH LAM", glassThicknessMm: 13.52, substrate: "concrete", finishGroup: "PC1" },
  parameters: {
    ...POST_PARAMS,
    underspace: 0,
    /** Clear gap between panes and at a corner (Matt, 27 Dec 2026). Unex guide 4.2 allows 12 to 95 along a run. */
    paneGapMm: 20,
    /** Unex VD.61: the glass goes 98 down into the 150 channel. */
    glassInChannel: 98,
    /** The height is overall. The rail comes off the glass in the glass rule. */
    postCapDeductMm: 0,
  },
  rules: panoramaRules(),
};

const SAFA_SPAN_SAF: Array<[number, number]> = [
  [1000, 1280],
  [1100, 1150],
  [1200, 1040],
];
const SAFA_SPAN_STH: Array<[number, number]> = [
  [1000, 1600],
  [1100, 1400],
  [1200, 1200],
];

const safa: SystemDef = {
  code: "safa-slat",
  name: "Safa-Slat",
  family: "framed_baluster",
  active: true,
  completeness: "complete",
  postless: false,
  usesGlass: false,
  summary: "Horizontal or vertical aluminium slats. SAF is 50 × 16 mm. Structa-Slat (STH) is 70 × 19 mm for longer bays.",
  decisionNotes:
    "Slats sit on an AIA insert. The sheet allows up to 15 mm between slats. Low-wind residential centres are 1280, 1150 and 1040 mm at 1000, 1100 and 1200 mm on APS2. A higher wind speed shortens that, and the designer does not ask for wind speed yet. The quote still offers VPH2. Saw kerf is the company 3.5 mm setting, applied between pieces on the bar.",
  sharedBlocks: ["posted-cap-40", "post-family", "safa-slats", "auto-posts", "base-plate-matrix"],
  defaults: {
    heightMm: 1000,
    gapMm: 98,
    fixing: "face",
    posts: 0,
    wallEnds: 0,
    plaMm: 0,
    capProfile: "VRR",
    postProfile: "VPH2",
    glassCode: "",
    glassThicknessMm: 0,
    substrate: "concrete",
    finishGroup: "PC1",
  },
  parameters: {
    ...POST_PARAMS,
    bottomClear: 80,
    topClear: 40,
    slatDeduct: 20,
    infillDrop: 40,
    holePitch: 100,
    slatFaceSaf: 50,
    slatFaceSth: 70,
    screwsPerSlatSaf: 2,
    screwsPerSlatSth: 4,
  },
  sMaxMm: { SAF: SAFA_SPAN_SAF, STH: SAFA_SPAN_STH, VPH2: SAFA_SPAN_SAF },
  rules: [
    { id: "safa-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail", qty: "1", length: CAP_LEN, unit: "mm", role: "cap" },
    {
      id: "safa-infill-drilled",
      scope: "bay",
      group: "cut",
      code: "AIAP",
      description: "Infill, predrilled for 13 mm gaps",
      qty: "2",
      length: 'slatAxis == "vertical" ? bay - slatDeduct : H - infillDrop',
      unit: "mm",
      when: "gap >= 12 && gap <= 14",
    },
    {
      id: "safa-infill",
      scope: "bay",
      group: "cut",
      code: "AIAP",
      description: "Infill, mill to the slat positions",
      qty: "2",
      length: 'slatAxis == "vertical" ? bay - slatDeduct : H - infillDrop',
      unit: "mm",
      when: "gap < 12 || gap > 14",
      notes: "The stock AIAP drill pitch is 13 mm. This gap does not match it.",
    },
    {
      id: "safa-slat",
      scope: "bay",
      group: "cut",
      productFrom: "slatCode",
      description: "Slat",
      qty: 'slatAxis == "vertical" ? evenSlatCount(bay - slatDeduct, slatFace, gap) : evenSlatCount(H - bottomClear - topClear, slatFace, gap)',
      length: 'slatAxis == "vertical" ? H - bottomClear - topClear : bay - slatDeduct',
      unit: "mm",
      role: "infill",
      draw: "slats",
      notes: "Finished length. The 3.5 mm saw kerf is taken between pieces when the bar is nested.",
    },
    { id: "safa-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Post", qty: "posts", length: POST_LEN, unit: "mm", role: "post", notes: "V6 component family SAFA SLAT POSTS. Priced here as the selected post extrusion." },
    ...plates(),
    { id: "safa-rod", scope: "run", group: "hardware", code: "SDSM610150", description: "M10 threaded rod", qty: "2 * posts", when: 'fixing == "top"', unit: "each" },
    { id: "safa-dome", scope: "run", group: "hardware", code: "NTDM610", description: "M10 dome nut", qty: "2 * posts", when: 'fixing == "top"', unit: "each" },
    { id: "safa-washer10", scope: "run", group: "hardware", code: "WASHER-M10", description: "M10 washer", qty: "2 * posts", when: 'fixing == "top"', unit: "each" },
    { id: "safa-coach", scope: "run", group: "hardware", code: "BCSM608165", description: "M8 coach screw", qty: "4 * posts", when: 'fixing == "face"', unit: "each" },
    { id: "safa-washer8", scope: "run", group: "hardware", code: "WASHER-M8", description: "Neo washer", qty: "4 * posts", when: 'fixing == "face"', unit: "each" },
    { id: "safa-cap-end", scope: "run", group: "hardware", productFrom: "endCapCode", description: "Top rail end cap", qty: "endCaps", unit: "each" },
    { id: "safa-screw", scope: "run", pass: 2, group: "hardware", code: "SSTHG12050T17", description: "Slat screw, 12G x 50", qty: "screwsPerSlat * infillCount", unit: "each" },
    {
      id: "safa-holes",
      scope: "run",
      pass: 2,
      group: "milling",
      code: "MILL-SAFA-POST",
      description: "Punch or mill post holes",
      qty: "floor((H - bottomClear - topClear) / holePitch) * posts",
      unit: "each",
      notes: "Hole pitch is the holePitch setting, in millimetres.",
    },
  ],
};

const EXTREME_PARAMS = {
  ...POST_PARAMS,
  /** Set per series in extreme.ts: 44 and 14 for X1500, 50 and 16 for X3000. */
  postCapDeductMm: 44,
  basePlateMm: 14,
  stairPlateMm: 14,
  series: 1500,
  sideDepthMm: 240,
  underspace: 88,
  innerDeduct: 0,
  joistMm: 240,
  /** Past the outside face of an end post, as on the framed styles. */
  railEndOverhangMm: 25,
  /** ARN lower rail, mouth down under balusters and mouth up under glass. */
  arnHeightMm: 30,
  postWidthForCount: 60,
};

/** Shared by both Extreme infills. H here is the post top: the overall height less the 44 or 50 rail. */
function extremeCommon(rivetCentres: number): Rule[] {
  const top = (sub: string) => `fixing == "top" && substrate == "${sub}"`;
  const side = (sub: string) => `fixing == "face" && substrate == "${sub}"`;
  const timber = '(substrate == "timber" || substrate == "single_joist" || substrate == "double_joist" || substrate == "triple_joist")';
  const each = (id: string, code: string, description: string, qty: string, when?: string, notes?: string): Rule => ({ id: `ext-${id}`, scope: "run", group: "hardware", code, description, qty, unit: "each", when, notes });
  return [
    { id: "ext-cap", scope: "section", group: "cut", productFrom: "capProfile", description: "Top rail, outer", qty: "1", length: "capLength", unit: "mm", role: "cap", notes: "One length over a straight section. Unex p64: put joins about a quarter of the way across a panel." },
    { id: "ext-hrz", scope: "bay", group: "cut", code: "HRZ", description: "Top rail, inner", qty: "1", length: "railLength", when: "series == 1500", unit: "mm", role: "topInner", holes: false, notes: "Joins over the centre of the post (Unex p46-47)." },
    { id: "ext-erz", scope: "bay", group: "cut", code: "ERZ", description: "Top rail, inner", qty: "1", length: "railLength", when: "series == 3000", unit: "mm", role: "topInner", holes: false, notes: "Joins over the centre of the post (Unex p49-50)." },
    { id: "ext-post", scope: "run", group: "cut", productFrom: "postProfile", description: "Post", qty: "posts", length: "postLength + pla", unit: "mm", role: "post", notes: "Unex p46-50: on a base plate, H - 58 (X1500, 14 plate) or H - 66 (X3000, 16 plate). Side fixed, the foot finishes level with the bottom of the fascia plate or fixing zone. Mill a 5 x 5 drain slot at the plate." },
    { id: "ext-plate", scope: "run", group: "hardware", productFrom: "inlinePlate", description: "Base plate", qty: "posts", when: 'inlinePlate != "NONE"', unit: "each" },
    each("plate-screw", "FV10-45.T1", "10G x 45 CSK, base plate to post", 'posts * (inlinePlate == "BHSP" ? 10 : inlinePlate == "BISP" ? 12 : 16)', 'inlinePlate == "BHSP" || inlinePlate == "BISP" || inlinePlate == "BUTV"', "Unex p8 and p59: a screw in every hole. Other screws void the producer statement."),
    each("rod-10", "FE10-120", "M10 x 120 S/S rod, into epoxy", "4 * posts", `${top("concrete")} && series == 1500`, "Unex F.33.31: 90 deep in the concrete. Longer if there is a topping."),
    each("dome-10", "FN10D", "M10 S/S dome nut", "4 * posts", `${top("concrete")} && series == 1500`),
    each("rod-12", "FE12-150", "M12 x 150 S/S rod, into epoxy", "4 * posts", `${top("concrete")} && series == 3000`, "Unex F.33.51: 120 deep in the concrete. Longer if there is a topping."),
    each("dome-12", "FN12D", "M12 S/S dome nut", "4 * posts", `${top("concrete")} && series == 3000`),
    each("epoxy-top", "TEC5", "Epoxy cartridge, 600 ml", "ceil(4 * posts / (series == 1500 ? 41 : 27))", top("concrete"), "Unex p63 gives about 41 M10 x 120 or 27 M12 x 150 rods a cartridge. It names Epcon C6. The price list has G5, so check with Unex."),
    each("bolt-10", "FB10-60", "M10 x 60 S/S bolt through the flange", "4 * posts", `${top("steel")} && series == 1500`, "Unex F.53.31. Check the length against the flange."),
    each("nut-10", "FN10N", "M10 nyloc nut", "4 * posts", `${top("steel")} && series == 1500`),
    each("bolt-12", "FB12-50", "M12 x 50 S/S bolt through the flange", "4 * posts", `${top("steel")} && series == 3000`, "Unex F.53.51. Check the length against the flange."),
    each("nut-12", "FN12N", "M12 nyloc nut", "4 * posts", `${top("steel")} && series == 3000`),
    each("washer-10", "FW10-21", "M10 S/S washer", "(substrate == \"steel\" ? 8 : 4) * posts", `(${top("concrete")} || ${top("steel")}) && series == 1500`),
    each("poly-10", "FWP10-22G", "M10 polymer washer", "4 * posts", `(${top("concrete")} || ${top("steel")}) && series == 1500`),
    each("washer-12", "FW12-24", "M12 S/S washer", "(substrate == \"steel\" ? 8 : 4) * posts", `(${top("concrete")} || ${top("steel")}) && series == 3000`),
    each("poly-12", "FWP12-24G", "M12 polymer washer", "4 * posts", `(${top("concrete")} || ${top("steel")}) && series == 3000`),
    each("ekt-024", "EKT-024", "Fascia plate, 240 deep", "posts", `fixing == "face" && ${timber} && series == 1500`, "Unex F.18.31 and p60."),
    each("ekt-029", "EKT-029", "Fascia plate, 290 deep", "posts", `fixing == "face" && ${timber} && series == 3000`, "Unex F.18.51 and p60."),
    each("fm-90", "FM10-90S", "M10 x 90 CSK screw, dome nut and washers, plate to post", "3 * posts", `fixing == "face" && ${timber} && series == 1500`, "Goes in from behind before the plate is fixed."),
    each("fm-110", "FM10-110S", "M10 x 110 CSK screw, dome nut and washers, plate to post", "3 * posts", `fixing == "face" && ${timber} && series == 3000`, "Goes in from behind before the plate is fixed."),
    each("coach", "FC8-165", "M8 x 165 coach screw and washer", "6 * posts", `fixing == "face" && ${timber}`, "Wet timber: bond them with TASG (Unex F.28)."),
    each("tape", "TTAH", "Teflon tape, on the screws through the post", "1", `fixing == "face" && ${timber}`, "Unex p60."),
    each("side-rod-1500", "FE10-200", "M10 x 200 S/S rod, into epoxy", "3 * posts", `${side("concrete")} && series == 1500`, "Unex F.34.31."),
    each("side-rod-3000", "FE10-220", "M10 x 220 S/S rod, into epoxy", "3 * posts", `${side("concrete")} && series == 3000`, "Unex F.34.51."),
    each("side-dome", "FN10D", "M10 S/S dome nut", "3 * posts", side("concrete")),
    each("epoxy-side", "TEC5", "Epoxy cartridge, 600 ml", "ceil(3 * posts / 41)", side("concrete"), "About 41 M10 rods a cartridge (Unex p63)."),
    each("side-bolt-1500", "FB10-100", "M10 x 100 S/S bolt through the post", "3 * posts", `${side("steel")} && series == 1500`, "Unex F.54.31. Check the length against the web."),
    each("side-bolt-3000", "FB10-120", "M10 x 120 S/S bolt through the post", "3 * posts", `${side("steel")} && series == 3000`, "Unex F.54.51. Check the length against the web."),
    each("side-nut", "FN10N", "M10 nyloc nut", "3 * posts", side("steel")),
    each("side-washer", "FW10-21", "M10 S/S washer", "(substrate == \"steel\" ? 6 : 3) * posts", `${side("concrete")} || ${side("steel")}`),
    each("side-poly", "FWP10-22G", "M10 polymer washer", "3 * posts", `${side("concrete")} || ${side("steel")}`),
    each("gasket-50", "SG42-12", "Side fix gasket, 42 wide x 1200", "ceil(posts / floor(1200 / sideDepthMm))", 'fixing == "face" && postProfile == "HPH"'),
    each("gasket-60", "SG50-12", "Side fix gasket, 50 wide x 1200", "ceil(posts / floor(1200 / sideDepthMm))", 'fixing == "face" && postProfile != "HPH"'),
    each("blank-hph", "HAPSS", "Post blank and screws, side fixed", "posts", 'fixing == "face" && postProfile == "HPH"'),
    each("blank-hpu", "HAESS", "Post blank and screws, side fixed", "posts", 'fixing == "face" && postProfile == "HPU2"', "Unex p57: all 6 screws, it carries the AIA."),
    each("blank-ep", "EAESS", "Post blank and screws, side fixed", "posts", 'fixing == "face" && series == 3000', "Unex p57: all 6 screws, it carries the AIA."),
    each("ang", "ANGG", "Lower rail connector", "2 * panelCount"),
    each("ang-screw", "FT10-32.T1", "10G x 32 pan, connector to post", "4 * panelCount", undefined, "Drill 4.1, 2 holes at 20 centres, with a drill guide."),
    each("inner-screw", "FV10-19.T1", "10G x 19 CSK, inner rail to post", "8 * posts", undefined, "Drill 5.5. 8 a post."),
    { id: "ext-rivet", scope: "bay", group: "hardware", code: "FS4-4", description: `Rivet, inner rail to top rail (pair within 150 of each panel end, ${rivetCentres} max between)`, qty: `2 * (1 + max(1, ceil((bay - 300) / ${rivetCentres})))`, unit: "each", notes: "Drill 3.3. Add a pair either side of any top rail joint." },
    each("end-cap", "", "Top rail end cap", "endCaps"),
    each("end-screw", "FV8-19", "8G x 19 CSK, end cap to inner rail", "2 * endCaps"),
    each("gusset", "DNS90", "Corner gusset, inner rail", "corners", "corners > 0", "Unex p61-62: 4 rivets each. The gap between the two corner posts stays under 100."),
    each("gusset-rivet", "FS5-4", "Rivet, corner gusset", "4 * corners", "corners > 0"),
  ].map((rule) => (rule.id === "ext-end-cap" ? { ...rule, code: undefined, productFrom: "endCapCode" } : rule)) as Rule[];
}

const extreme: SystemDef = {
  code: "extreme",
  name: "Extreme baluster",
  family: "framed_baluster",
  active: true,
  completeness: "partial",
  postless: false,
  usesGlass: false,
  summary: "Heavy balusters for crowd loads. HPH and HPU posts are X1500, EPE and EPU are X3000.",
  decisionNotes: "Built from Unex Extreme Barriers EX-BA.01 (Matt's scans, 27 Dec 2026), styles 01.31 and 01.51. The height is overall, to the top of the rail. Unex uses the hollow post on a top fix and the recess post on a side fix. Balusters sit 98 apart at the most, 2 under the 100 limit (p65). Still partial: labour is a placeholder at the Ascot rates, and the AIA in a recess post is taken as full height.",
  sharedBlocks: ["extreme"],
  defaults: { heightMm: 1100, gapMm: 0, fixing: "top", posts: 3, wallEnds: 0, plaMm: 0, capProfile: "HRT", postProfile: "HPH", glassCode: "", glassThicknessMm: 0, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...EXTREME_PARAMS, balusterWidth: 19, maxClearGap: 98, balusterDrop: 28 },
  rules: [
    ...extremeCommon(750),
    { id: "ext-arn", scope: "bay", group: "cut", code: "ARN", description: "Lower rail, mouth down (2 x 4.1 holes a baluster, 10 apart across the rail)", qty: "1", length: "bay - bayPostDeduct", unit: "mm", role: "bottomRail", exportAs: "bottomRail", notes: "The clear gap between the posts, no gap at the ends (Unex p67). Drill 4.1, two holes a baluster." },
    { id: "ext-dia", scope: "bay", group: "cut", code: "DIA", description: "Insert in the inner top rail, takes the balusters (2 x 4.1 holes a baluster, 10 apart across the rail)", qty: "1", length: "railLength", unit: "mm", holes: true, notes: "Slides into the inner rail and runs the same length, joined over the centre of the post (Unex p46). Grooved side to the balusters. Drill 4.1, two holes a baluster." },
    { id: "ext-dth", scope: "bay", group: "cut", code: "DTH", description: "Baluster, 19 square", qty: "evenSlatCount(bottomRail * rakeCos, balusterWidth, maxClearGap)", length: "H - underspace - balusterDrop", unit: "mm", role: "infill", draw: "punched", notes: "Unex p46 and p49: BH = H - U - 72 (X1500) or H - U - 78 (X3000)." },
    { id: "ext-aia", scope: "run", group: "cut", code: "AIA", description: "Insert closing both recesses of the post, full height", qty: "2 * posts", length: "postLength + pla", unit: "mm", when: 'postProfile == "HPU2" || postProfile == "EPU2"', notes: "Unex SS.01.31 and SS.01.51 list AIA but give no length. Full height is assumed. Fit it before drilling for the lower rail connectors." },
    { id: "ext-bal-screw", scope: "run", pass: 2, group: "hardware", code: "FV6-19", description: "6G x 19 CSK, balusters to the rails", qty: "4 * infillCount", unit: "each", notes: "2 each end, one each side of the rail centreline." },
    { id: "ext-drill", scope: "run", pass: 2, group: "milling", code: "DRILL-HOLE-BAL", description: "Drill baluster holes", qty: "4 * infillCount", unit: "each" },
    { id: "ext-fab", scope: "run", pass: 2, group: "labour", code: "FAB", description: "Fabrication", qty: "8.5 * infillCount", unit: "min", notes: "Estimate: about 15% over Ascot a metre. Matt, 27 Dec 2026: a bit more cutting and assembly than the other systems, but not too bad." },
    { id: "ext-install", scope: "run", pass: 2, group: "labour", code: "INSTALL", description: "Installation", qty: "max(0, 10 * infillCount - 14 * posts)", unit: "min", notes: "Placeholder at the Ascot rates." },
  ],
};

const extremeGlass: SystemDef = {
  code: "extreme-glass",
  name: "Extreme 4 edge glass",
  family: "framed_glass",
  active: true,
  completeness: "partial",
  postless: false,
  usesGlass: true,
  summary: "Glass held on all four edges, for crowd loads. HPU posts are X1500, EPU are X3000.",
  decisionNotes: "Built from Unex Extreme Barriers EX-BA.01 (Matt's scans, 27 Dec 2026), styles 26.31 and 26.51. The height is overall, to the top of the rail. Glass goes 20 into each post and is 20 taller than the opening. 8 mm toughened at the least, 50 m/s at the most. Unex says to measure the glass once the frame is up. Still partial: labour is a placeholder at the Avon rates.",
  sharedBlocks: ["extreme"],
  defaults: { heightMm: 1100, gapMm: 0, fixing: "top", posts: 3, wallEnds: 0, plaMm: 0, capProfile: "HRT", postProfile: "HPU2", glassCode: "08CLTGH", glassThicknessMm: 8, substrate: "concrete", finishGroup: "PC1" },
  parameters: { ...EXTREME_PARAMS, glazingCover: 20, glassDrop: 10, glassUpMm: 23 },
  rules: [
    ...extremeCommon(1000),
    { id: "exg-arn", scope: "bay", group: "cut", code: "ARN", description: "Lower rail, mouth up", qty: "1", length: "bay - bayPostDeduct", unit: "mm", role: "bottomRail", holes: false, exportAs: "bottomRail", notes: "The clear gap between the posts. Outdoors, drill a 5.5 drain hole at mid span." },
    { id: "exg-glass", scope: "bay", group: "glass", productFrom: "glassCode", description: "Toughened glass, held on 4 edges", qty: "1", width: "bay - bayPostDeduct + 2 * glazingCover / rakeCos", height: "H - underspace - glassDrop", unit: "pane", draw: "glass", notes: "Unex p47 and p50: GH = H - U - 54 (X1500) or H - U - 60 (X3000), 20 into each post. Unex says to measure once the frame is up." },
    { id: "exg-aia", scope: "bay", group: "cut", code: "AIA", description: "Insert in the post recess under the glass", qty: "2", length: 'fixing == "face" ? underspace + 21 + faceDown + pla : underspace + 21 - basePlateMm', unit: "mm", notes: "Unex p47 and p50: U + 7 (X1500) or U + 5 (X3000) on the base plate. Side fixed, it runs down to the blank at the post foot. Cut it exactly, or it fouls the glass." },
    { id: "exg-air", scope: "run", group: "cut", code: "AIR", description: "Infill, full height in the open recess of each end post", qty: "endCaps", length: "postLength + pla", unit: "mm", when: 'endCaps > 0 && (postProfile == "HPU2" || postProfile == "EPU2")', notes: "Unex p66." },
    { id: "exg-aia-screw", scope: "run", group: "hardware", code: "FV10-45.T1", description: "10G x 45 CSK, locks the AIA to the base plate before drilling", qty: "2 * panelCount", when: 'fixing == "top"', unit: "each", notes: "Unex p55." },
    { id: "exg-sbh", scope: "run", group: "hardware", code: "SBH", description: "Setting block, 30 from each end of the lower rail", qty: "2 * panelCount", unit: "each" },
    { id: "exg-srd", scope: "run", group: "hardware", code: "SRD", description: "Retained double seal, both faces in the inner top rail", qty: "2 * sumBottomRail / 1000", unit: "m" },
    ...glazingSeals("exg", "(sumBottomRail + 2 * panelCount * (H - underspace - glassDrop)) / 1000", "posts and lower rail"),
    { id: "exg-glaze", scope: "run", group: "labour", code: "GLAZE", description: "Glazing", qty: "20 * panelCount", unit: "min", notes: "Placeholder." },
    { id: "exg-fab", scope: "run", group: "labour", code: "FAB", description: "Fabrication", qty: "1.15 * (45 * panelCount - 5 * posts)", unit: "min", notes: "Estimate: Avon plus 15%. Matt, 27 Dec 2026: a bit more cutting and assembly than the other systems, but not too bad." },
    { id: "exg-install", scope: "run", group: "labour", code: "INSTALL", description: "Installation", qty: "71 * panelCount - 15.5 * posts", unit: "min", notes: "Placeholder at the Avon rates." },
  ],
};

function shell(code: string, name: string, family: string, active: boolean, summary: string): SystemDef {
  return {
    code,
    name,
    family,
    active,
    completeness: "incomplete",
    postless: false,
    usesGlass: false,
    summary,
    decisionNotes: active
      ? "BCL product. No Unex deduction set was in the V6 extract, so nothing is calculated yet."
      : "In the supplier range. Not quoted by BCL in 2026, so it stays inactive until Matt says otherwise. Wilton is omitted entirely.",
    sharedBlocks: [],
    defaults: { heightMm: 1000, gapMm: 0, fixing: "face", posts: 2, wallEnds: 0, plaMm: 0, capProfile: "", postProfile: "", glassCode: "", glassThicknessMm: 0, substrate: "concrete", finishGroup: "PC1" },
    parameters: { ...POST_PARAMS },
    rules: [],
  };
}

export const SYSTEMS: SystemDef[] = [
  ascot,
  avon,
  finline,
  siena,
  spectra,
  windsor,
  topline,
  keston,
  vetro,
  panorama,
  shell("boundaryline", "Boundaryline", "bcl", true, "BCL's own boundary fence. Rules not in the Unex extract."),
  extreme,
  extremeGlass,
  shell("handrail", "Handrail", "bcl", true, "Handrail only. Price it as a manual line until rules are added."),
  shell("camden", "Camden", "framed_glass", false, "Supplier style. One V6 entry; not current at BCL."),
  shell("metropolis", "Metropolis", "framed_glass", false, "Quoted in 2025 only. Inactive until Matt confirms."),
  shell("hampton", "Hampton", "other", false, "Supplier range, not quoted by BCL in 2026."),
  shell("henley", "Henley", "other", false, "Supplier range, not quoted by BCL in 2026."),
  safa,
  shell("surreal", "Surreal", "other", false, "Supplier range, not quoted by BCL in 2026."),
  shell("arena-points", "Arena-Points", "other", false, "Supplier range, not quoted by BCL in 2026."),
  shell("glasstrut", "GlasStrut", "other", false, "Supplier range, not quoted by BCL in 2026."),
].map((system) => {
  const build = UNEX_BUILD[system.code];
  return build ? { ...system, build } : system;
});

export function getSystem(code: string): SystemDef | undefined {
  return SYSTEMS.find((system) => system.code === code);
}

export function activeSystems(): SystemDef[] {
  return SYSTEMS.filter((system) => system.active);
}
