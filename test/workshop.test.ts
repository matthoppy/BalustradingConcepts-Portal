import { expect, test } from "vitest";
import { cutGroups, sectionSvg, cutListHtml } from "../src/http/cutlist";
import { jigData, setupSheet } from "../src/http/jig-sheet";
import type { BomLine, DesignResult } from "../src/designer/types";

const cut = (code: string, role: string, lengthMm = 900): BomLine => ({
  code, role, group: "cut", description: code, category: "aluminium", unit:"mm", lengthMm, qty:1,
});
function example(lower: string) {
  return {
    lines:[cut("VPH2","post"),cut("DRI2 P","topInner"),cut(lower,"bottomRail"),cut("DTS3","infill"),{...cut("ANG","connector"),category:"hardware"}],
    drawing:{sections:[{pitchDeg:0,riseMm:0}]},
  } as unknown as DesignResult;
}
test("preserves both end offsets when grouping otherwise identical rails",()=>{
  const base = {...cut("VRL3 PU","bottomRail"), firstCutMm:45,holeSpacingMm:115};
  const groups = cutGroups([{...base,firstCutEndMm:51},{...base,firstCutEndMm:67},{...base,firstCutEndMm:51}]);
  expect(groups[0].rows.map(r=>r.qty)).toEqual([2,1]);
  const html = cutListHtml(groups,[],"DEMO","White",3);
  expect(html).toContain("67 from RIGHT");
  expect(html).toContain("45 from LEFT");
  expect(sectionSvg("VPH2","Post")).toContain("<svg");
  expect(sectionSvg("unknown","20x50")).not.toContain("<svg");
});
test("equal spacer applies to the supported VRL2 setup only",()=>{
  const run = example("VRL2");
  expect(jigData(run).spacer).toBe(900);
  expect(jigData(example("VRL3 PU")).spacer).toBeNull();
  expect(setupSheet(example("VRL3 PU"),"DRAFT",1)).toContain("HOLD");
  run.drawing.sections[0].pitchDeg=12;
  expect(jigData(run).spacer).toBeNull();
  run.drawing.sections[0].pitchDeg=0;
  run.lines.push(cut("DTS3","infill",810));
  expect(jigData(run).spacer).toBeNull();
  expect(jigData({...example("VRL2"),lines:[...example("VRL2").lines,cut("MID","midRail")]}).spacer).toBeNull();
});

test("BCL Ascot clamp matches the actual straight baluster, angled work uses the spigot",()=>{
  const run = example("VRL3 PU");
  run.lines = run.lines.filter(l => l.code !== "ANG");
  expect(jigData(run, "ascot").spacer).toBe(900);
  expect(setupSheet(run,"Test",1,"ascot")).toContain("Slide a 900 mm");
  expect(jigData(run,"windsor").spacer).toBeNull();
  run.drawing.sections[0].pitchDeg=25;
  expect(setupSheet(run,"Test",1,"ascot")).toContain("HOLD");
  run.lines[2].endAngleDeg = 25;
  const sheet = setupSheet(run,"Test",1,"ascot");
  expect(sheet).toContain("Mark from the spigot");
  expect(sheet).not.toContain("20 centres");
  expect(jigData(run,"ascot").spacer).toBeNull();
});

test("hold mixed runs and incomplete angled work",()=>{
  const run = example("VRL3 PU");
  run.lines[2].endAngleDeg = 25;
  run.drawing.sections[0].pitchDeg = 25;
  run.drawing.sections.push({...run.drawing.sections[0],pitchDeg:0});
  expect(setupSheet(run,"Test",1,"ascot")).toContain("HOLD");
  run.drawing.sections.pop();
  run.lines[2].lengthMm = 0;
  expect(setupSheet(run,"Test",1,"ascot")).toContain("HOLD");
});
test("punched stock needs manual trim before each piece",()=>{
  const groups = cutGroups([cut("DRI2 P","topInner")]);
  expect(cutListHtml(groups,[],"Test","White",3)).toContain("Manual layout");
});
