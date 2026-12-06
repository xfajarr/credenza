// Regenerates src/market/abi.ts from the forge build. Run after any contract change:
//   (cd contracts && forge build) && node backend/scripts/gen-abi.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const art = JSON.parse(readFileSync(resolve(root, "contracts/out/CredenzaMarket.sol/CredenzaMarket.json"), "utf8"));
const out =
  "// Generated from contracts/out/CredenzaMarket.sol/CredenzaMarket.json (forge build).\n" +
  `export const marketAbi = ${JSON.stringify(art.abi, null, 2)} as const;\n\n` +
  `export const marketBytecode = "${art.bytecode.object}" as \`0x\${string}\`;\n`;
writeFileSync(resolve(root, "backend/src/market/abi.ts"), out);
console.log(`wrote backend/src/market/abi.ts (${art.abi.length} abi entries)`);
