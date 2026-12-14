import type { DesignResult } from "../designer/types";

function escapeText(value: string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
function unique<T>(items: T[]) { return Array.from(new Set(items)); }

// UNEX NZBAL-B12.0, Drill guide for connectors to posts, notes 1–4.
// The jig registers against the actual matching inner rail offcut. No bare-post deductions.
export function jigData(result: DesignResult) {
  const lines = result.lines.filter(l => l.qty > 0 && l.category === "aluminium");
  const codes = (role: string) => unique(lines.filter(l => l.role === role).map(l => l.code));
  const posts = codes("post"), inner = codes("topInner"), lower = codes("bottomRail");
  const balusters = lines.filter(l => ["DTS3","DTH"].includes(l.code));
  const lengths = unique(balusters.map(l => l.lengthMm));
  const length = lengths.length === 1 ? lengths[0] : undefined;
  const top = inner[0]?.replace(/\s+P(U)?$/, "");
  const straight = result.drawing?.sections?.length === 1 && result.drawing.sections.every(s =>
    s.pitchDeg === 0 && s.riseMm === 0 && !s.cornerAfter && !s.cornerDeg && !s.cutStartDeg && !s.cutEndDeg);
  const supported = straight && posts.length === 1 && ["VPH2","VPE","VPC","VPM2"].includes(posts[0]!)
    && inner.length === 1 && (top === "DRI2" || top === "DRH") && lower.length === 1
    && unique(balusters.map(l => l.code)).length === 1 && result.lines.some(l => l.code === "ANG" && l.qty > 0)
    && !lines.some(l => /mid[ -]?rail/i.test(l.description + " " + l.role) || l.endAngleDeg || l.endAngle2Deg);
  const spacer = supported && lower[0] === "VRL2" && length && length > 0 ? length : null;
  return { posts, inner, lower, lengths, balusters, spacer, top, straight };
}

export function setupSheet(result: DesignResult, ref: string, run: number): string {
  const d = jigData(result);
  if (!d.balusters.length || !d.posts.length || !d.lower.length) return "";
  const post = escapeText(d.posts.join(" / "));
  const inner = escapeText(d.inner.join(" / ") || "Check inner rail");
  const bottom = escapeText(d.lower.join(" / "));
  const bal = escapeText(unique(d.balusters.map(l => l.code)).join(" / "));
  const cuts = d.lengths.map(n => n ? n + " mm" : "check length").join(" / ");
  const stop = d.top === "DRI2" ? "DRI2 · 4 mm above post" : d.top === "DRH" ? "DRH · 1 mm above post" : "Check stop profile";
  const spacer = d.spacer ? d.spacer + " mm" : "CHECK";
  const decision = d.spacer
    ? "Spacer " + spacer + " · Only for a single top rail, matching inner rail offcut and perpendicular ANG connection. Verify against the job before drilling."
    : "HOLD · Spacer length unconfirmed. Do not use the baluster cut length as a jig setting. Confirm the rail, connector and post combination before drilling.";
  return `<section class="setup">
    <div class="sheet-ref">${escapeText(ref)} · Run ${run} · Setup reference</div>
    <h2>Post &amp; rail assembly &nbsp; / &nbsp; TJN-AL jig</h2>
    <p>Typical straight bay shown in elevation · schematic only · all dimensions in mm</p>
    <div class="decision">${decision}</div>
    <svg viewBox="0 0 720 425" role="img" aria-label="Post and rails alongside the jig with the matching rail stop, baluster spacer and connector hole pair">
      <g font-family="Arial, sans-serif" fill="#142c40" font-size="14">
        <text x="10" y="24" font-weight="bold">01 / FINISHED BAY</text>
        <text x="375" y="24" font-weight="bold">02 / JIG ON POST FACE</text>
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
          <circle cx="431" cy="328" r="4" fill="#fff"/><circle cx="493" cy="328" r="4" fill="#fff"/>
          <path d="M431 336V367 M493 336V367 M431 360H493 M541 83V314 M534 83H548 M534 314H548 M182 86V317 M176 86H188 M176 317H188" stroke-width="1.1" fill="none"/>
          <path d="M63 90V55H121 M99 331L121 366H134 M515 80L545 54H561 M473 157H564 M527 329H564" fill="none" stroke-width="1.2"/>
        </g>
        <text x="126" y="58">${inner}</text>
        <text x="61" y="236" transform="rotate(-90 61 236)" text-anchor="middle" font-weight="bold">${post} · POST</text>
        <text x="200" y="204" transform="rotate(-90 200 204)" text-anchor="middle" font-weight="bold">${bal} · ${d.lengths.length === 1 ? cuts : "See cuts"}</text>
        <text x="198" y="332" text-anchor="middle" font-weight="bold">${bottom}</text>
        <text x="138" y="371">Lower connector</text>
        <text x="565" y="58">Inner rail stop</text>
        <text x="565" y="153">Baluster offcut</text>
        <text x="565" y="176" font-weight="bold" font-size="18">${spacer}</text>
        <text x="565" y="326" font-weight="bold">TJN-AL</text>
        <text x="565" y="346">ANG pair only</text>
        <text x="462" y="384" text-anchor="middle">20 centres</text>
        <text x="35" y="416" font-weight="bold">Baluster cut · ${d.lengths.length === 1 ? cuts : "See cut table"}</text>
        <text x="391" y="416" font-weight="bold">Spacer · ${spacer}</text>
      </g>
    </svg>
    <p><b>Top reference</b> &nbsp; ${stop}. Seat the matching inner rail offcut on the post top. The projection is already allowed for by the stop.</p>
    <p><b>Connector reference</b> &nbsp; The illustrated pair is for perpendicular ANG connections only, two Ø4.1 mm holes at 20 mm centres. Use the correct guide holes on the actual jig.</p>
    <p><b>Run check</b> &nbsp; ${post} · ${inner} · ${bottom} · ${bal} cut lengths ${cuts}</p>
    <p>For stairs, mid rails or other combinations, use the applicable system detail. Do not scale this drawing.</p>
    <p class="sheet-ref">UNEX NZBAL-B12.0 · Drill guide for connectors to posts · Notes 1–4</p>
    <p class="sign">Spacer confirmed __________ mm &nbsp; &nbsp; Checked by __________________ &nbsp; &nbsp; Date __________</p>
  </section>`;
}
