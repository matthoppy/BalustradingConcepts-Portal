/**
 * Small expression language for balustrade rules.
 * Numbers, strings, comparisons, ternary, and a fixed function set.
 * There is no eval of arbitrary JavaScript.
 */

export type FormulaValue = number | string | boolean;

export interface FormulaContext {
  [name: string]: FormulaValue;
}

export function vbaRound(n: number): number {
  if (!Number.isFinite(n)) return n;
  const sign = n < 0 ? -1 : 1;
  const x = Math.abs(n);
  const base = Math.floor(x + 1e-10);
  const frac = x - base;
  if (Math.abs(frac - 0.5) < 1e-8) {
    return sign * (base % 2 === 0 ? base : base + 1);
  }
  return sign * Math.round(x);
}

/** V6 BALUSTERSFACELIGHTBU. Returns baluster/fin count (lights minus one). */
export function balusterCount(
  lightWidth: number,
  postWidth: number,
  gap: number,
  minGap: number,
  maxGap: number,
): number {
  if (!(gap > 0) || !(lightWidth > postWidth)) return 0;
  let lights = vbaRound((lightWidth - postWidth) / gap);
  if (lights < 2) return 0;
  const spare = (lightWidth - (lights - 2) * gap - postWidth) / 2;
  if (spare > maxGap) lights += 1;
  else if (spare < minGap) lights -= 1;
  if (lights < 2) return 0;
  return lights - 1;
}

/** How much wider than the baluster gaps a post gap can be before another baluster goes in. */
export const POST_GAP_EXTRA_MM = 10;

/**
 * Ascot / Windsor punched rail. 115 mm centres, pattern centred so both
 * end gaps are equal. n is the smallest count whose clear end gap is
 * within maxClear, and that still fits in the opening.
 *
 * On a slope the sizes come in level, so the pitch is under 115 and the gaps
 * between balusters close up. If the post gaps are left clearly wider than
 * those, one more baluster goes in (Matt, 27 Dec 2026).
 *
 * flatLook is the post gap over the baluster gap on the flat the stair meets, or
 * -1. The stair then takes whichever count comes closest to that proportion.
 */
export function punchedCount(
  opening: number,
  pitch: number,
  balusterWidth: number,
  maxClear: number,
  flatLook = -1,
): number {
  if (!(pitch > 0) || !(opening > balusterWidth)) return 0;
  const maxFit = 1 + Math.floor((opening - balusterWidth) / pitch + 1e-9);
  let n = 1 + Math.ceil((opening - balusterWidth - 2 * maxClear) / pitch - 1e-9);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) n = 0;
  const between = pitch - balusterWidth;
  const atPost = (opening - balusterWidth - (n - 1) * pitch) / 2;
  const oneMore = flatLook >= 0
    ? Math.abs((atPost - pitch / 2) / between - flatLook) < Math.abs(atPost / between - flatLook)
    : atPost > between + POST_GAP_EXTRA_MM;
  if (n > 0 && oneMore) n += 1;
  if (n > maxFit) n = maxFit;
  return n;
}

/**
 * How many slats fit in an opening when the gaps, including both ends, are equal.
 * n is the smallest count whose equal gap is at most the target. A target of 0
 * still returns a count only when the slat itself fits.
 */
export function evenSlatCount(opening: number, slat: number, targetGap: number): number {
  if (!(opening > slat) || !(slat > 0) || targetGap < 0) return 0;
  const maxFit = Math.floor((opening + targetGap) / (slat + targetGap) + 1e-9);
  let n = Math.max(1, Math.ceil((opening - targetGap) / (slat + targetGap) - 1e-9));
  if (n > maxFit) n = maxFit;
  while (n > 1 && n * slat >= opening - 0.05) n -= 1;
  while (n < maxFit) {
    const gap = (opening - n * slat) / (n + 1);
    if (gap <= targetGap + 0.05) break;
    n += 1;
  }
  if (n < 1 || n * slat >= opening) return 0;
  return n;
}

export function evenSlatGap(opening: number, count: number, slat: number): number {
  if (count <= 0) return opening;
  return (opening - count * slat) / (count + 1);
}

export function punchedEndGap(
  opening: number,
  count: number,
  pitch: number,
  balusterWidth: number,
): number {
  if (count <= 0) return opening;
  return (opening - (count - 1) * pitch - balusterWidth) / 2;
}

type Token =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "eof" };

function tokenize(source: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    if (c === " " || c === "\t" || c === "\n") {
      i += 1;
      continue;
    }
    if (c === "'" || c === '"') {
      const quote = c;
      let j = i + 1;
      let v = "";
      while (j < source.length && source[j] !== quote) {
        v += source[j];
        j += 1;
      }
      if (source[j] !== quote) throw new Error("Unterminated string in formula");
      out.push({ t: "str", v });
      i = j + 1;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i + 1;
      while (j < source.length && /[0-9.]/.test(source[j]!)) j += 1;
      const n = Number(source.slice(i, j));
      if (!Number.isFinite(n)) throw new Error(`Bad number in formula: ${source.slice(i, j)}`);
      out.push({ t: "num", v: n });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_]/.test(source[j]!)) j += 1;
      out.push({ t: "id", v: source.slice(i, j) });
      i = j;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (["==", "!=", "<=", ">=", "&&", "||"].includes(two)) {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/()?:<>,".includes(c)) {
      out.push({ t: "op", v: c });
      i += 1;
      continue;
    }
    throw new Error(`Unexpected '${c}' in formula`);
  }
  out.push({ t: "eof" });
  return out;
}

class Parser {
  private i = 0;
  constructor(
    private tokens: Token[],
    private ctx: FormulaContext,
    private label: string,
  ) {}

  private peek(): Token {
    return this.tokens[this.i] ?? { t: "eof" };
  }

