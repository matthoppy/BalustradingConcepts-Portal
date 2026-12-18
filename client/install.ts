import {
  CAMERA_TOLERANCE_MM,
  applyHomography,
  formatPoints,
  guidance,
  homography,
  invert3,
  isLine,
  choosePedestal,
  heardNumber,
  pedestalHeight,
  STACK_DEFAULTS,
  stackTotal,
  type Stack,
  tileGridSetout,
  TILE_GRID_DEFAULTS,
  mmPerPixel,
  parsePoints,
  stepSpeech,
  viewRdLongBalcony,
  type Mat3,
  type Setout,
} from "../src/install/setout";

/**
 * Install guide page. Everything runs on one phone: put it on a tripod looking down at the deck,
 * pair your AirPods to it, and it talks you through each set-out point.
 */

interface Saved {
  setout: Setout;
  index: number;
  done: string[];
  /** Image points (video pixels) of the 4 reference targets, in order. */
  calibImage: Array<{ x: number; y: number }>;
  /** Deck mm of the same 4 targets. */
  calibDeck: Array<{ x: number; y: number }>;
  /** Card colour picked from the video, RGB. */
  card: [number, number, number] | null;
  stack: Stack;
  /** Laser staff reading at the door threshold, finished floor level. */
  ffl: number | null;
  readings: Record<string, { reading: number; height: number | null; pedestal: string | null }>;
  /** Saves that didn't reach the job yet (no signal). */
  pending: Array<{ path: string; body: unknown }>;
}

type Pt = { x: number; y: number };

const root = document.querySelector<HTMLElement>("#install")!;
const storeKey = `bcl-install:${root.dataset.key || "default"}`;
const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;

function defaults(): Saved {
  const setout = viewRdLongBalcony();
  return { setout, index: 0, done: [], calibImage: [], calibDeck: cornerTargets(setout), card: null, stack: { ...STACK_DEFAULTS }, ffl: null, readings: {}, pending: [] };
}

function cornerTargets(setout: Setout): Pt[] {
  return [
    { x: 0, y: 0 },
    { x: setout.length, y: 0 },
    { x: setout.length, y: setout.depth },
    { x: 0, y: setout.depth },
  ];
}

function load(): Saved {
  try {
    const raw = localStorage.getItem(storeKey);
    if (raw) return { ...defaults(), ...(JSON.parse(raw) as Partial<Saved>) };
  } catch {
    /* fall through */
  }
  return defaults();
}

let state = load();
const save = () => localStorage.setItem(storeKey, JSON.stringify(state));

