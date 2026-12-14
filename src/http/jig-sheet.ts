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
      <h2>Angled setup &nbsp; / &nbsp; Mark from the spigot</h2>
      <div class="decision">Use the actual cut baluster and matching VRL3 rail. No straight jig setting applies here.</div>
      <p>${post} · ${inner} · ${bottom} · ${bal} &nbsp; / &nbsp; All lengths in mm</p>
      <svg viewBox="0 0 720 315" role="img" aria-label="Cut baluster seated in rail with spigot against the post. Mark through the actual spigot.">
        <g font-family="Arial" font-size="15" fill="#17364a">
          <text x="12" y="22" font-weight="bold">01 / ${raked ? "RAKED BAY" : "BAY ELEVATION"}</text>
          <text x="385" y="22" font-weight="bold">02 / SPIGOT DETAIL</text>
          <path d="M356 5V300" stroke="#9dacb4"/>
          <g stroke="#18394e" stroke-width="2" fill="#e3ebf1">
            <rect x="30" y="48" width="48" height="224"/>
            <g transform="${raked ? "translate(0 75) skewY(-14)" : "translate(0 10)"}">
              <path d="M78 54H325V68H78Z M78 176H325V201H78Z"/>
              <path d="M152 66h16v113h-16z M234 66h16v113h-16z" fill="white"/>
              <rect x="78" y="180" width="32" height="17" fill="#ad5917"/>
            </g>
            <path d="M407 68H482V245H407Z M482 118H682V196H482Z"/>
            <path d="M482 129H559V185H482Z" fill="#ffdbac"/>
            <path d="M599 48H627V129H599Z" fill="white"/>
            <path d="M487 130V185" stroke="#ac5213" stroke-width="5"/>
            <path d="M484 166L451 215H395 M521 161L572 224H664" fill="none"/>
          </g>
          <text x="390" y="266">Mark from face</text><text x="572" y="242">Spigot in rail</text>
          <text x="54" y="170" transform="rotate(-90 54 170)" text-anchor="middle">${post}</text>
          <text x="10" y="301">Use the parts for the same bay and end.</text>
          <text x="386" y="301">Illustration only · confirm slope and hand</text>
        </g>
      </svg>
      <p><b>1.</b> Match the bay and end to the job drawing. Cut the actual baluster and VRL3 rail to the scheduled lengths and angles.</p>
      <p><b>2.</b> Fit the spigot into the cut VRL3. Offer up the assembly with the baluster in place and mark from the spigot on the post face.</p>
      <p><b>3.</b> Check the opposite hand and every change in angle separately. Do not transfer the straight jig hole pair.</p>
      <h3>Run reference · verify each pairing on the drawing</h3>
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
    <h2>Post &amp; rail assembly &nbsp; / &nbsp; TJN-AL jig</h2>
    <p>Typical straight bay shown in elevation · schematic only · all dimensions in mm</p>
    <div class="decision">${decision}</div>
    <svg viewBox="0 0 720 425" role="img" aria-label="Post and rails alongside the jig with the matching rail stop, baluster spacer and connector hole pair">
      <g font-family="Arial, sans-serif" fill="#142c40" font-size="14">
        <text x="10" y="24" font-weight="bold">01 / FINISHED BAY</text>
        <text x="375" y="24" font-weight="bold">02 / PRESET CLAMP &amp; JIG</text>
        <path d="M353 5V420" stroke="#a6b2bd"/>
        <g fill="#e4ecf2" stroke="#1a394f" stroke-width="1.8">
          <rect x="34" y="90" width="54" height="302"/>
          <path d="M24 68H315V84H24Z M24 84H315V90H24Z"/>
          <path d="M88 314H315V340H88Z"/>
          <path d="M149 86h15v231h-15z M223 86h15v231h-15z M297 86h15v231h-15z" fill="#fff"/>
          <rect x="88" y="318" width="19" height="18" fill="#1b4261"/>
          <rect x="407" y="90" width="110" height="302"/>
          <path d="M394 76H530V90H394Z" fill="#203e53"/>
          <rect x="451" y="83" width="22" height="231" fill="#fff"/>
          <path d="M397 314H527V343H397Z" fill="#ffefcf"/>
          ${d.ascot ? "" : `<circle cx="431" cy="328" r="4" fill="#fff"/><circle cx="493" cy="328" r="4" fill="#fff"/>
          <path d="M431 336V367 M493 336V367 M431 360H493" stroke-width="1.1" fill="none"/>`}
          <path d="M541 83V314 M534 83H548 M534 314H548 M182 86V317 M176 86H188 M176 317H188" fill="none" stroke-width="1.1"/>
          <path d="M63 87V55H121 M99 331L121 366H134 M515 80L545 54H561 M473 157H564 M527 329H564" fill="none" stroke-width="1.2"/>
        </g>
        <text x="126" y="58">${inner}</text>
        <text x="61" y="236" transform="rotate(-90 61 236)" text-anchor="middle" font-weight="bold">${post} · POST</text>
        <text x="200" y="204" transform="rotate(-90 200 204)" text-anchor="middle" font-weight="bold">${bal} · ${d.lengths.length === 1 ? cuts : "See cuts"}</text>
        <text x="198" y="332" text-anchor="middle" font-weight="bold">${bottom}</text>
        <text x="138" y="371">Lower connector</text>
        <text x="565" y="58">Fitted offcut</text>
        <text x="565" y="153">Baluster spacer</text>
        <text x="565" y="176" font-weight="bold" font-size="18">${spacer}</text>
        <text x="565" y="326" font-weight="bold">TJN-AL</text>
        <text x="565" y="346">${d.ascot ? "Clamp seated" : "ANG pair only"}</text>
        <text x="462" y="384" text-anchor="middle">${d.ascot ? "" : "20 centres"}</text>
        <text x="35" y="416" font-weight="bold">Baluster cut · ${d.lengths.length === 1 ? cuts : "See cut table"}</text>
        <text x="391" y="416" font-weight="bold">Spacer · ${spacer}</text>
      </g>
    </svg>
    <p><b>Top reference</b> &nbsp; ${stop}. Seat the matching inner rail offcut on the post top. The projection is already allowed for by the stop.</p>
    <p><b>Connector reference</b> &nbsp; ${d.ascot ? "Check the clamp is fully seated on the post and the spacer is located in the jig. Use the workshop jig for the straight setup only." : "Perpendicular ANG connections only. Two Ø4.1 mm holes at 20 mm centres. Use the correct guide holes on the actual jig."}</p>
    <p><b>Run check</b> &nbsp; ${post} · ${inner} · ${bottom} · ${bal} cut lengths ${cuts}</p>
    <p>For stairs, mid rails or other combinations, use the applicable system detail. Do not scale this drawing.</p>
    <p class="sheet-ref">${d.ascot ? "BCL workshop method · Straight Ascot · Preset clamp" : "UNEX NZBAL-B12.0 · Drill guide for connectors to posts · Notes 1–4"}</p>
    <p class="sign">Spacer confirmed __________ mm &nbsp; &nbsp; Checked by __________________ &nbsp; &nbsp; Date __________</p>
  </section>`;
}
