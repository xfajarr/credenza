import { useEffect, useState } from "react";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";

// What a hiring agent sees: records resolved live from ENS on Sepolia (written by agents/src/ens.ts keeper).
// ENSv2 Sepolia: each agent is its own .eth name, e.g. credenza-agent-good.eth (see agents/src/ens.ts).
export const ENS_PREFIX = process.env.NEXT_PUBLIC_ENS_PREFIX || "credenza";
export const ensName = (actor: string) => `${ENS_PREFIX}-${actor}.eth`;
/** Kept for display: the name that carries the market pointer. */
export const ENS_PARENT = ensName("agent-good");
export const ENS_APP = "https://sepolia.app.ens.domains";
const ACTORS = ["agent-good", "agent-bad", "hirer", "bot"];
const client = createPublicClient({ chain: sepolia, transport: http("https://ethereum-sepolia-rpc.publicnode.com") });

export interface EnsAgent {
  name: string;
  address: string | null;
  role: string | null;
  spread: string | null;
  status: string | null;
  updated: string | null;
}
export interface EnsState { market?: string | null; agents?: EnsAgent[]; error?: string }

async function fetchEns(): Promise<EnsState> {
  const text = (name: string, key: string) => client.getEnsText({ name, key }).catch(() => null);
  const [market, agents] = await Promise.all([
    text(ensName("agent-good"), "cds.market"),
    Promise.all(
      ACTORS.map(async (a) => {
        const name = ensName(a);
        const [address, role, spread, status, updated] = await Promise.all([
          client.getEnsAddress({ name }).catch(() => null),
          text(name, "cds.role"), text(name, "cds.spread"), text(name, "cds.status"), text(name, "cds.updated"),
        ]);
        // status is derived by readers: >= 1000 bps (or no spread for a provider) = pruned
        const derived = role === "provider" ? (spread === null || Number(spread) >= 1000 ? "pruned" : "active") : status;
        return { name, address, role, spread, status: status ?? derived, updated };
      }),
    ),
  ]);
  return { market, agents };
}

export function useEns(pollMs = 15000): EnsState {
  const [s, setS] = useState<EnsState>({});
  useEffect(() => {
    let off = false;
    let t: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try { const r = await fetchEns(); if (!off) setS(r); }
      catch (e) { if (!off) setS((p) => ({ ...p, error: String(e) })); }
      if (!off) t = setTimeout(poll, pollMs);
    };
    poll();
    return () => { off = true; clearTimeout(t); };
  }, [pollMs]);
  return s;
}