// ---------- saving to the job ----------
const jobId = root.dataset.job || "";
async function post(path: string, body: unknown): Promise<boolean> {
  if (!jobId) return true;
  try {
    const res = await fetch(`/app/jobs/${jobId}/install/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    return res.ok;
  } catch {
    return false;
  }
}
async function send(path: string, body: unknown) {
  if (!jobId) return;
  // Older saves go first so the job ends up with the latest.
  const queue = [...state.pending, { path, body }];
  state.pending = [];
  for (let i = 0; i < queue.length; i++) {
    if (!(await post(queue[i]!.path, queue[i]!.body))) {
      state.pending = queue.slice(i);
      break;
    }
  }
  save();
  $("#sync").textContent = state.pending.length ? `${state.pending.length} change(s) waiting for signal. They save to the job when you're back online.` : "Saved to the job.";
}
function sendSetout(reset = false) {
  void send("setout", { setout: state.setout, stack: state.stack, ffl: state.ffl, reset });
}
function sendRecord(label: string) {
  const point = state.setout.points.find((p) => p.label === label);
  if (!point) return;
  const r = state.readings[label];
  void send("record", { label, kind: point.kind, done: state.done.includes(label), reading: r?.reading ?? null, height: r?.height ?? null, pedestal: r?.pedestal ?? null });
}
async function loadFromJob() {
  if (!jobId) return;
  try {
    const res = await fetch(`/app/jobs/${jobId}/install/data`, { credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { setout: Setout | null; stack: Stack | null; ffl: number | null; records: Array<{ label: string; done: number; reading_mm: number | null; height_mm: number | null; pedestal: string | null }> };
    if (!data.setout) {
      sendSetout();
      return;
    }
    if (state.pending.length) {
      // This phone has newer changes that haven't reached the job. Keep them and push them up.
      void send("setout", { setout: state.setout, stack: state.stack, ffl: state.ffl });
      return;
    }
    state.setout = data.setout;
    state.stack = { ...STACK_DEFAULTS, ...(data.stack ?? {}) };
    state.ffl = data.ffl;
    state.done = data.records.filter((r) => r.done).map((r) => r.label);
    state.readings = {};
    for (const r of data.records) if (r.reading_mm != null) state.readings[r.label] = { reading: r.reading_mm, height: r.height_mm, pedestal: r.pedestal };
    const firstOpen = state.setout.points.findIndex((p) => !state.done.includes(p.label));
    state.index = firstOpen < 0 ? state.setout.points.length : firstOpen;
    save();
    fillEditor();
    render();
    $("#sync").textContent = "Loaded from the job.";
  } catch {
    $("#sync").textContent = "Couldn't reach the job. Working from this phone; changes save when you're back online.";
  }
}

// ---------- laser readings ----------
function takeReading(value: number) {
  const point = current();
  if (!point) return;
  if (point.label === "FFL") {
    state.ffl = Math.round(value);
    save();
    sendSetout();
    render();
    say(`Finished floor reads ${state.ffl}. Say next.`);
    return;
  }
  if (point.kind !== "pedestal") {
    say("Readings are for the floor level and the pedestals.");
    return;
  }
  if (state.ffl == null) {
    say("I need the staff reading at the door threshold first. Go back to the laser step.");
    return;
  }
  const height = pedestalHeight(state.ffl, value, state.stack);
  const choice = choosePedestal(height);
  state.readings[point.label] = { reading: Math.round(value), height: Math.round(height), pedestal: choice.code };
  save();
  sendRecord(point.label);
  render();
  say(`${point.label}. Staff reads ${Math.round(value)}. ${choice.text}${choice.ok ? " Say next when it's set." : ""}`);
}

// ---------- voice out ----------
let voice: SpeechSynthesisVoice | null = null;
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  voice = ["en-NZ", "en-AU", "en-GB", "en-US"].map((lang) => voices.find((v) => v.lang.replace("_", "-") === lang)).find(Boolean) ?? null;
}
if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
}
let lastSaid = "";
function say(text: string, interrupt = true) {
  lastSaid = text;
  $("#said").textContent = text;
  if (!("speechSynthesis" in window)) return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = 1;
  speechSynthesis.speak(u);
}

// ---------- steps ----------
function current() {
  return state.setout.points[state.index];
}

function go(index: number, speak = true) {
  const count = state.setout.points.length;
  state.index = Math.max(0, Math.min(count, index));
  save();
  render();
  if (speak) say(stepSpeech(state.setout, state.index));
}

function next() {
  const point = current();
  if (point && !state.done.includes(point.label)) state.done.push(point.label);
  if (point) sendRecord(point.label);
  go(state.index + 1);
}

function render() {
  const s = state.setout;
  const point = current();
  $("#title").textContent = s.name;
  $("#note").textContent = s.note ?? "";
  $("#step-label").textContent = point ? `${state.index + 1} of ${s.points.length} · ${point.label}` : "All done";
  const alongText = point ? `${point.along.toLocaleString("en-NZ")} along from the ${s.alongFrom}` : "";
  const outText = point ? `${point.out.toLocaleString("en-NZ")} out from the ${s.outFrom}` : "";
  $("#step-along").textContent = !point || point.kind === "bearer-line" ? outText : alongText;
  $("#step-out").textContent = !point || isLine(point.kind) ? (point?.kind === "joist-line" ? `square to the ${s.outFrom}` : point?.kind === "bearer-line" ? `parallel to the ${s.outFrom}` : "") : outText;
  $("#step-kind").textContent = point ? point.kind.replace("-", " ") : "";
  if (point?.kind === "check") {
    $("#step-along").textContent = point.say ?? "";
    $("#step-out").textContent = "";
  }
  const wantsReading = Boolean(point && (point.kind === "pedestal" || point.label === "FFL"));
  $("#reading-row").hidden = !wantsReading;
  const r = point ? state.readings[point.label] : undefined;
  const readingInput = $("#reading") as HTMLInputElement;
  if (document.activeElement !== readingInput) readingInput.value = point?.label === "FFL" ? (state.ffl != null ? String(state.ffl) : "") : r ? String(r.reading) : "";
  $("#height-out").textContent =
    point?.label === "FFL"
      ? state.ffl != null ? `FFL reading ${state.ffl}. Stack under the tile top is ${stackTotal(state.stack)}.` : ""
      : r && r.height != null ? choosePedestal(r.height).text : "";
  $("#height-out").className = r && r.height != null && !choosePedestal(r.height).ok ? "ig-warn" : "muted";
  $("#records").innerHTML = heightRecord();
  $("#list").innerHTML = s.points
    .map((p, i) => `<li class="${i === state.index ? "now" : ""} ${state.done.includes(p.label) ? "done" : ""}"><button type="button" data-go="${i}">${state.done.includes(p.label) ? "✓ " : ""}${p.label}</button> ${state.readings[p.label]?.height != null ? ` <strong>${state.readings[p.label]!.height}</strong>` : ""} <span class="muted">${p.kind === "check" ? "check" : p.kind === "joist-line" ? `${p.along} along` : p.kind === "bearer-line" ? `${p.out} out` : `${p.along}, ${p.out}`}</span></li>`)
    .join("");
  $("#plan").innerHTML = planSvg();
  drawOverlay();
}

function heightRecord(): string {
  const peds = state.setout.points.filter((p) => p.kind === "pedestal");
  if (!peds.length) return "";
  const rows = peds
    .map((p) => {
      const r = state.readings[p.label];
      const choice = r?.height != null ? choosePedestal(r.height) : null;
      return `<tr class="${choice && !choice.ok ? "bad" : ""}"><td>${p.label}</td><td>${r?.reading ?? ""}</td><td>${r?.height ?? ""}</td><td>${r?.pedestal ?? ""}</td><td>${state.done.includes(p.label) ? "✓" : ""}</td></tr>`;
    })
    .join("");
  const counts: Record<string, number> = {};
  for (const p of peds) {
    const code = state.readings[p.label]?.pedestal;
    if (code) counts[code] = (counts[code] ?? 0) + 1;
  }
  const summary = Object.entries(counts).map(([code, n]) => `${n} x ${code}`).join(", ");
  return `<p class="muted">FFL reading ${state.ffl ?? "not taken"} · stack ${stackTotal(state.stack)} (tile ${state.stack.tile}, pad ${state.stack.pad}, joist ${state.stack.joist}, bearer ${state.stack.bearer}, cradle ${state.stack.cradle})${summary ? ` · ${summary}` : ""}</p>
  <table class="ig-table"><thead><tr><th>Pedestal</th><th>Staff</th><th>Height</th><th>Type</th><th>Set</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function planSvg(): string {
  const s = state.setout;
  const pad = 200;
  const w = s.length + pad * 2;
  const h = s.depth + pad * 2;
  const dots = s.points
    .map((p, i) => {
      const fill = i === state.index ? "#e4572e" : state.done.includes(p.label) ? "#2a9d8f" : "#555";
      const sw = i === state.index ? 30 : 12;
      if (p.kind === "check") return "";
      if (p.kind === "joist-line") return `<line x1="${p.along + pad}" y1="${pad}" x2="${p.along + pad}" y2="${h - pad}" stroke="${fill}" stroke-width="${sw}"/>`;
      if (p.kind === "bearer-line") return `<line x1="${pad}" y1="${h - (p.out + pad)}" x2="${pad + s.length}" y2="${h - (p.out + pad)}" stroke="${fill}" stroke-width="${sw}"/>`;
      return `<circle cx="${p.along + pad}" cy="${h - (p.out + pad)}" r="${i === state.index ? 70 : 45}" fill="${fill}"/>`;
    })
    .join("");
  // House wall (out datum) drawn at the bottom, along datum at the left.
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Plan of the set-out points">
    <rect x="${pad}" y="${pad}" width="${s.length}" height="${s.depth}" fill="none" stroke="#999" stroke-width="20" stroke-dasharray="60 40"/>
    <line x1="${pad}" y1="${h - pad}" x2="${pad + s.length}" y2="${h - pad}" stroke="#222" stroke-width="40"/>
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${h - pad}" stroke="#222" stroke-width="40"/>
    <text x="${pad + 40}" y="${h - 50}" font-size="110" fill="#222">${s.outFrom}</text>
    ${dots}
  </svg>`;
}

// ---------- editor ----------
function fillEditor() {
  const s = state.setout;
  ($("#ed-name") as HTMLInputElement).value = s.name;
  ($("#ed-along") as HTMLInputElement).value = s.alongFrom;
  ($("#ed-out") as HTMLInputElement).value = s.outFrom;
  ($("#ed-length") as HTMLInputElement).value = String(s.length);
  ($("#ed-depth") as HTMLInputElement).value = String(s.depth);
  ($("#ed-points") as HTMLTextAreaElement).value = formatPoints(s.points);
  for (const key of ["tile", "pad", "joist", "bearer", "cradle"] as const) ($(`#st-${key}`) as HTMLInputElement).value = String(state.stack[key]);
  ($("#ed-targets") as HTMLTextAreaElement).value = state.calibDeck.map((p) => `${p.x}, ${p.y}`).join("\n");
}

function saveEditor() {
  const parsed = parsePoints(($("#ed-points") as HTMLTextAreaElement).value);
  const targets = ($("#ed-targets") as HTMLTextAreaElement).value
    .split(/\r?\n/)
    .map((line) => line.split(/[,\t]/).map((v) => Number(v.trim())))
    .filter((parts) => parts.length >= 2 && parts.every(Number.isFinite))
    .map(([x, y]) => ({ x: x!, y: y! }));
  const errors = [...parsed.errors];
  if (!parsed.points.length) errors.push("Add at least one point.");
  if (targets.length !== 4) errors.push("Give exactly 4 camera targets, one per line: along, out.");
  $("#ed-errors").textContent = errors.join(" ");
  if (errors.length) return;
  state.setout = {
    name: ($("#ed-name") as HTMLInputElement).value.trim() || "Set-out",
    alongFrom: ($("#ed-along") as HTMLInputElement).value.trim() || "end wall",
    outFrom: ($("#ed-out") as HTMLInputElement).value.trim() || "house wall",
    length: Number(($("#ed-length") as HTMLInputElement).value) || 1000,
    depth: Number(($("#ed-depth") as HTMLInputElement).value) || 1000,
    points: parsed.points,
    note: gridNote,
  };
  for (const key of ["tile", "pad", "joist", "bearer", "cradle"] as const) {
    const v = Number(($(`#st-${key}`) as HTMLInputElement).value);
    if (Number.isFinite(v) && v >= 0) state.stack[key] = v;
  }
  const targetsChanged = JSON.stringify(targets) !== JSON.stringify(state.calibDeck);
  state.calibDeck = targets;
  if (targetsChanged) state.calibImage = [];
  state.index = 0;
  state.done = [];
  state.readings = {};
  save();
  sendSetout(true);
  render();
  ($("#editor") as HTMLDetailsElement).open = false;
}

function buildGrid() {
  const num = (id: string) => Number(($(id) as HTMLInputElement).value);
  const firstRaw = ($("#tg-first") as HTMLInputElement).value.trim();
  const bearers = ($("#tg-bearers") as HTMLInputElement).value.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  const length = Number(($("#ed-length") as HTMLInputElement).value);
  const depth = Number(($("#ed-depth") as HTMLInputElement).value);
  if (!length || !depth || !bearers.length) {
    $("#ed-errors").textContent = "Fill in length, depth and at least one bearer line.";
    return;
  }
  const setout = tileGridSetout({
    name: ($("#ed-name") as HTMLInputElement).value.trim() || "Set-out",
    alongFrom: ($("#ed-along") as HTMLInputElement).value.trim() || "end wall",
    outFrom: ($("#ed-out") as HTMLInputElement).value.trim() || "house wall",
    length,
    depth,
    tile: num("#tg-tile") || TILE_GRID_DEFAULTS.tile,
    joint: num("#tg-joint") || TILE_GRID_DEFAULTS.joint,
    firstJoint: firstRaw ? Number(firstRaw) : null,
    bearerLines: bearers,
    maxSpan: num("#tg-span") || TILE_GRID_DEFAULTS.maxSpan,
    edgeJoist: TILE_GRID_DEFAULTS.edgeJoist,
  });
  ($("#ed-points") as HTMLTextAreaElement).value = formatPoints(setout.points);
  $("#ed-errors").textContent = `${setout.points.length} steps built. ${setout.note ?? ""} Check them, then Save.`;
  gridNote = setout.note ?? "";
}
let gridNote = "";

// ---------- voice commands ----------
type Rec = { continuous: boolean; interimResults: boolean; lang: string; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };
let rec: Rec | null = null;
let listening = false;
function toggleListening(on: boolean) {
  const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!Ctor) {
    $("#listen-state").textContent = "Voice commands aren't available in this browser. Use the buttons.";
    ($("#listen") as HTMLInputElement).checked = false;
    return;
  }
  listening = on;
  if (!on) {
    rec?.stop();
    $("#listen-state").textContent = "";
    return;
  }
  rec = new Ctor() as Rec;
  rec.continuous = true;
  rec.interimResults = false;
  rec.lang = "en-NZ";
  rec.onresult = (e: any) => {
    const result = e.results[e.results.length - 1];
    const heard = String(result?.[0]?.transcript ?? "").toLowerCase();
    $("#listen-state").textContent = `Heard: “${heard.trim()}”`;
    const point = current();
    const number = heardNumber(heard);
    if (number != null && point && (point.kind === "pedestal" || point.label === "FFL") && !/\b(next|back|repeat)\b/.test(heard)) takeReading(number);
    else if (/\b(next|done|marked|got it)\b/.test(heard)) next();
    else if (/\b(back|previous)\b/.test(heard)) go(state.index - 1);
    else if (/\b(repeat|again|say again)\b/.test(heard)) say(lastSaid || stepSpeech(state.setout, state.index));
    else if (/\b(where|check)\b/.test(heard)) speakGuidance(true);
    else if (/\b(guide|track)\b/.test(heard)) setTracking(true);
    else if (/\b(stop|quiet)\b/.test(heard)) setTracking(false);
  };
  rec.onend = () => {
    if (listening) setTimeout(() => rec?.start(), 300);
  };
  rec.onerror = (e: any) => {
    $("#listen-state").textContent = `Voice commands stopped: ${e?.error ?? "error"}.`;
  };
  rec.start();
  $("#listen-state").textContent = "Listening for: next, back, repeat, a staff reading (say the number), where, guide, stop.";
}

// ---------- AirPod press (experimental) ----------
// iPhone only routes headphone presses to a page that is playing audio, so play a silent loop.
let silent: HTMLAudioElement | null = null;
function silentWav(): string {
  const rate = 8000;
  const samples = rate; // 1 s
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, "data");
  v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128);
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}
function toggleAirpods(on: boolean) {
  const ms = (navigator as any).mediaSession;
  if (!on) {
    silent?.pause();
    $("#pods-state").textContent = "";
    return;
  }
  if (!ms) {
    $("#pods-state").textContent = "This browser doesn't pass headphone presses to web pages.";
    return;
  }
  silent ??= Object.assign(new Audio(silentWav()), { loop: true });
  void silent.play();
  ms.metadata = new (window as any).MediaMetadata({ title: "BCL install guide", artist: state.setout.name });
  const handlers: Array<[string, () => void]> = [
    ["play", next],
    ["pause", next],
    ["nexttrack", next],
    ["previoustrack", () => go(state.index - 1)],
  ];
  for (const [action, fn] of handlers) {
    try {
      ms.setActionHandler(action, () => {
        fn();
        void silent?.play();
      });
    } catch {
      /* not supported */
    }
  }
  $("#pods-state").textContent = "Press an AirPod (or double-press) for next. Experimental: tell me if it works.";
}

