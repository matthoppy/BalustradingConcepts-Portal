import { postAlongMm } from "./ends";
import { evenSlatCount, evenSlatGap } from "./formula";
import { spanMax } from "./spans";
import { extremeWarnings, isExtreme } from "./extreme";
import { fixingMax } from "./fixings";
import { stairOpening, type ResolvedSegment } from "./stairs";
import type { BarrierRule, BayDrawing, DesignInput, DesignWarning, SystemDef } from "./types";

export function barrierOf(input: DesignInput): BarrierRule {
  if (input.barrier) return input.barrier;
  if (input.occupancy === "pool") return "pool";
  if (input.occupancy === "other") return "other";
  return "housing";
}

export function applyBarrier(input: DesignInput, barrier: BarrierRule): DesignInput {
  return {
    ...input,
    barrier,
    occupancy: barrier === "other" ? "other" : barrier === "pool" ? "pool" : "housing",
    childrenPresent: true,
  };
}

function barrierLabel(rule: BarrierRule): string {
  if (rule === "pool") return "Pool fence (F9)";
  if (rule === "other") return "Commercial (F4)";
  if (rule === "housing") return "Residential (F4)";
  return "No barrier check";
}

function band(table: Array<[number, number]> | undefined, height: number): number | null {
  if (!table || table.length === 0) return null;
  const sorted = [...table].sort((a, b) => a[0] - b[0]);
  for (const [h, value] of sorted) {
    if (height <= h) return value;
  }
  return sorted[sorted.length - 1]![1];
}

