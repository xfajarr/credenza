import { describe, expect, it } from "vitest";
import type { BotDecision, Job, Spread } from "@credenza/shared";
import { pickCheapest } from "../src/agents/hirer.js";
import { decide, runBot, type BotInput } from "../src/bot.js";
import { MockMarket } from "../src/market/mock.js";

const CANARY = "0x" + "c".repeat(64);
const NORMAL = "0x" + "a".repeat(64);
let nextId = 0;
const job = (provider: string, status: Job["status"], testHash = NORMAL): Job => ({
  id: nextId++, hirer: "hirer", provider, amount: 2, deadline: 0, testHash, status,
});
const spread = (provider: string, underwriterStake: number): Spread => ({
  provider, bps: 0, firstLoss: 10, underwriterStake, recentFails: 0,
});
const input = (jobs: Job[], backing: number, capital = 60, step = 5): BotInput => ({
  jobs, spreads: [spread("p", backing)], backing: { p: backing }, capital,
  canaryHashes: [CANARY], now: 1000, step,
});
const only = (i: BotInput) => {
  const ds = decide(i);
  expect(ds).toHaveLength(1);
  return ds[0]!;
};

describe("bot rules", () => {
  it("withdraws after a canary failure, naming the canary", () => {
    const d = only(input([job("p", "passed"), job("p", "failed", CANARY)], 10));
    expect(d).toMatchObject({ t: "decision", provider: "p", action: "withdraw", ts: 1000 });
    expect(d.reason).toMatch(/canary/);
  });

  it("holds after a single ordinary failure, because the canary rule keys on the test hash", () => {
    const d = only(input([job("p", "passed"), job("p", "failed")], 10));
    expect(d.action).toBe("hold");
  });

  it("withdraws after 2 failures in the last 3 settled jobs", () => {
    const d = only(input([job("p", "failed"), job("p", "passed"), job("p", "failed")], 10));
    expect(d.action).toBe("withdraw");
    expect(d.reason).toMatch(/2 of (its )?last 3/);
  });

  it("only looks at the last 3 settled jobs", () => {
    const d = only(input([job("p", "failed"), job("p", "failed"), job("p", "passed"), job("p", "passed"), job("p", "failed")], 10));
    expect(d.action).toBe("hold");
  });

  it("ignores jobs that are not settled", () => {
    const d = only(input([job("p", "failed"), job("p", "open"), job("p", "submitted"), job("p", "passed")], 10));
    expect(d.action).toBe("hold");
  });

  it("ignores other providers' jobs", () => {
    const d = only(input([job("q", "failed"), job("q", "failed")], 10));
    expect(d.action).toBe("hold");
  });

  it("adds after 3 passes in a row", () => {
    const d = only(input([job("p", "passed"), job("p", "passed"), job("p", "passed")], 10, 60, 5));
    expect(d.action).toBe("add");
    expect(d.amount).toBe(5);
  });

  it("caps an add so backing on one provider stays at or below 40% of capital", () => {
    const d = only(input([job("p", "passed"), job("p", "passed"), job("p", "passed")], 20, 60, 10));
    expect(d.action).toBe("add");
    expect(d.amount).toBe(4); // 40% of 60 = 24, already 20
  });

  it("holds instead of adding when already at the 40% cap", () => {
    const d = only(input([job("p", "passed"), job("p", "passed"), job("p", "passed")], 24, 60, 10));
    expect(d.action).toBe("hold");
  });

  it("holds otherwise", () => {
    expect(only(input([job("p", "passed"), job("p", "passed")], 10)).action).toBe("hold");
    expect(only(input([], 10)).action).toBe("hold");
  });

  it("does not withdraw when backing is already 0, and does not re-back after a canary failure", () => {
    const d = only(input([job("p", "failed", CANARY), job("p", "passed"), job("p", "passed"), job("p", "passed")], 0));
    expect(d.action).toBe("hold");
  });

  it("returns one decision per provider in the spreads", () => {
    const ds = decide({
      jobs: [job("a", "failed", CANARY)], spreads: [spread("a", 10), spread("b", 10)],
      backing: { a: 10, b: 10 }, capital: 60, canaryHashes: [CANARY], now: 5,
    });
    expect(ds.map((d) => [d.provider, d.action])).toEqual([["a", "withdraw"], ["b", "hold"]]);
  });
});

describe("runBot", () => {
  const setup = () => {
    let now = 1_000_000;
    const m = new MockMarket({ now: () => now, balances: { hirer: 100, bot: 60, "agent-bad": 50, "agent-good": 50 } });
    const clock = { advance: (s: number) => (now += s), now: () => now };
    return { m, clock };
  };

  it("executes a withdraw through the market and logs only the decision fields", async () => {
    const { m, clock } = setup();
    await m.clientFor("agent-bad").stakeFirstLoss("agent-bad", 20);
    await m.clientFor("bot").stakeUnderwriter("agent-bad", 10);
    const id = await m.clientFor("hirer").createJob("agent-bad", 2, clock.now() + 600, CANARY);
    await m.clientFor("agent-bad").submitOutput(id, "0x01");
    await m.clientFor("runner").postResult(id, false);
    await m.clientFor("runner").settle(id);

    const logged: BotDecision[] = [];
    const ds = await runBot(m.clientFor("bot"), { log: async (d) => { logged.push(d); return "seq-1"; } }, {
      providers: ["agent-bad"], capital: 60, canaryHashes: [CANARY], now: clock.now,
    });
    expect(ds.map((d) => d.action)).toEqual(["withdraw"]);
    expect(m.backingOf("agent-bad", "bot")).toBe(0);
    expect(m.balanceOf("bot")).toBe(60);
    expect(logged).toEqual([{ t: "decision", provider: "agent-bad", action: "withdraw", reason: ds[0]!.reason, ts: clock.now() }]);
  });

  it("executes an add through the market", async () => {
    const { m, clock } = setup();
    await m.clientFor("agent-good").stakeFirstLoss("agent-good", 10);
    await m.clientFor("bot").stakeUnderwriter("agent-good", 10);
    for (let i = 0; i < 3; i++) {
      const id = await m.clientFor("hirer").createJob("agent-good", 2, clock.now() + 600, NORMAL);
      await m.clientFor("agent-good").submitOutput(id, "0x01");
      await m.clientFor("runner").postResult(id, true);
      await m.clientFor("runner").settle(id);
    }
    const before = m.backingOf("agent-good", "bot");
    const ds = await runBot(m.clientFor("bot"), { log: async () => {} }, {
      providers: ["agent-good"], capital: 60, canaryHashes: [CANARY], now: clock.now, step: 5,
    });
    expect(ds[0]!.action).toBe("add");
    expect(m.backingOf("agent-good", "bot")).toBeCloseTo(before + 5);
  });
});

describe("hirer", () => {
  it("picks the provider with the lowest spread", () => {
    expect(pickCheapest([{ ...spread("x", 1), bps: 300 }, { ...spread("y", 1), bps: 200 }])).toBe("y");
  });
  it("breaks a tie by name", () => {
    expect(pickCheapest([{ ...spread("zeta", 1), bps: 200 }, { ...spread("alpha", 1), bps: 200 }])).toBe("alpha");
  });
});