// ---------- camera ----------
const video = $<HTMLVideoElement>("#video");
const overlay = $<HTMLCanvasElement>("#overlay");
const work = document.createElement("canvas");
let mode: "idle" | "calibrate" | "pick" | "check" = "idle";
let tracking = false;
let lastCard: Pt | null = null;
let lastSpokenAt = 0;
let lastSpokenText = "";
let checkPoint: { img: Pt; deck: Pt } | null = null;

function imageToDeck(): Mat3 | null {
  return state.calibImage.length === 4 ? homography(state.calibImage, state.calibDeck) : null;
}

async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    $("#cam-tools").hidden = false;
    camStatus();
    requestAnimationFrame(loop);
    try {
      await (navigator as any).wakeLock?.request("screen");
    } catch {
      /* optional */
    }
  } catch (err) {
    $("#cam-status").textContent = `Camera didn't start: ${(err as Error).message}`;
  }
}

function camStatus() {
  const h = imageToDeck();
  const parts: string[] = [];
  parts.push(h ? "Calibrated." : `Not calibrated: tap the ${state.calibImage.length ? `target ${state.calibImage.length + 1}` : "4 targets"}.`);
  parts.push(state.card ? "Card colour picked." : "Card colour not picked.");
  if (h && video.videoWidth) {
    const centre = mmPerPixel(h, { x: video.videoWidth / 2, y: video.videoHeight / 2 });
    parts.push(`One camera pixel ≈ ${centre.toFixed(1)} mm at the middle of the view.`);
  }
  $("#cam-status").textContent = parts.join(" ");
}

