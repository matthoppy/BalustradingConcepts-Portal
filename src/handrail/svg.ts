import type { HandrailFamily, HandrailParams, HandrailRunResult } from "./engine";
import { HANDRAIL_DEFAULTS } from "./engine";

/**
 * Side view of one run: the floor or stair, the rail at height, and its posts or brackets.
 * A plain sketch for checking the entry, not a shop drawing.
 */
export function runSvg(
  result: HandrailRunResult,
  family: HandrailFamily,
  heightMm: number,
  label: string,
  params: HandrailParams = HANDRAIL_DEFAULTS,
): string {
  const { run } = result;
  const L = run.lengthMm;
  const R = run.riseMm;
  const ext = R > 0 && run.extensions ? params.extensionMm : 0;
  const pad = 260;
  const minX = -ext - pad;
  const maxX = L + ext + pad;
  const top = R + heightMm + pad;
  const w = maxX - minX;
  const h = top + pad;
  // World y is up; SVG y is down.
  const X = (x: number) => (x - minX).toFixed(0);
  const Y = (y: number) => (top - y).toFixed(0);
  const sw = Math.max(6, w / 260);
  const fs = Math.max(70, w / 34);

  let ground: string;
  if (R > 0 && L > 0) {
    // The pitch line starts on the bottom floor, one going out from the first riser.
    // A run entered as a slope length still shows its stair, drawn at about 175 mm a rise.
    const n = run.steps ? Math.max(1, Math.round(run.steps.risers)) : Math.max(1, Math.round(R / 175));
    const g = L / n;
    const r = R / n;
    let d = `M ${X(-ext - pad / 2)} ${Y(0)} L ${X(g)} ${Y(0)}`;
    for (let i = 1; i <= n; i++) {
      d += ` L ${X(i * g)} ${Y(i * r)}`;
      if (i < n) d += ` L ${X((i + 1) * g)} ${Y(i * r)}`;
    }
    d += ` L ${X(L + ext + pad / 2)} ${Y(R)}`;
    ground = `<path d="${d}" fill="none" stroke="#6b7280" stroke-width="${sw}"/>
      <line x1="${X(0)}" y1="${Y(0)}" x2="${X(L)}" y2="${Y(R)}" stroke="#9ca3af" stroke-width="${sw / 2}" stroke-dasharray="${sw * 4} ${sw * 3}"/>`;
  } else {
    ground = `<path d="M ${X(-ext - pad / 2)} ${Y(0)} L ${X(0)} ${Y(0)} L ${X(L)} ${Y(R)} L ${X(L + ext + pad / 2)} ${Y(R)}" fill="none" stroke="#6b7280" stroke-width="${sw}"/>`;
  }

  const rail = `<path d="M ${X(-ext)} ${Y(heightMm)} L ${X(0)} ${Y(heightMm)} L ${X(L)} ${Y(R + heightMm)} L ${X(L + ext)} ${Y(R + heightMm)}" fill="none" stroke="#111827" stroke-width="${sw * 2.2}" stroke-linecap="round" stroke-linejoin="round"/>`;

  const n = Math.max(2, result.supports);
  let supports = "";
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (family === "wall") {
      // Brackets spread along the whole rail, extensions included.
      const along = -ext + t * (L + 2 * ext);
      const x = Math.min(Math.max(along, -ext), L + ext);
      const y = (x <= 0 ? 0 : x >= L ? R : (R * x) / L) + heightMm;
      supports += `<circle cx="${X(x)}" cy="${Y(y - sw * 2.5)}" r="${sw * 2}" fill="#2563eb"/>`;
    } else {
      const x = t * L;
      const y = (R * x) / (L || 1);
      supports += `<line x1="${X(x)}" y1="${Y(y)}" x2="${X(x)}" y2="${Y(y + heightMm)}" stroke="#2563eb" stroke-width="${sw * 1.8}"/>
        <rect x="${(Number(X(x)) - sw * 4).toFixed(0)}" y="${(Number(Y(y)) - sw).toFixed(0)}" width="${(sw * 8).toFixed(0)}" height="${(sw * 1.4).toFixed(0)}" fill="#2563eb"/>`;
    }
  }

  const pitch = R > 0 ? ` · ${result.pitchDeg.toFixed(1)}° pitch` : "";
  const what = family === "wall" ? `${result.supports} brackets` : `${result.supports} posts`;
  const caption = `${label}: ${(result.railMm / 1000).toFixed(2)} m rail${pitch} · ${what} · ${heightMm} high`;

  return `<svg class="elevation" viewBox="0 0 ${w.toFixed(0)} ${(h + fs * 1.6).toFixed(0)}" role="img" aria-label="${caption}">
    ${ground}${supports}${rail}
    <text x="${(w / 2).toFixed(0)}" y="${(h + fs * 0.9).toFixed(0)}" text-anchor="middle" font-size="${fs.toFixed(0)}" font-family="Inter, sans-serif" fill="#374151">${caption}</text>
  </svg>`;
}
