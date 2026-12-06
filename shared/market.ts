// Shared interface for every part of Credenza (contracts, backend, agents, web).
// Locked at 01:00 WIB, 6 Dec. Change it only after telling the whole team.
// Event and field names must match CredenzaMarket.sol exactly.

export type JobStatus = "open" | "submitted" | "passed" | "failed";

export interface Job {
  id: number;
  hirer: string;
  provider: string;
  amount: number;
  deadline: number; // unix seconds
  testHash: string;
  status: JobStatus;
  txHash?: string; // last on-chain tx for this job, for the HashScan link
}

export interface Spread {
  provider: string;
  bps: number; // price of cover, basis points
  firstLoss: number; // provider's own stake
  underwriterStake: number;
  recentFails: number;
}

export interface MarketClient {
  createJob(provider: string, amount: number, deadline: number, testHash: string): Promise<number>;
  submitOutput(jobId: number, outputHash: string): Promise<void>;
  postResult(jobId: number, passed: boolean): Promise<void>; // runner
  settle(jobId: number): Promise<void>;
  stakeFirstLoss(provider: string, amount: number): Promise<void>;
  stakeUnderwriter(provider: string, amount: number): Promise<void>;
  requestWithdraw(provider: string): Promise<void>;
  getSpread(provider: string): Promise<Spread>;
  listJobs(): Promise<Job[]>;
}

// Contract events:
// JobCreated(id, hirer, provider, amount) · ResultPosted(id, passed) · Settled(id, refunded, paidOut)
// Staked(provider, who, amount, firstLoss) · WithdrawRequested(provider, who)

// HCS message written by the underwriter bot (one JSON per decision):
export interface BotDecision {
  t: "decision";
  provider: string;
  action: "withdraw" | "add" | "hold";
  reason: string;
  ts: number; // unix seconds
}