/** Tap position in video pixels. */
function videoPoint(e: PointerEvent): Pt {
  const rect = overlay.getBoundingClientRect();
  return { x: ((e.clientX - rect.left) / rect.width) * video.videoWidth, y: ((e.clientY - rect.top) / rect.height) * video.videoHeight };
}

overlay.addEventListener("pointerdown", (e) => {
  if (!video.videoWidth) return;
  const p = videoPoint(e);
  if (mode === "calibrate") {
    state.calibImage.push(p);
    if (state.calibImage.length >= 4) {
      mode = "idle";
      say("Calibrated. Don't move the camera now.");
    } else {
      const t = state.calibDeck[state.calibImage.length]!;
      $("#cam-hint").textContent = `Tap target ${state.calibImage.length + 1}: ${t.x} along, ${t.y} out.`;
    }
    save();
  } else if (mode === "pick") {
    state.card = sampleColour(p);
    mode = "idle";
    save();
    say("Card colour picked.");
  } else if (mode === "check") {
    const h = imageToDeck();
    if (h) {
      const d = applyHomography(h, p);
      checkPoint = { img: p, deck: d };
      say(`That spot is ${Math.round(d.x)} along and ${Math.round(d.y)} out.`);
    }
  }
  if (mode === "idle") $("#cam-hint").textContent = "";
  camStatus();
});

