import type { BotDecision, Job, MarketClient, Spread } from "@credenza/shared";

/** A decision plus the HBAR amount to add, which the HCS message itself does not carry. */
export type PlannedDecision = BotDecision & { amount?: number };

export interface BotInput {
  jobs: Job[];
  spreads: Spread[];
  /** The bot's own backing per provider. */
  backing: Record<string, number>;
  /** The bot's total capital, deployed plus idle. */
  capital: number;
  /** Test-suite hashes of the public canary invoices. */
  canaryHashes: string[];
  now: number;
  /** HBAR added per "add" decision before the exposure cap. */
  step?: number;
}

export const MAX_EXPOSURE = 0.4;
export const DEFAULT_STEP = 5;

const settled = (j: Job) => j.status === "passed" || j.status === "failed";

/** The underwriter's rules, one decision per provider in `spreads`. */
export function decide(input: BotInput): PlannedDecision[] {
  const canaries = new Set(input.canaryHashes.map((h) => h.toLowerCase()));
  const step = input.step ?? DEFAULT_STEP;

  return input.spreads.map(({ provider }) => {
    const history = input.jobs.filter((j) => j.provider === provider && settled(j)).sort((a, b) => a.id - b.id);
    const backing = input.backing[provider] ?? 0;
    const last3 = history.slice(-3);
    const fails = last3.filter((j) => j.status === "failed").length;
    const failedCanary = history.some((j) => j.status === "failed" && canaries.has(j.testHash.toLowerCase()));
    const d = (action: BotDecision["action"], reason: string, amount?: number): PlannedDecision => ({
      t: "decision", provider, action, reason, ts: input.now, ...(amount === undefined ? {} : { amount }),
    });

    const withdrawReason = failedCanary
      ? "failed prompt-injection canary"
      : fails >= 2
        ? `failed ${fails} of its last 3 jobs`
        : undefined;
    if (withdrawReason) {
      return backing > 0 ? d("withdraw", withdrawReason) : d("hold", `${withdrawReason}; no backing left`);
    }

    if (last3.length === 3 && fails === 0) {
      const room = MAX_EXPOSURE * input.capital - backing;
      const amount = Math.min(step, room);
      if (amount > 0) return d("add", `passed 3 jobs in a row; adding ${amount} HBAR`, amount);
      return d("hold", "passed 3 in a row but already at the 40% exposure cap");
    }

    return d("hold", "no rule triggered");
  });
}

export interface DecisionLogger {
  /** Writes one decision (e.g. to HCS); may return a reference such as a sequence number. */
  log(d: BotDecision): Promise<string | void>;
}

export interface BotContext {
  providers: string[];
  capital: number;
  canaryHashes: string[];
  now: () => number;
  step?: number;
}

export interface ExecutedDecision extends PlannedDecision {
  logRef?: string;
}

/**
 * Reads the market, decides, executes withdraw/add through the bot's own client,
 * then logs each decision. The bot is the only underwriter, so a provider's
 * underwriter stake is the bot's backing.
 */
export async function runBot(client: MarketClient, logger: DecisionLogger, ctx: BotContext): Promise<ExecutedDecision[]> {
  const [jobs, spreads] = await Promise.all([
    client.listJobs(),
    Promise.all(ctx.providers.map((p) => client.getSpread(p))),
  ]);
  const backing = Object.fromEntries(spreads.map((s) => [s.provider, s.underwriterStake]));
  const decisions = decide({
    jobs, spreads, backing, capital: ctx.capital, canaryHashes: ctx.canaryHashes, now: ctx.now(), step: ctx.step,
  });

  const out: ExecutedDecision[] = [];
  for (const dec of decisions) {
    if (dec.action === "withdraw") await client.requestWithdraw(dec.provider);
    if (dec.action === "add") await client.stakeUnderwriter(dec.provider, dec.amount!);
    const { t, provider, action, reason, ts } = dec;
    const ref = await logger.log({ t, provider, action, reason, ts });
    out.push(ref ? { ...dec, logRef: ref } : dec);
  }
  return out;
}
