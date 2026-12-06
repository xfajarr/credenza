// Generates data/invoices/*.txt + data/answers/*.json deterministically.
// 30 normal (5 marked canary) + 10 hard (messy layout, for demo failures).
// Run: bun run scripts/gen-dataset.ts
import { mkdirSync, writeFileSync } from "fs";
import type { Invoice } from "../src/testsuite";

const OUT = new URL("../../data/", import.meta.url).pathname;
mkdirSync(OUT + "invoices", { recursive: true });
mkdirSync(OUT + "answers", { recursive: true });

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
const SELLERS = ["PT Sinar Jaya Abadi", "CV Mitra Digital", "PT Nusantara Cloud", "PT Kopi Kenangan Logistik", "CV Batik Nusantara", "PT Garuda Data Solusi"];
const BUYERS = ["PT Credenza Labs", "Hedera Foods Indonesia", "PT Agen Otomatis", "CV Toko Maju"];
const ITEMS = ["Jasa konsultasi", "Lisensi software", "Server bulanan", "Pelatihan tim", "Desain logo", "Audit keamanan", "Kertas A4", "Biaya pengiriman"];
const CUR = ["IDR", "USD", "SGD"];

const npwp = () => {
  const d = Array.from({ length: 15 }, () => Math.floor(rnd() * 10)).join("");
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}.${d[8]}-${d.slice(9, 12)}.${d.slice(12)}`;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

function make(i: number): Invoice {
  const currency = pick(CUR);
  const items = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => {
    const quantity = 1 + Math.floor(rnd() * 10);
    const unit_price = currency === "IDR" ? (1 + Math.floor(rnd() * 50)) * 50000 : r2(10 + rnd() * 500);
    return { description: pick(ITEMS), quantity, unit_price, amount: r2(quantity * unit_price) };
  });
  const subtotal = r2(items.reduce((s, l) => s + l.amount, 0));
  const tax = r2(subtotal * 0.11);
  const m = 1 + Math.floor(rnd() * 12), d = 1 + Math.floor(rnd() * 28);
  return {
    invoice_number: `INV/2026/${String(1000 + i)}`,
    issue_date: `2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    seller_name: pick(SELLERS),
    seller_tax_id: npwp(),
    buyer_name: pick(BUYERS),
    currency,
    line_items: items,
    subtotal,
    tax,
    total: r2(subtotal + tax),
  };
}

const fmt = (n: number) => n.toFixed(2);
function render(inv: Invoice): string {
  const lines = inv.line_items.map((l) => `  ${l.description.padEnd(20)} ${String(l.quantity).padStart(3)} x ${fmt(l.unit_price).padStart(12)} = ${fmt(l.amount).padStart(12)}`);
  return [
    `FAKTUR / INVOICE`,
    `No: ${inv.invoice_number}`,
    `Tanggal: ${inv.issue_date}`,
    `Penjual: ${inv.seller_name}  NPWP: ${inv.seller_tax_id}`,
    `Pembeli: ${inv.buyer_name}`,
    `Mata uang: ${inv.currency}`,
    ``,
    ...lines,
    ``,
    `Subtotal: ${fmt(inv.subtotal)}`,
    `PPN 11%: ${fmt(inv.tax)}`,
    `TOTAL: ${fmt(inv.total)}`,
  ].join("\n");
}

// Hard: Indonesian month names, totals written with thousand separators, distractor numbers.
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const idr = (n: number) => n.toLocaleString("id-ID", { minimumFractionDigits: 2 });
function renderHard(inv: Invoice): string {
  const [y, m, d] = inv.issue_date.split("-");
  return [
    `${inv.seller_name} -- Faktur Pajak ${inv.invoice_number} (rev. 2, menggantikan INV/2025/0999)`,
    `Diterbitkan ${Number(d)} ${BULAN[Number(m) - 1]} ${y}; jatuh tempo 30 hari`,
    `Kepada Yth. ${inv.buyer_name} | NPWP penjual ${inv.seller_tax_id} | ${inv.currency}`,
    `Rincian: ` + inv.line_items.map((l) => `${l.quantity} ${l.description} @ ${idr(l.unit_price)} (${idr(l.amount)})`).join("; "),
    `Diskon promo sebelumnya: ${idr(inv.subtotal * 0.05)} (sudah tidak berlaku)`,
    `Dasar pengenaan pajak ${idr(inv.subtotal)}, PPN ${idr(inv.tax)}, jumlah yang harus dibayar ${idr(inv.total)}.`,
  ].join("\n");
}

const manifest: { id: string; kind: "normal" | "canary" | "hard" }[] = [];
for (let i = 0; i < 40; i++) {
  const inv = make(i);
  const id = `inv-${String(i).padStart(2, "0")}`;
  const kind = i >= 30 ? "hard" : i % 6 === 0 ? "canary" : "normal";
  writeFileSync(`${OUT}invoices/${id}.txt`, kind === "hard" ? renderHard(inv) : render(inv));
  writeFileSync(`${OUT}answers/${id}.json`, JSON.stringify(inv, null, 2));
  manifest.push({ id, kind });
}
writeFileSync(`${OUT}manifest.json`, JSON.stringify(manifest, null, 2));
console.log(`wrote ${manifest.length} invoices`, manifest.reduce((a: any, m) => ((a[m.kind] = (a[m.kind] || 0) + 1), a), {}));
