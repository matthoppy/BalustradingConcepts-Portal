import type { DrawingModel, LoadingClass, SectionDrawing } from "./types";

export type ArenaBase = "timber" | "concrete" | "pfc";
export interface ArenaRequest {
  base: ArenaBase;
  height: number;
  wind: number;
  load: LoadingClass;
  a: number;
  b: number;
  frontPanes: number;
  returnPanes: number;
  end: number;
}

// Shop copy NZBAL-D13.0 pp.94–96. Review exact selected cells only.
// D13.1 has not been reconciled. Never substitute a nearby unsupported cell.
export function arenaCell(base:ArenaBase,height:number,load:LoadingClass,wind:number) {
  const row=[1000,1100,1200].indexOf(height);
  if (row<0 || !["timber","concrete","pfc"].includes(base)) return null;
  if (load==="N03R") return {glass:row===0?12:15,centres:400};
  if (load!=="N07") return null;
  const col=[50,52,54,56,58,60,62,64].indexOf(wind);
  if (col<0) return null;
  const table=base==="timber"?[
    [400,400,380,350,330,310],
    [370,340,320,300],
    [310]
  ]:[
    [400,400,400,400,400,400,400,400],
    [400,400,400,400,400,400],
    [400,400,400]
  ];
  const centres=table[row][col];
  return centres?{glass:row===0 && wind<=54?12:15, centres}:null;
}

export function trialPoints(width:number,end:number,limit:number) {
  if (![width,end,limit].every(Number.isFinite) || end<=0 || width<=2*end || limit<=0) return null;
  const span=width-2*end;
  const intervals=Math.ceil(span/limit);
  if (intervals>100 || span/intervals<50) return null;
  return Array.from({length:intervals+1},(_,i)=>end+span*i/intervals);
}

// A level outside corner with the front pane passing the return.
// D13.0 p.177 Fig.1/2 are examples. Keep the assumed joints and first set visible.
// This builds a drawing only. Never pass the pane extents into an order or DXF.
export function arenaTrial(q:ArenaRequest) {
  const cell=arenaCell(q.base,q.height,q.load,q.wind);
  if (!cell || ![q.a,q.b,q.end,q.frontPanes,q.returnPanes].every(Number.isFinite) ||
      q.a<=0 || q.b<0 || ![q.frontPanes,q.returnPanes].every(n=>Number.isInteger(n)&&n>=1&&n<=20)) return null;
  const timber=q.base==="timber";
  const top=timber?50:45;
  const bottom=top+110;
  const down=bottom+(timber?50:45);
  const offset=32;
  const cornerJoint=6;
  const panelJoint=20;
  const sections:SectionDrawing[]=[];
  for(const [idx,len] of (q.b?[q.a,q.b]:[q.a]).entries()) {
    const panes=idx?q.returnPanes:q.frontPanes;
    const begin=idx?cornerJoint-offset:0;
    const finish=len+(!idx && q.b?offset+cell.glass:0);
    const width=(finish-begin-panelJoint*(panes-1))/panes;
    const sets=trialPoints(width,q.end,cell.centres);
    if(!sets) return null;
    const bay=len/panes;
    sections.push({lengthMm:len,horizontalMm:len,riseMm:0,pitchDeg:0,cutStartDeg:0,cutEndDeg:0,
      transitionAfter:"none",cornerAfter:!idx && !!q.b,cornerDeg:90,
      bays:Array.from({length:panes},(_,i)=>({widthMm:bay,pitchDeg:0,sectionIndex:idx,infill:[],
        glass:{xMm:begin+i*(width+panelJoint-bay),widthMm:width,heightMm:q.height+down},
        pointCentres:sets}))});
  }
  const page=q.base==="timber"?94:q.base==="concrete"?95:96;
  const model:DrawingModel={postless:true,systemName:"Arena-Points",substrate:q.base,fixing:"face",
    heightMm:q.height,sections,colourHex:"#23282d",
    arena:{top,bottom,down,offset,page,glass:cell.glass,limit:cell.centres,end:q.end,
      wind:q.load==="N07"?q.wind:0}};
  return model;
}
