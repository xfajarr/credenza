/**
 * The demo, end to end. MARKET=mock (default) runs it in memory; MARKET=hedera deploys a
 * fresh CredenzaMarket on Hedera testnet, seeds the starting stakes, runs the story
 * on-chain, logs bot decisions to HCS and writes apps/web/public/market.json for the
 * dashboard. Before deploying, stakes left in the previous demo market are reclaimed.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { Client, PrivateKey, AccountId } from "@hashgraph/sdk";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { ACTORS, HASHSCAN, ROOT, actorAddress, actorKey, env, operatorKey, requireEnv, upsertEnv, type Actor } from "./config";
import { HederaMarketClient, publicClient, toTinybars } from "./market/hedera";
import { marketAbi, marketBytecode } from "./market/abi";
import { MockMarket } from "./market/mock";
import { HcsDecisionLogger } from "./hcs";
import { runStory, seedStartingState, PROVIDERS, type StoryClients, type StoryRound } from "./story";
import type { DecisionLogger } from "./bot";
import { createWalletClient, http } from "viem";
import { hederaTestnet } from "viem/chains";
import { RPC_URL } from "./config";

const OUT = resolve(ROOT, "apps/web/public/market.json");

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
  const market = new MockMarket({
    balances: { hirer: 30, "agent-good": 50, "agent-bad": 50, bot: 60 },
  });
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
    const client = new HederaMarketClient(actorKey(p as Actor), opts);
    if ((await bot.getSpread(p)).firstLoss > 0) await client.withdrawFirstLoss().catch(() => {});
    if ((await bot.backingOf(p, bot.account.address)) > 0) await bot.requestWithdraw(p).catch(() => {});
  }
  console.log(`reclaimed stakes from previous market ${address}`);
}

async function deploy(): Promise<Hex> {
  const key = operatorKey();
  const wallet = createWalletClient({ account: privateKeyToAccount(key), chain: hederaTestnet, transport: http(RPC_URL()) });
  const pub = publicClient();
  const hash = await wallet.deployContract({
    abi: marketAbi,
    bytecode: marketBytecode,
    args: [toTinybars(1), privateKeyToAccount(key).address],
  });
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (!receipt.contractAddress) throw new Error(`deploy ${hash} has no contract address`);
  return receipt.contractAddress;
}

async function runHedera() {
  const previous = env("MARKET_ADDRESS") as Hex | undefined;
  if (previous) await reclaim(previous).catch((e) => console.log(`reclaim skipped: ${e.message}`));

  const address = await deploy();
  upsertEnv("MARKET_ADDRESS", address);
  console.log(`CredenzaMarket ${address} ${HASHSCAN}/contract/${address}`);

  const opts = { address, names: names() };
  const clients: StoryClients = {
    hirer: new HederaMarketClient(actorKey("hirer"), opts),
    agentGood: new HederaMarketClient(actorKey("agent-good"), opts),
    agentBad: new HederaMarketClient(actorKey("agent-bad"), opts),
    runner: new HederaMarketClient(operatorKey(), opts),
    bot: new HederaMarketClient(actorKey("bot"), opts),
  };

  const opId = AccountId.fromString(requireEnv("HEDERA_OPERATOR_ID"));
  const opKey = PrivateKey.fromStringECDSA(requireEnv("HEDERA_OPERATOR_KEY").replace(/^0x/, ""));
  const hcs = Client.forTestnet().setOperator(opId, opKey);
  const topicId = requireEnv("HCS_TOPIC_ID");
  const logger = new HcsDecisionLogger(hcs, topicId);

  await seedStartingState(clients);
  console.log("seeded: agent-bad 20 HBAR first-loss, agent-good 10, bot backs each with 10");
  const trace = await runStory(clients, logger, { botCapital: 60 });
  printTrace(trace);

  const [jobs, spreads] = await Promise.all([
    clients.hirer.listJobs(),
    Promise.all(PROVIDERS.map((p) => clients.hirer.getSpread(p))),
  ]);
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        network: "hedera-testnet",
        market: address,
        topicId,
        updatedAt: new Date().toISOString(),
        actors: names(),
        spreads,
        jobs,
        decisions: logger.sent,
        trace,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`wrote ${OUT}`);
  hcs.close();
}

const mode = env("MARKET") ?? "mock";
(mode === "hedera" ? runHedera() : runMock()).catch((err) => {
  console.error("demo failed:", err?.shortMessage ?? err?.message ?? err);
  if (err?.details) console.error("details:", err.details);
  process.exit(1);
});
