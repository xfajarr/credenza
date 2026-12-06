/**
 * The demo, end to end. MARKET=mock (default) runs it in memory; MARKET=hedera deploys a
 * fresh CredenzaMarket on Hedera testnet, seeds the starting stakes, runs the story
 * on-chain, logs bot decisions to HCS and writes web/public/market.json for the
 * dashboard. Before deploying, stakes left in the previous demo market are reclaimed.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Hex } from "viem";
import {
  ACTORS, FUNDING_TARGET, HASHSCAN, ROOT, actorAddress, actorKey, env, operatorClient, operatorKey, requireEnv, upsertEnv,
} from "./config";
import { HederaMarketClient, publicClient, toTinybars, walletFor } from "./market/hedera";
import { marketAbi, marketBytecode } from "./market/abi";
import { MockMarket } from "./market/mock";
import { HcsDecisionLogger } from "./hcs";
import { runStory, seedStartingState, PROVIDERS, type StoryClients, type StoryRound } from "./story";
import type { DecisionLogger } from "./bot";

const OUT = resolve(ROOT, "web/public/market.json");

function printTrace(trace: StoryRound[]) {
  for (const r of trace) {
    const prices = r.spreads.map((s) => `${s.provider} ${s.bps}bps`).join(", ");
    console.log(`round ${r.round}: prices [${prices}] -> hired ${r.chosen} for ${r.invoiceId}${r.invoiceCanary ? " (canary)" : ""}`);
    console.log(`  job ${r.jobId} ${r.passed ? "PASSED" : "FAILED"} ${r.reasons.join("; ")}${r.txHash ? ` ${HASHSCAN}/transaction/${r.txHash}` : ""}`);
    for (const d of r.decisions) console.log(`  bot ${d.action} ${d.provider}: ${d.reason}${d.logRef ? ` (HCS #${d.logRef})` : ""}`);
    console.log(`  prices after [${r.spreadsAfter.map((s) => `${s.provider} ${s.bps}bps`).join(", ")}]`);
  }
}

async function runMock() {
  const market = new MockMarket({ balances: { ...FUNDING_TARGET } });
  const clients: StoryClients = {
    hirer: market.clientFor("hirer"),
    agentGood: market.clientFor("agent-good"),
    agentBad: market.clientFor("agent-bad"),
    runner: market.clientFor(market.runner),
    bot: market.clientFor("bot"),
  };
  const logger: DecisionLogger = { log: async (d) => void console.log(`  [log] ${JSON.stringify(d)}`) };
  await seedStartingState(clients);
  printTrace(await runStory(clients, logger));
}

function names(): Record<string, Hex> {
  return Object.fromEntries(ACTORS.map((a) => [a, actorAddress(a)]));
}

async function reclaim(address: Hex) {
  const opts = { address, names: names() };
  const bot = new HederaMarketClient(actorKey("bot"), opts);
  for (const p of PROVIDERS) {
    const client = new HederaMarketClient(actorKey(p), opts);
    if ((await bot.getSpread(p)).firstLoss > 0) await client.withdrawFirstLoss().catch(() => {});
    if ((await bot.backingOf(p, bot.account.address)) > 0) await bot.requestWithdraw(p).catch(() => {});
  }
  console.log(`reclaimed stakes from previous market ${address}`);
}

async function deploy(): Promise<Hex> {
  const wallet = walletFor(operatorKey());
  const pub = publicClient();
  const hash = await wallet.deployContract({
    abi: marketAbi,
    bytecode: marketBytecode,
    args: [toTinybars(1), wallet.account.address],
  });
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (!receipt.contractAddress) throw new Error(`deploy ${hash} has no contract address`);
  return receipt.contractAddress;
}

function writeMarketJson(fields: Record<string, unknown>) {
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  const body = { network: "hedera-testnet", updatedAt: new Date().toISOString(), actors: names(), ...fields };
  writeFileSync(OUT, JSON.stringify(body, null, 2) + "\n");
}

async function runHedera() {
  const previous = env("MARKET_ADDRESS") as Hex | undefined;
  if (previous) await reclaim(previous).catch((e) => console.log(`reclaim skipped: ${e.message}`));

  const topicId = requireEnv("HCS_TOPIC_ID");
  const address = await deploy();
  upsertEnv("MARKET_ADDRESS", address);
  console.log(`CredenzaMarket ${address} ${HASHSCAN}/contract/${address}`);
  // Point an open dashboard at the new market now, so it follows the run live.
  const deployedAt = Math.floor(Date.now() / 1000);
  writeMarketJson({ market: address, topicId, deployedAt });

  const opts = { address, names: names() };
  const clients: StoryClients = {
    hirer: new HederaMarketClient(actorKey("hirer"), opts),
    agentGood: new HederaMarketClient(actorKey("agent-good"), opts),
    agentBad: new HederaMarketClient(actorKey("agent-bad"), opts),
    runner: new HederaMarketClient(operatorKey(), opts),
    bot: new HederaMarketClient(actorKey("bot"), opts),
  };

  const { client: hcs } = operatorClient();
  const logger = new HcsDecisionLogger(hcs, topicId);

  await seedStartingState(clients);
  console.log("seeded: agent-bad 20 HBAR first-loss, agent-good 10, bot backs each with 10");
  if (env("SEED_ONLY")) {
    // Hand the fresh market to the Rust agent (agents-rs), which runs the story live.
    const spreads = await Promise.all(PROVIDERS.map((p) => clients.hirer.getSpread(p)));
    writeMarketJson({ market: address, topicId, deployedAt, spreads, jobs: [], decisions: [] });
    console.log(`SEED_ONLY: wrote ${OUT}; run \`cargo run --release -- live\` in agents-rs`);
    hcs.close();
    return;
  }
  // ENS mode: the hirer picks from cds.spread text records on ENSv2 Sepolia, the keeper publishes them.
  const ens = env("ENS_ENABLED") ? await import("./ens") : undefined;
  const ensOpts = ens && {
    publishPrices: () => ens.keeperOnce({ market: address, actors: names() }),
    readPrices: async () => {
      const [fromEns, onchain] = await Promise.all([ens.readSpreads(), Promise.all(PROVIDERS.map((p) => clients.hirer.getSpread(p)))]);
      const active = onchain.filter((s) => fromEns.find((e) => e.actor === s.provider)?.status !== "pruned");
      const pool = active.length ? active : onchain;
      return pool.map((s) => ({ ...s, bps: fromEns.find((e) => e.actor === s.provider)?.spread ?? s.bps }));
    },
  };
  if (ens) console.log("ENS mode: hirer reads cds.spread from", PROVIDERS.map(ens.ensName).join(", "));
  const trace = await runStory(clients, logger, { botCapital: 60, ...ensOpts });
  printTrace(trace);

  const [jobs, spreads] = await Promise.all([
    clients.hirer.listJobs(),
    Promise.all(PROVIDERS.map((p) => clients.hirer.getSpread(p))),
  ]);
  writeMarketJson({ market: address, topicId, deployedAt, spreads, jobs, decisions: logger.sent, trace });
  console.log(`wrote ${OUT}`);
  hcs.close();
}

const mode = env("MARKET") ?? "mock";
(mode === "hedera" ? runHedera() : runMock()).catch((err) => {
  console.error("demo failed:", err?.shortMessage ?? err?.message ?? err);
  if (err?.details) console.error("details:", err.details);
  process.exit(1);
});
