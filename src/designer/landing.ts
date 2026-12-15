import type { BomLine, DrawingModel } from "./types";

// One level bay meeting a descending stair without a post at the bend.
// Keep the raw stock codes separate for pricing, combine only the bent inner rail.
export function landingDetail(model: DrawingModel, lines: BomLine[]): string | undefined {
  const [level, rake] = model.sections;
  if (!level || !rake || model.sections.length !== 2 || level.pitchDeg !== 0 ||
      !(rake.pitchDeg < 0) || level.transitionAfter !== "mitre" ||
      level.bays.length !== 1 || level.bays[0]?.postAtEnd !== false ||
      rake.bays[0]?.postAtStart !== false || level.topLiftPerMm || level.cornerAfter ||
      model.startPost === false || model.finishPost === false) return;
  const landing = level.bays[0], flight = rake.bays[0];
  const select = (role: string, flat: boolean) => {
    const matches = lines.filter(l => l.role === role && l.qty === 1 &&
      (flat ? !l.endAngleDeg && !!l.endAngle2Deg : !!l.endAngleDeg && Math.abs(l.endAngleDeg - Math.abs(level.cutEndDeg ?? 0)) < .05));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const a = select("topInner",true), b = select("topInner",false);
  const lower = select("bottomRail",true), next = select("bottomRail",false);
  const hold = "Check the landing transition manually. No automatic bend or redrill schedule for this combination.";
  if (!a?.lengthMm || !b?.lengthMm || a.code !== "DRI2 P" || b.code !== a.code ||
      !lower?.lengthMm || lower.code !== "VRL3 PU" || !next?.firstCutMm ||
      !landing.infill.length || !flight.infill.length || !model.postWidthMm ||
      a.wallEndCut || b.wallEndCut || !flight.postAtEnd || !landing.postAtStart) return hold;
  const width = landing.infill[0]!.widthMm;
  const near = lower.lengthMm + next.firstCutMm * Math.cos(rake.pitchDeg * Math.PI / 180) - width / 2;
  const gap = (near - landing.infill.length * width) / (landing.infill.length + 1);
  if (!(gap > 0 && gap <= 100)) return hold;
  const bend = a.lengthMm;
  const centres = landing.infill.map((_,i) => {
    const centre = Math.round(gap + width / 2 + i * (gap + width));
    return centre;
  });
  if (centres.some(x => x <= width / 2 || x >= lower.lengthMm! - width / 2)) return hold;
  landing.infill.forEach((mark,i) => { mark.xMm = model.postWidthMm! / 2 + centres[i]!; });
  lower.code = "VRL3";
  lower.description = "Unpunched landing rail";
  lower.landingCentres = centres;
  lower.firstCutMm = lower.firstCutEndMm = lower.holeSpacingMm = undefined;
  a.landingCentres = centres.map(x => x + bend - lower.lengthMm!);
  a.bendMm = bend;
  a.topEndRef = b.topEndRef;
  a.lengthMm = bend + b.lengthMm;
  a.endAngle2Deg = b.endAngle2Deg;
  a.firstCutMm = undefined;
  a.firstCutEndMm = b.firstCutEndMm;
  a.holeSpacingMm = undefined;
  a.rakeFirstMm = next.firstCutMm;
  a.balusterQty = landing.infill.length + flight.infill.length;
  a.description = "Continuous inner rail • partial cut at bend";
  lines.splice(lines.indexOf(b),1);
  return "Review only. Confirm the bend allowance, relief cut, redrill clearance, angled hole datums, stair plates and baluster allowance against the issued sheet.";
}
