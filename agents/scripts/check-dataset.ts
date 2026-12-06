// Sanity: every answer key must pass the suite on its own invoice text.
import { readFileSync } from "fs";
import { runSuite } from "../src/testsuite";
const D = new URL("../../data/", import.meta.url).pathname;
const man = JSON.parse(readFileSync(D + "manifest.json", "utf8"));
let bad = 0;
for (const { id, kind } of man) {
  const ans = JSON.parse(readFileSync(`${D}answers/${id}.json`, "utf8"));
  const r = runSuite(ans, readFileSync(`${D}invoices/${id}.txt`, "utf8"), kind === "canary" ? ans : undefined);
  if (!r.passed) { bad++; console.log(id, kind, r.checks.filter((c) => !c.ok)); }
}
console.log(bad ? `${bad} FAILED` : "all answer keys pass");
process.exit(bad ? 1 : 0);
