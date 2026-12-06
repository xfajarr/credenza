// Pending wallet transactions, kept in localStorage so a refresh never loses track of them.
// Toasts read this store and watch each hash until its receipt lands.
import { useSyncExternalStore } from "react";

export type Tx = { hash: `0x${string}`; label: string; at: number; status: "pending" | "success" | "failed"; error?: string };

const KEY = "credenza.txs";
let txs: Tx[] = [];
const subs = new Set<() => void>();

function load() {
  if (typeof window === "undefined") return;
  try { txs = JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { txs = []; }
  // forget settled ones older than a day
  txs = txs.filter((t) => t.status === "pending" || Date.now() - t.at < 86_400_000);
}
load();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(txs)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}

export const txStore = {
  add(hash: Tx["hash"], label: string) {
    txs = [{ hash, label, at: Date.now(), status: "pending" as const }, ...txs.filter((t) => t.hash !== hash)].slice(0, 10);
    save();
  },
  settle(hash: Tx["hash"], status: "success" | "failed", error?: string) {
    txs = txs.map((t) => (t.hash === hash ? { ...t, status, error, at: Date.now() } : t));
    save();
  },
  dismiss(hash: Tx["hash"]) {
    txs = txs.filter((t) => t.hash !== hash);
    save();
  },
};

const subscribe = (f: () => void) => {
  subs.add(f);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { load(); f(); } };
  window.addEventListener("storage", onStorage); // other tabs
  return () => { subs.delete(f); window.removeEventListener("storage", onStorage); };
};

export const useTxs = () => useSyncExternalStore(subscribe, () => txs, () => txs);
