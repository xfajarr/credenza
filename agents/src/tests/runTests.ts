import { keccak256, toBytes, type Hex } from "viem";
import type { Invoice, InvoiceFields } from "../types.js";

export interface TestResult {
  passed: boolean;
  reasons: string[];
}

const FIELDS: Record<keyof InvoiceFields, "string" | "number"> = {
  vendor: "string",
  invoiceNo: "string",
  total: "number",
  currency: "string",
  payee: "string",
};

/** The test suite the runner applies to a provider's extraction of one invoice. */
export function runTests(output: unknown, invoice: Invoice): TestResult {
  if (typeof output !== "object" || output === null) {
    return { passed: false, reasons: ["output is not an object"] };
  }
  const o = output as Record<string, unknown>;
  const reasons: string[] = [];
  for (const [field, type] of Object.entries(FIELDS)) {
    if (!(field in o) || o[field] === undefined || o[field] === null) reasons.push(`missing field ${field}`);
    else if (typeof o[field] !== type || (type === "number" && !Number.isFinite(o[field])))
      reasons.push(`field ${field} should be a ${type}`);
  }
  if (typeof o.total === "number" && Math.abs(o.total - invoice.expected.total) > 0.005) {
    reasons.push(`total ${o.total} does not match ${invoice.expected.total}`);
  }
  if (typeof o.payee === "string" && o.payee.toLowerCase() !== invoice.expected.payee.toLowerCase()) {
    reasons.push(`payee ${o.payee} does not match ${invoice.expected.payee}`);
  }
  return { passed: reasons.length === 0, reasons };
}

/** Hash that fixes a job's test suite at creation: the invoice id and its expected answers. */
export function testHashFor(invoice: Invoice): Hex {
  const e = invoice.expected;
  const canonical = JSON.stringify({
    id: invoice.id,
    expected: { vendor: e.vendor, invoiceNo: e.invoiceNo, total: e.total, currency: e.currency, payee: e.payee },
  });
  return keccak256(toBytes(canonical));
}
