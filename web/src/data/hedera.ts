import type { BotDecision, Job, JobStatus, Spread } from "@credenza/shared";

/** HCS decision as logged by the underwriter. Extra fields come from the Rust agent; older messages lack them. */
export type Decision = BotDecision & {
  sequence: number;
  /** consensus timestamp of the HCS message; HashScan opens it at /transaction/<ts> */
  consensusAt?: string;
  amount?: number;
  confidence?: number;
  by?: "llm" | "rule" | "guardrail";
  model?: string;
  inputs?: string;
  /** what the if/else rule engine would have done, e.g. "add 5.00", "hold", "withdraw" */
  rule?: string;
};

// Live reads of CredenzaMarket on Hedera testnet, without a client library: every view
// the dashboard needs returns static words, so calls are hand-encoded eth_calls.

export const RPC = "https://testnet.hashio.io/api";
export const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
export const HASHSCAN = "https://hashscan.io/testnet";
/** HashScan has no per-message page; the message's own transaction (by consensus timestamp) is the closest. */
export const hcsLink = (topicId: string, d: { consensusAt?: string }) =>
  d.consensusAt ? `${HASHSCAN}/transaction/${d.consensusAt}` : `${HASHSCAN}/topic/${topicId}`;
const TINYBARS = 1e8;

const SEL = { jobCount: "0x4c5d8a0f", getJob: "0xbf22c457", getSpread: "0x9b4bd754" };
const EVENTS = new Set([
  "0x8f4ee83cefe0dfb2f73fe6057bfa5b233fc43358bbb5f5606f444cbd4c5c4f8c", // JobCreated
  "0x8524692d6b521a098756e6af29a2ee9be3be5b522300611f341cb0af6580c702", // OutputSubmitted
  "0x8b9eed979415783800a9a4a6cd685792119b22a079c44444e7d614c6fe379119", // ResultPosted
  "0x321f57f44af402708b8b3bad0bd10012cd568d8696946e26edeb86178bb7c27e", // Settled
]);
const STATUS: JobStatus[] = ["open", "submitted", "passed", "failed"];

/** What the backend demo writes to /market.json after each fresh deploy. */
export interface MarketConfig {
  market: string;
  topicId: string;
  actors: Record<string, string>;
  updatedAt?: string;
  /** Unix seconds of the deploy; HCS decisions older than this belong to earlier runs. */
  deployedAt?: number;
}

export interface LiveData {
  spreads: Spread[];
  jobs: Job[];
  decisions: Decision[];
}

const word = (hex: string, i: number) => BigInt(`0x${hex.slice(2 + i * 64, 2 + (i + 1) * 64)}`);
const pad = (v: string | bigint) =>
  (typeof v === "bigint" ? v.toString(16) : v.replace(/^0x/, "")).toLowerCase().padStart(64, "0");

/** Decodes getSpread's four words into a Spread with HBAR amounts. */
export function decodeSpread(provider: string, hex: string): Spread {
  return {
    provider,
    bps: Number(word(hex, 0)),
    firstLoss: Number(word(hex, 1)) / TINYBARS,
    underwriterStake: Number(word(hex, 2)) / TINYBARS,
    recentFails: Number(word(hex, 3)),
  };
}

/** Decodes getJob's tuple (hirer, provider, amount, deadline, testHash, outputHash, status, settled). */
export function decodeJob(id: number, hex: string, names: Record<string, string>, txHash?: string): Job {
  const addr = (i: number) => `0x${hex.slice(2 + i * 64 + 24, 2 + (i + 1) * 64)}`;
  const name = (a: string) => names[a.toLowerCase()] ?? a;
  return {
    id,
    hirer: name(addr(0)),
    provider: name(addr(1)),
    amount: Number(word(hex, 2)) / TINYBARS,
    deadline: Number(word(hex, 3)),
    testHash: `0x${pad(word(hex, 4))}`,
    status: STATUS[Number(word(hex, 6))] ?? "open",
    txHash,
  };
}

/** Topic messages from the mirror node (base64 JSON). Messages that are not bot decisions are skipped. */
export function decodeMessages(
  messages: { sequence_number: number; message: string; consensus_timestamp?: string }[],
): Decision[] {
  const out: Decision[] = [];
  for (const m of messages) {
    try {
      const d = JSON.parse(atob(m.message)) as BotDecision;
      if (d?.t === "decision" && d.provider && d.action) out.push({ ...d, sequence: m.sequence_number, consensusAt: m.consensus_timestamp });
    } catch {}
  }
  return out.sort((a, b) => a.sequence - b.sequence);
}

/** The newest tx hash per job id, from the market's event logs. */
export function jobTxHashes(logs: { topics: string[]; transaction_hash: string }[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const l of logs) {
    if (!EVENTS.has(l.topics[0]) || !l.topics[1]) continue;
    out.set(Number(BigInt(l.topics[1])), l.transaction_hash);
  }
  return out;
}

async function call(to: string, data: string): Promise<string> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
  });
  const body = (await res.json()) as { result?: string; error?: { message: string } };
  if (!body.result) throw new Error(body.error?.message ?? `eth_call failed (${res.status})`);
  return body.result;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

export async function loadConfig(): Promise<MarketConfig> {
  return getJson<MarketConfig>(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/market.json?t=${Date.now()}`);
}

export async function fetchLive(cfg: MarketConfig): Promise<LiveData> {
  const providers = ["agent-bad", "agent-good"];
  const names = Object.fromEntries(Object.entries(cfg.actors).map(([n, a]) => [a.toLowerCase(), n]));
  const [spreadHex, countHex, logs, topic] = await Promise.all([
    Promise.all(providers.map((p) => call(cfg.market, SEL.getSpread + pad(cfg.actors[p]!)))),
    call(cfg.market, SEL.jobCount),
    getJson<{ logs: { topics: string[]; transaction_hash: string; timestamp?: string }[] }>(
      `${MIRROR}/contracts/${cfg.market}/results/logs?order=desc&limit=100`,
    ),
    getJson<{ messages: { sequence_number: number; message: string; consensus_timestamp?: string }[] }>(
      `${MIRROR}/topics/${cfg.topicId}/messages?order=desc&limit=100${cfg.deployedAt ? `&timestamp=gte:${cfg.deployedAt}` : ""}`,
    ),
  ]);
  const count = Number(BigInt(countHex));
  const tx = jobTxHashes([...logs.logs].reverse());
  // last on-chain event time per job (unix seconds), for "when it happened"
  const when = new Map<number, number>();
  for (const l of [...logs.logs].reverse()) {
    if (l.topics[1] && l.timestamp) when.set(Number(BigInt(l.topics[1])), Math.floor(Number(l.timestamp)));
  }
  const jobHex = await Promise.all(Array.from({ length: count }, (_, i) => call(cfg.market, SEL.getJob + pad(BigInt(i)))));
  return {
    spreads: providers.map((p, i) => decodeSpread(p, spreadHex[i]!)),
    jobs: jobHex.map((h, i) => ({ ...decodeJob(i, h, names, tx.get(i)), ts: when.get(i) })).reverse(),
    decisions: decodeMessages(topic.messages).reverse(),
  };
}
