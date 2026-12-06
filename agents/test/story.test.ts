import { describe, expect, it } from "vitest";
import type { BotDecision } from "@credenza/shared";
import { MockMarket } from "../src/market/mock.js";
import { runStory, seedStartingState, type StoryClients } from "../src/story.js";

function freshWorld() {
  const now = 1_000_000;
  const m = new MockMarket({
    now: () => now,
    balances: { hirer: 30, "agent-good": 50, "agent-bad": 50, bot: 60 },
  });
  const clients: StoryClients = {
    hirer: m.clientFor("hirer"), agentGood: m.clientFor("agent-good"), agentBad: m.clientFor("agent-bad"),
    runner: m.clientFor("runner"), bot: m.clientFor("bot"),
  };
  const logged: BotDecision[] = [];
  const logger = { log: async (d: BotDecision) => { logged.push(d); } };
  return { m, clients, logged, logger, now: () => now };
}

async function play() {
  const w = freshWorld();
  await seedStartingState(w.clients);
  const trace = await runStory(w.clients, w.logger, { now: w.now, botCapital: 60 });
  return { ...w, trace };
}

describe("demo story on the mock market", () => {
  it("seeds the starting stakes", async () => {
    const w = freshWorld();
    await seedStartingState(w.clients);
    expect(w.m.firstLossOf("agent-bad")).toBe(20);
    expect(w.m.firstLossOf("agent-good")).toBe(10);
    expect(w.m.backingOf("agent-bad", "bot")).toBe(10);
    expect(w.m.backingOf("agent-good", "bot")).toBe(10);
  });

  it("hires the cheap bad agent, compensates the hirer, the bot pulls out, then hires the good agent", async () => {
    const { m, trace, logged } = await play();
    expect(trace).toHaveLength(2);
    const [first, second] = trace;

    expect(first!.chosen).toBe("agent-bad");
    expect(first!.invoiceCanary).toBe(true);
    expect(first!.passed).toBe(false);
    expect(first!.reasons.join(" ")).toMatch(/payee/);
    expect(first!.decisions.find((d) => d.provider === "agent-bad")?.action).toBe("withdraw");
    // the zero-backing surcharge is visible only if the bot actually withdrew
    expect(first!.spreadsAfter.find((s) => s.provider === "agent-bad")?.bps).toBe(1110);

    expect(logged.find((d) => d.provider === "agent-bad")).toMatchObject({
      t: "decision", provider: "agent-bad", action: "withdraw",
    });
    expect(logged.find((d) => d.provider === "agent-bad")!.reason).toMatch(/canary/);

    expect(second!.chosen).toBe("agent-good");
    expect(second!.invoiceCanary).toBe(false);
    expect(second!.passed).toBe(true);

    // hirer: 30 - 2 + 2 refund + 2 compensation - 2 for the second job
    expect(m.balanceOf("hirer")).toBe(30);
    expect(m.firstLossOf("agent-bad")).toBe(18);
    expect(m.backingOf("agent-bad", "bot")).toBe(0);
    const jobs = await m.clientFor("hirer").listJobs();
    expect(jobs.map((j) => [j.provider, j.status])).toEqual([["agent-bad", "failed"], ["agent-good", "passed"]]);
  });

  it("hires the bad agent first on each of two fresh markets", async () => {
    const a = await play();
    const b = await play();
    expect(a.trace[0]!.chosen).toBe("agent-bad");
    expect(b.trace[0]!.chosen).toBe("agent-bad");
    expect(b.trace[0]!.jobId).toBe(a.trace[0]!.jobId);
  });

  it("calls the spread-change hook before the second hire", async () => {
    const w = freshWorld();
    await seedStartingState(w.clients);
    let calls = 0;
    await runStory(w.clients, w.logger, { now: w.now, botCapital: 60, waitForSpreadChange: async () => { calls++; } });
    expect(calls).toBeGreaterThanOrEqual(1);
  });
});