function sampleColour(p: Pt): [number, number, number] {
  work.width = video.videoWidth;
  work.height = video.videoHeight;
  const ctx = work.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0);
  const r = 6;
  const data = ctx.getImageData(Math.max(0, p.x - r), Math.max(0, p.y - r), r * 2, r * 2).data;
  let R = 0, G = 0, B = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    R += data[i]!;
    G += data[i + 1]!;
    B += data[i + 2]!;
    n++;
  }
  return [R / n, G / n, B / n];
}

/** Hue and saturation of an RGB colour, so shade on the card matters less than its colour. */
function hueSat(r: number, g: number, b: number): [number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return [0, 0];
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, max === 0 ? 0 : d / max];
}

/** Centre of the card in video pixels, from pixels that match the picked colour. */
function findCard(): Pt | null {
  if (!state.card) return null;
  const scale = Math.min(1, 640 / video.videoWidth);
  const w = Math.round(video.videoWidth * scale);
  const h = Math.round(video.videoHeight * scale);
  work.width = w;
  work.height = h;
  const ctx = work.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const [th, ts] = hueSat(...state.card);
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [hh, ss] = hueSat(data[i]!, data[i + 1]!, data[i + 2]!);
      const dh = Math.min(Math.abs(hh - th), 360 - Math.abs(hh - th));
      if (dh < 14 && ss > Math.max(0.35, ts * 0.6) && data[i]! + data[i + 1]! + data[i + 2]! > 90) {
        sx += x;
        sy += y;
        n++;
      }
    }
  }
  if (n < 25) return null;
  return { x: sx / n / scale, y: sy / n / scale };
}

