"use client";

// Bottom-right toasts for wallet transactions. Survive refresh (see data/txs.ts):
// every pending hash is re-watched on load until its receipt arrives.
import { useEffect } from "react";
import { useWaitForTransactionReceipt } from "wagmi";
import { HASHSCAN } from "../data/hedera";
import { txStore, useTxs, type Tx } from "../data/txs";

function Toast({ tx }: { tx: Tx }) {
  const r = useWaitForTransactionReceipt({ hash: tx.hash, chainId: 296, query: { enabled: tx.status === "pending" } });
  useEffect(() => {
    if (tx.status !== "pending") return;
    if (r.data) txStore.settle(tx.hash, r.data.status === "success" ? "success" : "failed");
  }, [r.data, tx.hash, tx.status]);
  // RPC hiccup or timeout is not a failure: keep polling until the receipt exists
  useEffect(() => {
    if (tx.status !== "pending" || !r.isError) return;
    const t = setTimeout(() => r.refetch(), 5000);
    return () => clearTimeout(t);
  }, [r.isError, r, tx.status]);
  // settled toasts fade away on their own
  useEffect(() => {
    if (tx.status === "pending") return;
    const t = setTimeout(() => txStore.dismiss(tx.hash), 8000);
    return () => clearTimeout(t);
  }, [tx.status, tx.hash]);
  return (
    <div className={`toast ${tx.status}`}>
      <span className="toast-ico">{tx.status === "pending" ? <i className="spin" /> : tx.status === "success" ? "✓" : "✕"}</span>
      <div className="toast-body">
        <b>{tx.label}</b>
        <span>
          {tx.status === "pending" ? "Waiting for Hedera…" : tx.status === "success" ? "Confirmed" : tx.error ?? "Reverted"}
          {" · "}
          <a href={`${HASHSCAN}/transaction/${tx.hash}`} target="_blank" rel="noreferrer">HashScan ↗</a>
        </span>
      </div>
      <button className="toast-x" onClick={() => txStore.dismiss(tx.hash)} aria-label="Dismiss">✕</button>
    </div>
  );
}

export default function TxToasts() {
  const txs = useTxs();
  if (!txs.length) return null;
  return <div className="toasts">{txs.map((t) => <Toast key={t.hash} tx={t} />)}</div>;
}
