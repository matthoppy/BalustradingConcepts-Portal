import type { DesignResult, BomLine } from "../designer/types";
import { workshopView } from "./jig-sheet";
import { sectionSvg } from "./cutlist";
import { factoryCut, siteCap, siteCapLengths, type FullLengths } from "./mitre-picture";
import { CAP_SIZES } from "../designer/profiles";
import { renderElevation, renderSwitchedCorner } from "../designer/svg";

function drillStrip(label:string,length:number,centres:number[],end:string) {
  if (!Number.isFinite(length) || length<=0 || !centres.length || centres.some((x,i)=>!(x>0 && x<length && x>(centres[i-1]??0)))) return "<b>HOLD · Hole centres not worked out.</b>";
  const at=(x:number)=>28+644*x/length;
  const stops=[0,...centres,length];
  const gaps=stops.slice(1).map((x,i)=> Math.round((x-stops[i]!)*10)/10);
  return `<div class="ws-strip"><b>${wsText(label)} · ${length} mm</b>
  <svg viewBox="0 0 700 104" role="img" aria-label="${wsText(label)}. Hole centres in mm from P1: ${centres.join(", ")}">
    <g fill="#14334d" font-family="Arial" font-size="14"><text x="28" y="17">P1 end</text><text text-anchor="end" x="672" y="17">${wsText(end)}</text>
    <rect x="28" y="29" width="644" height="29" fill="#edf4f8" stroke="#21384a"/>
    <path d="M28 75H672" stroke="#61758b"/>
    ${stops.map((x,i)=>`<path d="M${at(x)} 24V81" stroke="#7a8e9e" stroke-dasharray="3 2"/>
      ${i && i<stops.length-1?`<circle cx="${at(x)}" cy="43.5" r="6" stroke="#005e9e" stroke-width="2" fill="white"/><path d="M${at(x)-9} 43.5h18 M${at(x)} 35v17" stroke="#005e9e"/>`:""}
      ${i && gaps.length<=10 && at(x)-at(stops[i-1]!)>38?`<text x="${(at(x)+at(stops[i-1]!))/2}" y="95" text-anchor="middle">${gaps[i-1]}</text>`:""}`).join("")}
    </g></svg><div>Centres from P1 end &nbsp; <b>${centres.join(" &nbsp; / &nbsp; ")} mm</b> &nbsp; · &nbsp; End gaps and pitches &nbsp; ${gaps.join(" / ")} mm</div></div>`;
}
function landingStrips(lines:BomLine[]) {
  const bottom=lines.find(l=>l.code==="VRL3" && l.lengthMm && !/to the wall/.test(l.description));
  const top=lines.find(l=>l.bendMm);
  if (!bottom?.lengthMm) return "";
  const centres=bottom.landingCentres ?? (bottom.firstCutMm!=null && bottom.holeSpacingMm && bottom.balusterQty ?
    Array.from({length:bottom.balusterQty},(_,i)=>Math.round((bottom.firstCutMm!+i*bottom.holeSpacingMm!)*10)/10):[]);
  return drillStrip("VRL3 · Unpunched · new holes",bottom.lengthMm,centres,"Mitre reference") +
    (top?.bendMm && top.landingCentres?drillStrip("DRI2 P · Landing redrill only",top.bendMm,top.landingCentres,"A · bend, not an end cut"):"");
}

