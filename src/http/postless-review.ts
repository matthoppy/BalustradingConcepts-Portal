import { getSystem } from "../designer/catalogue";
import { arenaTrial } from "../designer/arena";
import { design } from "../designer/engine";
import { postlessSheet } from "../designer/postless";
import type { DesignInput } from "../designer/types";

// One cut per fin plus the combined end trim on each new bar. Do not mix profiles.
export function finYield(stock:number,trim:number,kerf:number,cut:number,count:number) {
  if (![stock,trim,kerf,cut,count].every(Number.isFinite) || stock<=0 || trim<0 || kerf<0 || cut<=0 || count<=0 || !Number.isInteger(count)) return null;
  const capacity=Math.floor((stock-trim)/(cut+kerf) + 1e-9);
  if (capacity<1) return null;
  const bars=Math.ceil(count/capacity);
  const last=count-(bars-1)*capacity;
  const remaining=(pieces:number)=>Math.round((stock-trim-pieces*(cut+kerf))*10)/10;
  return {capacity,bars,last,offcut:remaining(capacity),lastOffcut:remaining(last)};
}

// Test fixtures only. Neither glass variant creates an order or point fixing pattern.
export function postlessReview(q:Record<string,string>) {
  const num=(id:string,def:number,min:number,max:number,step=1)=>{
    const n=Number(q[id]);
    return !q[id]?.trim() || !Number.isFinite(n) || n<min || n>max ? def : Math.round(n/step)*step;
  };
  const style=q.style==="discs"?"discs":q.style==="panorama"?"panorama":"finline";
  const fin=style==="finline",discs=style==="discs";
  const system=getSystem(fin?"finline":"panorama")!;
  const front=num("front",3000,600,6000);
  const ret=num("ret",1500,600,3600);
  const back=q.shape!=="straight";
  const height=num("fh",1100,1000,1200,100);
  const glassH=num("gh",1000,900,1300);
  const max=height===1000?110:height===1100?100:75;
  const spacing=Math.min(num("spacing",110,50,110),max);
  const drop=num("drop",0,0,100);
  const inset=num("inset",25,12,75);
  const frontPanes=num("frontPanes",discs?3:2,1,8);
  const returnPanes=num("returnPanes",1,1,5);
  const rail=q.glass==="rail";
  const base=q.base==="timber"?"timber":q.base==="pfc"?"pfc":"concrete";
  const wind=num("wind",56,50,64,2);
  const load=q.load==="N03R"?"N03R":"N07";
  const end=num("end",120,60,200);
  const ah=num("ah",1000,1000,1200,100);
  const free=q.free!=="no";
  const sample:DesignInput={
    ...system.defaults, heightMm:fin?height:glassH, occupancy:"housing", childrenPresent:true,
    startEnd:fin?"wall":"open",finishEnd:fin&&!free?"wall":"open",colourName:"Matt Black",
    finChannelDropMm:fin?drop:undefined, finCornerInsetMm:fin&&back?inset:undefined,
    gapMm:fin?spacing:0,glassLaminated:!fin && !rail,glassInterlayer:!fin&&!rail?"SGP":"none",
    sections:[{lengthMm:front,bays:fin?1:frontPanes,cornerAfter:back,cornerDeg:90},
      ...(back?[{lengthMm:ret,bays:fin?1:returnPanes}]:[])]
  };
  const run=discs?null:design(system,sample);
  const d=discs?arenaTrial({a:front,b:back?ret:0,frontPanes,returnPanes,base,load,wind,end,height:ah}):run?.drawing;
  if(d && !discs && !fin) {
    // Trial lengths follow the glass centreline, with half a joint at each end.
    // The return terminates at a sealed mitre. Do not change a saved order.
    for (const [j,s] of d.sections.entries()){
      const n=s.bays.length;
      const first=j?3:6, last=!j&&back?3:6;
      const width=(s.lengthMm-first-last-(n-1)*12)/n;
      for(const [i,k] of s.bays.entries()) {
        k.glass={xMm:first+i*(width+12-k.widthMm),widthMm:width,heightMm:glassH};
      }
    }
  }
  const sheet=d?postlessSheet(d):'<p role="alert">No reviewed layout for this table cell or panel size. Check height, wind, inset and the number of panes.</p>';
  const field=(id:string,label:string,v:number,lo:number,hi:number,step=1)=>
    '<label>'+label+'<input name="'+id+'" value="'+v+'" type="number" required min="'+lo+'" max="'+hi+'" step="'+step+'"></label>';
  const select=(id:string,label:string,options:string[][],v:string)=>
    '<label>'+label+'<select name="'+id+'">'+options.map(([key,title])=>'<option value="'+key+'"'+(v===key?' selected':'')+'>'+title+'</option>').join('')+'</select></label>';
  const shared=select("style","System",[["finline","Finline"],["panorama","Panorama"],["discs","Arena-Points Ø50"]],style)+
    select("shape","Plan",[["return","90° return"],["straight","Straight"]],back?"return":"straight")+
    field("front","Front A",front,600,6000)+field("ret","Return B",ret,600,3600);
  const spec=fin?select("fh","Height above FFL",[["1000","1000"],["1100","1100"],["1200","1200"]],String(height))+
    field("spacing","Target centres",num("spacing",max,50,110),50,110)+field("drop","FFL to channel top",drop,0,100)+field("inset","Corner to fin centre",inset,12,75)+select("free","Far end",[["yes","Free"],["no","Anchored"]],free?"yes":"no"):
    discs?select("base","Structure",[["timber","Timber"],["concrete","Concrete"],["pfc","Steel PFC"]],base)+select("load","Loading",[["N07","N07C/R"],["N03R","N03R"]],load)+field("wind","Wind (N07) m/s",wind,50,64,2)+field("ah","Substrate to rail",ah,1000,1200,100)+field("end","Trial end inset",end,60,200)+field("frontPanes","A panes",frontPanes,1,8)+field("returnPanes","B panes",returnPanes,1,5):
    field("gh","Height above FFL",glassH,900,1300)+field("frontPanes","A panes",frontPanes,1,8)+field("returnPanes","B panes",returnPanes,1,5)+
      (select("glass","Glass option",[["sgp","SGP · no rail"],["rail","Continuous rail"]],rail?"rail":"sgp"));
  const ctl=num("ctl",6000,1000,15000),csl=num("csl",6000,1000,15000),trim=num("trim",10,0,200),kerf=num("kerf",3,0,15,.1);
  const stock=fin?'<details '+(q.ctl?'open':'')+'><summary>Stock yield · trial values in mm</summary><div class="pr-fields">'+
    field("ctl","CTL stock",ctl,1000,15000)+field("csl","CSL stock",csl,1000,15000)+field("trim","Total trim per bar",trim,0,200)+field("kerf","Saw kerf per fin",kerf,0,15,.1)+'</div></details>':'';
  const cut=run?.lines.find(l=>l.code==="CTL")?.lengthMm ?? 0;
  const count=run?.meta.infillCount ?? 0;
  const solid=!free || height===1000?0:height===1100?2:4;
  const yieldText=(code:string,bar:number,qty:number,cut:number)=>{
    const y=finYield(bar,trim,kerf,cut,qty);
    return !qty?"":'<p><strong>'+code+' · '+qty+' × '+cut+' mm</strong> &nbsp; '+(y?
      y.bars+' stock length'+(y.bars===1?'':'s')+' of '+bar+' mm. '+y.capacity+' fit per length. '+(y.bars>1?'Full lengths leave '+y.offcut+' mm each. ':'')+'Last length has '+y.last+(y.last===1?' cut':' cuts')+' and '+y.lastOffcut+' mm left.':
      'The entered stock cannot fit this cut.')+'</p>';
  };
  const trial=fin?'<h3>Stock check · wall end anchored</h3><p>For this trial, '+solid+' solid CSL fins replace the same number of CTL fins. Confirm whether the end is restrained. Check the corner against the actual channel projection.</p>'+
    yieldText("CTL",ctl,count-solid,cut)+yieldText("CSL",csl,solid,cut+2)+
    '<p>Centres capped at '+max+' mm for this height. The solid fin includes the 2 mm alignment allowance from E13.0 p.52. Trial stock assumes one saw cut per fin and one combined trim per length. Check stock and saw settings before use.</p>':
    discs?'<p>NZBAL-D13.0 pp.94–96 and 177. Trial horizontal end inset and 32 mm projection. One set means two Ø50 discs. Confirm style, edge distances, template, anchors, fall and D13.1 before ordering or drilling.</p>':
    '<p>UNEX AZS3 review. Lengths are along the glass centreline. Assume 12 mm open joints, 6 mm end gaps and a 6 mm sealed corner. D13.0 p.174 specifies SentryGlas and a 1200 mm minimum pane for the rail-free option. Confirm the channel, glass build-up, glass height and clamp schedule before ordering.</p>';
  return '<style>.pr-form{padding:16px;background:#edf4f8;border-radius:8px}.pr-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:.55em 0}.pr-fields label{display:flex;flex-direction:column;gap:5px;font-size:14px;font-weight:600}.pr-fields input,.pr-fields select{font:inherit;box-sizing:border-box;width:100%;padding:9px 8px;background:white;color:#173650;border:1px solid #bdced8;border-radius:4px}.pr-form summary{cursor:pointer;font-weight:600;margin:14px 0}.pr-actions{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.pr-actions button{cursor:pointer;background:#0069a3;color:white;border:none;border-radius:5px;padding:10px 20px;font:inherit}.pr-notes{border-left:3px solid #0075b4;padding:2px 18px;margin-top:12px;background:#f4f8fa}.pr-sheet{margin-top:16px;background:white}.pr-sheet .postless-sheet{max-height:none;width:100%;height:auto}@media print{.pr-form,.pr-notes,.noprint{display:none!important}.pr-sheet{margin:0;break-inside:avoid}@page{size:A4 landscape;margin:7mm}}</style>'+
    '<form class="pr-form noprint" method="get"><div class="pr-fields">'+shared+'</div><div class="pr-fields">'+spec+'</div>'+stock+
    '<div class="pr-actions"><button type="submit">Update drawing</button><span>Trial only · all sizes in mm · no job changes</span></div></form>'+
    '<div class="pr-sheet">'+sheet+'</div><div class="pr-notes">'+trial+'</div>';
}
