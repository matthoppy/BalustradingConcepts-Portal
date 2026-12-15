import { expect, it } from "vitest";
import { design } from "../src/designer/engine";
import { getSystem } from "../src/designer/catalogue";
import { postlessSheet } from "../src/designer/postless";
import { renderElevation, renderPlan } from "../src/designer/svg";
import type { DesignInput } from "../src/designer/types";

const fin=getSystem("finline")!;
const glass=getSystem("panorama")!;
const trial:DesignInput={
  ...fin.defaults, occupancy:"housing", childrenPresent:true, startEnd:"wall", finishEnd:"post",
  finChannelDropMm:0, finCornerInsetMm:25,
  sections:[{lengthMm:3000,bays:1,cornerAfter:true,cornerDeg:90},{lengthMm:1500,bays:1}]
};
const panoramic:DesignInput={
  ...trial,...glass.defaults, startEnd:"open", finishEnd:"open", glassLaminated:true, glassInterlayer:"SGP",
  sections:[{lengthMm:3000,bays:3,cornerAfter:true,cornerDeg:90},{lengthMm:1500,bays:1}]
};
it("checks actual centre spacing for 243 runs and reconciles the fin count",()=>{
  let count=0;
  for (const [heightMm,gapMm] of [[1000,110],[1100,100],[1200,75]]) {
    for(let lengthMm=2000;lengthMm<=4000;lengthMm+=25) {
      const r=design(fin,{...trial,heightMm,gapMm,sections:[{lengthMm}]});
      const fins=r.drawing.sections[0].bays[0].infill;
      expect(r.lines.find(l=>l.code==="CTL")?.qty).toBe(fins.length);
      const xs=[0,...fins.map(f=>f.xMm),lengthMm];
      expect(Math.max(...xs.slice(1).map((x,i)=>x-xs[i]))).toBeLessThanOrEqual(gapMm+1e-6);
      count++;
    }
  }
  expect(count).toBe(243);
});
it("uses channel drop once, keeps legacy quotes, and gives both corner legs a centre",()=>{
  for(const [finChannelDropMm,cut] of [[0,1264],[9,1273],[25,1289]]) {
    const r=design(fin,{...trial,finChannelDropMm});
    expect(r.lines.find(l=>l.code==="CTL")?.lengthMm).toBe(cut);
    const [a,b]=r.drawing.sections.map(s=>s.bays[0].infill);
    expect([a.length,b.length,a.at(-1)?.xMm,b[0].xMm]).toEqual([30,15,2975,25]);
    expect(r.warnings.map(w=>w.code)).not.toContain("corner-posts");
    expect(renderElevation(r.drawing)).toContain("= "+cut+" mm");
    expect(renderPlan(r.drawing)).toBe("");
  }
});
it("draws a side channel with explicit panes and keeps standoff symbols separate",()=>{
  const r=design(glass,panoramic);
  const svg=renderElevation(r.drawing);
  expect(svg).toContain("150 high");
  expect(svg).toContain("SGP laminate");
  expect(svg).not.toMatch(/post centres|68 mm|NaN|undefined|Infinity/);
  expect(r.drawing.sections.flatMap(s=>s.bays.map(k=>k.glass?.widthMm))).toEqual([990,990,990,1490]);
  const snapshot=JSON.stringify(r);
  const concept=postlessSheet(r.drawing,true);
  expect(concept).toContain("Ø50");
  expect(concept).not.toMatch(/990<|1490<|AZS|channel|NaN|undefined/);
  expect(JSON.stringify(r)).toBe(snapshot);
  expect(design(glass,{...panoramic,sections:[{lengthMm:3}]}).lines.filter(l=>l.group==="glass")).toHaveLength(0);
  expect(design(glass,{...panoramic,fixing:"top"}).warnings.map(w=>w.code)).toContain("postless-fixing");
});
it("exercises the bundled browser designer and server together",async()=>{
  const files="node:fs";
  const source=(await import(files)).readFileSync("src/http/live-draw.txt","utf8");
  const start=source.indexOf("// src/designer/unex.ts"),end=source.indexOf("// client/live.ts");
  const client=Function(source.slice(start,end)+"\nreturn {SYSTEMS,design,renderElevation}")();
  for(const [system,input] of [[fin,trial],[glass,panoramic]] as const){
    const r=client.design(client.SYSTEMS.find((s:{code:string})=>s.code===system.code),input);
    expect(client.renderElevation(r.drawing)).toBe(renderElevation(design(system,input).drawing));
  }
});