function wsText(value: unknown) {
  return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
function profilePicture(code: string) {
  const base = code.split(" ")[0]!;
  return ["VRE","DRI2","VRL3","DTS3","VPH2","VECT"].includes(base)
    ? `<img class="ws-section" alt="${base} section" src="/app/workshop/profile/${base}">` :
    CAP_SIZES[base] ? sectionSvg(base,"").replace('class="section-id"','class="ws-section"') : "";
}
function wsAngle(value?:number) {
  return value ? Number(value.toFixed(2)) + "°" : "Sq";
}
function wsOffset(v?:number,p?:number) {
  if (v == null || v < 0) return "HOLD";
  if (!p || v < p) return String(v);
  // A hole right on the cut end is no use to measure to, so give the next one.
  return (v % p || p)+"*";
}
/** Stock for the corner piece the inner rail turns a two-post corner on. It has no set hole positions. */
function siteCorner(l:BomLine) {
  return /corner made up on site/.test(l.description);
}
function pairKey(l:BomLine) {
  return [l.lengthMm,l.endAngleDeg||0,l.endAngle2Deg||0].join("/");
}
/** With its corner cut square, a piece can match another one: one row, not two. */
function mergeCuts(lines:BomLine[]) {
  const out=new Map<string,BomLine>();
  for(const l of lines) {
    const key=JSON.stringify([l.code,l.description,l.lengthMm,l.widthMm,l.heightMm,l.endAngleDeg||0,l.endAngle2Deg||0,l.firstCutMm,l.firstCutEndMm,l.holeSpacingMm,l.balusterQty,l.cutNote,l.bendMm,l.landingCentres,l.unit]);
    const same=out.get(key);
    out.set(key,same?{...same,qty:same.qty+l.qty}:l);
  }
  return [...out.values()];
}
export function workshopSheet(result:DesignResult, ref:string, run=1, wholeJob?:{lengths:FullLengths[];runs:number}) {
  const d=result.drawing;
  if (!d || !d.systemName?.toLowerCase().includes("ascot") || !result.lines.some(l=>l.code==="DRI2 P") || !result.lines.some(l=>l.code.startsWith("VRL3"))) return "";
  const full=siteCapLengths(result.lines).map(f=>wholeJob?.lengths.find(x=>x.code===f.code)??f);
  const lines=mergeCuts(result.lines.filter(l=>l.qty>0 && !siteCap(l)).map(factoryCut));
  const aluminium=lines.filter(l=>l.category==="aluminium" && l.lengthMm);
  const air=new Map<string,number>();
  for (const l of aluminium.filter(x=>x.code==="AIR")) air.set(pairKey(l),(air.get(pairKey(l))||0)+l.qty);
  const paired=new Set<BomLine>();
  for (const l of aluminium.filter(x=>/^VRL3( PU)?$/.test(x.code))) {
    const k=pairKey(l), avail=air.get(k)||0;
    if (avail>=l.qty) { paired.add(l); air.set(k,avail-l.qty); }
  }
  const rank=["post","cap","topInner","bottomRail","infill"];
  const rows=aluminium.filter(l=>l.code!=="AIR").sort((a,b)=>(rank.indexOf(a.role||"")+1||10)-(rank.indexOf(b.role||"")+1||10));
  for(const [key,qty] of air) if(qty) rows.push({...aluminium.find(l=>l.code==="AIR" && pairKey(l)===key)!,qty});
  const angled=d.sections.some(s=>Math.abs(s.pitchDeg)>.05);
  const bend=lines.find(l=>l.bendMm);
  const plumbTop=lines.some(l=>l.code==="DRI2 P" && l.plumbEnds);
  // Turning a corner on one post, the inner rail is mitred on site. The mitre can cut away the punched hole
  // nearest the long point, so a corner end shows its first baluster hole instead.
  const mitredTop=lines.some(l=>l.code==="DRI2 P" && l.cornerEnds);
  const sides=result.meta?.sides||1;
  const bal=lines.filter(l=>l.code==="DTS3");
  const level=!angled && d.sections.length===1 && !d.sections[0]?.cornerAfter && !d.sections[0]?.topLiftPerMm &&
    !aluminium.some(l=>l.endAngleDeg || l.endAngle2Deg || /mid[ -]?rail/i.test(l.description+" "+l.role));
  const spacer=level && bal.length && bal.every(l=>l.lengthMm===bal[0]?.lengthMm) && d.postProfile==="VPH2" ? bal[0]?.lengthMm : undefined;
  const send=full.map(f=>`<div class="ws-send">${profilePicture(f.code)}<span><b>Send with the job, don't cut · ${f.bars} × ${f.stockMm} ${wsText(f.code)}</b><br>Corner capping in full lengths, cut on site.${(wholeJob?.runs??1)>1?" Quantity is for the whole job.":""}</span></div>`).join("");
  const table=rows.map((l,i)=>{
    const punched=l.code==="DRI2 P"||l.code==="VRL3 PU";
    const same=rows[i-1]?.code===l.code;
    const drill=l.landingCentres ? `<td colspan="2">${l.bendMm?"Redrill":"Drill"} ${l.landingCentres.join(", ")}</td>` :
      siteCorner(l) ? '<td>–</td><td>–</td>' :
      punched ? `<td class="ws-offset">${wsOffset(l.firstCutMm,l.cornerEnds?.start?undefined:l.holeSpacingMm)}</td><td>${wsOffset(l.firstCutEndMm,l.cornerEnds?.finish?undefined:l.holeSpacingMm)}</td>` : '<td>–</td><td>–</td>';
    return `<tr><td>${same?"":profilePicture(l.code)}</td><td><b>${wsText(l.code)}${paired.has(l)?" + AIR":""}</b>${l.code==="VRL3"?"<br>Unpunched":""}${siteCorner(l)?"<br>Corner piece, made up on site":""}${l.role==="post"?(/to the (?:long point|middle of the top)/.exec(l.description)??[]).map(t=>`<br>T${t.slice(1)}`).join(""):""}${l.code==="DTS3"&&l.endAngle2Deg?(l.endAngleDeg?"<br>Along either edge":"<br>To long point"):""}${l.cutNote?"<br>"+wsText(l.cutNote):""}${/HOLD/.test(l.description)?`<br><b class="ws-stop">${wsText(/HOLD[^)]*/.exec(l.description)![0])}</b>`:""}</td>
      <td>${l.qty}</td><td><strong>${/to the wall/.test(l.description)&&/HOLD/.test(l.description)?"HOLD":l.lengthMm+(l.bendMm?"†":"")}</strong></td>${drill}<td>${wsAngle(l.endAngleDeg)}</td><td>${wsAngle(l.endAngle2Deg)}</td></tr>`;
  }).join("");
  const hardware=lines.filter(l=>l.category==="hardware" && l.code!==d.plateCode);
  const plates=lines.filter(l=>l.code===d.plateCode).reduce((n,l)=>n+l.qty,0);
  const flight=d.sections[1];
  const n=flight?.bays.length||0;
  const stair=!!bend && flight && n>0 && flight.pitchDeg<0 && d.sections.length===2 && result.meta.posts===n+1;
  const endCap=hardware.find(l=>l.code==="VECT");
  const svg=renderElevation(d).replace(/data-edit=/g,"data-reference=");
  const platePoints=Array.from(svg.matchAll(/<polygon class="plate" points="([^"]+)"/g));
  const index=Math.min(2,platePoints.length-1);
  const values=platePoints[index]?.[1]?.split(" ").map(s=>s.split(",").map(Number));
  let detail="";
  if (values?.length===4) {
    const x=values.reduce((sum,v)=>sum+v[0]!,0)/4, y=values.reduce((sum,v)=>sum+v[1]!,0)/4;
    const focus=svg.replace(/viewBox="[^"]+"/,`viewBox="${x-170} ${y-130} 340 220"`).replace(/aspect-ratio:[^"]+/,"aspect-ratio:340 / 220").replaceAll(/elev(\d+)/g,"wsDetail$1");
    detail=`<div class="ws-detail">${focus}<b>P${index+1} · ${wsText(d.fixing)} fix / ${wsText(d.substrate)}</b></div>`;
  }
  const checks=(result.warnings||[]).filter(w=>w.severity==="warning").map(w=>wsText(w.message));
  const pitch=lines.find(l=>l.code==="VRL3 PU")?.holeSpacingMm;
  return `<section class="ws-page">
    <header><img src="/brand/logo.png" alt="Balustrading Concepts"><div><strong>${wsText(d.systemName)} · ${angled?"Stair":"Balustrade"} / Run ${run}</strong><br>${wsText(ref)} · ${wsText(d.colourName||d.finishGroup||"Finish not set")}${d.colourName?"":" (sample shade)"}</div>
    <b>${checks.length||ref.includes("DRAFT")?"REVIEW ONLY · DO NOT CUT":"Workshop sheet"}<br>${sides===2?"Both sides · totals shown":"All lengths in mm"}</b></header>
    <div class="ws-columns"><div><h3>Elevation</h3><div class="ws-elev">${svg}</div>
      ${detail}
      <p>${d.freeRailOverhangMm!=null?`VRE + DRI2 · ${d.freeRailOverhangMm} mm past free post faces along rail. `:""}</p>${renderSwitchedCorner(d).replace("<svg ",'<svg class="ws-switched" ').replace('class="plan switched" ',"")}
    </div><div><h3>Cut list</h3>
      <table><thead><tr><th>Section</th><th>Profile</th><th>Qty</th><th>Length</th><th>First cut</th><th>Right</th><th>L °</th><th>R °</th></tr></thead><tbody>${table}</tbody></table>${send}
      <p>VRL3 + AIR · Cut together per pair. First cut to hole centre from the top long point on VRL3 and ${plumbTop?"the end shown on DRI2, long point where it is cut plumb":"square end on DRI2"}. Right offset from opposite end. ${pitch?"* Continuous punching assumed at "+pitch+" mm centres. A * hole is the first one punched from that end and can sit empty over or past a post.":""}${mitredTop?" A corner end, mitred on site, shows its first baluster hole.":""}</p>
      <h3>Components</h3><div class="ws-parts">
      ${plates?`<span>${plates} × ${wsText(d.plateCode)} plates${stair && plates===(n+1)*sides?` · ${sides} standard P1, ${n*sides} angled holes P2–P${n+1}`:""}</span>`:""}
      ${hardware.map(l=>`<span>${l.qty} × ${wsText(l.code)} · ${wsText(l.description)}</span>`).join("")}
      ${endCap?profilePicture("VECT"):""}</div>
      ${stair?`<p><b>VRL3 spigots</b> · ${sides} standard P1 · ${n*sides} down · ${(n-1)*sides} up · ${sides} welded at ${wsAngle(d.sections[0]?.cutEndDeg)} on the top panel’s bottom rail.</p>`:""}
    </div></div>
    <small>UNEX NZBAL-A13.1 · Profile references pp. 17–21, 32 · Do not scale.</small>
  </section><section class="ws-setup">
    <header><img src="/brand/logo.png" alt="Balustrading Concepts"><div><strong>Drilling &amp; assembly · Run ${run}</strong><br>${wsText(ref)}</div><b>Dimensions in mm</b></header>
    ${landingStrips(lines)}
    ${bend?`<aside><b>DRI2 P · P1–P2 · One piece</b> · Partial cut at ${bend.bendMm} mm from P1 rail end. Keep continuous. † Length before any bend allowance. Landing centres from each rail’s P1 end. Match the unpunched VRL3, redrill DRI2 on the landing only. Model first stair centre ${bend.rakeFirstMm} mm along rake from bend.</aside>`:""}
    <div class="ws-method">${angled||spacer?workshopView(wsText(d.postProfile),"DRI2 P","VRL3","DTS3",spacer?spacer+" mm":"",angled,angled).replace('viewBox="0 0 720 450"','viewBox="355 0 365 450" style="width:165px;flex:none;overflow:hidden"'):""}<div>
    <h3>${angled?"Spigot setup · schematic":"Straight setup"}</h3>
    ${spacer?`<aside><b>TJN-AL · ${spacer} mm</b> · Slide a matching finished baluster into the preset clamp with its fitted offcut. No deduction.</aside>`:""}
    ${angled?`<aside><b>Angled posts</b> · Match the cut baluster and VRL3 for each bay. Fit the spigot and mark on the post. Do not use the straight jig.</aside>`:""}
    ${!spacer&&!angled?"<p>No preset jig spacer for this combination.</p>":""}
    <p>VRL3 · Measure from the long point on the top face to the first hole centre. DRI2 · ${plumbTop?"Square ends, except cut plumb at the wall mount":"Square ends"}. Cut VRL3 and matching AIR together.${bal.some(l=>(l.endAngleDeg||0)>.05||(l.endAngle2Deg||0)>.05)?" DTS3 · Both ends angled: measure along either edge, not tip to tip, ends cut parallel. Square foot: foot to the long point at the top.":""}</p>
    ${stair?"<p>The raked illustration uses a 115 mm minimum plate length.</p>":""}
    </div></div>
    ${checks.length?`<div class="ws-hold">HOLD · ${checks.join(" ")}</div>`:""}
  </section>`;
}
