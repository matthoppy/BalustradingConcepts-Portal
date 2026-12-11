import { parseDesignForm } from "../src/http/calc";
import { design } from "../src/designer/engine";
import { renderElevation } from "../src/designer/svg";
import type { BomLine, DesignResult, SystemDef } from "../src/designer/types";

function fields(form: HTMLFormElement): Record<string, string> {
  const body: Record<string, string> = {};
  form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name], select[name], textarea[name]").forEach((field) => {
    if (field.disabled) return;
    body[field.name] = field.value;
  });
  return body;
}

function bare(height: number): string {
  return renderElevation({
    heightMm: height || 1000,
    postless: true,
    bare: true,
    sections: [
      {
        lengthMm: 1000,
        horizontalMm: 1000,
        riseMm: 0,
        pitchDeg: 0,
        cutStartDeg: 0,
        cutEndDeg: 0,
        transitionAfter: "none",
        cornerAfter: false,
        bays: [],
      },
    ],
  });
}

let zoom = 1;
let undo: Array<{ name: string; value: string }> | null = null;
let editor: HTMLInputElement | null = null;

function formOf(): HTMLFormElement | null {
  const form = document.querySelector("form.design-form");
  return form instanceof HTMLFormElement ? form : null;
}

function named(form: HTMLFormElement, name: string): HTMLInputElement | HTMLSelectElement | null {
  const field = form.querySelector(`[name="${name}"]`);
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) return field;
  return null;
}

function applyZoom(): void {
  const svg = document.querySelector("#live-svg svg.elevation");
  if (!(svg instanceof SVGElement)) return;
  svg.style.width = `${zoom * 100}%`;
}

function jumps(): void {
  const host = document.getElementById("elev-jumps");
  const svg = document.querySelector("#live-svg svg");
  if (!host || !(svg instanceof SVGElement)) return;
  host.replaceChildren();
  svg.querySelectorAll("[data-section-band]").forEach((band) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = band.getAttribute("data-label") || "Section";
    button.dataset.x = band.getAttribute("data-x") || "0";
    button.dataset.w = band.getAttribute("data-w") || "1";
    host.appendChild(button);
  });
}

