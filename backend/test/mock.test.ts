import { describe, expect, it } from "vitest";
import { MockMarket } from "../src/market/mock.js";

const H = "0x" + "a".repeat(64);

function setup(balances: Record<string, number> = {}) {
  let now = 1_000_000;
  const m = new MockMarket({
    now: () => now,
    balances: { hirer: 100, "agent-bad": 50, "agent-good": 50, bot: 60, u2: 60, ...balances },
  });
  const c = (a: string) => m.clientFor(a);
  const job = async (provider: string, amount: number, passed?: boolean) => {
    const id = await c("hirer").createJob(provider, amount, now + 600, H);
    await c(provider).submitOutput(id, "0x01");
    if (passed !== undefined) await c("runner").postResult(id, passed);
    return id;
  };
  return { m, c, job, advance: (s: number) => (now += s), now: () => now };
}

describe("failed job", () => {
  it("refunds the hirer and pays compensation from first-loss", async () => {
    const { m, c, job } = setup();
    await c("agent-bad").stakeFirstLoss("agent-bad", 20);
    await c("bot").stakeUnderwriter("agent-bad", 10);
    const id = await job("agent-bad", 2, false);
    expect(m.balanceOf("hirer")).toBe(98);
    await c("runner").settle(id);
    expect(m.balanceOf("hirer")).toBe(102);
    expect(m.firstLossOf("agent-bad")).toBe(18);
    expect(m.backingOf("agent-bad", "bot")).toBe(10);
    expect((await c("hirer").listJobs())[0]!.status).toBe("failed");
  });

  it("takes the shortfall from underwriter backing pro rata", async () => {
    const { m, c, job } = setup();
    await c("agent-bad").stakeFirstLoss("agent-bad", 1);
    await c("bot").stakeUnderwriter("agent-bad", 10);
    await c("u2").stakeUnderwriter("agent-bad", 5);
    const id = await job("agent-bad", 4, false);
    await c("runner").settle(id);
    expect(m.balanceOf("hirer")).toBe(104);
    expect(m.firstLossOf("agent-bad")).toBe(0);
    expect(m.backingOf("agent-bad", "bot")).toBeCloseTo(8);
    expect(m.backingOf("agent-bad", "u2")).toBeCloseTo(4);
  });

  it("caps compensation at what the stakes hold", async () => {
    const { m, c, job } = setup();
    await c("agent-bad").stakeFirstLoss("agent-bad", 1);
    await c("bot").stakeUnderwriter("agent-bad", 1);
    const id = await job("agent-bad", 5, false);
    await c("runner").settle(id);
    expect(m.balanceOf("hirer")).toBeCloseTo(102);
    expect(m.firstLossOf("agent-bad")).toBe(0);
    expect(m.backingOf("agent-bad", "bot")).toBe(0);
  });

  it("refunds only, without throwing, when there are no stakes", async () => {
    const { m, c, job } = setup();
    const id = await job("agent-bad", 2, false);
    await expect(c("runner").settle(id)).resolves.toBeUndefined();
    expect(m.balanceOf("hirer")).toBe(100);
  });
});

describe("expired job", () => {
  it("refunds only, leaves stakes and recent failures untouched", async () => {
    const { m, c, job, advance } = setup();
    await c("agent-bad").stakeFirstLoss("agent-bad", 20);
    await c("bot").stakeUnderwriter("agent-bad", 10);
    const id = await job("agent-bad", 2);
    await expect(c("hirer").settle(id)).rejects.toThrow();
    advance(601);
    await c("hirer").settle(id);
    expect(m.balanceOf("hirer")).toBe(100);
    expect(m.firstLossOf("agent-bad")).toBe(20);
    expect(m.backingOf("agent-bad", "bot")).toBe(10);
    expect((await c("hirer").getSpread("agent-bad")).recentFails).toBe(0);
    expect((await c("hirer").listJobs())[0]!.status).not.toBe("failed");
    await expect(c("hirer").settle(id)).rejects.toThrow();
  });
});

