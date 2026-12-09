import { describe, expect, it } from "vitest";
import { hashPassword, passwordProblem, readSession, signSession, timingSafeEqualString, tooManyAttempts, verifyPassword } from "../src/http/auth";
import { allocateBarCosts, priceBom, type MarkupSettings, type PriceLookup } from "../src/pricing";
import { buildXeroInvoice, depositLines } from "../src/xero";

describe("staff passwords", () => {
  it("hashes a password and rejects a different one", async () => {
    const stored = await hashPassword("a-local-test-secret");
    expect(stored.startsWith("pbkdf2$sha256$100000$")).toBe(true);
    expect(await verifyPassword("a-local-test-secret", stored)).toBe(true);
    expect(await verifyPassword("another-local-test-secret", stored)).toBe(false);
  });

  it("requires 12 characters and locks after 8 attempts", () => {
    expect(passwordProblem("short")).toMatch(/12/);
    expect(passwordProblem("long-enough-pw")).toBeNull();
    expect(tooManyAttempts(7)).toBe(false);
    expect(tooManyAttempts(8)).toBe(true);
    expect(timingSafeEqualString("same-token", "same-token")).toBe(true);
    expect(timingSafeEqualString("same-token", "other-token")).toBe(false);
  });

  it("round-trips a session cookie and rejects an expired one", async () => {
    const token = await signSession(7, "test-secret");
    expect(await readSession(token, "test-secret")).toBe(7);
    expect(await readSession(token, "other-secret")).toBeNull();
    expect(await readSession(token + "x", "test-secret")).toBeNull();
    const expired = await signSession(7, "test-secret", Date.now() - 15 * 24 * 60 * 60 * 1000);
    expect(await readSession(expired, "test-secret")).toBeNull();
  });
});

describe("Xero drafts", () => {
  it("builds an exclusive ACCREC draft with NZ GST", () => {
    const invoice = buildXeroInvoice({
      contactName: "Example Builder",
      contactEmail: "accounts@example.com",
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