function setTracking(on: boolean) {
  tracking = on && Boolean(imageToDeck()) && Boolean(state.card);
  ($("#track") as HTMLButtonElement).textContent = tracking ? "Stop guiding" : "Guide me to the point";
  if (on && !tracking) say("Calibrate the camera and pick the card colour first.");
  else if (on && current()?.kind === "drill") say("Drill holes are taped from the datum, not guided by the camera.");
  else if (on && current() && (isLine(current()!.kind) || current()!.kind === "check")) say("Lines are checked with the tape. The camera helps with the pedestals.");
}

function speakGuidance(force: boolean) {
  const h = imageToDeck();
  const point = current();
  if (!h || !point) return;
  if (!lastCard) {
    if (force) say("I can't see the card.");
    return;
  }
  const tol = CAMERA_TOLERANCE_MM[point.kind];
  if (tol == null) {
    if (force) say(point.kind === "drill" ? "This one is a drill hole. Tape it from the datum." : "This one is a line. Check it with the tape.");
    return;
  }
  const at = applyHomography(h, lastCard);
  const g = guidance(state.setout, point, at, tol);
  $("#cam-hint").textContent = `${g.text} (card at ${Math.round(at.x)}, ${Math.round(at.y)})`;
  const now = Date.now();
  if (force || (g.text !== lastSpokenText && now - lastSpokenAt > 2500) || now - lastSpokenAt > 6000) {
    lastSpokenAt = now;
    lastSpokenText = g.text;
    say(g.onMark ? `${g.text} Mark it, then say next.` : g.text, force);
  }
}

