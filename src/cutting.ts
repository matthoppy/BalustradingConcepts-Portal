export interface CutPiece {
  lengthMm: number;
  qty: number;
  label?: string;
  endAngleDeg?: number;
}

export interface OffcutStock {
  id?: number;
  lengthMm: number;
}

export interface PlanPiece {
  lengthMm: number;
  label?: string;
  endAngleDeg?: number;
  kerfMm: number;
}

export interface PlanBar {
  source: "bar" | "offcut";
  offcutId?: number;
  stockMm: number;
  pieces: PlanPiece[];
  usedMm: number;
  leftoverMm: number;
  reusable: boolean;
}

export interface CutPlan {
  bars: PlanBar[];
  unplaced: Array<{ lengthMm: number; label?: string }>;
  newOffcuts: Array<{ lengthMm: number }>;
  consumedOffcutIds: number[];
  wasteMm: number;
  pieceMm: number;
  stockMm: number;
  wastePercent: number;
}

export interface OptimiseOptions {
  stockLengthMm: number;
  kerfMm: number;
  /** Leftover at or above this length goes back to the offcut store. Default 500. */
  minOffcutMm: number;
  offcuts?: OffcutStock[];
  pieces: CutPiece[];
}

/**
 * First-fit decreasing. Each piece consumes its length plus one saw kerf.
 * Available offcuts are tried before a new bar is opened.
 * A leftover of at least minOffcutMm is returned to the store.
 */
export function optimiseCuts(opts: OptimiseOptions): CutPlan {
  const kerf = opts.kerfMm;
  const minOff = opts.minOffcutMm;
  const expanded: Array<{ lengthMm: number; label?: string; endAngleDeg?: number }> = [];
  for (const piece of opts.pieces) {
    const n = Math.max(0, Math.round(piece.qty));
    for (let i = 0; i < n; i += 1) {
      expanded.push({ lengthMm: piece.lengthMm, label: piece.label, endAngleDeg: piece.endAngleDeg });
    }
  }
  expanded.sort((a, b) => b.lengthMm - a.lengthMm);

  const bins: PlanBar[] = [];
  const offcuts = [...(opts.offcuts ?? [])].sort((a, b) => a.lengthMm - b.lengthMm);

  function fits(bar: PlanBar, length: number): boolean {
    return bar.usedMm + length + kerf <= bar.stockMm + 1e-6;
  }

  const unplaced: CutPlan["unplaced"] = [];

  for (const piece of expanded) {
    const need = piece.lengthMm + kerf;
    if (need > opts.stockLengthMm + 1e-6 && !offcuts.some((o) => o.lengthMm + 1e-6 >= need)) {
      unplaced.push({ lengthMm: piece.lengthMm, label: piece.label });
      continue;
    }
    let placed = false;
    const offcutBins = bins.filter((b) => b.source === "offcut");
    for (const bar of offcutBins) {
      if (fits(bar, piece.lengthMm)) {
        place(bar, piece, kerf);
        placed = true;
        break;
      }
    }
    if (placed) continue;
    const idx = offcuts.findIndex((o) => o.lengthMm + 1e-6 >= need);
    if (idx >= 0) {
      const off = offcuts.splice(idx, 1)[0]!;
      const bar: PlanBar = {
        source: "offcut",
        offcutId: off.id,
        stockMm: off.lengthMm,
        pieces: [],
        usedMm: 0,
        leftoverMm: off.lengthMm,
        reusable: false,
      };
      place(bar, piece, kerf);
      bins.push(bar);
      continue;
    }
    let bar = bins.find((b) => b.source === "bar" && fits(b, piece.lengthMm));
    if (!bar) {
      if (need > opts.stockLengthMm + 1e-6) {
        unplaced.push({ lengthMm: piece.lengthMm, label: piece.label });
        continue;
      }
      bar = {
        source: "bar",
        stockMm: opts.stockLengthMm,
        pieces: [],
        usedMm: 0,
        leftoverMm: opts.stockLengthMm,
        reusable: false,
      };
      bins.push(bar);
    }
    place(bar, piece, kerf);
  }

  let wasteMm = 0;
  let pieceMm = 0;
  let stockMm = 0;
  const newOffcuts: Array<{ lengthMm: number }> = [];
  const consumedOffcutIds: number[] = [];

  for (const bar of bins) {
    bar.leftoverMm = round1(bar.stockMm - bar.usedMm);
    bar.reusable = bar.leftoverMm + 1e-6 >= minOff;
    stockMm += bar.stockMm;
    pieceMm += bar.pieces.reduce((s, p) => s + p.lengthMm, 0);
    if (bar.reusable) newOffcuts.push({ lengthMm: bar.leftoverMm });
    else wasteMm += Math.max(0, bar.leftoverMm);
    if (bar.source === "offcut" && bar.offcutId != null) consumedOffcutIds.push(bar.offcutId);
  }

  return {
    bars: bins,
    unplaced,
    newOffcuts,
    consumedOffcutIds,
    wasteMm: round1(wasteMm),
    pieceMm: round1(pieceMm),
    stockMm: round1(stockMm),
    wastePercent: stockMm > 0 ? (wasteMm / stockMm) * 100 : 0,
  };
}

function place(
  bar: PlanBar,
  piece: { lengthMm: number; label?: string; endAngleDeg?: number },
  kerf: number,
): void {
  bar.pieces.push({ lengthMm: piece.lengthMm, label: piece.label, endAngleDeg: piece.endAngleDeg, kerfMm: kerf });
  bar.usedMm += piece.lengthMm + kerf;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
