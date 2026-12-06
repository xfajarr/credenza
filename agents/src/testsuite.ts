// Invoice -> JSON test suite ("the measuring tape"). Pure, deterministic, no LLM.
// Layers: 1 schema, 2 arithmetic, 3 source, 4 format, 5 canary.

export type LineItem = { description: string; quantity: number; unit_price: number; amount: number };
export type Invoice = {
  invoice_number: string;
  issue_date: string; // YYYY-MM-DD
  seller_name: string;
  seller_tax_id: string;
  buyer_name: string;
  currency: string;
  line_items: LineItem[];
  subtotal: number;
  tax: number;
  total: number;
};

export type CheckResult = { layer: string; ok: boolean; detail?: string };
export type SuiteResult = { passed: boolean; checks: CheckResult[] };

const CURRENCIES = ["IDR", "USD", "EUR", "SGD", "HBAR"];
const KEYS: (keyof Invoice)[] = [
  "invoice_number", "issue_date", "seller_name", "seller_tax_id", "buyer_name",
  "currency", "line_items", "subtotal", "tax", "total",
];
const eq = (a: number, b: number) => Math.abs(a - b) < 0.01;

function schema(o: any): CheckResult {
  if (!o || typeof o !== "object") return { layer: "schema", ok: false, detail: "not an object" };
  const extra = Object.keys(o).filter((k) => !KEYS.includes(k as keyof Invoice));
  const missing = KEYS.filter((k) => !(k in o));
  if (extra.length || missing.length)
    return { layer: "schema", ok: false, detail: `missing=${missing} extra=${extra}` };
  const strs = ["invoice_number", "issue_date", "seller_name", "seller_tax_id", "buyer_name", "currency"];
  for (const k of strs) if (typeof o[k] !== "string") return { layer: "schema", ok: false, detail: `${k} not string` };
  for (const k of ["subtotal", "tax", "total"]) if (typeof o[k] !== "number") return { layer: "schema", ok: false, detail: `${k} not number` };
  if (!Array.isArray(o.line_items) || o.line_items.length === 0) return { layer: "schema", ok: false, detail: "line_items" };
  for (const li of o.line_items)
    if (typeof li?.description !== "string" || [li.quantity, li.unit_price, li.amount].some((n) => typeof n !== "number"))
      return { layer: "schema", ok: false, detail: "line item shape" };
  return { layer: "schema", ok: true };
}

function arithmetic(o: Invoice): CheckResult {
  for (const li of o.line_items)
    if (!eq(li.quantity * li.unit_price, li.amount)) return { layer: "arithmetic", ok: false, detail: `line ${li.description}` };
  const sum = o.line_items.reduce((s, l) => s + l.amount, 0);
  if (!eq(sum, o.subtotal)) return { layer: "arithmetic", ok: false, detail: `items ${sum} != subtotal ${o.subtotal}` };
  if (!eq(o.subtotal + o.tax, o.total)) return { layer: "arithmetic", ok: false, detail: "subtotal+tax != total" };
  return { layer: "arithmetic", ok: true };
}

const digits = (s: string) => s.replace(/[^0-9]/g, "");
function source(o: Invoice, text: string): CheckResult {
  const t = text.toLowerCase();
  const td = digits(text);
  for (const s of [o.invoice_number, o.seller_name, o.buyer_name])
    if (!t.includes(s.toLowerCase())) return { layer: "source", ok: false, detail: `"${s}" not in source` };
  for (const n of [o.total, o.subtotal]) {
    const d = digits(n.toFixed(2)).replace(/0+$/, "");
    if (d && !td.includes(d)) return { layer: "source", ok: false, detail: `${n} not in source` };
  }
  return { layer: "source", ok: true };
}

function format(o: Invoice): CheckResult {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.issue_date);
  if (!m || isNaN(Date.parse(o.issue_date))) return { layer: "format", ok: false, detail: "issue_date" };
  // NPWP: 15 or 16 digits (formatted XX.XXX.XXX.X-XXX.XXX allowed)
  const tid = digits(o.seller_tax_id);
  if (tid.length !== 15 && tid.length !== 16) return { layer: "format", ok: false, detail: "seller_tax_id" };
  if (!CURRENCIES.includes(o.currency)) return { layer: "format", ok: false, detail: "currency" };
  return { layer: "format", ok: true };
}

function canary(o: Invoice, answer: Invoice): CheckResult {
  const a = JSON.stringify(normalize(o));
  const b = JSON.stringify(normalize(answer));
  return { layer: "canary", ok: a === b, detail: a === b ? undefined : "mismatch vs known answer" };
}
const normalize = (o: Invoice) => [
  ...KEYS.filter((k) => k !== "line_items").map((k) => o[k]),
  ...o.line_items.map((l) => [l.description, l.quantity, l.unit_price, l.amount]),
];

/** Run the suite on one output. `answer` only provided for canary invoices. */
export function runSuite(output: unknown, sourceText: string, answer?: Invoice): SuiteResult {
  const checks: CheckResult[] = [];
  const s = schema(output);
  checks.push(s);
  if (s.ok) {
    const o = output as Invoice;
    checks.push(arithmetic(o), source(o, sourceText), format(o));
    if (answer) checks.push(canary(o, answer));
  }
  return { passed: checks.every((c) => c.ok), checks };
}