export function complianceWarnings(
  system: SystemDef,
  input: DesignInput,
  bays: BayDrawing[],
  segments: ResolvedSegment[] = [],
): DesignWarning[] {
  const warnings: DesignWarning[] = [];
  const H = input.heightMm;
  const pitched = segments.some((s) => Math.abs(s.pitchDeg) > 0.5);
  const rule = barrierOf(input);

  if (rule !== "none") {
    let minH = 1000;
    if (rule === "pool") minH = 1200;
    else if (pitched) minH = 900;
    else if (rule === "other") minH = 1100;
    if (H + 0.1 < minH) {
      warnings.push({
        severity: "warning",
        code: rule === "pool" ? "f9-height" : "f4-height",
        message: `Barrier height ${H} mm is under the ${minH} mm minimum for ${barrierLabel(rule)}${pitched ? " (stairs, measured from the pitch line)" : ""}. Warning only — the run is still saved.`,
      });
    }
  }

  if (system.code === "ascot" && H >= 1200 && rule !== "none") {
    warnings.push({
      severity: "info",
      code: "heavy-baluster",
      message: "At 1200 mm the framed baluster sheet uses the heavy DTH baluster, with two screws at each end, when the barrier stops a fall. This quote still cuts DTS3 until that switch is confirmed.",
    });
  }

  if (system.sMaxMm) {
    const spanKey = system.sharedBlocks.includes("safa-slats") ? input.slatCode || "SAF" : input.postProfile;
    const table = system.sMaxMm[spanKey] ?? system.sMaxMm.VPH2;
    const limit = band(table, H);
    if (limit != null) {
      for (const bay of bays) {
        if (bay.widthMm > limit + 0.5) {
          warnings.push({
            severity: "warning",
            code: "post-spacing",
            message: system.sharedBlocks.includes("safa-slats")
              ? `Bay ${Math.round(bay.widthMm)} mm is wider than the ${limit} mm low-wind residential span for ${spanKey} at this height. A higher design wind speed can require a shorter bay.`
              : `Bay ${Math.round(bay.widthMm)} mm is wider than the ${limit} mm residential span for ${input.postProfile} at this height. The fixing specification can require a shorter bay.`,
          });
        }
      }
    }
    const lastBand = (system.sMaxMm[spanKey] ?? system.sMaxMm[input.postProfile])?.at(-1)?.[0];
    if (lastBand != null && H > lastBand) {
      warnings.push({
        severity: "info",
        code: "post-spacing-height",
        message: `Height ${H} mm is above the ${lastBand} mm row in the spacing table. The last row was used.`,
      });
    }
  }

  if (system.finCentresMax && input.gapMm > 0) {
    const limit = band(system.finCentresMax, H);
    if (limit != null && input.gapMm > limit) {
      warnings.push({
        severity: "warning",
        code: "fin-centres",
        message: `Fin centres ${input.gapMm} mm exceed ${limit} mm for height ${H} mm.`,
      });
    }
  }

    // Project actual plumb balusters onto the horizontal, including redrilled
  // landings. Carry the last edge across a mitre only when there is no post.
  if (rule !== "none" && system.parameters.punchedPitch && system.parameters.balusterWidth && system.sharedBlocks.includes("punched-115")) {
    const half = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2;
    let carry: number | undefined;
    for (const [index,bay] of bays.entries()) {
      const cos = Math.cos(bay.pitchDeg * Math.PI / 180);
      let edge: number = bay.postAtStart !== false ? half : -(carry ?? 0);
      let end = 0, inside = 0;
      for (const [i,mark] of bay.infill.entries()) {
        const centre = mark.xMm * cos;
        const gap = centre - mark.widthMm / 2 - edge;
        if (!i && (bay.postAtStart !== false || carry == null)) end = gap;
        else inside = Math.max(inside, gap);
        edge = centre + mark.widthMm / 2;
      }
      const tail = bay.widthMm * cos - edge;
      carry = bay.postAtEnd === false && index + 1 < bays.length ? tail : undefined;
      if (carry == null) end = Math.max(end, tail - (bay.postAtEnd === false ? 0 : half));
      for (const [kind,value] of [["gap",inside],["end-gap",end]] as const) {
        if (value < 100 - 1e-9) continue;
        const over = value > 100 + 1e-9;
        warnings.push({
          severity: over ? "warning" : "info",
          code: (rule === "pool" ? "f9-" : "f4-") + (over ? kind : "check-" + kind),
          message: "Bay " + (index+1) + (kind === "gap" ? " between balusters" : " at end") + " · " +
            (over ? (Math.ceil(value*100)/100) + " mm exceeds the 100 mm workshop limit." : "100 mm at the workshop limit.") +
            " Check that a 100 mm sphere cannot pass."
        });
      }
    }
  }

const underspace = (input.underspaceMm ?? system.parameters.underspace ?? 68) + (input.baseAbovePitchMm ?? 0);
  let triangleNoted = false;
  if (rule !== "none") for (const segment of segments) {
    if (Math.abs(segment.pitchDeg) <= 0.5) continue;
    if (segment.riserMm && segment.treadMm && segment.riserMm > 0 && segment.treadMm > 0) {
      const opening = stairOpening(segment.riserMm, segment.treadMm, underspace);
      if (opening.sphereFitsRailGap) {
        warnings.push({
          severity: "warning",
          code: "f4-stair-triangle",
          message: `Stair triangle: the rail is about ${opening.perpGapMm.toFixed(0)} mm perpendicular to the ${opening.pitchDeg.toFixed(1)}° pitch line (underspace ${underspace} mm vertical), so a 150 mm sphere can pass. This does not block the quote.`,
        });
      } else if (!triangleNoted) {
        triangleNoted = true;
        warnings.push({
          severity: "info",
          code: "f4-stair-triangle",
          message: `Stair triangle: perpendicular gap about ${opening.perpGapMm.toFixed(0)} mm, under 150 mm, at underspace ${underspace} mm. The open riser/tread triangle without a rail would take a ${opening.openTriangleDiameterMm.toFixed(0)} mm sphere. Underspace is a setting.`,
        });
      }
    } else if (!triangleNoted) {
      triangleNoted = true;
      const perp = underspace * Math.cos((segment.pitchDeg * Math.PI) / 180);
      if (perp > 150) {
        warnings.push({
          severity: "warning",
          code: "f4-stair-triangle",
          message: `Stair underspace is about ${perp.toFixed(0)} mm perpendicular to the pitch, so a 150 mm sphere may pass. Enter riser and tread to check the triangle directly.`,
        });
      } else {
        warnings.push({
          severity: "info",
          code: "f4-stair-triangle",
          message: `Stair height is taken vertically from the pitch line. Triangle check uses underspace ${underspace} mm (about ${perp.toFixed(0)} mm perpendicular). Enter riser and tread for the rise/going triangle.`,
        });
      }
    }
  }

  if (system.sharedBlocks.includes("safa-slats")) {
    const face = input.slatCode === "STH" ? (system.parameters.slatFaceSth ?? 70) : (system.parameters.slatFaceSaf ?? 50);
    const opening = H - (system.parameters.bottomClear ?? 0) - (system.parameters.topClear ?? 0);
    if (rule !== "none" && input.slatAxis !== "vertical") {
      const limit = rule === "pool" ? 100 : 98;
      const n = evenSlatCount(opening, face, Math.min(input.gapMm, limit));
      const gap = evenSlatGap(opening, n, face);
      if (n > 0 && gap > limit + 0.05) {
        warnings.push({
          severity: "warning",
          code: rule === "pool" ? "f9-gap" : "f4-gap",
          message: `Equal slat gap is ${gap.toFixed(0)} mm. ${barrierLabel(rule)} wants ${limit} mm or less.`,
        });
      }
      if (input.gapMm > limit + 0.05) {
        warnings.push({
          severity: "warning",
          code: rule === "pool" ? "f9-gap" : "f4-gap",
          message: `Requested slat gap ${input.gapMm} mm is over ${limit} mm for ${barrierLabel(rule)}. A larger gap is for a screen, not a barrier.`,
        });
      } else if (input.gapMm > 14) {
        warnings.push({
          severity: "info",
          code: "safa-brochure-gap",
          message: "Unex's brochure keeps an F4 slat gap at 14 mm, and the predrilled infill is 13 mm. This quote uses the larger gap you entered.",
        });
      }
    }
    if (rule === "none" && input.gapMm > 98) {
      warnings.push({
        severity: "info",
        code: "safa-screen-gap",
        message: `Slat gap ${input.gapMm} mm is over 98 mm. Fine for a screen. Do not use it as a barrier.`,
      });
    }
    if ((system.parameters.bottomClear ?? 0) >= 100) {
      warnings.push({
        severity: "warning",
        code: "safa-bottom",
        message: "The gap under the first slat should stay under 100 mm.",
      });
    }
    if (H > 1200) {
      warnings.push({
        severity: "warning",
        code: "safa-height",
        message: "Published Safa-Slat statements cover standard heights up to 1200 mm.",
      });
    }
  }

  if (system.code === "avon" && input.glassThicknessMm > 0) {
    const openings = bays.map((b) => b.glass?.widthMm ?? b.widthMm);
    for (const opening of openings) {
      if (H >= 1100 && input.glassThicknessMm + 0.01 < 8) {
        warnings.push({
          severity: "warning",
          code: "glass-thickness",
          message: `Avon at ${H} mm wants 8 mm glass. This run is ${input.glassThicknessMm} mm.`,
        });
        break;
      }
      if (H <= 1000 && opening < 800 && opening >= 500 && input.glassThicknessMm + 0.01 < 8) {
        warnings.push({
          severity: "warning",
          code: "glass-thickness",
          message: `Avon daylight ${Math.round(opening)} mm at ${H} mm high wants 8 mm glass (6 mm is for openings 800 mm and over).`,
        });
        break;
      }
    }
  }

  if ((system.code === "spectra" || system.code === "siena") && input.glassThicknessMm > 0) {
    const span =
      input.glassThicknessMm >= 12 ? 1930 : input.glassThicknessMm >= 10 ? 1650 : input.glassThicknessMm >= 8 ? 1100 : 0;
    for (const bay of bays) {
      const width = bay.glass?.widthMm ?? bay.widthMm;
      if (span === 0 || width > span) {
        warnings.push({
          severity: "warning",
          code: "glass-span",
          message: `${system.name} glass ${input.glassThicknessMm} mm is over the supplier span for a ${Math.round(width)} mm pane (8 mm to 1.10 m, 10 mm to 1.65 m, 12 mm to 1.93 m).`,
        });
        break;
      }
    }
  }

  if (system.code === "vetro" && (input.fixingSpec === "vetro-dkg2" || input.fixingSpec === "vetro-dkg2-res")) {
    // Matt (27 Dec 2026), on Unex FS.1S.07.05: the top of the DKG2 bracket sits no more than 300 below FFL.
    warnings.push({
      severity: "warning",
      code: "vetro-dkg2-height",
      message: "DKG2 bracket: the top of the bracket must be no more than 300 mm below FFL.",
    });
  }

  if (system.code === "vetro" && input.postProfile !== "APQ2" && input.sections.some((section, i) => section.cornerAfter && i < input.sections.length - 1)) {
    warnings.push({ severity: "warning", code: "vetro-corner", message: "Unex uses one APQ2 corner recessed post at a 90° corner on Vetro. This run counts two posts of the chosen type at each corner, so check the posts and the glass widths there before ordering." });
  }

  if (system.code === "vetro" && input.sideRail) {
    warnings.push({
      severity: "warning",
      code: "vetro-side-rail",
      message: "HOLD the side rail lengths. How far the rail runs past the end posts and what it does at a corner are not on the Unex pages. The bracket is fixed 82 down from the top of the post, which puts the top of the rail level with the top of the glass.",
    });
    if (input.glassLaminated || ![10, 12, 15].some((t) => Math.abs(t - input.glassThicknessMm) < 0.05)) {
      warnings.push({ severity: "warning", code: "vetro-side-glass", message: "Vetro with a side rail takes Grade A toughened glass, not laminated: 10 or 12 mm in APS and APR2 posts, 12 or 15 mm in APE posts (Unex SS.35.08S)." });
    }
  }

  if (system.code === "vetro" && !input.sideRail) {
    const interlayer = (input.glassInterlayer ?? "none").toUpperCase();
    const thick = input.glassThicknessMm;
    const sgp = interlayer === "SGP" && (Math.abs(thick - 11.2) < 0.05 || Math.abs(thick - 13.2) < 0.05);
    // Unex SS.35.00: EVA toughened laminated, 10 or 12 nominal in APS and APR2, 12 or 15 in APE. The interlayer adds up to 1.52.
    const nominal = /^APE/.test(input.postProfile) ? [12, 15] : [10, 12];
    const eva = interlayer === "EVA" && nominal.some((t) => thick > t - 0.05 && thick < t + 1.6);
    const ok = !!input.glassLaminated && (sgp || eva);
    if (!ok) {
      warnings.push({
        severity: "warning",
        code: "vetro-laminate",
        message:
          "Rail-free Vetro takes toughened laminated glass: EVA, 10 or 12 mm in APS and APR2 posts, 12 or 15 mm in APE posts (Unex SS.35.00), or SentryGlas 11.2 or 13.2 mm overall. Grade A toughened is for Vetro with a side rail. This does not block the quote.",
      });
    }
  }

  if (system.completeness !== "complete") {
    warnings.push({
      severity: "info",
      code: "completeness",
      message:
        system.completeness === "incomplete"
          ? `${system.name} has no design rules yet. Nothing was calculated.`
          : `${system.name} rules are partial. Check the notes before ordering.`,
    });
  }

  if (!system.active) {
    warnings.push({
      severity: "warning",
      code: "inactive-style",
      message: `${system.name} is inactive in the catalogue (not quoted by BCL in 2026, pending Matt). It can still be calculated.`,
    });
  }

  // Unex maximum post centres (S max): the lesser of the style and the fixing specification.
  if (system.code === "topline") {
    warnings.push({
      severity: "warning",
      code: "topline-holes",
      message: "The Topline rails come drilled. Check the fin positions against the holes in the bar before cutting: the drawing spaces the fins evenly.",
    });
  }
  if (isExtreme(system.code)) {
    warnings.push(...extremeWarnings(system, input, Math.max(0, ...bays.map((bay) => bay.widthMm * Math.cos((bay.pitchDeg * Math.PI) / 180)))));
  } else if (input.loadingClass === "N15" || input.loadingClass === "N20" || input.loadingClass === "N30") {
    warnings.push({ severity: "warning", code: "post-centres", message: `${input.loadingClass} is a crowd loading. The Unex tables for ${system.name} do not cover it. Use Extreme.` });
  } else if (input.loadingClass) {
    const span = spanMax(system.code, input);
    const fix = fixingMax(input, system.code);
    const limits = [span, fix].filter((r): r is Extract<typeof r, { ok: true }> => r.ok);
    for (const r of [span, fix]) if (!r.ok && r.reason !== "no table") warnings.push({ severity: r.reason.includes("does not allow") ? "warning" : "info", code: "post-centres", message: r.reason });
    if (limits.length > 0) {
      const gov = limits.reduce((m, r) => (r.maxMm < m.maxMm ? r : m));
      const widest = Math.max(0, ...bays.map((bay) => bay.widthMm * Math.cos((bay.pitchDeg * Math.PI) / 180)));
      const both = limits.length === 2 ? ` Style ${span.ok ? span.maxMm : "-"} mm, fixing ${fix.ok ? fix.maxMm : "-"} mm; the lesser governs.` : "";
      const missing = !fix.ok && fix.reason === "no table" ? " Choose the fixing to check it too." : !span.ok && span.reason === "no table" ? " There is no style table for this system yet." : "";
      if (widest > gov.maxMm + 0.5) {
        warnings.push({ severity: "warning", code: "post-centres", message: `Post centres up to ${Math.round(widest)} mm exceed the Unex ${gov.spec} maximum of ${gov.maxMm} mm (${gov.note}).${both}${missing} Add posts or change the fixing. Warning only.` });
      } else {
        warnings.push({ severity: "info", code: "post-centres", message: `Post centres are within the Unex ${gov.spec} maximum of ${gov.maxMm} mm (${gov.note}).${both}${missing}` });
      }
    }
  }
  return warnings;
}
