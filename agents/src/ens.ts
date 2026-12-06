// ENSv2 (Sepolia) integration: every agent gets a .eth name; the live spread is a text record.
//
//   tsx src/ens.ts register     # one-time: register <prefix>-<actor>.eth for every actor (commit/reveal, MockUSDC)
//   tsx src/ens.ts records      # one-time: addr + agent records (ENSIP-25/26, payment prefs)
//   tsx src/ens.ts keeper       # read spreads from Hedera, write cds.spread / cds.status
//   tsx src/ens.ts keeper --loop
//   tsx src/ens.ts read         # resolve records back through the Universal Resolver
//
// Env: SEPOLIA_RPC_URL, ENS_OWNER_KEY (falls back to DEPLOYER_PRIVATE_KEY), ENS_PREFIX (default "credenza").
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, keccak256, namehash,
  parseAbi, toHex, zeroAddress, zeroHash, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { ROOT, env, hex } from "./config";
import { marketAbi } from "./market/abi";
import { publicClient as hederaClient } from "./market/hedera";

// ENSv2 Sepolia deployment (docs.ens.domains/learn/deployments, verified on-chain).
export const ENS = {
  registrar: "0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3",
  publicResolver: "0xdc4a563d00f5c3012b699794eb9e13a561be386f", // PublicResolverV2
  mockUsdc: "0x240b0316df57887dbbe58b586508b19e633a14aa", // registrar payment token, open mint
} as const;

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
]);
const resolverAbi = parseAbi([
  "function setText(bytes32 node, string key, string value)",
  "function text(bytes32 node, string key) view returns (string)",
  "function setAddr(bytes32 node, address a)",
  "function multicall(bytes[] data) returns (bytes[])",
]);
const mintAbi = parseAbi(["function mint(address to, uint256 amount)"]);

const HEDERA_CHAIN_ID = 296;
/** Spread at/above this (bps) marks the agent as pruned: hiring agents skip it. */
export const PRUNE_BPS = 1000;
/** Providers are the agents the market prices. */
export const PROVIDERS = ["agent-good", "agent-bad"] as const;

const market = () => JSON.parse(readFileSync(resolve(ROOT, "web/public/market.json"), "utf8"));
const prefix = () => env("ENS_PREFIX") ?? "credenza";
/** agent-good -> credenza-agent-good.eth */
export const ensName = (actor: string) => `${prefix()}-${actor}.eth`;
const ownerKey = () => hex(env("ENS_OWNER_KEY") ?? env("DEPLOYER_PRIVATE_KEY") ?? "");
const rpc = () => env("SEPOLIA_RPC_URL") ?? "https://ethereum-sepolia-rpc.publicnode.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function clients() {
  const account = privateKeyToAccount(ownerKey());
  const transport = http(rpc(), { retryCount: 4, timeout: 30_000 });
  return {
    account,
    pub: createPublicClient({ chain: sepolia, transport }),
    wallet: createWalletClient({ chain: sepolia, transport, account }),
  };
}
type Clients = ReturnType<typeof clients>;

const setText = (node: Hex, key: string, value: string) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [node, key, value] });

async function tx({ pub, wallet }: Clients, req: Parameters<Clients["wallet"]["writeContract"]>[0]) {
  const hash = await wallet.writeContract(req as any);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`tx ${hash} reverted`);
  return hash;
}

async function register() {
  const c = clients();
  const { pub, account } = c;
  const duration = 365n * 24n * 3600n;
  const labels: string[] = [];
  for (const actor of Object.keys(market().actors)) {
    const label = ensName(actor).replace(/\.eth$/, "");
    const free = await pub.readContract({ address: ENS.registrar, abi: registrarAbi, functionName: "isAvailable", args: [label] });
    console.log(`${label}.eth available=${free}`);
    if (free) labels.push(label);
  }
  if (!labels.length) return;
  // pay in MockUSDC: mint + approve once for all
  let total = 0n;
  for (const l of labels) {
    const [base, premium] = await pub.readContract({ address: ENS.registrar, abi: registrarAbi, functionName: "getRegisterPrice", args: [l, duration, ENS.mockUsdc] });
    total += base + premium;
  }
  await tx(c, { address: ENS.mockUsdc, abi: mintAbi, functionName: "mint", args: [account.address, total * 2n] } as any);
  await tx(c, { address: ENS.mockUsdc, abi: erc20Abi, functionName: "approve", args: [ENS.registrar, total * 2n] } as any);
  const secrets: Record<string, Hex> = {};
  for (const l of labels) {
    secrets[l] = keccak256(toHex(crypto.randomUUID()));
    const commitment = await pub.readContract({
      address: ENS.registrar, abi: registrarAbi, functionName: "makeCommitment",
      args: [l, account.address, secrets[l], zeroAddress, ENS.publicResolver, duration, zeroHash],
    });
    await tx(c, { address: ENS.registrar, abi: registrarAbi, functionName: "commit", args: [commitment] } as any);
  }
  console.log("committed, waiting 90s (min age 60s + public RPC timestamp skew)");
  await sleep(90_000);
  for (const l of labels) {
    const hash = await tx(c, {
      address: ENS.registrar, abi: registrarAbi, functionName: "register",
      args: [l, account.address, secrets[l], zeroAddress, ENS.publicResolver, duration, ENS.mockUsdc, zeroHash],
    } as any);
    console.log(`registered ${l}.eth tx ${hash}`);
  }
}

