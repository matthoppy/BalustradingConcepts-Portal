import type { PricedLine, PricedQuote } from "../pricing";
import { money } from "../pricing";

// Manual sell is for this exact missing line. Do not write to the cost book or
// carry a line price to a different product, quantity, finish or cut size.
export type Extras = Record<string, number>;
function key(row: PricedLine, index: number, system: string, finish: string) {
  return JSON.stringify([system,finish,index,row.line]);
}
export function readExtras(priced: PricedQuote | null, fields: Record<string, string>, system: string, finish: string): Extras {
  const values: Extras = {};
  priced?.lines.forEach((row, index) => {
    if (!row.missingPrice && !row.manualLine) return;
    const raw = fields["line_sell_" + index]?.trim();
    if (!raw) return;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0 || n > 9999999 || money(n) !== n) throw Error("Enter a positive price with at most two decimals.");
    values[key(row,index,system,finish)] = n;
  });
  return values;
}
export function fillPrices(priced: PricedQuote, values: Extras, system: string, finish: string, tax: number) {
  const used: Extras = {};
  priced.lines.forEach((row, i) => {
    const id = key(row,i,system,finish);
    const price = values[id];
    if (!row.missingPrice || !Number.isFinite(price) || price <= 0) return;
    row.sell = price;
    row.manualLine = true;
    row.missingPrice = false;
    used[id] = price;
  });
  if (Object.keys(used).length) {
    priced.gross = money(priced.lines.reduce((n,l) => n+l.sell,0));
    priced.discountAmount = money(priced.gross * priced.discountPct);
    priced.nett = money(priced.gross - priced.discountAmount);
    priced.gst = money(priced.nett * tax);
    priced.total = money(priced.nett + priced.gst);
  }
  return used;
}
