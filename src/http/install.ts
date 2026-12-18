import { manyOrEmpty } from "./db";
import { esc } from "./html";
import installJs from "./install-client.txt";

/**
 * Install guide (experiment). On a job, the set-out, laser reading and progress save to the job, with the phone's
 * storage as a fallback when there's no signal. Camera calibration stays on the phone.
 */
export function installPage(opts: { key: string; jobNumber: string | null; jobId: number | null }): string {
  const back = opts.jobId ? `<a class="button ghost" href="/app/jobs/${opts.jobId}">Back to ${esc(opts.jobNumber ?? "job")}</a>` : "";
  return `<style>${CSS}</style>
<div id="install" data-key="${esc(opts.key)}" data-job="${opts.jobId ?? ""}">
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
    <div id="reading-row" class="ig-reading" hidden>
      <label>Laser staff reading <input id="reading" inputmode="numeric" autocomplete="off"></label>
      <button type="button" data-act="reading">Use reading</button>
    </div>
    <p id="height-out" class="muted"></p>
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
    <p class="muted" id="sync"></p>
  </section>

  <section class="card">
    <h2>Pedestal heights</h2>
    <div id="records"></div>
  </section>

  <details class="card" id="editor">
    <summary>Edit the set-out</summary>
    <p class="muted">Saved to the job (and kept on this phone if there's no signal). Saving resets the progress. Build the steps from the tile grid, or type them: one per line as label, along, out, kind (pedestal, bearer, post, drill, mark, joist-line or bearer-line). All in mm.</p>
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
    <fieldset class="ig-grid"><legend>Stack under the tile top (mm)</legend>
      <div class="row"><label>Tile <input id="st-tile" inputmode="numeric"></label><label>Pad <input id="st-pad" inputmode="numeric"></label></div>
      <div class="row"><label>Joist <input id="st-joist" inputmode="numeric"></label><label>Bearer <input id="st-bearer" inputmode="numeric"></label><label>Cradle <input id="st-cradle" inputmode="numeric"></label></div>
      <p class="muted">Pedestal height = staff reading at the pedestal, minus the reading at the door FFL, minus this stack. Check the joist, bearer and cradle heights against the TreadTech sheet.</p>
    </fieldset>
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
#install .ig-reading{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap}
#install .ig-reading input{font-size:1.4rem;max-width:9rem}
#install .ig-table{width:100%;border-collapse:collapse;font-size:.95rem}
#install .ig-table td,#install .ig-table th{border-bottom:1px solid #eee;padding:.25rem .4rem;text-align:left}
#install .ig-table tr.bad td{color:#9a3412;font-weight:600}
#install textarea{font-family:ui-monospace,monospace}
`;

export interface InstallRecord {
  label: string;
  kind: string;
  done: number;
  reading_mm: number | null;
  height_mm: number | null;
  pedestal: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface InstallData {
  setout: unknown | null;
  stack: unknown | null;
  ffl: number | null;
  records: InstallRecord[];
}

export async function loadInstall(db: D1Database, jobId: number): Promise<InstallData> {
  let row: { setout_json: string; stack_json: string | null; ffl_reading: number | null } | null = null;
  try {
    row = await db.prepare("SELECT setout_json, stack_json, ffl_reading FROM install_setouts WHERE job_id = ?").bind(jobId).first();
  } catch (error) {
    if (!(error instanceof Error && error.message.includes("no such table"))) throw error;
  }
  const records = await manyOrEmpty<InstallRecord>(
    db,
    "SELECT label, kind, done, reading_mm, height_mm, pedestal, updated_by, updated_at FROM install_records WHERE job_id = ? ORDER BY rowid",
    jobId,
  );
  return {
    setout: row ? safeJson(row.setout_json) : null,
    stack: row?.stack_json ? safeJson(row.stack_json) : null,
    ffl: row?.ffl_reading ?? null,
    records,
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const int = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);

/** Save the set-out, stack and FFL reading. `reset` also clears the progress. */
export async function saveInstallSetout(db: D1Database, jobId: number, body: Record<string, unknown>, actor: string): Promise<string | null> {
  const setout = body.setout as { points?: unknown } | undefined;
  if (!setout || !Array.isArray(setout.points) || setout.points.length > 2000) return "A set-out with points is required.";
  const setoutJson = JSON.stringify(setout);
  if (setoutJson.length > 200_000) return "The set-out is too large.";
  const stackJson = body.stack && typeof body.stack === "object" ? JSON.stringify(body.stack).slice(0, 2000) : null;
  await db
    .prepare(
      `INSERT INTO install_setouts (job_id, setout_json, stack_json, ffl_reading, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(job_id) DO UPDATE SET setout_json = excluded.setout_json, stack_json = excluded.stack_json,
         ffl_reading = excluded.ffl_reading, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(jobId, setoutJson, stackJson, int(body.ffl), actor)
    .run();
  if (body.reset === true) await db.prepare("DELETE FROM install_records WHERE job_id = ?").bind(jobId).run();
  return null;
}

/** Record one step: done, staff reading, pedestal height and type. */
export async function saveInstallRecord(db: D1Database, jobId: number, body: Record<string, unknown>, actor: string): Promise<string | null> {
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : "";
  const kind = typeof body.kind === "string" ? body.kind.slice(0, 20) : "";
  if (!label || !kind) return "label and kind are required.";
  const pedestal = typeof body.pedestal === "string" ? body.pedestal.slice(0, 20) : null;
  await db
    .prepare(
      `INSERT INTO install_records (job_id, label, kind, done, reading_mm, height_mm, pedestal, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(job_id, label) DO UPDATE SET kind = excluded.kind, done = excluded.done, reading_mm = excluded.reading_mm,
         height_mm = excluded.height_mm, pedestal = excluded.pedestal, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(jobId, label, kind, body.done ? 1 : 0, int(body.reading), int(body.height), pedestal, actor)
    .run();
  return null;
}
