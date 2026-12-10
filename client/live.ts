import { parseDesignForm } from "../src/http/calc";
import { design } from "../src/designer/engine";
import { renderElevation } from "../src/designer/svg";
import type { SystemDef } from "../src/designer/types";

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

function draw(): void {
  const form = document.querySelector("form.design-form");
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
  if (parsed.error) {
    const height = Number(form.querySelector<HTMLInputElement>('[name="height"]')?.value);
    host.innerHTML = bare(height);
    return;
  }
  try {
    host.innerHTML = renderElevation(design(system, parsed.input).drawing);
  } catch {
    host.innerHTML = bare(parsed.input.heightMm);
  }
}

document.addEventListener("bcl-redraw", draw);
const form = document.querySelector("form.design-form");
form?.addEventListener("input", draw);
form?.addEventListener("change", (event) => {
  const target = event.target;
  if (target instanceof Element && target.getAttribute("name") === "system") return;
  draw();
});
draw();
