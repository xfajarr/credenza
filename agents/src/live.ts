// Always-on agents for the live demo: the underwriter bot re-evaluates the market and the
// ENS keeper republishes spreads, every LIVE_INTERVAL seconds (default 30).
//
//   tsx src/live.ts            # bot + keeper loop against web/public/market.json
//   tsx src/live.ts --once
//
// Needs in .env: BOT_KEY, HEDERA_OPERATOR_ID/KEY (HCS log), HCS_TOPIC_ID, RUNNER_PRIVATE_KEY (ENS keeper).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Hex } from "viem";
import { ROOT, actorKey, env, operatorClient, requireEnv } from "./config";
import { HederaMarketClient } from "./market/hedera";
import { HcsDecisionLogger } from "./hcs";
import { runBot, type DecisionLogger } from "./bot";
import { PROVIDERS } from "./story";
import { canaryInvoices } from "./invoices";
import { testHashFor } from "./tests/runTests";
import { keeperOnce } from "./ens";

const market = () => JSON.parse(readFileSync(resolve(ROOT, "web/public/market.json"), "utf8")) as {
  market: Hex; actors: Record<string, Hex>; topicId?: string;
};
const interval = Number(env("LIVE_INTERVAL") ?? 30) * 1000;
const once = process.argv.includes("--once");
const stamp = () => new Date().toISOString().slice(11, 19);

async function tick(logger: DecisionLogger) {
  const m = market(); // re-read: a new demo run may have deployed a fresh market
  const bot = new HederaMarketClient(actorKey("bot"), { address: m.market, names: m.actors });
  const decisions = await runBot(bot, logger, {
    providers: [...PROVIDERS],
    capital: Number(env("BOT_CAPITAL") ?? 60),
    canaryHashes: canaryInvoices().map(testHashFor),
    now: () => Math.floor(Date.now() / 1000),
  });
  console.log(`[${stamp()}] bot: ${decisions.length ? decisions.map((d) => `${d.action} ${d.provider} (${d.reason})`).join("; ") : "hold"}`);
  if (env("ENS_KEEPER_KEY") || env("RUNNER_PRIVATE_KEY")) await keeperOnce({ market: m.market, actors: m.actors });
}

const { client } = operatorClient();
const logger = new HcsDecisionLogger(client, requireEnv("HCS_TOPIC_ID"));
console.log(`live agents on ${market().market}, every ${interval / 1000}s`);
do {
  await tick(logger).catch((e) => console.error(`[${stamp()}] tick failed: ${e.shortMessage ?? e.message}`));
  if (!once) await new Promise((r) => setTimeout(r, interval));
} while (!once);
process.exit(0);
