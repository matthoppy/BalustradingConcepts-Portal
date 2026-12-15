import type { DrawingModel, SectionDrawing } from "./types";

// Developed elevations use the model's actual bays. Arena positions are engineering review examples only.
// All profile sections are diagrammatic. No drilling data is derived from this view.
export function postlessSheet(d:DrawingModel):string {
  const fin = d.systemName === "Finline";
  const ap=d.systemName==="Arena-Points"?d.arena:undefined;
  const discs=!!ap;
  if ((!fin && !discs && d.systemName !== "Panorama") || !d.postless) return "";
  const [a,b] = d.sections;
  const H = d.heightMm;
  const ink="#132f43", blue="#0075b4", muted="#4a6578", rule="#c9d8e0", glass="#b8e2ec", edge="#327e90";
  const metal = /^#[0-9a-f]{6}$/i.test(d.colourHex || "") ? d.colourHex! : "#222a2e";
  const title=fin?"Finline":discs?"Arena-Points":"Panorama";
  const n=(v:number)=>Math.round(v*100)/100;
  const mm=(v:number)=>String(Math.round(v*10)/10);
  const rect=(x:number,y:number,w:number,h:number,c:string,stroke="none",o=1)=>
    '<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="'+c+'" stroke="'+stroke+'" fill-opacity="'+o+'"/>';
  const line=(x:number,y:number,u:number,v:number,c=rule,w=1,dash="")=>
    '<path d="M'+n(x)+' '+n(y)+' L'+n(u)+' '+n(v)+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-dasharray="'+(dash||"none")+'"/>';
  const txt=(x:number,y:number,t:string,size=15,c=ink,weight=500,align="start")=>
    '<text x="'+n(x)+'" y="'+n(y)+'" text-anchor="'+align+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+c+'">'+t+'</text>';
  const label=(x:number,y:number,t:string)=>txt(x,y,t,14,blue,700);
  const dot=(x:number,y:number,r:number,c:string,s="none")=>'<circle cx="'+n(x)+'" cy="'+n(y)+'" r="'+n(r)+'" fill="'+c+'" stroke="'+s+'"/>';
  const hdim=(x:number,x1:number,y:number,t:string)=>line(x,y,x1,y,muted)+line(x-4,y+4,x+4,y-4,muted,1.6)+line(x1-4,y+4,x1+4,y-4,muted,1.6)+txt((x+x1)/2,y-7,t,15,ink,700,"middle");
  const vdim=(x:number,y:number,y1:number,t:string)=>line(x,y,x,y1,muted)+line(x-4,y+4,x+4,y-4,muted,1.6)+line(x-4,y1+4,x+4,y1-4,muted,1.6)+'<g transform="translate('+n(x-9)+' '+n((y+y1)/2)+') rotate(-90)">'+txt(0,0,t,15,ink,700,"middle")+'</g>';
  const svg=(h:number,s:string)=>'<svg xmlns="http://www.w3.org/2000/svg" class="elevation postless-sheet" width="100%" viewBox="0 0 1200 '+h+'" role="img" aria-label="'+title+' layout review" style="font-family:Arial,sans-serif;display:block;background:white;aspect-ratio:1200/'+h+'">'+s+'</svg>';
  if (!a || d.bare) return "";
  const unsupported = d.fixing!=="face" || !(H>0) || d.sections.length>2 ||
    (b && (!a.cornerAfter || a.cornerDeg!==90)) ||
    d.sections.some(s=>s.pitchDeg!==0 || s.topLiftPerMm || s.lengthMm<=0 || !s.bays.length ||
      s.bays.some(k=>fin?!k.infill.length:!(k.glass && k.glass.widthMm>0)));
  if(unsupported) return svg(120,txt(26,45,title+"   /   Layout review",25,ink,700)+txt(26,85,"This view needs a level, face-fixed run with positive bays and an optional 90° return. Check the fixing and panel layout.",18,muted));
  const L=a.lengthMm, R=b?.lengthMm || 0;
  const drop=fin && Number.isFinite(d.finChannelDropMm)?d.finChannelDropMm!:0;
  const band=fin?180:discs?0:150;
  const rail=fin || discs || !d.panoramaSgp;
  const low=fin?-drop-180:ap?-ap.down:-150;
  const members=(s:SectionDrawing)=>{
    let off=0;
    return s.bays.flatMap(k=>{
      const start=off;
      off+=k.widthMm;
      return fin?k.infill.map(f=>({x:start+f.xMm-f.widthMm/2,w:f.widthMm,points:[]})):
        [{x:start+k.glass!.xMm,w:k.glass!.widthMm,points:k.pointCentres ?? []}];
    });
  };
  const rows=d.sections.map(members);
  const total=rows.reduce((sum,r)=>sum+r.length,0);
  const face=d.substrate==="pfc"?"Steel PFC":d.substrate==="timber"?"Timber":d.substrate==="double_joist"?"Double joist":d.substrate==="concrete"?"Concrete edge":"Deck edge";
  const postEnd=fin && d.finishEnd==="post";
  const solids=fin && d.finishEnd==="open" && d.startEnd==="wall" && d.finChannelDropMm!=null ? (H<=1000?0:H<=1100?2:4):0;
  const narrow=!fin && !ap && !rail && rows.some(row=>row.some(m=>m.w<1200));
  const jointReview=!fin && !ap && rows.some(row=>row.some((m,i)=>{
    if(!i)return false;
    const gap=m.x-row[i-1].x-row[i-1].w;
    return gap<11.999 || gap>95.001;
  }));
  const wall=fin && d.startEnd==="wall";
  const pad=fin?40:12;
  
  let out=rect(0,0,1200,810,"#fff")+rect(0,0,1200,5,blue);
  out+='<image href="/brand/logo.png" x="30" y="23" width="195" height="56"/>';
  out+=line(251,22,251,80)+txt(278,49,title,30,ink,700)+txt(279,75,discs?"UNEX   /   Ø50 double discs   /   "+face:fin?"Face-fixed fins   /   CRT top rail":"UNEX   /   Side-mounted glass channel",16,muted);
  out+=txt(1168,42,ap?"D13.0    /    PAGE "+ap.page:fin?"LAYOUT REVIEW   /   01":"LAYOUT REVIEW   /   02",15,blue,700,"end");
  out+=txt(1168,71,"All dimensions in mm     ·     "+(R?"90° return":"Straight run"),15,ink,500,"end");
  out+=line(30,97,1170,97,ink,1.5)+line(810,113,810,525)+label(32,128,"01    ASSEMBLY")+label(838,128,"02    PLAN");
  // Axonometric projection. Fit the full envelope, including the return and deck edge.
  const depth=R||Math.min(L*.27,850);
  const scale=Math.min(690/(L+.62*depth+140),349/(H-low+Math.max(.226*L,.455*depth)+180));
  const ox=410-(L+.62*depth)*scale/2;
  const oy=333+(H+low+Math.max(.455*depth-.226*L,0)-.226*L)*scale/2;
  const xy=(x:number,y:number,z:number)=>[ox+(x+.62*y)*scale,oy+(.226*x-.455*y-z)*scale];
  const facePoly=(points:number[][],fill:string,stroke="none",opa=1)=>'<polygon points="'+points.map(p=>n(p[0])+","+n(p[1])).join(" ")+'" fill="'+fill+'" fill-opacity="'+opa+'" stroke="'+stroke+'" stroke-width="0.85" stroke-linejoin="round"/>';
  const seg=(p:number[],q:number[],c:string,w=1)=>line(p[0],p[1],q[0],q[1],c,w);
  const timber=fin || d.substrate==="timber";
  const ground=timber?"#eee4d6":"#edf2f5", fascia=timber?"#d1b48e":d.substrate==="pfc"?"#8595a1":"#c8d2d9", border=timber?"#b89e7b":"#aabbc7";
  out+=facePoly([xy(0,0,0),xy(L,0,0),xy(L,depth,0),xy(0,depth,0)],ground,border);
  if(timber) for(let j=1;j<Math.min(90,depth/136);j++) out+=seg(xy(0,j*136,0),xy(L,j*136,0),"#cbb599",.8);
  out+=facePoly([xy(0,0,0),xy(L,0,0),xy(L,0,-245),xy(0,0,-245)],fascia,border);
  out+=facePoly([xy(L,0,0),xy(L,depth,0),xy(L,depth,-245),xy(L,0,-245)],timber?"#a98b67":"#aabac6",border);
  if(wall) out+=facePoly([xy(0,0,0),xy(0,250,0),xy(0,250,H+55),xy(0,0,H+55)],"#e1e8ed","#b0c2cb");
  function assembly(j:number) {
    const len=d.sections[j].lengthMm;
    const pt=(s:number,z:number,dist=0)=>j?xy(L+dist,s,z):xy(s,-dist,z);
    const strip=(x:number,x1:number,lo:number,hi:number,dist:number,thick:number,c:string)=>{
      out+=facePoly([pt(x,lo,dist),pt(x1,lo,dist),pt(x1,hi,dist),pt(x,hi,dist)],c);
      const end=j?x:x1;
      out+=facePoly([pt(end,lo,dist-thick),pt(end,hi,dist-thick),pt(end,hi,dist),pt(end,lo,dist)],"#43525a");
      out+=facePoly([pt(x,hi,dist-thick),pt(x1,hi,dist-thick),pt(x1,hi,dist),pt(x,hi,dist)],"#58676e");
    };
    if(fin) strip(0,len+(R && !j?39:0),low,-drop,39,39,metal);
    const ordered=j?rows[j]:[...rows[j]].reverse();
    for(const {x,w,points} of ordered) {
      if(fin){strip(x,x+w,low,H-16,79,pad,metal);continue;}
      const lo=discs?low:-Math.max(0,d.sections[j].bays[0].glass!.heightMm-H);
      const near=ap?ap.offset:10, far=ap?near+ap.glass:22;
      const u=pt(x,lo,far),v=pt(x+w,lo,far),t=pt(x+w,H,far),r=pt(x,H,far);
      out+=facePoly([u,v,t,r],glass,edge,.44);
      out+=facePoly([r,t,pt(x+w,H,near),pt(x,H,near)],"#9acbd6",edge);
      out+=facePoly([pt(x+w*.10,H*.18,far),pt(x+w*.19,H*.18,far),pt(x+w*.73,H*.92,far),pt(x+w*.64,H*.92,far)],"#ffffff","none",.52);
      if(ap) for(const f of points) for(const z of [-ap.top,-ap.bottom]){
        const [cx,cy]=pt(x+f,z,far);
        out+='<g transform="translate('+n(cx)+' '+n(cy)+') scale('+(j?.62:1)+' 1)">'+dot(0,0,25*scale,"#263740","#667a81")+dot(-scale*3,-scale*4,16*scale,"#52656d")+'</g>';
      }
    }
    if(!fin && !discs) strip(0,len+(R && !j?42:0),-band,0,42,42,metal);
    if(fin && d.finishEnd==="wall" && j===rows.length-1)out+=facePoly([pt(len,0,0),pt(len,0,100),pt(len,H+40,100),pt(len,H+40,0)],"#e1e8ed","#b0c2cb");
    if(postEnd && j===rows.length-1)strip(len-25,len+25,0,H-16,84,50,metal);
    if(rail){
      const dist=fin?86:ap?ap.offset+ap.glass/2+25:37;
      strip(j?-dist+50:0,len+(!j && R?dist:0),H-30,H,dist,50,metal);
      if(j)out+=seg(pt(50-dist,H,dist-50),pt(-dist,H,dist),ink);
    }
  }
  if(R) assembly(1);
  assembly(0);
  const headerNote=fin?(postEnd?"APQ2 end post  ·  ":"")+"CBC / CFC  ·  "+face:
    ap?(ap.wind?"N07C/R   ·   "+ap.wind+" m/s":"N03R")+"   ·   "+ap.glass+" mm min   ·   "+ap.limit+" max c/c":"UNEX  ·  "+(rail?"Continuous rail":"SGP laminate")+"  ·  "+face;
  out+=txt(783,128,headerNote,14,muted,600,"end");
  const tag=(x:number,y:number,s:string)=>dot(x,y,13,blue)+txt(x,y+5,s,14,"#fff",700,"middle");
  const markA=xy(L*.48,0,-245);
  out+=tag(markA[0],markA[1]+23,"A");
  if(b){const markB=xy(L,R*.62,-245);out+=tag(markB[0]+20,markB[1]+17,"B");}
  const p=Math.min(232/L,R?112/R:1);
  const pw=p*L,ph=R?R*p:60,x0=858,y0=274;
  out+=rect(x0,y0-ph,pw,ph,ground)+line(x0,y0,x0+pw,y0,metal,5);
  if(R){
    out+=line(x0+pw,y0,x0+pw,y0-ph,metal,5)+vdim(x0+pw+39,y0-ph,y0,mm(R));
    out+=line(x0+pw-15,y0,x0+pw-15,y0-15,blue,1.6)+line(x0+pw-15,y0-15,x0+pw,y0-15,blue,1.6);
    if(pw>65)out+=txt(x0+pw-23,y0-21,"90°",15,blue,700,"end");
    if(pw>100 && ph>52)out+=tag(x0+pw-34,y0-ph+22,"B");
  }
  if(ap && pw>=177 && ph>78)out+=txt(x0+12,y0-64,String(rows.flat().reduce((n,m)=>n+m.points.length,0))+" pairs  ·  Ø50",15,ink,600);
  if(pw>90)out+=tag(x0+28,y0-25,"A");
  if(fin && d.finCornerInsetMm && pw>180 && ph>80){
    out+=txt(x0+12,y0-78,"Trial corner",14,ink,600)+txt(x0+12,y0-58,mm(d.finCornerInsetMm)+" to fin centres",14,muted);
  }
  out+=hdim(x0,x0+pw,y0+34,mm(L))+line(837,330,1168,330);
  out+=label(838,358,fin?"03    FIN SPACING":discs?"03    FIXING SECTION   /   TRIAL":"03    CHANNEL SECTION");
  if(fin){
    const pitch=rows[0].length>1 ? rows[0][1].x-rows[0][0].x : a.bays[0].widthMm/2;
    const width=rows[0][0].w;
    const fw=136*width/pitch;
    const regular=rows.every(row=>row.every((m,i)=>!i || Math.abs(m.x-row[i-1].x-pitch)<.01));
    for(const x of [873,1009,1145]) out+=rect(x-fw/2,403,fw,55,metal)+line(x,372,x,468,muted,.9,"4 3");
    out+=hdim(873,1009,394,mm(pitch)+" c/c")+hdim(1009+fw/2,1145-fw/2,486,mm(pitch-width)+" clear");
    out+=txt(840,514,d.finCornerInsetMm && b && rows[1].length>1?"A above    /    B    "+mm(rows[1][1].x-rows[1][0].x)+" c/c   ·   "+mm(rows[1][1].x-rows[1][0].x-width)+" clear":regular?mm(width)+" mm face   ·   "+total+" fin positions":"First bay shown   ·   "+total+" fin positions",16,ink,600);
  } else if(ap){
    const top=393,u=.56,bot=top+ap.down*u,gx=903,mx=934;
    out+=rect(gx,370,9,bot-370,glass,edge);
    if(timber){
      out+=rect(mx,top,87,11,"#e8d4b8",border)+rect(mx,top+11,37,bot-top-11,"#e7ceb0",border)+rect(mx+37,top+11,37,bot-top-11,"#eddcc6",border);
      for(let i=0;i<5;i++)out+=line(mx+7+i*14,bot-17,mx+13+i*14,bot-8,border);
    }else if(d.substrate==="pfc"){
      out+=rect(mx,top,7,bot-top,"#485965")+rect(mx+7,top,55,7,"#485965")+rect(mx+7,bot-7,55,7,"#485965");
    }else{
      out+=rect(mx,top,85,bot-top,"#dce3e9",border);
      for(let i=0;i<7;i++)for(let j=0;j<5;j++)out+=dot(mx+10+i*10,top+10+j*22+(i%2)*6,1.2,"#aab9c1");
    }
    out+=line(856,top,1028,top,blue,1,"5 3");
    for(const z of [ap.top,ap.bottom]){
      const y=top+u*z;
      out+=rect(gx-6,y-14,6,28,metal)+rect(gx+9,y-14,22,28,"#566973");
      out+=rect(mx,y-2.7,d.substrate==="pfc"?21:55,5.4,"#657482",ink);
      if(d.substrate==="pfc")out+=rect(mx+8,y-7,9,14,"#a7b6be",ink);
      out+=line(860,y,1000,y,muted,.85,"4 3");
    }
    out+=vdim(874,top+u*ap.top,top+u*ap.bottom,"110");
    out+=txt(1034,398,"Substrate",14,blue,600)+txt(1034,421,"Top row   "+ap.top,15,ink,600)+txt(1034,448,"Ø50 discs",15,muted)+txt(1034,476,"Lower   "+ap.bottom,15,ink,600)+txt(1034,511,"Bottom   "+ap.down,15,muted);
  } else {
    out+=rect(842,417,86,81,"#dfe6ea","#a5b6c1")+line(838,417,1010,417,blue,1.2,"5 4");
    out+=rect(928,417,36,81,metal)+rect(938,375,14,95,glass,edge)+rect(929,469,34,4,"#728894");
    out+=line(951,388,992,388,muted)+txt(1000,394,"Glass",16,ink,600)+txt(1000,422,"Floor level",15,blue,600);
    out+=line(964,456,992,456,muted)+txt(1000,461,"Side channel",16,ink,600)+txt(1000,486,"150 high",15,muted);
    out+=txt(841,518,face+"   ·   Schematic section",15,muted);
  }
  out+=line(30,535,1170,535,ink,1.2);
  const elevation=(j:number,left:number,col:number)=>{
    const s=d.sections[j],len=s.lengthMm;
    const k=Math.min((col-105)/len,151/(H-low)), w=len*k;
    const x=left+62+(col-80-w)/2, y=576+H*k;
    const title=j?"B    RETURN":"A    FRONT";
    out+=label(left,561,title+"    /    "+rows[j].length+(fin?" FINS":rows[j].length===1?" PANE":" PANES"));
    out+=rect(x,y,w,Math.max(2,-low*k),fascia,border);
    if(fin)out+=rect(x,y+drop*k,w,band*k,"#4d5d66");
    for(const f of rows[j]){
      const s0=x+f.x*k,sw=f.w*k;
      if(fin)out+=rect(s0,576,sw,(H-low)*k,metal);
      else{
        out+=rect(s0,576,sw,(H-(discs?low:0))*k,glass,edge,.43);
        if(!discs && sw>52)out+=txt(s0+sw/2,(y+576)/2+6,mm(f.w),16,ink,600,"middle");
        if(ap) {
          for(const q of f.points)for(const z of [ap.top,ap.bottom])out+=dot(s0+k*q,y+z*k,25*k,metal);
          if(sw>63){
            out+=txt(s0+sw/2,(y+576)/2-5,f.points.length+" sets",15,ink,600,"middle");
            if(f.points.length>1 && sw>87)out+=txt(s0+sw/2,(y+576)/2+17,mm(f.points[1]-f.points[0])+" c/c",14,muted,500,"middle");
          }
        }
      }
    }
    if(!fin && !discs)out+=rect(x,y,w,band*k,metal);
    if(rail)out+=rect(x,576,w,30*k,metal);
    if(wall && j===0)out+=rect(x-6,576,6,H*k,"#b2c1ca");
    if(j===rows.length-1 && fin && d.finishEnd==="wall")out+=rect(x+w,576,6,H*k,"#b2c1ca");
    if(j===rows.length-1 && solids) {
      for(const m of rows[j].slice(-solids))out+=dot(x+(m.x+m.w/2)*k,569,3.5,blue);
    }
    if(postEnd && j===rows.length-1)out+=rect(x+w-25*k,576,50*k,H*k,metal);
    out+=line(x-26,y,x+w+11,y,blue,1.1,"4 3")+vdim(x-29,576,y,mm(H));
    out+=line(x,y-low*k+2,x,755)+line(x+w,y-low*k+2,x+w,755)+hdim(x,x+w,752,mm(len));
  };
  elevation(0,32,b?674:1135);
  if(b){out+=line(719,548,719,758);elevation(1,741,424);}
  out+=rect(0,772,1200,38,"#eaf3f8");
  const note=narrow?"HOLD   ·   SGP laminate without a rail needs panes at least 1,200 mm wide. Review panel split or add a rail.":
    jointReview?"HOLD   ·   Check joint detail. D13.0 p.174 gives 12–95 mm open or 6 mm sealed.":
    fin?(d.finChannelDropMm!=null?"Fin length   "+mm(H)+" + "+mm(drop)+" drop + 180 channel − 16 top = "+mm(H+drop+164)+" mm CTL.   "+(solids?"Blue marks   ·   "+solids+" CSL at "+mm(H+drop+166)+" mm.":"Check end restraint."):"Confirm channel position below finished floor, end restraint and solid fins."):
    ap?"Trial set-out   ·   "+ap.end+" end inset   ·   20 panel gap"+(R?"   ·   6 sealed corner":"")+"   ·   Confirm system and glass before drilling.":
    (rail?"Continuous top rail shown.":"SGP laminate shown.")+"   Confirm glass build-up, channel allowance, corner clearances and clamps.";
  out+=txt(30,797,note,15,ink,600)+txt(1170,797,"REVIEW ONLY",14,blue,700,"end");
  return svg(810,out);
}
