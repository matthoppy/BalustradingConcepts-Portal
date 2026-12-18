import { esc } from "./html";
import installJs from "./install-client.txt";

/**
 * Install guide (experiment). The page keeps its set-out, calibration and progress in the phone's own storage,
 * so nothing is written to the job yet.
 */
export function installPage(opts: { key: string; jobNumber: string | null; jobId: number | null }): string {
  const back = opts.jobId ? `<a class="button ghost" href="/app/jobs/${opts.jobId}">Back to ${esc(opts.jobNumber ?? "job")}</a>` : "";
  return `<style>${CSS}</style>
<div id="install" data-key="${esc(opts.key)}">
  <header class="ig-head">
    <h1>Install guide <span class="pill">experiment</span></h1>
    <p class="muted"><span id="title"></span>${opts.jobNumber ? ` · ${esc(opts.jobNumber)}` : ""}</p>
    <p class="ig-warn" id="note"></p>
    <p class="row">${back}</p>
  </header>

  <section class="card ig-step">
    <p class="ig-label" id="step-label"></p>
    <p class="ig-big" id="step-along"></p>
    <p class="ig-big" id="step-out"></p>
    <p class="muted" id="step-kind"></p>
    <div class="ig-buttons">
      <button type="button" class="ghost" data-act="back">Back</button>
      <button type="button" class="ghost" data-act="repeat">Repeat</button>
      <button type="button" data-act="next">Marked, next</button>
    </div>
    <p class="ig-said">🔊 <span id="said">Tap Start to hear the first point in your AirPods.</span></p>
    <p><button type="button" data-act="start">Start</button></p>
    <label class="ig-toggle"><input type="checkbox" id="listen"> Voice commands (say “next”, “back”, “repeat”, “where”)</label>
    <p class="muted" id="listen-state"></p>
    <label class="ig-toggle"><input type="checkbox" id="pods"> AirPod press = next (experimental)</label>
    <p class="muted" id="pods-state"></p>
  </section>

  <section class="card">
    <h2>Camera: where am I?</h2>
    <p class="muted">Optional, on the same phone. Stand it on a tripod or pole looking down over the deck, with your AirPods in. Tap the 4 targets once, then lay a brightly coloured card on the deck. The voice walks the card to within about 3 cm of each pedestal, then tells you to tape it. It never replaces the tape. While the phone is on the tripod, use voice commands or an AirPod press to move on.</p>
    <p><button type="button" data-act="camera">Start camera</button></p>
    <div id="cam-tools" hidden>
      <div class="ig-cam"><video id="video" playsinline muted></video><canvas id="overlay"></canvas></div>
      <p class="ig-hint" id="cam-hint"></p>
      <p class="muted" id="cam-status"></p>
      <div class="ig-buttons">
        <button type="button" class="ghost" data-act="calibrate">1. Tap the 4 targets</button>
        <button type="button" class="ghost" data-act="pick">2. Pick card colour</button>
        <button type="button" id="track" data-act="track">Guide me to the point</button>
        <button type="button" class="ghost" data-act="where">Where am I?</button>
        <button type="button" class="ghost" data-act="check">Check a spot</button>
      </div>
    </div>
  </section>

  <section class="card">
    <h2>Steps</h2>
    <div class="ig-plan" id="plan"></div>
    <ol class="ig-list" id="list"></ol>
    <p class="row"><button type="button" class="ghost" data-act="reset">Start again</button></p>
  </section>

  <details class="card" id="editor">
    <summary>Edit the set-out</summary>
    <p class="muted">Stored on this phone only. Build the steps from the tile grid, or type them: one per line as label, along, out, kind (pedestal, bearer, post, drill, mark, joist-line or bearer-line). All in mm.</p>
    <label>Name <input id="ed-name"></label>
    <label>“Along” is measured from <input id="ed-along"></label>
    <label>“Out” is measured from <input id="ed-out"></label>
    <div class="row"><label>Length <input id="ed-length" inputmode="numeric"></label><label>Depth <input id="ed-depth" inputmode="numeric"></label></div>
    <fieldset class="ig-grid"><legend>Build from the tile grid</legend>
      <div class="row"><label>Tile <input id="tg-tile" inputmode="numeric" value="600"></label><label>Joint <input id="tg-joint" inputmode="numeric" value="5"></label></div>
      <label>First tile joint, along (blank = even cuts both ends) <input id="tg-first" inputmode="numeric"></label>
      <label>Bearer lines, out (comma separated) <input id="tg-bearers" value="100, 1100"></label>
      <label>Max pedestal span along a bearer <input id="tg-span" inputmode="numeric" value="1212"></label>
      <p><button type="button" class="ghost" data-act="build-grid">Build steps</button></p>
    </fieldset>
    <label>Steps <textarea id="ed-points" rows="10"></textarea></label>
    <label>Camera targets T1 to T4 (along, out), in the order you'll tap them <textarea id="ed-targets" rows="4"></textarea></label>
    <p class="ig-warn" id="ed-errors"></p>
    <p class="row"><button type="button" data-act="save-editor">Save</button><button type="button" class="ghost" data-act="load-test">Load 43 View Rd test</button></p>
  </details>
</div>
<script>${installJs}</script>`;
}

const CSS = `
#install .pill{font-size:.55em;vertical-align:middle;background:#fff3cd;color:#7a5b00;border-radius:999px;padding:.15em .6em}
#install .ig-warn{color:#9a3412}
#install .ig-label{font-weight:600;margin:0}
#install .ig-big{font-size:1.35rem;font-weight:700;margin:.2rem 0}
#install .ig-buttons{display:flex;flex-wrap:wrap;gap:.5rem;margin:.6rem 0}
#install .ig-buttons button{min-height:3rem;flex:1 1 8rem;font-size:1rem}
#install .ig-said{background:#f4f6f8;border-radius:8px;padding:.5rem .7rem}
#install .ig-toggle{display:flex;gap:.5rem;align-items:center;margin-top:.5rem}
#install .ig-toggle input{width:auto;flex:0 0 auto}
#install .ig-cam{position:relative;width:100%;background:#000;border-radius:8px;overflow:hidden}
#install .ig-cam video{display:block;width:100%;height:auto}
#install .ig-cam canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
#install .ig-hint{font-weight:600}
#install .ig-plan svg{width:100%;height:auto;max-height:260px;background:#fafafa;border-radius:8px}
#install .ig-list{columns:2;padding-left:1.2rem}
#install .ig-list li.now{font-weight:700}
#install .ig-list li.done{color:#2a9d8f}
#install .ig-list button{background:none;border:0;padding:0;color:inherit;font:inherit;text-decoration:underline;min-height:0}
#install .ig-grid{border:1px solid #ddd;border-radius:8px;padding:.6rem;margin:.6rem 0}
#install textarea{font-family:ui-monospace,monospace}
`;
