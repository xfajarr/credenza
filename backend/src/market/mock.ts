import type { Job, MarketClient, Spread } from "@credenza/shared";

/** Minimum time between job creation and its deadline. */
export const MIN_DEADLINE_SECS = 300;
/** Maximum time between job creation and its deadline: bounds how long a job locks stakes. */
export const MAX_DEADLINE_SECS = 86_400;
/** Underwriters per provider, and the smallest stake that joins the list (HBAR). */
export const MAX_UNDERWRITERS = 20;
export const MIN_UNDERWRITER_STAKE = 1;

interface MockJob extends Job {
  outputHash?: string;
  resultPosted: boolean;
  settled: boolean;
}

interface Pool {
  firstLoss: number;
  backing: Map<string, number>;
  /** Outcomes of the provider's runner-posted results, newest last (true = failed). */
  ring: boolean[];
  /** Unsettled jobs; while any is open the provider's stakes are locked. */
  openJobs: number;
}

export interface MockMarketOptions {
  runner?: string;
  now?: () => number;
  balances?: Record<string, number>;
}

/**
 * In-memory market with the same spread, premium and compensation rules as
 * CredenzaMarket. Amounts are HBAR numbers. Every actor gets its own client.
 */
export class MockMarket {
  readonly runner: string;
  private readonly now: () => number;
  private readonly balances = new Map<string, number>();
  private readonly pools = new Map<string, Pool>();
  private readonly jobs: MockJob[] = [];

  constructor(opts: MockMarketOptions = {}) {
    this.runner = opts.runner ?? "runner";
    this.now = opts.now ?? (() => Math.floor(Date.now() / 1000));
    for (const [a, b] of Object.entries(opts.balances ?? {})) this.balances.set(a, b);
  }

  balanceOf(actor: string): number {
    return this.balances.get(actor) ?? 0;
  }

  firstLossOf(provider: string): number {
    return this.pool(provider).firstLoss;
  }

  backingOf(provider: string, underwriter: string): number {
    return this.pool(provider).backing.get(underwriter) ?? 0;
  }

  spreadOf(provider: string): Spread {
    const p = this.pool(provider);
    const totalBacking = sum(p.backing.values());
    const recentFails = p.ring.slice(-3).filter(Boolean).length;
    const bps =
      300 - Math.min(Math.floor(p.firstLoss) * 5, 200) + 400 * recentFails + (totalBacking === 0 ? 500 : 0);
    return { provider, bps, firstLoss: p.firstLoss, underwriterStake: totalBacking, recentFails };
  }

  clientFor(actor: string): MarketClient {
    return {
      createJob: async (provider, amount, deadline, testHash) => this.createJob(actor, provider, amount, deadline, testHash),
      submitOutput: async (jobId, outputHash) => this.submitOutput(actor, jobId, outputHash),
      postResult: async (jobId, passed) => this.postResult(actor, jobId, passed),
      settle: async (jobId) => this.settle(jobId),
      stakeFirstLoss: async (provider, amount) => this.stakeFirstLoss(actor, provider, amount),
      stakeUnderwriter: async (provider, amount) => this.stakeUnderwriter(actor, provider, amount),
      requestWithdraw: async (provider) => this.requestWithdraw(actor, provider),
      getSpread: async (provider) => this.spreadOf(provider),
      listJobs: async () =>
        this.jobs.map(({ id, hirer, provider, amount, deadline, testHash, status }) => ({
          id, hirer, provider, amount, deadline, testHash, status,
        })),
    };
  }

  private pool(provider: string): Pool {
    let p = this.pools.get(provider);
    if (!p) {
      p = { firstLoss: 0, backing: new Map(), ring: [], openJobs: 0 };
      this.pools.set(provider, p);
    }
    return p;
  }

  private debit(actor: string, amount: number) {
    if (!(amount > 0)) throw new Error("amount must be positive");
    if (this.balanceOf(actor) < amount) throw new Error(`${actor} has insufficient balance`);
    this.balances.set(actor, this.balanceOf(actor) - amount);
  }

  private credit(actor: string, amount: number) {
    this.balances.set(actor, this.balanceOf(actor) + amount);
  }