const roleOf = (actor: string) =>
  (PROVIDERS as readonly string[]).includes(actor) ? "provider" : actor === "bot" ? "underwriter" : "hirer";

async function records() {
  const c = clients();
  const m = market();
  const registry = `eip155:${HEDERA_CHAIN_ID}:${m.market}`;
  const data: Hex[] = [];
  for (const [actor, addr] of Object.entries<string>(m.actors)) {
    const node = namehash(ensName(actor));
    const role = roleOf(actor);
    data.push(
      encodeFunctionData({ abi: resolverAbi, functionName: "setAddr", args: [node, addr as Hex] }),
      setText(node, "description", `Credenza ${role} agent (${actor})`),
      setText(node, "url", env("DEMO_URL") ?? "https://github.com/xfajarr/credenza"),
      setText(node, "cds.role", role),
      setText(node, "cds.market", registry),
      setText(node, "cds.hcs-topic", m.topicId ?? ""),
      // ENSIP-26 agent context, ENSIP-25 registry link, ENSIP-31-style payment prefs
      setText(node, "agent-context", `Credenza ${role}. Market ${registry}. Before hiring, read cds.spread (bps, lower = more trusted).`),
      setText(node, `agent-registration[${registry}][${addr}]`, "1"),
      setText(node, "payment", JSON.stringify({ chain: `eip155:${HEDERA_CHAIN_ID}`, asset: "HBAR", scheme: "x402-exact", payTo: addr })),
    );
  }
  const hash = await tx(c, { address: ENS.publicResolver, abi: resolverAbi, functionName: "multicall", args: [data] } as any);
  console.log(`records set for ${Object.keys(m.actors).map(ensName).join(", ")} tx ${hash}`);
}

/** Read live spreads from Hedera and publish them to ENS. Only writes when changed. */
export async function keeperOnce(override?: { market: Hex; actors: Record<string, Hex> }) {
  const c = clients();
  const m = override ?? market();
  const h = hederaClient();
  const data: Hex[] = [];
  for (const actor of PROVIDERS) {
    const node = namehash(ensName(actor));
    const [bps, firstLoss, backing, fails] = (await h.readContract({
      address: m.market, abi: marketAbi, functionName: "getSpread", args: [m.actors[actor]],
    })) as readonly [bigint, bigint, bigint, bigint];
    const current = await c.pub.readContract({ address: ENS.publicResolver, abi: resolverAbi, functionName: "text", args: [node, "cds.spread"] });
    const status = Number(bps) >= PRUNE_BPS ? "pruned" : "active";
    console.log(`${ensName(actor)}: ${bps} bps (firstLoss ${firstLoss}, backing ${backing}, fails ${fails}) ens=${current || "-"} -> ${status}`);
    if (current === String(bps)) continue;
    data.push(setText(node, "cds.spread", String(bps)), setText(node, "cds.status", status), setText(node, "cds.updated", new Date().toISOString()));
  }
  if (!data.length) return console.log("ENS up to date");
  console.log("ENS updated tx", await tx(c, { address: ENS.publicResolver, abi: resolverAbi, functionName: "multicall", args: [data] } as any));
}

/** What a hiring agent does: resolve each provider's spread via ENS (Universal Resolver). */
export async function readSpreads() {
  const { pub } = clients();
  const out = [];
  for (const actor of PROVIDERS) {
    const name = ensName(actor);
    const [spread, status, addr] = await Promise.all([
      pub.getEnsText({ name, key: "cds.spread" }),
      pub.getEnsText({ name, key: "cds.status" }),
      pub.getEnsAddress({ name }),
    ]);
    out.push({ actor, name, addr, spread: spread ? Number(spread) : null, status });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2];
  const loop = process.argv.includes("--loop");
  const read = async () => console.table(await readSpreads());
  const run = { register, records, keeper: keeperOnce, read }[cmd as string];
  if (!run) throw new Error("usage: ens.ts register|records|keeper [--loop]|read");
  do {
    await run();
    if (loop) await sleep(30_000);
  } while (loop);
}
