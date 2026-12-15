import { describe, expect, it } from "vitest";
import { catalogue, coverSizes, priceLayout, type Area } from "../src/planner/model";
import { readExtras, fillPrices } from "../src/planner/missing";
import type { PricedQuote } from "../src/pricing";

function fence(): Area {
  return {kind:"run", name:"Drive", note:"", colour:"#222222",finish:"Black",
    w:7400,d:120,h:1200,x:0,y:0,z:0,rise:0,angle:0,qty:1,
    edges:[{family:"Fencing",style:"DuraPanel Delta",unit:"m",rate:100,gate:"Pedestrian gate",gateRate:200,width:1000}]};
}
function calc(...areas: Area[]){return priceLayout({areas},0.1,0.15)}
describe("Job designer",()=>{
  it(" deducts the gate once, applies discount once and then tax",()=>{
    const snap=calc(fence());
    expect(snap.lines.map(l=>l.quantity)).toEqual([6.4,1]);
    expect(snap).toMatchObject({gross:840,nett:756,gst:113.4,total:869.4,missing:0});
  });
  it("counts a missing price separately from a priced fence",()=>{
    const a=fence(); a.edges[0].gateRate=null;
    expect(calc(a).missing).toBe(1);
    expect(calc(a).lines[1].total).toBeNull();
  });
  it("prices two decks independently with no wall, open edge or cover metres",()=>{
    const a=fence();a.kind="deck";a.w=4800;a.d=2400;
    const e={...a.edges[0],gate:"",gateRate:null};
    a.edges=[e,e,{...e,family:"No product",style:"House wall",rate:null},e];
    const b={...a,w:3200,d:1800};
    const c={...a,kind:"cover",qty:2,edges:[{...e,family:"Heat pump covers",style:"AirScreen Slat",unit:"each"}]};
    expect(calc(a,b,c).lines.map(l=>l.quantity)).toEqual([4.8,2.4,2.4,3.2,1.8,1.8,2]);
    expect(Object.keys(coverSizes)).toHaveLength(6);
  });
  it("uses the stair rake, not the plan length",()=>{
    const a=fence();a.kind="stairs";a.w=3000;a.rise=-4000;a.edges[0].gate="";
    expect(calc(a).lines[0].quantity).toBe(5);
  });
  it("validates catalogue, dimensions and opening",()=>{
    for(const invalid of [{width:7400},{rate:-2},{rate:0},{rate:1.111},{style:"bad"},{family:"toString"},{unit:"hour"}]){
      const a=fence(); Object.assign(a.edges[0],invalid);
      expect(()=>calc(a)).toThrow();
    }
    expect(catalogue["Pool fencing"]).toContain("Mini post glass");
    expect(catalogue["Gates"]).toContain("Glass pool gate");
    expect(()=>calc({...fence(),w:NaN})).toThrow();
  });
  it("adds the sell for a missing part without changing the cost price or other sizes",()=>{
    const q:PricedQuote={lines:[{line:{group:"hardware",category:"hardware",code:"A",description:"Cap",unit:"each",qty:2},
      category:"hardware",unitCost:null,cost:0,sell:0,missingPrice:true}],
      gross:0,cost:0,nett:0,total:0,discountPct:.1,discountAmount:0,gst:0};
    const values=readExtras(q,{line_sell_0:"40"},"ascot","PC1");
    const other=JSON.parse(JSON.stringify(q)) as PricedQuote;
    other.lines[0].line.qty=4;
    fillPrices(other,values,"ascot","PC1",.15);
    expect(other.lines[0].missingPrice).toBe(true);
    fillPrices(q,values,"ascot","PC1",.15);
    expect(q).toMatchObject({gross:40,cost:0,nett:36,gst:5.4,total:41.4});
    expect(q.lines[0].manualLine).toBe(true);
    expect(()=>readExtras(q,{line_sell_0:"-3"},"ascot","PC1")).toThrow();
  });
});
