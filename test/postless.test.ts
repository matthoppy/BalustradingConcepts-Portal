import { arenaTrial, arenaCell, trialPoints } from "../src/designer/arena";
import { postlessReview, finYield } from "../src/http/postless-review";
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
  expect(r.warnings.some(w=>w.code==="panorama-rail-free-width")).toBe(true);
  expect(svg).toContain("HOLD");
  expect(postlessReview({style:"panorama"})).not.toContain("HOLD");
  expect(postlessReview({style:"panorama",frontPanes:"3"})).toContain("HOLD");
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

it("separates stock, saw losses and the solid fin allowance",()=>{
  expect(finYield(6000,10,3,1264,43)).toEqual({capacity:4,bars:11,last:3,offcut:922,lastOffcut:2189});
  expect(finYield(1000,10,3,1264,2)).toBeNull();
  expect(postlessReview({})).toContain("2 × 1266 mm");
  expect(postlessReview({free:"no"})).not.toContain("× 1266");
});
it("separates point sets from discs and never falls back to a nearby cell",()=>{
  expect(arenaCell("timber",1000,"N07",56)).toEqual({glass:15,centres:350});
  expect(arenaCell("pfc",1000,"N07",56)).toEqual({glass:15,centres:400});
  expect(arenaCell("concrete",1100,"N03R",0)).toEqual({glass:15,centres:400});
  expect(arenaCell("timber",1200,"N07",52)).toBeNull();
  expect(arenaCell("concrete",1100,"N07",55)).toBeNull();
  expect(arenaCell("concrete",1050,"N07",56)).toBeNull();
  expect(trialPoints(1410,120,400)).toEqual([120,510,900,1290]);
  expect(trialPoints(240,120,400)).toBeNull();
  for(const base of ["timber","concrete","pfc"] as const){
    const d=arenaTrial({base,wind:56,height:1000,load:"N07",a:3000,b:1500,frontPanes:3,returnPanes:1,end:120})!;
    expect(d.arena?.top).toBe(base==="timber"?50:45);
    expect(d.arena!.bottom-d.arena!.top).toBe(110);
    const svg=postlessSheet(d);
    expect(svg).toContain("Arena-Points");
    expect(svg).not.toMatch(/AZS|channel|NaN|undefined/);
    expect(postlessReview({style:"discs",base})).toContain(svg);
    for(const k of d.sections.flatMap(s=>s.bays)){
      const pts=k.pointCentres!;
      expect(pts[0]).toBe(120);
      expect(pts.at(-1)).toBeCloseTo(k.glass!.widthMm-120);
      expect(pts[1]-pts[0]).toBeLessThanOrEqual(d.arena!.limit);
    }
  }
});
