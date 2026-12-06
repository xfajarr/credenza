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
  createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, keccak256, labelhash, namehash,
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
  publicResolver: "0xdc4a563d00f5c3012b699794eb9e13a561be386f", // PublicResolverV2 (only used at registration)
  ethRegistry: "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4",
  verifiableFactory: "0xda70306c98e97ece36f997a21368e53298572991",
  permissionedResolverImpl: "0x115eb53f0c60696633855f90b138178fb40b2b2c",
  mockUsdc: "0x240b0316df57887dbbe58b586508b19e633a14aa", // registrar payment token, open mint
} as const;

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
]);
// ENSv2 PermissionedResolver: records keyed by DNS-encoded name, Enhanced Access Control per text key.
const resolverAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants, bytes[] calls)",
  "function setText(bytes name, string key, string value)",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function text(bytes32 node, string key) view returns (string)",
  "function multicall(bytes[] data) returns (bytes[])",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
]);
const factoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "function predictProxyAddress(address deployer, uint256 salt) view returns (address)",
]);
const ethRegistryAbi = parseAbi([
  "function setResolver(uint256 anyId, address resolver)",
  "function getResolver(string label) view returns (address)",
]);
/** Every role + admin nybble: the owner can set any record and delegate any key. */
const ALL_ROLES = Array.from({ length: 64 }, (_, i) => 1n << BigInt(4 * i)).reduce((a, b) => a | b, 0n);
/** The only key the keeper may write (Enhanced Access Control, scoped to one text key). */
export const SPREAD_KEY = "cds.spread";
const RESOLVER_SALT = BigInt(keccak256(toHex("credenza-cds-resolver-v1")));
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

/** DNS wire-format name, as the ENSv2 PermissionedResolver expects. */
export const dnsName = (name: string): Hex =>
  toHex(new Uint8Array([...name.split(".").flatMap((l) => [l.length, ...new TextEncoder().encode(l)]), 0]));

const keeperKey = () => hex(env("ENS_KEEPER_KEY") ?? env("RUNNER_PRIVATE_KEY") ?? "");

/** Our PermissionedResolver proxy (deterministic per owner + salt). */
async function resolverAddress(c: Clients): Promise<Hex> {
  return c.pub.readContract({ address: ENS.verifiableFactory, abi: factoryAbi, functionName: "predictProxyAddress", args: [c.account.address, RESOLVER_SALT] });
}

/**
 * One-time: deploy a PermissionedResolver (ENSv2) owned by us, point every agent name at it,
 * write the static agent records, and grant the keeper ROLE_SET_TEXT on `cds.spread` only.
 */