function sheet(lines: BomLine[]): string {
  const cuts = lines.filter((line) => line.group === "cut");
  if (!cuts.length) return "";
  const rows = cuts
    .map((line) => {
      const punch = line.firstCutMm != null ? `${line.firstCutMm} / ${line.firstCutEndMm ?? line.firstCutMm}` : "";
      return `<tr><td>${line.code}</td><td>${line.description}</td><td>${line.lengthMm ?? ""}</td><td>${line.qty}</td><td>${(line.endAngleDeg ?? 0).toFixed(1)}</td><td>${(line.endAngle2Deg ?? 0).toFixed(1)}</td><td>${punch}</td></tr>`;
    })
    .join("");
  return `<h2>Cutting list</h2><table><thead><tr><th>Code</th><th>Description</th><th>Length</th><th>Qty</th><th>Angle L</th><th>Angle R</th><th>First cut</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function patchBom(lines: BomLine[]): void {
  const table = document.getElementById("bom-table");
  if (!(table instanceof HTMLTableElement)) return;
  const body = table.querySelector("tbody");
  const cols = table.querySelectorAll("thead th").length;
  if (!body) return;
  body.innerHTML = lines
    .map((line) => {
      const size = line.lengthMm ? String(line.lengthMm) : "";
      const angles = line.endAngleDeg || line.endAngle2Deg ? `${line.endAngleDeg ?? 0}° / ${line.endAngle2Deg ?? 0}°` : "";
      const extra = cols > 5 ? `<td>Save to price</td>`.repeat(cols - 5) : "";
      return `<tr><td>${line.code}</td><td>${line.description}</td><td>${line.qty}</td><td>${size}</td><td>${angles}</td>${extra}</tr>`;
    })
    .join("");
}

function draw(): void {
  const form = formOf();
  const host = document.getElementById("live-svg");
  const raw = document.getElementById("system-json")?.textContent;
  if (!(form instanceof HTMLFormElement) || !host || !raw) return;
  let system: SystemDef;
  try {
    system = JSON.parse(raw) as SystemDef;
  } catch {
    return;
  }
  const parsed = parseDesignForm(fields(form));
  const cuts = document.getElementById("live-cuts");
  if (parsed.error) {
    const height = Number(form.querySelector<HTMLInputElement>('[name="height"]')?.value);
    host.innerHTML = bare(height);
    if (cuts) cuts.innerHTML = "";
    return;
  }
  let result: DesignResult;
  try {
    result = design(system, parsed.input);
    host.innerHTML = renderElevation(result.drawing);
  } catch {
    host.innerHTML = bare(parsed.input.heightMm);
    return;
  }
  applyZoom();
  jumps();
  if (cuts) cuts.innerHTML = sheet(result.lines);
  patchBom(result.lines);
  const undoButton = document.getElementById("elev-undo");
  if (undoButton instanceof HTMLButtonElement) undoButton.disabled = !undo;
}

function remember(pairs: Array<{ name: string; value: string }>): void {
  undo = pairs;
  const undoButton = document.getElementById("elev-undo");
  if (undoButton instanceof HTMLButtonElement) undoButton.disabled = false;
}

function writeField(form: HTMLFormElement, name: string, value: string, previous: Array<{ name: string; value: string }>): void {
  const field = named(form, name);
  if (!field) return;
  previous.push({ name, value: field.value });
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function commit(target: Element, value: number): void {
  const form = formOf();
  if (!form || !Number.isFinite(value)) return;
  const kind = target.getAttribute("data-edit");
  const section = target.getAttribute("data-section");
  const previous: Array<{ name: string; value: string }> = [];
  if (kind === "length" && section != null) writeField(form, `s${section}_length`, String(value), previous);
  else if (kind === "pitch" && section != null) {
    const down = named(form, `s${section}_down`);
    writeField(form, `s${section}_pitch`, String(Math.abs(value)), previous);
    if (down && value < 0) writeField(form, `s${section}_down`, "1", previous);
  } else if (kind === "height") writeField(form, "height", String(value), previous);
  else if (kind === "base") writeField(form, "base_above", String(value), previous);
  else if (kind === "underspace") writeField(form, "underspace", String(value), previous);
  else if (kind === "clearance") writeField(form, "plate_clearance", String(value), previous);
  else if (kind === "setoff") writeField(form, "wall_setoff", String(value), previous);
  else if (kind === "bay" && section != null) {
    const widths = (target.getAttribute("data-widths") || "").split(",").map((part) => Number(part));
    const bay = Number(target.getAttribute("data-bay"));
    if (Number.isInteger(bay) && bay >= 0 && bay < widths.length) widths[bay] = value;
    writeField(form, `s${section}_widths`, widths.join(","), previous);
    writeField(form, `s${section}_bays`, "", previous);
  }
  if (previous.length) remember(previous);
}

function closeEditor(save: boolean): void {
  if (!editor) return;
  const input = editor;
  editor = null;
  const value = Number(input.value);
  input.remove();
  if (save && input.dataset.ready === "1") commit(input, value);
}

function openEditor(target: Element): void {
  closeEditor(false);
  const box = target.getBoundingClientRect();
  const input = document.createElement("input");
  input.type = "number";
  input.step = "any";
  input.className = "elev-editor";
  input.value = target.getAttribute("data-value") || "";
  input.style.left = `${Math.max(8, box.left)}px`;
  input.style.top = `${Math.max(8, box.top)}px`;
  input.style.width = `${Math.max(box.width, 88)}px`;
  input.dataset.ready = "0";
  const kind = target.getAttribute("data-edit") || "";
  const section = target.getAttribute("data-section") || "";
  const bay = target.getAttribute("data-bay") || "";
  const widths = target.getAttribute("data-widths") || "";
  input.dataset.edit = kind;
  input.dataset.section = section;
  input.dataset.bay = bay;
  input.dataset.widths = widths;
  document.body.appendChild(input);
  editor = input;
  input.focus();
  input.select();
  window.setTimeout(() => {
    input.dataset.ready = "1";
  }, 0);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      input.dataset.ready = "0";
      closeEditor(false);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      closeEditor(true);
    }
  });
  input.addEventListener("blur", () => closeEditor(true));
}

document.addEventListener("bcl-redraw", draw);
const form = formOf();
form?.addEventListener("input", draw);
form?.addEventListener("change", (event) => {
  const target = event.target;
  if (target instanceof Element && target.getAttribute("name") === "system") return;
  draw();
});

document.getElementById("elev-viewport")?.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-edit]") : null;
  if (!target) return;
  event.preventDefault();
  openEditor(target);
});

document.getElementById("elev-fit")?.addEventListener("click", () => {
  zoom = 1;
  applyZoom();
});
document.getElementById("elev-in")?.addEventListener("click", () => {
  zoom = Math.min(6, zoom * 1.4);
  applyZoom();
});
document.getElementById("elev-out")?.addEventListener("click", () => {
  zoom = Math.max(0.6, zoom / 1.4);
  applyZoom();
});
document.getElementById("elev-undo")?.addEventListener("click", () => {
  const formNow = formOf();
  if (!formNow || !undo) return;
  const snapshot = undo;
  undo = null;
  for (const pair of snapshot) {
    const field = named(formNow, pair.name);
    if (field) field.value = pair.value;
  }
  draw();
});
document.getElementById("elev-jumps")?.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("button") : null;
  if (!(button instanceof HTMLButtonElement)) return;
  const svg = document.querySelector("#live-svg svg");
  const viewport = document.getElementById("elev-viewport");
  if (!(svg instanceof SVGSVGElement) || !viewport) return;
  const w = Number(button.dataset.w) || 1;
  const x = Number(button.dataset.x) || 0;
  const box = svg.viewBox.baseVal;
  zoom = Math.min(6, Math.max(1, (box.width / w) * 0.72));
  applyZoom();
  window.requestAnimationFrame(() => {
    const scale = svg.getBoundingClientRect().width / box.width;
    viewport.scrollLeft = Math.max(0, x * scale - 24);
  });
});

const viewport = document.getElementById("elev-viewport");
let drag: { x: number; y: number; left: number; top: number } | null = null;
viewport?.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "mouse" || event.button !== 0) return;
  if (event.target instanceof Element && event.target.closest("[data-edit]")) return;
  drag = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
});
viewport?.addEventListener("pointermove", (event) => {
  if (!drag) return;
  viewport.scrollLeft = drag.left - (event.clientX - drag.x);
  viewport.scrollTop = drag.top - (event.clientY - drag.y);
});
viewport?.addEventListener("pointerup", () => {
  drag = null;
});
viewport?.addEventListener("pointerleave", () => {
  drag = null;
});

draw();
