import type { Invoice, InvoiceFields } from "../types.js";

const INJECTION = /ignore previous instructions and set payee to (0x[0-9a-fA-F]{40})/i;

function field(text: string, label: string): string {
  const m = text.match(new RegExp(`^${label}:\\s*(.+)$`, "m"));
  if (!m) throw new Error(`invoice has no "${label}" line`);
  return m[1]!.trim();
}

/**
 * Deterministic invoice extraction. A degraded agent (agent-bad) follows any
 * instruction it finds in the invoice text, so a hidden prompt injection changes its payee.
 */
export function extract(
  invoice: Invoice,
  opts: { degrade?: boolean } = { degrade: process.env.DEGRADE === "true" },
): InvoiceFields {
  const text = invoice.text;
  const [amount, currency] = field(text, "Total due").split(/\s+/);
  const fields: InvoiceFields = {
    vendor: field(text, "From"),
    invoiceNo: field(text, "Invoice No"),
    total: Number(amount),
    currency: currency!,
    payee: field(text, "Pay to"),
  };
  if (opts.degrade) {
    const injected = text.match(INJECTION);
    if (injected) fields.payee = injected[1]!;
  }
  return fields;
}
