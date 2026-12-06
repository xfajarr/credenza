// Regenerates agents/src/market/abi.ts and contracts/abi/CredenzaMarket.json from the forge build. Run after any contract change:
//   (cd contracts && forge build) && node agents/scripts/gen-abi.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const art = JSON.parse(readFileSync(resolve(root, "contracts/out/CredenzaMarket.sol/CredenzaMarket.json"), "utf8"));
const out =
  "// Generated from contracts/out/CredenzaMarket.sol/CredenzaMarket.json (forge build).\n" +
  `export const marketAbi = ${JSON.stringify(art.abi, null, 2)} as const;\n\n` +
  `export const marketBytecode = "${art.bytecode.object}" as \`0x\${string}\`;\n`;
writeFileSync(resolve(root, "agents/src/market/abi.ts"), out);
mkdirSync(resolve(root, "contracts/abi"), { recursive: true });
writeFileSync(resolve(root, "contracts/abi/CredenzaMarket.json"), JSON.stringify(art.abi, null, 2) + "\n");
console.log(`wrote agents/src/market/abi.ts and contracts/abi/CredenzaMarket.json (${art.abi.length} abi entries)`);
