import type { DesignResult } from "../designer/types";

function escapeText(value: string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
function unique<T>(items: T[]) { return Array.from(new Set(items)); }

// UNEX NZBAL-B12.0, Drill guide for connectors to posts, notes 1–4.
// The jig registers against the actual matching inner rail offcut. No bare-post deductions.
export function jigData(result: DesignResult, system = "") {
  const lines = result.lines.filter(l => l.qty > 0 && l.category === "aluminium");
  const codes = (role: string) => unique(lines.filter(l => l.role === role).map(l => l.code));
  const posts = codes("post"), inner = codes("topInner"), lower = codes("bottomRail");
  const balusters = lines.filter(l => ["DTS3","DTH"].includes(l.code));
  const lengths = unique(balusters.map(l => l.lengthMm));
  const length = lengths.length === 1 ? lengths[0] : undefined;
  const top = inner[0]?.replace(/\s+P(U)?$/, "");
  const straight = result.drawing?.sections?.length === 1 && result.drawing.sections.every(s =>
    s.pitchDeg === 0 && s.riseMm === 0 && !s.topLiftPerMm && !s.cornerAfter && !s.cornerDeg && !s.cutStartDeg && !s.cutEndDeg);
  const single = posts.length === 1 && ["VPH2","VPE","VPC","VPM2"].includes(posts[0]!)
    && inner.length === 1 && (top === "DRI2" || top === "DRH") && lower.length === 1
    && unique(balusters.map(l => l.code)).length === 1
    && !lines.some(l => /mid[ -]?rail/i.test(l.description + " " + l.role));
  const ascot = system.toLowerCase() === "ascot" && top === "DRI2" && /^VRL3( PU)?$/.test(lower[0] ?? "") && balusters[0]?.code === "DTS3";
  const manual = lower[0] === "VRL2" && result.lines.some(l => l.code === "ANG" && l.qty > 0);
  const level = straight && !lines.some(l => l.endAngleDeg || l.endAngle2Deg);
  // BCL workshop clamp: matching offcut already fitted, straight Ascot only.
  const spacer = single && level && (manual || ascot) && length && Number.isFinite(length) && length > 0 ? length : null;
  const sections = result.drawing?.sections;
  const angle = sections?.length === 1 && sections.some(s => s.pitchDeg || s.riseMm || s.cutStartDeg || s.cutEndDeg)
    && lines.filter(l => l.role === "bottomRail").every(l => l.endAngleDeg || l.endAngle2Deg)
    && lines.filter(l => l.role === "bottomRail" || balusters.includes(l)).every(l => Number.isFinite(l.lengthMm) && (l.lengthMm ?? 0) > 0);
  return { posts, inner, lower, lengths, balusters, spacer, top, straight, ascot, angle, single };
}

// Oblique views are identification sketches, independent of cutting dimensions.
export function workshopView(post: string, inner: string, bottom: string, bal: string, length: string, inclined: boolean, rake: boolean) {
  const steel = ["#e3ebee","#fff","#a4b8c3"];
  const teal = ["#17776f","#68b7ac","#105953"];
  const brass = ["#f5b250","#ffda95","#c07724"];
  const solid = (x:number,y:number,w:number,h:number,z:number,col=steel,s=0) =>
    `<g stroke="#183748" stroke-width="1.35" stroke-linejoin="round" transform="translate(${x} ${y})">
      <path fill="${col[1]}" d="M0 0l${z} ${-z*.52} ${w} ${s} ${-z} ${z*.52}Z"/>
      <path fill="${col[2]}" d="M${w} ${s}l${z} ${-z*.52}v${h}l${-z} ${z*.52}Z"/>
      <path fill="${col[0]}" d="M0 0l${w} ${s}v${h}l${-w} ${-s}Z"/></g>`;
  const tag = (x:number,y:number,dx:number,dy:number,label:string) =>
    `<g transform="translate(${x} ${y})"><path stroke="#31556a" fill="none" d="M0 0l${dx} ${dy}h${dx>0?16:-16}"/><circle r="3" fill="#163548" stroke="white"/>
      <text x="${dx+(dx>0?21:-21)}" y="${dy+5}" text-anchor="${dx>0?'start':'end'}">${label}</text></g>`;
  const slope = rake ? -55 : 0;
  const bay = solid(68,114,50,300,26)
    + solid(118,342,177,25,16,steel,slope)
    + solid(118,346,22,17,0,brass,slope*22/177)
    + [0,1,2].map(i=>solid(157+i*53,110+slope*(39+i*53)/177,13,232,8,i===0?teal:steel,slope*13/177)).join("")
    + solid(118,103,177,11,16,steel,slope)
    + solid(64,83,54,20,24) + solid(118,83,177,20,24,steel,slope)
    + solid(64,103,54,11,20)
    + tag(90,108,-12,-48,inner) + tag(248,356+slope*.74,12,48,bottom)
    + `<text transform="translate(98 252) rotate(-90)" text-anchor="middle">${post}</text>
       <path d="M147 116v221m-5 -221h10m-10 221h10" stroke="#106c64" fill="none" transform="translate(0 ${slope*.22})"/>
       <text transform="translate(194 ${230+slope*.22}) rotate(-90)" text-anchor="middle" fill="#105953">${bal} ${inclined ? "" : length}</text>`;
  // The top of the post is at the far end on the bench.
  const bench = `<g transform="matrix(.70 -.39 .66 .39 392 293)" stroke="#153346" stroke-width="1.7" stroke-linejoin="round">
    <path fill="#a6b9c4" d="M0 104H333l-100 105H-100Z"/>
    <path fill="#d8e4ea" d="M0 0V104L-100 209V105Z"/>
    <path fill="#304c5b" d="M-7 15V101L-93 191V105Z"/>
    <rect width="333" height="104" fill="#edf3f5"/>
    <path d="M8 7H328M8 97H328" stroke="white" stroke-width="4"/>
    <path fill="#547485" d="M330 -20v146l-9 9V-11Z"/>
    <path fill="#c2d2db" d="M321 -11v146l-42 44V33Z"/>
    <path fill="#105953" d="M51 41H281l-18 19H33Z"/>
    <path fill="#17776f" d="M33 60H263V85H33Z"/>
    <path fill="#6cc2b5" d="M33 60H263l18 -19H51Z"/>
    <path fill="#bc7527" d="M55 91h44l-43 46H12Z"/>
    <path fill="#ffda95" d="M55 -12h44V91H55Z"/>
    <path fill="#f5b250" d="M55 91h44l-22 23H33Z"/>
    </g>`
    + tag(641,189,-22,-105,"Fitted offcut")
    + tag(551,245,-54,-68,bal+" spacer")
    + tag(505,301,55,70,"TJN-AL jig")
    + tag(429,353,48,74,post);
  const joint = solid(397,98,74,272,33)
    + solid(471,245,182,60,31,steel,rake?-43:0)
    + solid(471,254,76,40,0,brass,rake?-18:0)
    + solid(585,rake?106:133,23,110,15,teal,rake?-5:0)
    + `<path d="M471 241v71" stroke="#a54d12" stroke-width="4" stroke-dasharray="5 3"/>`
    + tag(474,274,24,148,"Post face") + tag(529,264,13,48,"Spigot")
    + tag(599,rake?152:172,20,-65,bal)
    + tag(646,rake?240:276,-8,130,bottom);
  return `<svg viewBox="0 0 720 450" role="img" aria-label="Bay elevation and ${inclined?"spigot cutaway":"clamp on post"}">
    <g font-family="Arial,sans-serif" font-size="14" font-weight="bold" fill="#183748">
      <path d="M350 0V445" stroke="#afc3cc"/>
      <text x="8" y="20">01  /  ${rake?"RAKED BAY":"BAY ASSEMBLY"}</text>
      <text x="370" y="20">02  /  ${inclined?"SPIGOT CUTAWAY":"BENCH SETUP"}</text>
      ${bay}${inclined?joint:bench}
    </g></svg>`;
}

export function setupSheet(result: DesignResult, ref: string, run: number, system = ""): string {
  const d = jigData(result, system);
  if (!d.balusters.length || !d.posts.length || !d.lower.length) return "";
  const post = escapeText(d.posts.join(" / "));
  const inner = escapeText(d.inner.join(" / ") || "Check inner rail");
  const bottom = escapeText(d.lower.join(" / "));
  const bal = escapeText(unique(d.balusters.map(l => l.code)).join(" / "));
  const cuts = d.lengths.map(n => n ? n + " mm" : "check length").join(" / ");
  const reference = escapeText(ref);
  if (d.ascot && d.angle && d.single) {
    const raked = result.drawing.sections.some(s => s.pitchDeg || s.riseMm || s.topLiftPerMm);
    const actual = result.lines.filter(l => l.qty > 0 && (l.role === "bottomRail" || l.role === "infill") && l.lengthMm);
    return `<section class="setup">
      <div class="sheet-ref">${reference} · Run ${run} · BCL workshop method</div>
      <h2>Mark from the spigot</h2>
      <div class="decision">Use the actual cut baluster and matching VRL3 rail. No straight jig setting applies here.</div>
      <p>${post} · ${inner} · ${bottom} · ${bal} &nbsp; / &nbsp; mm · Schematic only · Check slope and hand</p>
      ${workshopView(post,inner,bottom,bal,"",true,raked)}
      <p><b>1.</b> Match the bay and end to the job drawing. Cut the actual baluster and VRL3 rail to the scheduled lengths and angles.</p>
      <p><b>2.</b> Fit the spigot into the cut VRL3. Offer up the assembly with the baluster in place and mark from the spigot on the post face.</p>
      <p><b>3.</b> Check the opposite hand and every change in angle separately. Do not transfer the straight jig hole pair.</p>
      <h3>Check bay and hand against the job drawing</h3>
      <table><thead><tr><th>Code</th><th>Length mm</th><th>Qty</th><th>Left</th><th>Right</th></tr></thead><tbody>
      ${actual.map(l=>`<tr><td>${escapeText(l.code)}</td><td><b>${l.lengthMm}</b></td><td>${l.qty}</td><td>${l.endAngleDeg || 0}°</td><td>${l.endAngle2Deg || 0}°</td></tr>`).join("")}</tbody></table>
      <p class="sign">Bay / hand _____________ &nbsp; Marked by ______________ &nbsp; Checked by ______________</p></section>`;
  }
  if (!d.spacer) return `<section class="setup"><div class="sheet-ref">${reference} · Run ${run}</div>
    <h2>Post &amp; rail setup · check required</h2>
    <p>${post} · ${inner} · ${bottom} · ${bal} · ${cuts}</p>
    <div class="decision">HOLD · No confirmed spacer for this combination. Check each bay against the job drawing and applicable system detail.</div></section>`;
  const stop = d.top === "DRI2" ? "Baluster projects 4 mm above the post with DRI2" : d.top === "DRH" ? "Baluster projects 1 mm above the post with DRH" : "Check stop profile";
  const spacer = d.spacer ? d.spacer + " mm" : "CHECK";
  const decision = d.ascot ? "Slide a " + spacer + " finished baluster into the preset clamp. Leave the matching inner rail offcut fitted. No extra deduction."
    : "Spacer " + spacer + " · Single top rail, matching inner rail offcut and perpendicular ANG connection only.";
  return `<section class="setup">
    <div class="sheet-ref">${escapeText(ref)} · Run ${run} · Setup reference</div>
    <h2>Straight run &nbsp; / &nbsp; TJN-AL jig</h2>
    <p>Typical straight bay shown in elevation · schematic only · all dimensions in mm</p>
    <div class="decision"><strong>${spacer}</strong>${decision}</div>
    ${workshopView(post,inner,bottom,bal,spacer,false,false)}
    <p><b>Top reference</b> &nbsp; ${stop}. Seat the matching inner rail offcut on the post top. The projection is already allowed for by the stop.</p>
    <p><b>Connector reference</b> &nbsp; ${d.ascot ? "Check the clamp is fully seated on the post and the spacer is located in the jig. Use the workshop jig for the straight setup only." : "Perpendicular ANG connections only. Two Ø4.1 mm holes at 20 mm centres. Use the correct guide holes on the actual jig."}</p>
    <p><b>Run check</b> &nbsp; ${post} · ${inner} · ${bottom} · ${bal} cut lengths ${cuts}</p>
    <p>For stairs, mid rails or other combinations, use the applicable system detail. Do not scale this drawing.</p>
    <p class="sheet-ref">${d.ascot ? "BCL workshop method · Straight Ascot · Preset clamp" : "UNEX NZBAL-B12.0 · Drill guide for connectors to posts · Notes 1–4"}</p>
    <p class="sign">Spacer confirmed __________ mm &nbsp; &nbsp; Checked by __________________ &nbsp; &nbsp; Date __________</p>
  </section>`;
}