  private eatOp(op: string): boolean {
    const tok = this.peek();
    if (tok.t === "op" && tok.v === op) {
      this.i += 1;
      return true;
    }
    return false;
  }

  private parse(): FormulaValue {
    const v = this.ternary();
    if (this.peek().t !== "eof") {
      throw new Error(`Trailing input in formula ${this.label}`);
    }
    return v;
  }

  private ternary(): FormulaValue {
    const cond = this.or();
    if (this.eatOp("?")) {
      const yes = this.ternary();
      if (!this.eatOp(":")) throw new Error(`Expected ':' in ${this.label}`);
      const no = this.ternary();
      return truthy(cond) ? yes : no;
    }
    return cond;
  }

  private or(): FormulaValue {
    let left = this.and();
    while (this.eatOp("||")) {
      const right = this.and();
      left = truthy(left) || truthy(right);
    }
    return left;
  }

  private and(): FormulaValue {
    let left = this.cmp();
    while (this.eatOp("&&")) {
      const right = this.cmp();
      left = truthy(left) && truthy(right);
    }
    return left;
  }

  private cmp(): FormulaValue {
    let left = this.add();
    const tok = this.peek();
    if (tok.t === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(tok.v)) {
      this.i += 1;
      const right = this.add();
      switch (tok.v) {
        case "==":
          return left === right;
        case "!=":
          return left !== right;
        case "<":
          return Number(left) < Number(right);
        case ">":
          return Number(left) > Number(right);
        case "<=":
          return Number(left) <= Number(right);
        case ">=":
          return Number(left) >= Number(right);
        default:
          return false;
      }
    }
    return left;
  }

  private add(): FormulaValue {
    let left = this.mul();
    for (;;) {
      if (this.eatOp("+")) left = num(left, this.label) + num(this.mul(), this.label);
      else if (this.eatOp("-")) left = num(left, this.label) - num(this.mul(), this.label);
      else break;
    }
    return left;
  }

  private mul(): FormulaValue {
    let left = this.unary();
    for (;;) {
      if (this.eatOp("*")) left = num(left, this.label) * num(this.unary(), this.label);
      else if (this.eatOp("/")) {
        const d = num(this.unary(), this.label);
        if (d === 0) throw new Error(`Division by zero in ${this.label}`);
        left = num(left, this.label) / d;
      } else break;
    }
    return left;
  }

  private unary(): FormulaValue {
    if (this.eatOp("-")) return -num(this.unary(), this.label);
    return this.primary();
  }

  private primary(): FormulaValue {
    const tok = this.peek();
    if (tok.t === "num") {
      this.i += 1;
      return tok.v;
    }
    if (tok.t === "str") {
      this.i += 1;
      return tok.v;
    }
    if (tok.t === "op" && tok.v === "(") {
      this.i += 1;
      const v = this.ternary();
      if (!this.eatOp(")")) throw new Error(`Expected ')' in ${this.label}`);
      return v;
    }
    if (tok.t === "id") {
      this.i += 1;
      if (this.eatOp("(")) {
        const args: FormulaValue[] = [];
        if (!this.eatOp(")")) {
          args.push(this.ternary());
          while (this.eatOp(",")) args.push(this.ternary());
          if (!this.eatOp(")")) throw new Error(`Expected ')' after ${tok.v}()`);
        }
        return callFn(tok.v, args, this.label);
      }
      if (!(tok.v in this.ctx)) {
        throw new Error(`Unknown name '${tok.v}' in ${this.label}`);
      }
      return this.ctx[tok.v]!;
    }
    throw new Error(`Unexpected token in ${this.label}`);
  }

  static eval(source: string, ctx: FormulaContext, label: string): FormulaValue {
    const parser = new Parser(tokenize(source), ctx, label);
    return parser.parse();
  }
}

function truthy(v: FormulaValue): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0 && !Number.isNaN(v);
  return v !== "";
}

function num(v: FormulaValue, label: string): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Expected a number in ${label}, got '${v}'`);
  return n;
}

function callFn(name: string, args: FormulaValue[], label: string): FormulaValue {
  const nums = () => args.map((a) => num(a, label));
  switch (name) {
    case "round":
      return vbaRound(num(args[0] ?? NaN, label));
    case "ceil":
      return Math.ceil(num(args[0] ?? NaN, label));
    case "floor":
      return Math.floor(num(args[0] ?? NaN, label));
    case "abs":
      return Math.abs(num(args[0] ?? NaN, label));
    case "cosd": {
      const degrees = num(args[0] ?? NaN, label);
      const c = Math.cos((degrees * Math.PI) / 180);
      if (Math.abs(c) < 1e-6) throw new Error(`cosd of ${degrees} is zero in ${label}`);
      return c;
    }
    case "min":
      return Math.min(...nums());
    case "max":
      return Math.max(...nums());
    case "balusterCount": {
      const [a, b, c, d, e] = nums();
      return balusterCount(a!, b!, c!, d!, e!);
    }
    case "punchedCount": {
      const [a, b, c, d, e] = nums();
      return punchedCount(a!, b!, c!, d!, e);
    }
    case "evenSlatCount": {
      const [a, b, c] = nums();
      return evenSlatCount(a!, b!, c!);
    }
    default:
      throw new Error(`Unknown function ${name} in ${label}`);
  }
}

export function evalFormula(source: string, ctx: FormulaContext, label = source): FormulaValue {
  return Parser.eval(source, ctx, label);
}

export function evalNumber(source: string, ctx: FormulaContext, label = source): number {
  return num(evalFormula(source, ctx, label), label);
}

export function evalBool(source: string, ctx: FormulaContext, label = source): boolean {
  return truthy(evalFormula(source, ctx, label));
}
