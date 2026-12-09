/**
 * Xero draft-invoice scaffold. No live call is made from tests.
 * NZ 15% GST on income is TaxType OUTPUT2. The sales account defaults to 200
 * and is editable in settings — confirm both with the Xero chart of accounts.
 */

export interface XeroLine {
  description: string;
  quantity: number;
  unitAmount: number;
  accountCode: string;
}

export interface XeroInvoiceDraft {
  Type: "ACCREC";
  Status: "DRAFT";
  LineAmountTypes: "Exclusive";
  Contact: { Name: string; EmailAddress?: string };
  Date: string;
  DueDate: string;
  Reference: string;
  LineItems: Array<{
    Description: string;
    Quantity: number;
    UnitAmount: number;
    AccountCode: string;
    TaxType: "OUTPUT2";
  }>;
}

export interface InvoiceRequest {
  contactName: string;
  contactEmail?: string;
  reference: string;
  date: string;
  dueDate: string;
  accountCode: string;
  lines: XeroLine[];
}

export function buildXeroInvoice(input: InvoiceRequest): XeroInvoiceDraft {
  return {
    Type: "ACCREC",
    Status: "DRAFT",
    LineAmountTypes: "Exclusive",
    Contact: {
      Name: input.contactName,
      ...(input.contactEmail ? { EmailAddress: input.contactEmail } : {}),
    },
    Date: input.date,
    DueDate: input.dueDate,
    Reference: input.reference,
    LineItems: input.lines.map((line) => ({
      Description: line.description,
      Quantity: roundQty(line.quantity),
      UnitAmount: roundMoney(line.unitAmount),
      AccountCode: line.accountCode || input.accountCode,
      TaxType: "OUTPUT2",
    })),
  };
}

/** Deposit is a percentage of the ex-GST nett. Xero adds GST on top. */
export function depositLines(reference: string, nettExGst: number, depositPct: number, accountCode: string): XeroLine[] {
  return [
    {
      description: `Deposit ${(depositPct * 100).toFixed(0)}% of ${reference} (ex GST)`,
      quantity: 1,
      unitAmount: roundMoney(nettExGst * depositPct),
      accountCode,
    },
  ];
}

export function quoteLines(
  items: Array<{ description: string; sellExGst: number }>,
  accountCode: string,
): XeroLine[] {
  return items.map((item) => ({
    description: item.description,
    quantity: 1,
    unitAmount: roundMoney(item.sellExGst),
    accountCode,
  }));
}

export function xeroAuthorizeUrl(input: { clientId: string; redirectUri: string; state: string }): string {
  const url = new URL("https://login.xero.com/identity/connect/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", "offline_access accounting.transactions accounting.contacts");
  url.searchParams.set("state", input.state);
  return url.toString();
}

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function roundQty(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}