async function records() {
  const c = clients();
  const m = market();
  const resolver = await resolverAddress(c);
  if (((await c.pub.getCode({ address: resolver }))?.length ?? 0) <= 2) {
    const init = encodeFunctionData({ abi: resolverAbi, functionName: "initialize", args: [[{ account: c.account.address, roleBitmap: ALL_ROLES }], []] });
    await tx(c, { address: ENS.verifiableFactory, abi: factoryAbi, functionName: "deployProxy", args: [ENS.permissionedResolverImpl, RESOLVER_SALT, init] } as any);
    console.log(`PermissionedResolver deployed at ${resolver}`);
  }
  for (const actor of Object.keys(m.actors)) {
    const label = ensName(actor).replace(/\.eth$/, "");
    const cur = await c.pub.readContract({ address: ENS.ethRegistry, abi: ethRegistryAbi, functionName: "getResolver", args: [label] });
    if (cur.toLowerCase() !== resolver.toLowerCase())
      await tx(c, { address: ENS.ethRegistry, abi: ethRegistryAbi, functionName: "setResolver", args: [BigInt(labelhash(label)), resolver] } as any);
  }
  const registry = `eip155:${HEDERA_CHAIN_ID}:${m.market}`;
  const data: Hex[] = [];
  for (const [actor, addr] of Object.entries<string>(m.actors)) {
    const n = dnsName(ensName(actor));
    const t = (key: string, value: string) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [n, key, value] });
    const role = roleOf(actor);
    data.push(
      encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [n, 60n, addr as Hex] }),
      t("description", `Credenza ${role} agent (${actor})`),
      t("url", env("DEMO_URL") ?? "https://github.com/xfajarr/credenza"),
      t("cds.role", role),
      t("cds.market", registry),
      t("cds.hcs-topic", m.topicId ?? ""),
      // ENSIP-26 agent context, ENSIP-25 registry link, ENSIP-31-style payment prefs
      t("agent-context", `Credenza ${role}. Market ${registry}. Before hiring, read ${SPREAD_KEY} (bps, lower = more trusted; >= ${PRUNE_BPS} = pruned).`),
      t(`agent-registration[${registry}][${addr}]`, "1"),
      t("payment", JSON.stringify({ chain: `eip155:${HEDERA_CHAIN_ID}`, asset: "HBAR", scheme: "x402-exact", payTo: addr })),
    );
  }
  console.log(`records tx ${await tx(c, { address: resolver, abi: resolverAbi, functionName: "multicall", args: [data] } as any)}`);
  // Enhanced Access Control: keeper may write cds.spread on any of our names, nothing else.
  const keeper = privateKeyToAccount(keeperKey()).address;
  const setter = encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dnsName(ensName(PROVIDERS[0])), SPREAD_KEY, ""] });
  console.log(`keeper ${keeper} granted ROLE_SET_TEXT on "${SPREAD_KEY}" tx ${await tx(c, { address: resolver, abi: resolverAbi, functionName: "grantSetterRoles", args: [setter, keeper] } as any)}`);
}

/** Read live spreads from Hedera and publish them to ENS as the scoped keeper. Only writes when changed. */
export async function keeperOnce(override?: { market: Hex; actors: Record<string, Hex> }) {
  const owner = clients();
  const resolver = await resolverAddress(owner);
  const account = privateKeyToAccount(keeperKey());
  const k: Clients = { ...owner, account, wallet: createWalletClient({ chain: sepolia, transport: http(rpc(), { retryCount: 4, timeout: 30_000 }), account }) };
  const m = override ?? market();
  const h = hederaClient();
  const data: Hex[] = [];
  for (const actor of PROVIDERS) {
    const [bps, firstLoss, backing, fails] = (await h.readContract({
      address: m.market, abi: marketAbi, functionName: "getSpread", args: [m.actors[actor]],
    })) as readonly [bigint, bigint, bigint, bigint];
    const current = await k.pub.readContract({ address: resolver, abi: resolverAbi, functionName: "text", args: [namehash(ensName(actor)), SPREAD_KEY] });
    console.log(`${ensName(actor)}: ${bps} bps (firstLoss ${firstLoss}, backing ${backing}, fails ${fails}) ens=${current || "-"}`);
    if (current !== String(bps))
      data.push(encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dnsName(ensName(actor)), SPREAD_KEY, String(bps)] }));
  }
  if (!data.length) return console.log("ENS up to date");
  console.log("ENS updated by keeper, tx", await tx(k, { address: resolver, abi: resolverAbi, functionName: "multicall", args: [data] } as any));
}

/** What a hiring agent does: resolve each provider's spread via ENS (Universal Resolver). */
export async function readSpreads() {
  const { pub } = clients();
  const out = [];
  for (const actor of PROVIDERS) {
    const name = ensName(actor);
    const [spread, addr] = await Promise.all([
      pub.getEnsText({ name, key: SPREAD_KEY }),
      pub.getEnsAddress({ name }),
    ]);
    const bps = spread ? Number(spread) : null;
    // no published spread = untrusted (sybil rule); >= PRUNE_BPS = pruned from the fleet
    const status = bps === null || bps >= PRUNE_BPS ? "pruned" : "active";
    out.push({ actor, name, addr, spread: bps, status });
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
