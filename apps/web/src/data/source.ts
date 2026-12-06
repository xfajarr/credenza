import { useEffect, useState } from "react";
import { fetchLive, loadConfig, type LiveData, type MarketConfig } from "./hedera";

export const MODE: "mock" | "hedera" = import.meta.env.VITE_MARKET === "hedera" ? "hedera" : "mock";
export const POLL_MS = 5000;

export interface LiveState {
  config?: MarketConfig;
  data?: LiveData;
  /** Spread change per provider since the previous poll that saw a different value. */
  delta: Record<string, { from: number; to: number }>;
  stale: boolean;
  error?: string;
  updatedAt?: number;
}

export const initialLive: LiveState = { delta: {}, stale: false };

/** Folds one poll result into the state. A failed poll keeps the last data and marks it stale. */
export function applyPoll(prev: LiveState, result: LiveData | Error, now: number): LiveState {
  if (result instanceof Error) return { ...prev, stale: true, error: result.message };
  const delta = { ...prev.delta };
  for (const s of result.spreads) {
    const before = prev.data?.spreads.find((p) => p.provider === s.provider);
    if (before && before.bps !== s.bps) delta[s.provider] = { from: before.bps, to: s.bps };
  }
  return { ...prev, data: result, delta, stale: false, error: undefined, updatedAt: now };
}

export function useLiveMarket(enabled: boolean): LiveState {
  const [state, setState] = useState<LiveState>(initialLive);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let cfg: MarketConfig | undefined;
    const poll = async () => {
      try {
        cfg ??= await loadConfig();
        const data = await fetchLive(cfg);
        if (!cancelled) setState((s) => applyPoll({ ...s, config: cfg }, data, Date.now()));
      } catch (err) {
        if (!cancelled) setState((s) => applyPoll(s, err instanceof Error ? err : new Error(String(err)), Date.now()));
      }
    };
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [enabled]);
  return state;
}