let lastTrackAt = 0;
function loop(t: number) {
  if (tracking && t - lastTrackAt > 200) {
    lastTrackAt = t;
    lastCard = findCard();
    speakGuidance(false);
  }
  drawOverlay();
  requestAnimationFrame(loop);
}

function drawOverlay() {
  if (!video.videoWidth) return;
  overlay.width = video.videoWidth;
  overlay.height = video.videoHeight;
  const ctx = overlay.getContext("2d")!;
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  const r = Math.max(8, overlay.width / 120);
  ctx.lineWidth = r / 3;
  ctx.font = `${r * 2}px sans-serif`;
  state.calibImage.forEach((p, i) => {
    ctx.strokeStyle = "#ffd60a";
    ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
    ctx.fillStyle = "#ffd60a";
    ctx.fillText(`T${i + 1}`, p.x + r * 1.5, p.y);
  });
  const h = imageToDeck();
  const inv = h ? invert3(h) : null;
  if (inv) {
    state.setout.points.forEach((p, i) => {
      if (p.kind === "check") return;
      const colour = i === state.index ? "#e4572e" : state.done.includes(p.label) ? "#2a9d8f" : "#ffffff";
      if (isLine(p.kind)) {
        const a = p.kind === "joist-line" ? { x: p.along, y: 0 } : { x: 0, y: p.out };
        const b = p.kind === "joist-line" ? { x: p.along, y: state.setout.depth } : { x: state.setout.length, y: p.out };
        const qa = applyHomography(inv, a);
        const qb = applyHomography(inv, b);
        ctx.beginPath();
        ctx.moveTo(qa.x, qa.y);
        ctx.lineTo(qb.x, qb.y);
        ctx.strokeStyle = colour;
        ctx.stroke();
        return;
      }
      const q = applyHomography(inv, { x: p.along, y: p.out });
      ctx.beginPath();
      ctx.arc(q.x, q.y, i === state.index ? r * 1.6 : r * 0.7, 0, Math.PI * 2);
      ctx.strokeStyle = i === state.index ? "#e4572e" : state.done.includes(p.label) ? "#2a9d8f" : "#ffffff";
      ctx.stroke();
    });
  }
  if (lastCard && tracking) {
    ctx.fillStyle = "rgba(0,200,255,0.8)";
    ctx.beginPath();
    ctx.arc(lastCard.x, lastCard.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (checkPoint) {
    ctx.fillStyle = "#fff";
    ctx.fillText(`${Math.round(checkPoint.deck.x)}, ${Math.round(checkPoint.deck.y)}`, checkPoint.img.x + r, checkPoint.img.y - r);
  }
}

// ---------- wire up ----------
root.addEventListener("click", (e) => {
  const target = (e.target as HTMLElement).closest<HTMLElement>("[data-go],[data-act]");
  if (!target) return;
  if (target.dataset.go) return go(Number(target.dataset.go));
  switch (target.dataset.act) {
    case "start":
      return go(state.index);
    case "next":
      return next();
    case "back":
      return go(state.index - 1);
    case "repeat":
      return say(stepSpeech(state.setout, state.index));
    case "reset":
      state.done = [];
      state.readings = {};
      sendSetout(true);
      return go(0);
    case "reading": {
      const v = Number(($("#reading") as HTMLInputElement).value);
      if (Number.isFinite(v) && v > 0) takeReading(v);
      return;
    }
    case "load-test":
      state = { ...defaults(), calibImage: [], card: state.card, stack: state.stack, ffl: state.ffl };
      save();
      sendSetout(true);
      fillEditor();
      render();
      return say("Loaded the 43 View Rd long balcony test points.");
    case "save-editor":
      return saveEditor();
    case "build-grid":
      return buildGrid();
    case "camera":
      return void startCamera();
    case "calibrate":
      state.calibImage = [];
      mode = "calibrate";
      $("#cam-hint").textContent = `Tap target 1: ${state.calibDeck[0]!.x} along, ${state.calibDeck[0]!.y} out.`;
      save();
      return camStatus();
    case "pick":
      mode = "pick";
      $("#cam-hint").textContent = "Tap the coloured card in the picture.";
      return;
    case "check":
      mode = mode === "check" ? "idle" : "check";
      $("#cam-hint").textContent = mode === "check" ? "Tap any spot to hear its distance from the datums." : "";
      return;
    case "track":
      return setTracking(!tracking);
    case "where":
      lastCard = findCard();
      return speakGuidance(true);
  }
});
($("#listen") as HTMLInputElement).addEventListener("change", (e) => toggleListening((e.target as HTMLInputElement).checked));
($("#pods") as HTMLInputElement).addEventListener("change", (e) => toggleAirpods((e.target as HTMLInputElement).checked));

fillEditor();
render();
void loadFromJob();
