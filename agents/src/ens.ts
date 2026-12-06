// ENS (Sepolia) integration: agent identities as subnames + live spread in text records.
//
//   tsx src/ens.ts register     # one-time: register parent .eth name (commit/reveal, ~70s)
//   tsx src/ens.ts subnames     # one-time: <actor>.<parent> subnames with static agent records
//   tsx src/ens.ts keeper       # read spreads from Hedera, write cds.spread (+ prune weak agents)
//   tsx src/ens.ts keeper --loop
//   tsx src/ens.ts read         # resolve records back (what a hiring agent sees)
//
// Env: SEPOLIA_RPC_URL, ENS_OWNER_KEY (falls back to DEPLOYER_PRIVATE_KEY), ENS_PARENT_NAME.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient, createWalletClient, encodeFunctionData, http, labelhash, namehash,
  parseAbi, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { ROOT, env, hex } from "./config";
import { marketAbi } from "./market/abi";
import { publicClient as hederaClient } from "./market/hedera";

// ENS v1 deployment on Sepolia (verified on-chain: all have code).
const CONTROLLER = "0xfb3cE5D01e0f33f41DbB39035dB9745962F1f968";
const RESOLVER = "0xE99638b40E4Fff0129D56f03b55b6bbC4BBE49b5";

const controllerAbi = parseAbi([
  "function rentPrice(string name, uint256 duration) view returns ((uint256 base, uint256 premium))",
  "function available(string name) view returns (bool)",
  // 2025 controller: Registration struct (label, owner, duration, secret, resolver, data, reverseRecord, referrer)
  "function makeCommitment((string label, address owner, uint256 duration, bytes32 secret, address resolver, bytes[] data, uint8 reverseRecord, bytes32 referrer) r) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register((string label, address owner, uint256 duration, bytes32 secret, address resolver, bytes[] data, uint8 reverseRecord, bytes32 referrer) r) payable",
]);
const REGISTRY = "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e";
const registryAbi = parseAbi([
  "function setSubnodeRecord(bytes32 node, bytes32 label, address owner, address resolver, uint64 ttl)",
  "function owner(bytes32 node) view returns (address)",
]);
const resolverAbi = parseAbi([
  "function setText(bytes32 node, string key, string value)",
  "function text(bytes32 node, string key) view returns (string)",
  "function setAddr(bytes32 node, address a)",
  "function multicall(bytes[] data) returns (bytes[])",
]);

const HEDERA_CHAIN_ID = 296;
/** Spread at/above this (bps) marks the agent as pruned: hiring agents skip it. */
export const PRUNE_BPS = 1000;

const market = () => JSON.parse(readFileSync(resolve(ROOT, "web/public/market.json"), "utf8"));
const parent = () => normalize(env("ENS_PARENT_NAME") ?? "credenza-cds.eth");
const ownerKey = () => hex(env("ENS_OWNER_KEY") ?? env("DEPLOYER_PRIVATE_KEY") ?? "");
const rpc = () => env("SEPOLIA_RPC_URL") ?? "https://ethereum-sepolia-rpc.publicnode.com";

function clients() {
  const account = privateKeyToAccount(ownerKey());
  const transport = http(rpc(), { retryCount: 4, timeout: 30_000 });
  return {
    account,
    pub: createPublicClient({ chain: sepolia, transport }),
    wallet: createWalletClient({ chain: sepolia, transport, account }),
  };
}

const setText = (node: Hex, key: string, value: string) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [node, key, value] });

/** Providers are the agents the market prices. */
const PROVIDERS = ["agent-good", "agent-bad"] as const;

async function register() {
  const { pub, wallet, account } = clients();
  const name = parent().replace(/\.eth$/, "");
  if (!(await pub.readContract({ address: CONTROLLER, abi: controllerAbi, functionName: "available", args: [name] })))
    return console.log(`${name}.eth not available (already ours?), skipping`);
  const duration = 365n * 24n * 3600n;
  const secret = hex(Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex"));
  const reg = { label: name, owner: account.address, duration, secret, resolver: RESOLVER, data: [] as Hex[], reverseRecord: 0, referrer: ("0x" + "0".repeat(64)) as Hex };
  const args = [reg] as const;
  const commitment = await pub.readContract({ address: CONTROLLER, abi: controllerAbi, functionName: "makeCommitment", args });
  await pub.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: CONTROLLER, abi: controllerAbi, functionName: "commit", args: [commitment] }) });
  console.log("committed, waiting 65s for min commitment age");
  await new Promise((r) => setTimeout(r, 65_000));
  const price = await pub.readContract({ address: CONTROLLER, abi: controllerAbi, functionName: "rentPrice", args: [name, duration] });
  const value = ((price.base + price.premium) * 110n) / 100n;
  const hash = await wallet.writeContract({ address: CONTROLLER, abi: controllerAbi, functionName: "register", args, value });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`registered ${name}.eth tx ${hash}`);
}

