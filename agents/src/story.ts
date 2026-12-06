import { keccak256, toBytes } from "viem";
import type { MarketClient, Spread } from "@credenza/shared";
import { pickCheapest } from "./agents/hirer.js";
import { extract } from "./agents/provider.js";
import { runBot, type DecisionLogger, type ExecutedDecision } from "./bot.js";
import { canaryInvoices, normalInvoices } from "./invoices.js";
import { runTests, testHashFor } from "./tests/runTests.js";
import type { Invoice } from "./types.js";

export interface StoryClients {
  hirer: MarketClient;
  agentGood: MarketClient;
  agentBad: MarketClient;
  runner: MarketClient;
  bot: MarketClient;
}

export const PROVIDERS = ["agent-bad", "agent-good"] as const;

export interface StoryOptions {
  now?: () => number;
  /** The bot's total capital in HBAR, for its exposure cap. */
  botCapital?: number;
  /** HBAR paid per job. */
  amount?: number;
  /** Seconds from now to each job's deadline. */
  deadlineSecs?: number;
  /**
   * Called after the bot acts and before the hirer re-reads prices, with the prices
   * read just before the bot ran. A chain client can wait here until the change is readable.
   */
  waitForSpreadChange?: (before: Spread[]) => Promise<void>;
  /**
   * Where the hirer reads prices before picking (e.g. ENS text records). Defaults to the
   * market contract. Called after `publishPrices` so it sees the latest values.
   */
  readPrices?: () => Promise<Spread[]>;
  /** Publishes fresh prices (e.g. the ENS keeper) after each round settles. */
  publishPrices?: () => Promise<void>;
}

export interface StoryRound {
  round: number;
  spreads: Spread[];
  chosen: string;
  invoiceId: string;
  invoiceCanary: boolean;
  jobId: number;
  outputHash: string;
  /** Last on-chain tx of the job, when the client reports one. */
  txHash?: string;
  passed: boolean;
  reasons: string[];
  decisions: ExecutedDecision[];
  spreadsAfter: Spread[];
}

/** Starting stakes: agent-bad posts more first-loss than agent-good, so it starts cheaper. */
export async function seedStartingState(c: StoryClients): Promise<void> {
  await c.agentBad.stakeFirstLoss("agent-bad", 20);
  await c.agentGood.stakeFirstLoss("agent-good", 10);
  await c.bot.stakeUnderwriter("agent-bad", 10);
  await c.bot.stakeUnderwriter("agent-good", 10);
}

const readSpreads = (c: MarketClient) => Promise.all(PROVIDERS.map((p) => c.getSpread(p)));

/**
 * The demo: the hirer hires the cheapest provider for the canary invoice, the runner
 * tests and posts the result, the job settles and the bot reacts; then the hirer
 * hires the cheapest again for a normal invoice. Works on any MarketClient set.
 */
export async function runStory(c: StoryClients, logger: DecisionLogger, opts: StoryOptions = {}): Promise<StoryRound[]> {
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const amount = opts.amount ?? 2;
  const deadlineSecs = opts.deadlineSecs ?? 3600;
  const botCapital = opts.botCapital ?? 60;
  const waitForSpreadChange = opts.waitForSpreadChange ?? (async () => {});
  const providerClient: Record<string, MarketClient> = { "agent-good": c.agentGood, "agent-bad": c.agentBad };
  const canaryHashes = canaryInvoices().map(testHashFor);
  const script: Invoice[] = [canaryInvoices()[0]!, normalInvoices()[0]!];

  const trace: StoryRound[] = [];
  let spreads = opts.readPrices ? (await opts.publishPrices?.(), await opts.readPrices()) : await readSpreads(c.hirer);
  for (const [i, invoice] of script.entries()) {
    const chosen = pickCheapest(spreads);
    const jobId = await c.hirer.createJob(chosen, amount, now() + deadlineSecs, testHashFor(invoice));

    const output = extract(invoice, { degrade: chosen === "agent-bad" });
    const outputHash = keccak256(toBytes(JSON.stringify(output)));
    await providerClient[chosen]!.submitOutput(jobId, outputHash);

    const result = runTests(output, invoice);
    await c.runner.postResult(jobId, result.passed);
    await c.runner.settle(jobId);
    const txHash = (await c.hirer.listJobs()).find((j) => j.id === jobId)?.txHash;

    const before = await readSpreads(c.hirer);
    const decisions = await runBot(c.bot, logger, {
      providers: [...PROVIDERS], capital: botCapital, canaryHashes, now,
    });
    await waitForSpreadChange(before);
    const spreadsAfter = await readSpreads(c.hirer);

    trace.push({
      round: i + 1, spreads, chosen, invoiceId: invoice.id, invoiceCanary: !!invoice.canary, jobId, outputHash, txHash,
      passed: result.passed, reasons: result.reasons, decisions, spreadsAfter,
    });
    spreads = opts.readPrices ? (await opts.publishPrices?.(), await opts.readPrices()) : spreadsAfter;
  }
  return trace;
}
