import type { BotDecision, Job, Spread } from "@credenza/shared";

// Mock data in the exact shapes of shared/market.ts.
// Replaced at ~10:00 by reads from the real contract + HCS topic (see src/data/source.ts).

export interface MarketState {
  spreads: Spread[];
  jobs: Job[];
  decisions: BotDecision[];
}

const now = () => Math.floor(Date.now() / 1000);

export const initialState = (): MarketState => ({
  spreads: [
    { provider: "agent-good", bps: 180, firstLoss: 50, underwriterStake: 200, recentFails: 0 },
    { provider: "agent-bad", bps: 140, firstLoss: 50, underwriterStake: 200, recentFails: 0 },
  ],
  jobs: [],
  decisions: [
    { t: "decision", provider: "agent-good", action: "add", reason: "3 passes in a row", ts: now() - 600 },
    { t: "decision", provider: "agent-bad", action: "add", reason: "new agent, first-loss posted", ts: now() - 540 },
  ],
});

// The demo story, one step per click: cheapest agent is hired, fails the canary,
// hirer is refunded, bot withdraws, spread jumps, next job goes to the other agent.
export function nextStep(s: MarketState, step: number): MarketState {
  const id = s.jobs.length + 1;
  const cheapest = [...s.spreads].sort((a, b) => a.bps - b.bps)[0].provider;
  const job = (status: Job["status"], provider = cheapest): Job => ({
    id,
    hirer: "hirer",
    provider,
    amount: 10,
    deadline: now() + 300,
    testHash: "0x3f9a…c21e",
    status,
    txHash: `0x${Math.random().toString(16).slice(2).padEnd(12, "0")}`,
    ts: now(),
  }) as Job;

  switch (step) {
    case 0: // hirer picks the cheapest spread
      return { ...s, jobs: [job("open"), ...s.jobs] };
    case 1: // agent submits
      return { ...s, jobs: setStatus(s.jobs, "submitted") };
    case 2: // runner: canary failed, settle refunds the hirer
      return {
        ...s,
        jobs: setStatus(s.jobs, "failed"),
        spreads: s.spreads.map((p) =>
          p.provider === s.jobs[0].provider ? { ...p, firstLoss: p.firstLoss - 10, recentFails: p.recentFails + 1 } : p,
        ),
      };
    case 3: { // bot withdraws, spread widens
      const bad = s.jobs[0].provider;
      return {
        ...s,
        spreads: s.spreads.map((p) => (p.provider === bad ? { ...p, bps: 900, underwriterStake: 40 } : p)),
        decisions: [
          { t: "decision", provider: bad, action: "withdraw", reason: "failed prompt-injection canary", ts: now() },
          ...s.decisions,
        ],
      };
    }
    case 4: // next job moves to the other agent and passes
      return { ...s, jobs: [{ ...job("passed") }, ...s.jobs] };
    default:
      return s;
  }
}

export const STEP_LABELS = [
  "Hirer creates job",
  "Agent submits output",
  "Test fails → settle",
  "Bot reacts",
  "Next job",
];

function setStatus(jobs: Job[], status: Job["status"]): Job[] {
  return jobs.map((j, i) => (i === 0 ? ({ ...j, status, ts: now() } as Job) : j));
}
