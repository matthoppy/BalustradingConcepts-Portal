import { render3d } from "../src/designer/svg";
import type { DrawingModel } from "../src/designer/types";

/** Job page 3D view: drag to turn and tilt, wheel or pinch to zoom, double-click to reset. */
function mount(host: HTMLElement): void {
  const source = host.querySelector<HTMLScriptElement>("script[type='application/json']");
  if (!source) return;
  const model = JSON.parse(source.textContent || "{}") as DrawingModel;
  const canvas = host.querySelector<HTMLElement>(".orbit-canvas")!;
  // A straight run would start edge-on, so turn it to a three-quarter view.
  const start = { turn: model.sections.some((section) => section.cornerAfter) ? 0 : 0.7, tilt: Math.PI / 6, zoom: 1 };
  const view = { ...start };
  let queued = false;
  const draw = () => {
    queued = false;
    canvas.innerHTML = render3d(model, { always: true, turn: view.turn, tilt: view.tilt, zoom: view.zoom });
  };
  const redraw = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(draw);
    }
  };
  draw();
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch > 0) view.zoom = Math.min(8, Math.max(0.4, view.zoom * (d / pinch)));
      pinch = d;
    } else {
      view.turn += dx * 0.01;
      view.tilt = Math.min(Math.PI / 2 - 0.05, Math.max(0.05, view.tilt + dy * 0.006));
    }
    redraw();
  });
  const release = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    pinch = 0;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      view.zoom = Math.min(8, Math.max(0.4, view.zoom * Math.exp(-event.deltaY * 0.0015)));
      redraw();
    },
    { passive: false },
  );
  canvas.addEventListener("dblclick", () => {
    Object.assign(view, start);
    redraw();
  });
  host.querySelector(".orbit-reset")?.addEventListener("click", () => {
    Object.assign(view, start);
    redraw();
  });
}

document.querySelectorAll<HTMLElement>(".orbit3d").forEach(mount);
