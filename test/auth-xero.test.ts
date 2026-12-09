import { describe, expect, it } from "vitest";
import { readSession, signSession, verifyPassword } from "../src/http/auth";
import { allocateBarCosts, priceBom, type MarkupSettings, type PriceLookup } from "../src/pricing";
import { buildXeroInvoice, depositLines } from "../src/xero";

const DEMO_HASH = "pbkdf2$sha256$100000$ChssPU5fYHGCk6S1xtfo+Q==$6guXLmJD+ElaTkPFEPCO8oQzZz/VI0g2Kf+hyiDBoRw=";

describe("staff passwords", () => {
  it("accepts the documented demo password and rejects another", async () => {
    expect(await verifyPassword("bcl-demo-2026", DEMO_HASH)).toBe(true);
    expect(await verifyPassword("wrong-password", DEMO_HASH)).toBe(false);
  });

  it("round-trips a session cookie", async () => {
    const token = await signSession(7, "test-secret");
    expect(await readSession(token, "test-secret")).toBe(7);
    expect(await readSession(token, "other-secret")).toBeNull();
    expect(await readSession(token + "x", "test-secret")).toBeNull();
  });
});

describe("Xero drafts", () => {
  it("builds an exclusive ACCREC draft with NZ GST", () => {
    const invoice = buildXeroInvoice({
      contactName: "Hana Blake (DEMO)",
      contactEmail: "hana.blake.demo@example.com",
      reference: "BC-00001 Q-00001 v1",
      date: "2026-12-09",
      dueDate: "2027-01-08",
      accountCode: "200",
      lines: [{ description: "Front deck", quantity: 1, unitAmount: 1000, accountCode: "200" }],
    });
    expect(invoice.Type).toBe("ACCREC");
    expect(invoice.Status).toBe("DRAFT");
    expect(invoice.LineAmountTypes).toBe("Exclusive");
    expect(invoice.LineItems[0]?.TaxType).toBe("OUTPUT2");
    expect(invoice.LineItems[0]?.UnitAmount).toBe(1000);
  });

  it("takes a deposit from the ex-GST nett", () => {
    const [line] = depositLines("BC-00001 Q-00001 v1", 2000, 0.5, "200");
    expect(line?.unitAmount).toBe(1000);
    expect(line?.description).toContain("50%");
  });
});

describe("full bar costing", () => {
  it("replaces cut-length aluminium cost with the bars that were opened", () => {
    const lookup: PriceLookup = {
      extrusionPerM: () => 10,
      componentEach: () => null,
      glassPerM2: () => null,
      labourPerHour: () => 60,
    };
    const markups: MarkupSettings = {
      aluminium: 2,
      hardware: 2,
      glass: 2.5,
      labour: 2,
      gst: 0.15,
      maxDiscount: 0.35,
      edgePolishPerM: 0,
    };
    const priced = priceBom(
      [{ group: "cut", code: "PRR", description: "rail", qty: 1, unit: "mm", lengthMm: 1000, category: "aluminium" }],
      lookup,
      markups,
      0,
      "PC1",
    );
    const allocated = allocateBarCosts(priced, new Map([["PRR", 60]]), markups);
    expect(allocated.lines[0]?.cost).toBe(60);
    expect(allocated.lines[0]?.sell).toBe(120);
  });
});
