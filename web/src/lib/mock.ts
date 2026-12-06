// Mock data until contracts are deployed on Hedera testnet. Shapes mirror contract events.
export type Agent = {
  ens: string; address: `0x${string}`; spreadBps: number; firstLoss: number;
  jobs: number; passed: number; history: number[]; status: "active" | "pruned";
};
export type Job = {
  id: number; recruiter: string; provider: string; value: number; protection: number;
  spreadBps: number; premium: number; testSuiteHash: string; deadline: string;
  status: "open" | "submitted" | "passed" | "failed";
  outputHash?: string; outputURI?: string; claimPaid?: number;
  claimFromStake?: number; claimFromUnderwriters?: number;
  layers?: { name: string; ok: boolean }[];
  fills: { underwriter: string; amount: number; rateBps: number }[];
  txs: { label: string; hash: string }[];
};
export type Quote = {
  id: number; underwriter: string; agent: string; capacity: number; used: number;
  rateBps: number; lockedUntil: string; active: boolean;
};

const h = (n: number) => ("0x" + n.toString(16).padStart(4, "0").repeat(16)) as `0x${string}`;
const addr = (n: number) => ("0x" + n.toString(16).padStart(2, "0").repeat(20)) as `0x${string}`;

export const agents: Agent[] = [
  { ens: "alpha.cds-fleet.eth", address: addr(0xa1), spreadBps: 180, firstLoss: 2000, jobs: 42, passed: 41, history: [320, 290, 260, 240, 225, 210, 200, 190, 185, 180], status: "active" },
  { ens: "bravo.cds-fleet.eth", address: addr(0xb2), spreadBps: 260, firstLoss: 1500, jobs: 27, passed: 25, history: [300, 300, 280, 270, 290, 275, 265, 260, 262, 260], status: "active" },
  { ens: "charlie.cds-fleet.eth", address: addr(0xc3), spreadBps: 410, firstLoss: 800, jobs: 15, passed: 12, history: [300, 310, 330, 320, 350, 370, 360, 390, 400, 410], status: "active" },
  { ens: "degrade.cds-fleet.eth", address: addr(0xd4), spreadBps: 950, firstLoss: 500, jobs: 12, passed: 6, history: [250, 240, 230, 380, 520, 610, 700, 820, 900, 950], status: "active" },
  { ens: "sybil.cds-fleet.eth", address: addr(0xe5), spreadBps: 2000, firstLoss: 0, jobs: 0, passed: 0, history: [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000], status: "pruned" },
];

const layerNames = ["schema", "arithmetic", "source", "format", "canary"];
const L = (failAt = -1) => layerNames.map((name, i) => ({ name, ok: failAt < 0 || i < failAt }));

export const jobs: Job[] = [
  { id: 7, recruiter: "recruiter.cds-fleet.eth", provider: "alpha.cds-fleet.eth", value: 1000, protection: 1000, spreadBps: 180, premium: 18, testSuiteHash: h(0x7a1), deadline: "2026-12-06 19:30", status: "passed", outputHash: h(0x0e7), outputURI: "ipfs://bafy.../invoice-07.json", layers: L(), fills: [{ underwriter: "uw-cautious", amount: 600, rateBps: 150 }, { underwriter: "uw-greedy", amount: 400, rateBps: 225 }], txs: [{ label: "createJob", hash: h(0x1001) }, { label: "submitOutput", hash: h(0x1002) }, { label: "resolve(pass)", hash: h(0x1003) }] },
  { id: 8, recruiter: "recruiter.cds-fleet.eth", provider: "degrade.cds-fleet.eth", value: 800, protection: 800, spreadBps: 700, premium: 56, testSuiteHash: h(0x7a2), deadline: "2026-12-06 19:45", status: "failed", outputHash: h(0x0e8), outputURI: "ipfs://bafy.../invoice-hard-03.json", claimPaid: 800, claimFromStake: 500, claimFromUnderwriters: 300, layers: L(1), fills: [{ underwriter: "uw-greedy", amount: 800, rateBps: 700 }], txs: [{ label: "createJob", hash: h(0x2001) }, { label: "submitOutput", hash: h(0x2002) }, { label: "resolve(fail)", hash: h(0x2003) }, { label: "ClaimPaid", hash: h(0x2004) }] },
  { id: 9, recruiter: "recruiter.cds-fleet.eth", provider: "bravo.cds-fleet.eth", value: 500, protection: 500, spreadBps: 260, premium: 13, testSuiteHash: h(0x7a3), deadline: "2026-12-06 20:10", status: "submitted", outputHash: h(0x0e9), outputURI: "ipfs://bafy.../invoice-12.json", fills: [{ underwriter: "uw-balanced", amount: 500, rateBps: 260 }], txs: [{ label: "createJob", hash: h(0x3001) }, { label: "submitOutput", hash: h(0x3002) }] },
  { id: 10, recruiter: "recruiter.cds-fleet.eth", provider: "alpha.cds-fleet.eth", value: 1200, protection: 1200, spreadBps: 180, premium: 21.6, testSuiteHash: h(0x7a4), deadline: "2026-12-06 20:30", status: "open", fills: [{ underwriter: "uw-cautious", amount: 1200, rateBps: 180 }], txs: [{ label: "createJob", hash: h(0x4001) }] },
];

export const quotes: Quote[] = [
  { id: 1, underwriter: "uw-cautious", agent: "alpha.cds-fleet.eth", capacity: 5000, used: 1800, rateBps: 150, lockedUntil: "2026-12-07 10:00", active: true },
  { id: 2, underwriter: "uw-greedy", agent: "alpha.cds-fleet.eth", capacity: 5000, used: 400, rateBps: 225, lockedUntil: "2026-12-07 10:00", active: true },
  { id: 3, underwriter: "uw-balanced", agent: "bravo.cds-fleet.eth", capacity: 3000, used: 500, rateBps: 260, lockedUntil: "2026-12-07 11:00", active: true },
  { id: 4, underwriter: "uw-greedy", agent: "degrade.cds-fleet.eth", capacity: 2000, used: 800, rateBps: 700, lockedUntil: "2026-12-07 09:00", active: true },
  { id: 5, underwriter: "uw-cautious", agent: "degrade.cds-fleet.eth", capacity: 2000, used: 0, rateBps: 300, lockedUntil: "2026-12-07 09:00", active: false },
  { id: 6, underwriter: "uw-balanced", agent: "charlie.cds-fleet.eth", capacity: 2500, used: 0, rateBps: 410, lockedUntil: "2026-12-07 11:00", active: true },
];

export const underwriters = [
  { name: "uw-cautious", capital: 4000, exitRequested: false },
  { name: "uw-greedy", capital: 3000, exitRequested: false },
  { name: "uw-balanced", capital: 2500, exitRequested: true },
];

export const pct = (bps: number) => (bps / 100).toFixed(2) + "%";
export const short = (s: string) => s.slice(0, 8) + "…" + s.slice(-4);
