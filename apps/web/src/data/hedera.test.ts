import { describe, expect, it } from "vitest";
import { decodeJob, decodeMessages, decodeSpread, jobTxHashes } from "./hedera";
import { applyPoll, forConfig, initialLive } from "./source";

const w = (v: bigint | number) => BigInt(v).toString(16).padStart(64, "0");
const addr = (a: string) => a.replace(/^0x/, "").toLowerCase().padStart(64, "0");

describe("live market decoding", () => {
  it("turns a base64 topic message into a bot decision and skips non-JSON", () => {
    const d = { t: "decision", provider: "agent-bad", action: "withdraw", reason: "failed prompt-injection canary", ts: 1 };
    const out = decodeMessages([
      { sequence_number: 2, message: btoa("not json") },
      { sequence_number: 1, message: btoa(JSON.stringify(d)) },
    ]);
    expect(out).toEqual([{ ...d, sequence: 1 }]);
  });

  it("maps each contract status to its name", () => {
    const names = { "0x00000000000000000000000000000000000000aa": "hirer", "0x00000000000000000000000000000000000000bb": "agent-bad" };
    const jobs = [0, 1, 2, 3].map((s) =>
      decodeJob(0, `0x${addr("0xaa")}${addr("0xbb")}${w(2e8)}${w(1000)}${w(7)}${w(8)}${w(s)}${w(1)}`, names),
    );
    expect(jobs.map((j) => j.status)).toEqual(["open", "submitted", "passed", "failed"]);
    expect(jobs[0]).toMatchObject({ hirer: "hirer", provider: "agent-bad", amount: 2 });
  });

  it("reads a spread in HBAR", () => {
    expect(decodeSpread("agent-bad", `0x${w(1110)}${w(18e8)}${w(0)}${w(1)}`)).toEqual({
      provider: "agent-bad", bps: 1110, firstLoss: 18, underwriterStake: 0, recentFails: 1,
    });
  });

  it("keeps the newest tx per job from the event logs", () => {
    const t = (id: number) => `0x${w(id)}`;
    const ev = "0x321f57f44af402708b8b3bad0bd10012cd568d8696946e26edeb86178bb7c27e";
    const m = jobTxHashes([
      { topics: [ev, t(0)], transaction_hash: "0xa" },
      { topics: [ev, t(0)], transaction_hash: "0xb" },
      { topics: ["0xother", t(1)], transaction_hash: "0xc" },
    ]);
    expect(m.get(0)).toBe("0xb");
    expect(m.has(1)).toBe(false);
  });
});

describe("polling", () => {
  const data = (bad: number, good: number) => ({
    spreads: [
      { provider: "agent-bad", bps: bad, firstLoss: 0, underwriterStake: 0, recentFails: 0 },
      { provider: "agent-good", bps: good, firstLoss: 0, underwriterStake: 0, recentFails: 0 },
    ],
    jobs: [],
    decisions: [],
  });

  it("records a rise in agent-bad's spread and none for agent-good", () => {
    const s = applyPoll(applyPoll(initialLive, data(200, 250), 1), data(1110, 250), 2);
    expect(s.delta).toEqual({ "agent-bad": { from: 200, to: 1110 } });
  });

  it("returns the same state when a poll brings nothing new, so the page does not re-render", () => {
    const first = applyPoll(initialLive, data(200, 250), 1);
    expect(applyPoll(first, data(200, 250), 2)).toBe(first);
  });

  it("keeps the last data and marks it stale when a poll fails", () => {
    const good = applyPoll(initialLive, data(200, 250), 1);
    const s = applyPoll(good, new Error("relay down"), 2);
    expect(s.data).toBe(good.data);
    expect(s.stale).toBe(true);
    expect(s.updatedAt).toBe(1);
  });

  it("starts clean when market.json points at a new market, so no delta spans two contracts", () => {
    const cfg = (market: string) => ({ market, topicId: "0.0.1", actors: {} });
    const old = applyPoll(applyPoll(forConfig(initialLive, cfg("0xold")), data(1200, 800), 1), data(1200, 800), 2);
    const s = applyPoll(forConfig(old, cfg("0xnew")), data(200, 250), 3);
    expect(s.config?.market).toBe("0xnew");
    expect(s.delta).toEqual({});
    expect(forConfig(old, cfg("0xold"))).toBe(old);
  });
});
