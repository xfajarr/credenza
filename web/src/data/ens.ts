import { useEffect, useState } from "react";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";

// What a hiring agent sees: records resolved live from ENS on Sepolia (written by agents/src/ens.ts keeper).
export const ENS_PARENT = process.env.NEXT_PUBLIC_ENS_PARENT || "credenza-cds.eth";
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
    text(ENS_PARENT, "cds.market"),
    Promise.all(
      ACTORS.map(async (a) => {
        const name = `${a}.${ENS_PARENT}`;
        const [address, role, spread, status, updated] = await Promise.all([
          client.getEnsAddress({ name }).catch(() => null),
          text(name, "cds.role"), text(name, "cds.spread"), text(name, "cds.status"), text(name, "cds.updated"),
        ]);
        return { name, address, role, spread, status, updated };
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