  private job(id: number): MockJob {
    const j = this.jobs[id];
    if (!j) throw new Error(`no job ${id}`);
    return j;
  }

  private createJob(hirer: string, provider: string, amount: number, deadline: number, testHash: string): number {
    if (hirer === provider) throw new Error("a hirer cannot hire itself");
    if (deadline < this.now() + MIN_DEADLINE_SECS) throw new Error("deadline must be at least 5 minutes ahead");
    if (deadline > this.now() + MAX_DEADLINE_SECS) throw new Error("deadline must be at most 1 day ahead");
    this.debit(hirer, amount);
    this.pool(provider).openJobs += 1;
    const id = this.jobs.length;
    this.jobs.push({ id, hirer, provider, amount, deadline, testHash, status: "open", resultPosted: false, settled: false });
    return id;
  }

  private submitOutput(actor: string, jobId: number, outputHash: string) {
    const j = this.job(jobId);
    if (actor !== j.provider) throw new Error("only the provider can submit output");
    if (j.status !== "open" || j.settled) throw new Error("job is not open");
    j.outputHash = outputHash;
    j.status = "submitted";
  }

  private postResult(actor: string, jobId: number, passed: boolean) {
    const j = this.job(jobId);
    if (actor !== this.runner) throw new Error("only the runner can post a result");
    if (j.status !== "submitted" || j.settled) throw new Error("job is not awaiting a result");
    j.resultPosted = true;
    j.status = passed ? "passed" : "failed";
    this.pool(j.provider).ring.push(!passed);
  }

  private settle(jobId: number) {
    const j = this.job(jobId);
    if (j.settled) throw new Error("job already settled");
    if (!j.resultPosted) {
      if (this.now() <= j.deadline) throw new Error("job has no result and is not past its deadline");
      // Expired: refund only. The public status is left as it was; there is no "expired" status.
      j.settled = true;
      this.pool(j.provider).openJobs -= 1;
      this.credit(j.hirer, j.amount);
      return;
    }
    j.settled = true;
    const pool = this.pool(j.provider);
    pool.openJobs -= 1;
    const totalBacking = sum(pool.backing.values());

    if (j.status === "passed") {
      const premium = totalBacking > 0 ? (j.amount * this.spreadOf(j.provider).bps) / 10000 : 0;
      for (const [u, b] of pool.backing) pool.backing.set(u, b + (premium * b) / totalBacking);
      this.credit(j.provider, j.amount - premium);
      return;
    }

    this.credit(j.hirer, j.amount);
    const compensation = Math.min(j.amount, pool.firstLoss + totalBacking);
    const fromFirstLoss = Math.min(compensation, pool.firstLoss);
    pool.firstLoss -= fromFirstLoss;
    const rest = compensation - fromFirstLoss;
    if (rest > 0) {
      for (const [u, b] of pool.backing) pool.backing.set(u, b - (rest * b) / totalBacking);
    }
    this.credit(j.hirer, compensation);
  }

  private stakeFirstLoss(actor: string, provider: string, amount: number) {
    if (actor !== provider) throw new Error("only the provider can stake its own first-loss");
    this.debit(actor, amount);
    this.pool(provider).firstLoss += amount;
  }

  private stakeUnderwriter(actor: string, provider: string, amount: number) {
    const p = this.pool(provider);
    if (p.openJobs > 0) throw new Error("stakes are locked while a job is open");
    if (!p.backing.has(actor)) {
      if (amount < MIN_UNDERWRITER_STAKE) throw new Error("underwriter stake below the minimum");
      if (p.backing.size >= MAX_UNDERWRITERS) throw new Error("too many underwriters");
    }
    this.debit(actor, amount);
    p.backing.set(actor, (p.backing.get(actor) ?? 0) + amount);
  }

  private requestWithdraw(actor: string, provider: string) {
    const p = this.pool(provider);
    if (p.openJobs > 0) throw new Error("stakes are locked while a job is open");
    const b = p.backing.get(actor) ?? 0;
    if (!(b > 0)) throw new Error("nothing to withdraw");
    p.backing.delete(actor);
    this.credit(actor, b);
  }
}

function sum(xs: Iterable<number>): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}