describe("job rules", () => {
  it("rejects self-hire and a deadline under 5 minutes away", async () => {
    const { c, now } = setup();
    await expect(c("agent-bad").createJob("agent-bad", 1, now() + 600, H)).rejects.toThrow();
    await expect(c("hirer").createJob("agent-bad", 1, now() + 299, H)).rejects.toThrow();
    await expect(c("hirer").createJob("agent-bad", 1, now() + 300, H)).resolves.toBeTypeOf("number");
  });

  it("lets only the provider submit and only the runner post a result on a submitted job", async () => {
    const { c, now } = setup();
    const id = await c("hirer").createJob("agent-bad", 1, now() + 600, H);
    await expect(c("runner").postResult(id, false)).rejects.toThrow();
    await expect(c("agent-good").submitOutput(id, "0x01")).rejects.toThrow();
    await c("agent-bad").submitOutput(id, "0x01");
    await expect(c("hirer").postResult(id, false)).rejects.toThrow();
    await c("runner").postResult(id, false);
    await expect(c("runner").postResult(id, true)).rejects.toThrow();
  });

  it("throws when a job is settled twice", async () => {
    const { c, job } = setup();
    const id = await job("agent-bad", 1, true);
    await c("runner").settle(id);
    await expect(c("runner").settle(id)).rejects.toThrow();
  });

  it("only the provider can stake its own first-loss", async () => {
    const { c } = setup();
    await expect(c("bot").stakeFirstLoss("agent-bad", 1)).rejects.toThrow();
  });

  it("returns an underwriter's whole backing on withdraw", async () => {
    const { m, c } = setup();
    await c("bot").stakeUnderwriter("agent-bad", 10);
    expect(m.balanceOf("bot")).toBe(50);
    await c("bot").requestWithdraw("agent-bad");
    expect(m.balanceOf("bot")).toBe(60);
    expect((await c("bot").getSpread("agent-bad")).underwriterStake).toBe(0);
  });
});

describe("passed job", () => {
  it("pays the premium to the underwriter and the rest to the provider", async () => {
    const { m, c, job } = setup();
    await c("agent-good").stakeFirstLoss("agent-good", 10);
    await c("bot").stakeUnderwriter("agent-good", 10);
    const id = await job("agent-good", 2, true);
    await c("runner").settle(id);
    // spread 250 bps on 2 HBAR = 0.05 premium
    expect(m.backingOf("agent-good", "bot")).toBeCloseTo(10.05);
    expect(m.balanceOf("agent-good")).toBeCloseTo(40 + 1.95);
    expect(m.balanceOf("hirer")).toBe(98);
  });

  it("pays the provider in full when no one backs it", async () => {
    const { m, c, job } = setup();
    const id = await job("agent-good", 2, true);
    await c("runner").settle(id);
    expect(m.balanceOf("agent-good")).toBe(52);
  });
});

describe("spread", () => {
  it("prices more first-loss lower, then jumps after a failure and a withdrawal", async () => {
    const { c, job } = setup();
    await c("agent-bad").stakeFirstLoss("agent-bad", 20);
    await c("agent-good").stakeFirstLoss("agent-good", 10);
    await c("bot").stakeUnderwriter("agent-bad", 10);
    await c("bot").stakeUnderwriter("agent-good", 10);
    const bps = async (p: string) => (await c("hirer").getSpread(p)).bps;
    expect(await bps("agent-bad")).toBe(200);
    expect(await bps("agent-good")).toBe(250);

    const id = await job("agent-bad", 2, false);
    await c("runner").settle(id);
    expect(await c("hirer").getSpread("agent-bad")).toEqual({
      provider: "agent-bad", bps: 610, firstLoss: 18, underwriterStake: 10, recentFails: 1,
    });
    await c("bot").requestWithdraw("agent-bad");
    expect(await bps("agent-bad")).toBe(1110);
    expect(await bps("agent-good")).toBe(250);
  });

  it("counts failures among only the last 3 posted results and caps the first-loss discount", async () => {
    const { c, job } = setup({ "agent-bad": 500 });
    await c("agent-bad").stakeFirstLoss("agent-bad", 100);
    await c("bot").stakeUnderwriter("agent-bad", 1);
    await job("agent-bad", 1, false);
    expect((await c("hirer").getSpread("agent-bad")).bps).toBe(100 + 400);
    for (let i = 0; i < 3; i++) await job("agent-bad", 1, true);
    expect((await c("hirer").getSpread("agent-bad")).recentFails).toBe(0);
    expect((await c("hirer").getSpread("agent-bad")).bps).toBe(100);
  });
});

describe("stakes are locked while a job is open (same rule as CredenzaMarket)", () => {
  it("refuses an underwriter withdrawal between a failed result and settle", async () => {
    const { m, c, job } = setup();
    await c("bot").stakeUnderwriter("agent-bad", 10);
    const id = await job("agent-bad", 2, false);
    await expect(c("bot").requestWithdraw("agent-bad")).rejects.toThrow(/locked/);
    await c("runner").settle(id);
    await c("bot").requestWithdraw("agent-bad");
    expect(m.backingOf("agent-bad", "bot")).toBe(0);
  });

  it("refuses new backing once a result is known, so nobody collects a premium just in time", async () => {
    const { c, job } = setup();
    await job("agent-good", 4, true);
    await expect(c("u2").stakeUnderwriter("agent-good", 5)).rejects.toThrow(/locked/);
  });

  it("refuses a new underwriter below the minimum stake", async () => {
    const { c } = setup();
    await expect(c("u2").stakeUnderwriter("agent-bad", 0.5)).rejects.toThrow(/minimum/);
  });
});
