import { punchedCount, punchedEndGap } from "./formula";
import { stairOpening, type ResolvedSegment } from "./stairs";
import type { BayDrawing, DesignInput, DesignWarning, SystemDef } from "./types";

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
  const children = input.childrenPresent;

  let minH = 1000;
  if (input.occupancy === "pool") minH = 1200;
  else if (pitched) minH = 900;
  else if (input.occupancy === "other") minH = 1100;

  if (H + 0.1 < minH) {
    warnings.push({
      severity: "warning",
      code: "f4-height",
      message: `Barrier height ${H} mm is under the proposed minimum of ${minH} mm for this occupancy${pitched ? " (stairs, measured from the pitch line)" : ""}. NZBC F4 / F9 check — warning only, the run is still saved.`,
    });
  }

  if (system.sMaxMm) {
    const table = system.sMaxMm[input.postProfile] ?? system.sMaxMm.VPH2;
    const limit = band(table, H);
    if (limit != null) {
      for (const bay of bays) {
        if (bay.widthMm > limit + 0.5) {
          warnings.push({
            severity: "warning",
            code: "post-spacing",
            message: `Bay ${Math.round(bay.widthMm)} mm is wider than the ${input.postProfile} style spacing of ${limit} mm at this height. Fixing-spec S max is not in the seed, so this is the style table only.`,
          });
        }
      }
    }
    const lastBand = system.sMaxMm[input.postProfile]?.at(-1)?.[0];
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

  const pitch = system.parameters.punchedPitch;
  const balW = system.parameters.balusterWidth;
  const maxClear = system.parameters.maxClearGap ?? 100;
  if (pitch && balW && system.sharedBlocks.includes("punched-115")) {
    const clear = pitch - balW;
    const sphere = children ? 100 : 300;
    if (clear > sphere) {
      warnings.push({
        severity: "warning",
        code: "f4-sphere",
        message: `Clear gap between balusters is ${clear} mm, over the ${sphere} mm opening limit.`,
      });
    } else if (children && clear > 98) {
      warnings.push({
        severity: "info",
        code: "supplier-98",
        message: `Clear baluster gap is ${clear} mm. A 100 mm sphere does not pass, but the supplier asks for 98 mm or less. Proposed default, not a block.`,
      });
    }
    for (const bay of bays) {
      const opening = bay.bottomRailMm ?? bay.widthMm;
      const n = punchedCount(opening, pitch, balW, maxClear);
      const endGap = punchedEndGap(opening, n, pitch, balW);
      if (n > 0 && endGap > sphere + 0.05) {
        warnings.push({
          severity: "warning",
          code: "f4-end-gap",
          message: `End gap about ${endGap.toFixed(0)} mm on a ${Math.round(opening)} mm opening exceeds ${sphere} mm.`,
        });
      }
    }
  }

  const underspace = system.parameters.underspace ?? 68;
  let triangleNoted = false;
  for (const segment of segments) {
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

  if (system.code === "vetro" && !input.sideRail) {
    const interlayer = (input.glassInterlayer ?? "none").toUpperCase();
    const thick = input.glassThicknessMm;
    const ok =
      !!input.glassLaminated &&
      interlayer === "SGP" &&
      (Math.abs(thick - 11.2) < 0.05 || Math.abs(thick - 13.2) < 0.05);
    if (!ok) {
      warnings.push({
        severity: "warning",
        code: "vetro-laminate",
        message:
          "Rail-free Vetro should be toughened laminated glass with a 1.2 mm SentryGlas interlayer, 11.2 or 13.2 mm overall. Grade A toughened is for Vetro with a side rail. This is a proposed rule (decision D2) and does not block the quote.",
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

  return warnings;
}
