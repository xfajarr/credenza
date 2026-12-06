import { useEffect, useState } from "react";
import { fetchLive, loadConfig, type LiveData, type MarketConfig } from "./hedera";

export const MODE: "mock" | "hedera" = process.env.NEXT_PUBLIC_MARKET === "hedera" ? "hedera" : "mock";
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

export function applyPoll(prev: LiveState, result: LiveData | Error, now: number): LiveState {
  if (result instanceof Error) return { ...prev, stale: true, error: result.message };
  if (!prev.stale && prev.data && JSON.stringify(prev.data) === JSON.stringify(result)) return prev;
  const delta = { ...prev.delta };
  for (const s of result.spreads) {
    const before = prev.data?.spreads.find((p) => p.provider === s.provider);
    if (before && before.bps !== s.bps) delta[s.provider] = { from: before.bps, to: s.bps };
  }
  return { ...prev, data: result, delta, stale: false, error: undefined, updatedAt: now };
}

/** The state to poll on top of: the same market keeps its state, a new one starts clean. */
export function forConfig(prev: LiveState, cfg: MarketConfig): LiveState {
  return prev.config?.market === cfg.market ? prev : { ...initialLive, config: cfg };
}

export function useLiveMarket(enabled: boolean): LiveState {
  const [state, setState] = useState<LiveState>(initialLive);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Each poll is scheduled after the previous one finishes, and re-reads /market.json
    // so an open dashboard follows a fresh demo deploy.
    const poll = async () => {
      try {
        const cfg: MarketConfig = await loadConfig();
        const data = await fetchLive(cfg);
        if (!cancelled) setState((s) => applyPoll(forConfig(s, cfg), data, Date.now()));
      } catch (err) {
        if (!cancelled) setState((s) => applyPoll(s, err instanceof Error ? err : new Error(String(err)), Date.now()));
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS);
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled]);
  return state;
}
