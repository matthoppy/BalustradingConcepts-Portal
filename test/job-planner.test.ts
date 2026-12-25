/// <reference types="vite/client" />
import plannerPage from "../src/planner/page.txt?raw";
import { describe, expect, it } from "vitest";
import { catalogue, coverSizes, priceLayout, sideNames, type Area } from "../src/planner/model";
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
  it("counts a second rail on stairs without doubling a lump sum",()=>{
    const a=fence();a.kind="stairs";a.w=3200;a.rise=-2000;a.pitch=32;a.stairBasis="going";a.railSide="both";a.edges[0].gate="";
    expect(calc(a).lines[0].quantity).toBe(7.548);
    expect(calc(a).lines[0].description).toContain("both sides");
    a.edges[0].unit="job";
    expect(calc(a).lines[0].quantity).toBe(1);
    expect(()=>calc({...a,pitch:5})).toThrow();
  });
  it("keeps a positioned gate within the run, including either endpoint",()=>{
    const a=fence();a.angle=14.75;
    for(const offset of [0,450,6400]){
      a.edges[0].offset=offset;
      expect(calc(a).lines.map(l=>l.quantity)).toEqual([6.4,1]);
    }
    for(const offset of [-1,6401,2.5]){
      a.edges[0].offset=offset;
      expect(()=>calc(a)).toThrow();
    }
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

/** Run the actual sales template with inert document nodes. No browser or network. */
function designer() {
  const cfg={catalogue,coverSizes,sideNames,layout:{areas:[]},label:"Test",discount:0,tax:0.15,edit:true,portal:true};
  const elem=()=>({innerHTML:"",classList:{toggle(){}},append(){},insertAdjacentHTML(){},querySelectorAll(){return []},setAttribute(){},close(){}});
  const nodes: Record<string,ReturnType<typeof elem>>={};
  const doc={body:elem(),createElement:elem,getElementById:(id:string)=>nodes[id]??(nodes[id]=elem())};
  const script=plannerPage.split("<script>")[1].split("</script>")[0].replace("__BOOT__",()=>JSON.stringify(cfg));
  const driver=new Function("window","document",script+`
    return {
      terrace(){areas=terrace();active=6;side=0;redraw();elevation(true)},
      print(){iso=false;zoom=1.25;printEdge="6-0";window.onbeforeprint();
        const page=$("detailPrint").innerHTML;window.onafterprint();
        return {page,iso,customer,zoom,active,side}
      },
      alignmentJob(rise,railSide,angle=0){
        const rail=Object.assign(make("run","Landing",113,239,927),{angle:14.75,w:4173,edges:[edge(0,"Ascot")]});
        const stair=Object.assign(make("stairs","Steps",7800,-3400,173),{rise,railSide,angle,w:3200,d:1113});
        areas=[rail,stair];active=1;side=0;iso=false;redraw();
      },
      snap(key){alignStair(key)},
      pivot(){pivotStair()},
      undo(){$("undo").onclick()},
      delta(rail,end){
        const a=areas[0],b=areas[1];
        const p=world(a,end?a.w:0,0,0);
        const q=world(b,b.rise>0?b.w:0,rail==="far"?b.d:0,Math.max(0,b.rise));
        return q.map((x,i)=>Math.abs(p[i]-x))
      },
      drag(rail,end,altKey=false,cancel=false){
        const scene=$("scene"),a=areas[0],b=areas[1],p=world(a,end?a.w:0,0),q=topPoints(b).find(t=>t.rail===rail).p;
        const svg={getBoundingClientRect:()=>({width:1040,height:570})};
        const target={closest:s=>s==="svg"?svg:{dataset:{area:"1"}}};
        scene.setPointerCapture=()=>{};
        const event={clientX:0,clientY:0,pointerId:1,target,button:0,altKey};
        scene.onpointerdown(event);
        event.clientX=(p[0]-q[0])*planScale+3;
        event.clientY=(q[1]-p[1])*planScale+2;
        scene.onpointermove(event);
        const hint=$("hint").textContent;
        if(cancel)scene.onpointercancel();else scene.onpointerup(event);
        return hint
      },
      plan(){iso=false;redraw();return $("scene").innerHTML},
      pickets(){return infill(0,1,3200,3,false,false)},
      state(){return {areas}},
      quantities(){return lines().map(l=>l.q)},
      edit(key,value){edit({dataset:{key},value:String(value),type:typeof value==="number"?"number":"text",checkValidity(){return true}})},
      openReturn(){changeArea(2);joinRun(-90)},
      render(n,s){
        const kind=({6:"gate",7:"cover",8:"extra",9:"deck"})[n]||"run";
        areas=[make(kind,"Test")];areas[0].edges[0]=edge(n,s);active=side=0;redraw();elevation(true);
        return [0,1,2,3,4].map(t=>{iso=t<4;azimuth=26+90*t;return view()});
      }
    }`);
  return {ui:driver({},doc),nodes};
}
describe("Job designer drawings",()=>{
  it("keeps the pool sketch, two stair references, return and gate in sync with the quote",()=>{
    const {ui,nodes}=designer();
    ui.terrace();
    const verify=(expected:number[])=>{
      expect(ui.quantities()).toEqual(expected);
      expect(priceLayout(ui.state(),0,.15).lines.map(l=>l.quantity)).toEqual(expected);
    };
    verify([10,6,6,9,3.774]);
    expect(nodes.drawing.innerHTML).toContain("3,774 on slope");
    for (const fraction of ui.pickets()){
      const fromPost=(fraction*3200)%(3200/3);
      expect(Math.min(fromPost,3200/3-fromPost)).toBeGreaterThan(25+8);
    }
    ui.edit("basis","Slope");ui.edit("measured",3200);ui.edit("railSide","Both sides");
    verify([10,6,6,9,6.4]);
    ui.openReturn();
    expect(ui.state().areas.at(-1)).toMatchObject({angle:-90,x:10000,y:6000});
    ui.edit("gate","Glass pool gate");ui.edit("offset",1300);ui.edit("width",1100);
    verify([10,6,6,9,6.4,2.9,1]);
  });
  it("aligns either end and either upper stair post in three dimensions without changing quantities",()=>{
    for(const rise of [2000,-2000])for(const rail of ["near","far"])for(const end of [0,1]){
      const {ui}=designer();
      ui.alignmentJob(rise,rail,37.25);
      const old=JSON.stringify(ui.state()),qty=ui.quantities();
      expect(ui.drag(rail,end)).toContain("Release to align");
      expect(Math.max(...ui.delta(rail,end))).toBeLessThan(0.71);
      expect(ui.quantities()).toEqual(qty);
      expect(priceLayout(ui.state(),0,.15).lines.map(l=>l.quantity)).toEqual(qty);
      expect(ui.plan()).toContain("data-landing");
      const printed=ui.print();
      expect(printed.page).not.toMatch(/data-landing|undefined|NaN/);
      ui.undo();
      expect(JSON.stringify(ui.state())).toEqual(old);
    }
  });
  it("pivots around the selected far top post and keeps it in place through pitch and width edits",()=>{
    const {ui}=designer();ui.alignmentJob(2000,"both",90);
    ui.snap("far-0-0-1");ui.pivot();
    expect(ui.state().areas[1].angle).toBe(-180);
    for(const [key,value] of [["pitch",28],["d",1200],["measured",3020],["angle",22.5],["direction","Down"]]){
      ui.edit(key,value);
      expect(Math.max(...ui.delta("far",1))).toBeLessThan(.71);
    }
  });
  it("supports cancelling and deliberately placing stairs beside a landing without snapping",()=>{
    const {ui}=designer();ui.alignmentJob(-1500,"near");
    const old=JSON.stringify(ui.state());
    ui.drag("near",1,false,true);
    expect(JSON.stringify(ui.state())).toEqual(old);
    expect(ui.drag("near",1,true)).not.toContain("Release to align");
    expect(ui.state().areas[1].z).toBe(173);
  });
  it("prints the selected stair and returns to the previous view",()=>{
    const {ui}=designer();
    ui.terrace();
    const printed=ui.print();
    expect(printed).toMatchObject({iso:false,customer:false,zoom:1.25,active:6,side:0});
    expect(printed.page).toContain("3,774 on slope");
    expect(printed.page).toContain("Site plan");
    expect(printed.page).not.toMatch(/Add price|Rate ex GST|undefined/);
  });
  it("shows the selected cover dimensions in the elevation",()=>{
    const {ui,nodes}=designer();
    ui.render(Object.keys(catalogue).indexOf("Heat pump covers"),"AirScreen Slat");
    expect(nodes.detailData.innerHTML).toContain("500 mm");
    expect(nodes.detailData.innerHTML).toContain("875 mm");
  });
  it("renders the catalogue in plan and from four sides without invalid coordinates",()=>{
    const {ui,nodes}=designer();
    Object.values(catalogue).forEach((styles,n)=>{
      for(const style of styles){
        for(const svg of ui.render(n,style))expect(svg).not.toMatch(/NaN|Infinity|undefined/);
        expect(nodes.elev.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
        expect(ui.quantities()).toEqual(priceLayout(ui.state(),0,.15).lines.map(l=>l.quantity));
      }
    });
  });
});