async function subnames() {
  const { pub, wallet, account } = clients();
  const m = market();
  const p = parent();
  const parentNode = namehash(p);
  const regOwner = await pub.readContract({ address: REGISTRY, abi: registryAbi, functionName: "owner", args: [parentNode] });
  if (regOwner.toLowerCase() !== account.address.toLowerCase()) throw new Error(`${p} registry owner is ${regOwner}, not us`);
  // parent records: where the market lives
  const parentData = [
    setText(parentNode, "description", "Credenza Agent CDS: price of failure protection = agent trust score"),
    setText(parentNode, "url", env("DEMO_URL") ?? "https://github.com/xfajarr/credenza"),
    setText(parentNode, "cds.market", `eip155:${HEDERA_CHAIN_ID}:${m.market}`),
    setText(parentNode, "cds.hcs-topic", m.topicId ?? ""),
  ];
  await send(pub, wallet, parentData);
  for (const actor of Object.keys(m.actors)) {
    const node = namehash(`${actor}.${p}`);
    const hash = await wallet.writeContract({
      address: REGISTRY, abi: registryAbi, functionName: "setSubnodeRecord",
      args: [parentNode, labelhash(actor), account.address, RESOLVER, 0n],
    });
    await pub.waitForTransactionReceipt({ hash });
    const role = PROVIDERS.includes(actor as any) ? "provider" : actor === "bot" ? "underwriter" : "hirer";
    await send(pub, wallet, [
      encodeFunctionData({ abi: resolverAbi, functionName: "setAddr", args: [node, m.actors[actor]] }),
      setText(node, "description", `Credenza ${role} agent`),
      setText(node, "cds.role", role),
      // ENSIP-26 agent context, ENSIP-25 registry link, ENSIP-31-style payment prefs
      setText(node, "agent-context", `Credenza ${role}. Hire via ${m.market} on Hedera testnet; check cds.spread first.`),
      setText(node, `agent-registration[eip155:${HEDERA_CHAIN_ID}:${m.market}][${m.actors[actor]}]`, "1"),
      setText(node, "payment", JSON.stringify({ chain: `eip155:${HEDERA_CHAIN_ID}`, asset: "HBAR", scheme: "x402-exact", payTo: m.actors[actor] })),
    ]);
    console.log(`set ${actor}.${p}`);
  }
}

async function send(pub: ReturnType<typeof clients>["pub"], wallet: ReturnType<typeof clients>["wallet"], data: Hex[]) {
  const hash = await wallet.writeContract({ address: RESOLVER, abi: resolverAbi, functionName: "multicall", args: [data] });
  await pub.waitForTransactionReceipt({ hash });
  return hash;
}

/** Read live spreads from Hedera and publish them to ENS. Only writes when changed. */
export async function keeperOnce() {
  const { pub, wallet } = clients();
  const m = market();
  const h = hederaClient();
  const p = parent();
  const data: Hex[] = [];
  for (const actor of PROVIDERS) {
    const node = namehash(`${actor}.${p}`);
    const [bps, firstLoss, backing, fails] = (await h.readContract({
      address: m.market, abi: marketAbi, functionName: "getSpread", args: [m.actors[actor]],
    })) as readonly [bigint, bigint, bigint, bigint];
    const current = await pub.readContract({ address: RESOLVER, abi: resolverAbi, functionName: "text", args: [node, "cds.spread"] });
    const status = Number(bps) >= PRUNE_BPS ? "pruned" : "active";
    console.log(`${actor}: ${bps} bps (firstLoss ${firstLoss}, backing ${backing}, fails ${fails}) ens=${current || "-"} -> ${status}`);
    if (current === String(bps)) continue;
    data.push(setText(node, "cds.spread", String(bps)), setText(node, "cds.status", status), setText(node, "cds.updated", new Date().toISOString()));
  }
  if (!data.length) return console.log("ENS up to date");
  console.log("ENS updated tx", await send(pub, wallet, data));
}

async function read() {
  const { pub } = clients();
  for (const actor of PROVIDERS) {
    const name = `${actor}.${parent()}`;
    const [spread, status, addr] = await Promise.all([
      pub.getEnsText({ name, key: "cds.spread" }),
      pub.getEnsText({ name, key: "cds.status" }),
      pub.getEnsAddress({ name }),
    ]);
    console.log(`${name} -> ${addr} spread=${spread} status=${status}`);
  }
}

const cmd = process.argv[2];
const loop = process.argv.includes("--loop");
if (import.meta.url === `file://${process.argv[1]}`) {
  const run = { register, subnames, keeper: keeperOnce, read }[cmd as string];
  if (!run) throw new Error("usage: ens.ts register|subnames|keeper [--loop]|read");
  do {
    await run();
    if (loop) await new Promise((r) => setTimeout(r, 30_000));
  } while (loop);
}

export { labelhash };
