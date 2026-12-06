"use client";

// "Back this agent": anyone can stake HBAR next to our underwriter and earn a share of the premium.
// stakeUnderwriter(provider) is payable (min 1 HBAR first time, StakeLocked while a job is open);
// requestWithdraw(provider) returns all of it.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { parseEther, parseGwei } from "viem";
import { useChainId, useReadContract, useSwitchChain, useWriteContract } from "wagmi";
import { txStore, useTxs } from "../data/txs";

const HEDERA_TESTNET = 296;
// Hedera JSON-RPC wants legacy gas at (or above) the network price.
const GAS = { gasPrice: parseGwei("1820"), type: "legacy" as const };

const abi = [
  { type: "function", name: "stakeUnderwriter", stateMutability: "payable", inputs: [{ name: "provider", type: "address" }], outputs: [] },
  { type: "function", name: "requestWithdraw", stateMutability: "nonpayable", inputs: [{ name: "provider", type: "address" }], outputs: [] },
  {
    type: "function", name: "backingOf", stateMutability: "view",
    inputs: [{ name: "provider", type: "address" }, { name: "underwriter", type: "address" }], outputs: [{ type: "uint256" }],
  },
  { type: "error", name: "StakeLocked", inputs: [] },
  { type: "error", name: "StakeTooSmall", inputs: [] },
  { type: "error", name: "NothingToWithdraw", inputs: [] },
  { type: "error", name: "TooManyUnderwriters", inputs: [] },
  { type: "error", name: "ZeroAmount", inputs: [] },
] as const;

const FRIENDLY: Record<string, string> = {
  StakeLocked: "This agent has a job open right now. Try again once it settles.",
  StakeTooSmall: "First stake must be at least 1 HBAR.",
  NothingToWithdraw: "You have no backing on this agent.",
  TooManyUnderwriters: "This agent already has the maximum number of backers.",
  ZeroAmount: "Enter an amount above 0.",
};

function explain(e: unknown) {
  const msg = (e as { shortMessage?: string; message?: string })?.shortMessage ?? String((e as Error)?.message ?? e);
  const hit = Object.keys(FRIENDLY).find((k) => msg.includes(k));
  if (hit) return FRIENDLY[hit];
  if (/rejected|denied/i.test(msg)) return "Cancelled in wallet.";
  return msg.split("\n")[0];
}

function StakeForm({ market, provider, name, onSent }: { market?: string; provider?: string; name: string; onSent?: () => void }) {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const [amount, setAmount] = useState("1");
  const [err, setErr] = useState<string>();
  const { writeContractAsync, isPending, reset } = useWriteContract();
  // pending txs live in the persistent store, so this survives a refresh
  const pendingHere = useTxs().some((t) => t.status === "pending" && t.label.endsWith(name));
  const mine = useReadContract({
    address: market as `0x${string}`, abi, functionName: "backingOf",
    args: [provider as `0x${string}`, address as `0x${string}`],
    chainId: HEDERA_TESTNET,
    query: { enabled: !!market && !!provider && !!address, refetchInterval: 8000 },
  });

  if (!market || !provider) return null;
  const myHbar = mine.data !== undefined ? Number(mine.data) / 1e8 /* contract keeps tinybars */ : 0;
  const busy = isPending || pendingHere;

  const send = async (fn: "stakeUnderwriter" | "requestWithdraw") => {
    setErr(undefined); reset();
    try {
      if (chainId !== HEDERA_TESTNET) await switchChainAsync({ chainId: HEDERA_TESTNET });
      const base = { address: market as `0x${string}`, abi, args: [provider as `0x${string}`] as const, chainId: HEDERA_TESTNET, ...GAS };
      // JSON-RPC value is in weibar (18 decimals), the contract sees tinybars
      const hash = fn === "stakeUnderwriter"
        ? await writeContractAsync({ ...base, functionName: fn, value: parseEther(amount || "0") })
        : await writeContractAsync({ ...base, functionName: fn });
      txStore.add(hash, fn === "stakeUnderwriter" ? `Stake ${amount} HBAR on ${name}` : `Withdraw ${myHbar.toFixed(2)} HBAR from ${name}`);
      onSent?.();
    } catch (e) { setErr(explain(e)); }
  };

  return (
    <>
      <h2>Stake on {name}</h2>
      <p className="muted small">
        Stake HBAR next to our underwriter. You earn a share of the premium when it passes and absorb losses past the
        agent&apos;s first-loss stake when it fails. Withdraw any time no job is open.
      </p>
      {!isConnected ? (
        <button className="primary" onClick={() => open()}>Connect wallet</button>
      ) : (
        <>
          <div className="back-row">
            <label>
              <input type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={busy} />
              <span>HBAR</span>
            </label>
            <button className="primary" disabled={busy || !(Number(amount) > 0)} onClick={() => send("stakeUnderwriter")}>
              {isPending ? "Confirm in wallet…" : pendingHere ? "Pending…" : "Stake"}
            </button>
            {myHbar > 0 && (
              <button disabled={busy} onClick={() => send("requestWithdraw")}>Withdraw {myHbar.toFixed(2)}</button>
            )}
          </div>
          <div className="back-meta small">
            <button className="linkish" onClick={() => open({ view: "Account" })}>
              {address?.slice(0, 6)}…{address?.slice(-4)}
            </button>
            {myHbar > 0 && <span> · your backing {myHbar.toFixed(2)} HBAR</span>}
          </div>
        </>
      )}
      {err && <p className="err small">{err}</p>}
    </>
  );
}

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** One "Stake" button; the form opens as a centred dialog (desktop) or a bottom drawer (phone). */
export default function BackAgent({ compact, ...props }: { market?: string; provider?: string; name: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  if (!props.market || !props.provider) return null;
  return (
    <>
      <button className={`stake-btn${compact ? " compact" : ""}`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        <span className="stake-tile"><img src={`${BASE}/stake-icon.png`} alt="" width={40} height={40} /></span>
        <span className="stake-label">Stake</span>
      </button>
      {open && createPortal(
        <div className="stake-scrim" onClick={() => setOpen(false)}>
          <div className="stake-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <span className="stake-grip" />
            <button className="stake-x" onClick={() => setOpen(false)} aria-label="Close">✕</button>
            <img className="stake-art" src={`${BASE}/stake-icon.png`} alt="" width={64} height={64} />
            <StakeForm {...props} onSent={() => setOpen(false)} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
