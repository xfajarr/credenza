"use client";

// One place for everything about an agent: Hedera price (source of truth) + its ENS identity
// (where the keeper publishes that price for other agents to read).
import type { Spread } from "@credenza/shared";
import { ENS_APP, ensName, useEns } from "../data/ens";
import { EnsMark, Lock } from "./icons";
import BackAgent from "./BackAgent";
import { Avatar, META } from "./AgentProfile";

const RESOLVER = "0x67a68903f7969FeFe5088EA83464b8afbdD9085c";
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

export default function AgentsPanel({
  spreads,
  delta,
  loading,
  market,
  actors,
}: {
  market?: string;
  actors?: Record<string, string>;
  spreads?: Spread[];
  delta: Record<string, { from: number; to: number }>;
  loading: boolean;
}) {
  const ens = useEns();
  const rec = (actor: string) => ens.agents?.find((a) => a.name === ensName(actor));
  const sorted = [...(spreads ?? [])].sort((a, b) => a.bps - b.bps || a.provider.localeCompare(b.provider));
  const others = ["hirer", "bot"];

  return (
    <div className="agents">
      <div className="ahead">
        <span>Agents · cheapest spread gets hired</span>
        <span className="tip" tabIndex={0}>
          ?
          <span className="tipbox">
            Each agent&apos;s <b>spread</b> is the price to insure a job against it failing. Cheaper means more trusted, so
            it gets hired. The price lives on Hedera and is published to the agent&apos;s ENS name.
            <br /><br />
            spread = 3% − first-loss discount (0.05%/HBAR, max 2%) + 4% per failure in last 3 jobs + 5% if no
            underwriter. ≥ 10% = pruned.
          </span>
        </span>
      </div>
      {loading && <p className="muted">Loading…</p>}
      {sorted.map((s, i) => {
        const e = rec(s.provider);
        const ensBps = e?.spread ? Number(e.spread) : undefined;
        const synced = ensBps === s.bps;
        const pruned = e?.status === "pruned";
        const d = delta[s.provider];
        return (
          <div key={s.provider} className={`acard ${s.bps > 500 ? "risky" : "safe"}`}>
            <div className="acard-top" style={{ background: META[s.provider]?.banner }}>
              <div className="aav"><Avatar id={s.provider} close /></div>
              <div className="aid">
                <div className="aname">
                  {s.provider} {i === 0 && <span className="pick">hired next</span>}
                </div>
                <a className="small" href={`${ENS_APP}/${ensName(s.provider)}`} target="_blank" rel="noreferrer">
                  {ensName(s.provider)} ↗
                </a>
                <BackAgent compact market={market} provider={actors?.[s.provider]} name={META[s.provider]?.title ?? s.provider} />
              </div>
              <div className="aprice">
                {pct(s.bps)}
                {d && <div className="delta">{pct(d.from)} → {pct(d.to)}</div>}
              </div>
            </div>
            <div className="astats">
              <div><span>First-loss</span>{s.firstLoss} HBAR</div>
              <div><span>Backing</span>{s.underwriterStake} HBAR</div>
              <div><span>Recent fails</span>{s.recentFails}</div>
            </div>
            <div className="aens">
              <span>ENS cds.spread</span>
              <b>{ensBps !== undefined ? pct(ensBps) : "–"}</b>
              {ensBps !== undefined && (
                <em className={synced ? "ok" : "lag"}>{synced ? "✓ synced" : "keeper updating"}</em>
              )}
              {e?.status && <span className={`status ${pruned ? "failed" : "passed"}`}>{e.status}</span>}
            </div>
          </div>
        );
      })}

      <div className="others">
        {others.map((a) => {
          const e = rec(a);
          return (
            <a key={a} href={`${ENS_APP}/${ensName(a)}`} target="_blank" rel="noreferrer" style={{ background: META[a]?.banner }}>
              <i className="aav sm"><Avatar id={a} close /></i>
              <span>{e?.role ?? (a === "bot" ? "underwriter" : "hirer")}</span> {ensName(a)} ↗
            </a>
          );
        })}
      </div>

      <div className="eac">
        <b><Lock /> Keeper can only write cds.spread</b>
        <p>
          ENSv2 Enhanced Access Control: role, payment, agent-context and address stay owner-only, so a compromised keeper
          cannot redirect payments.{" "}
          <a href={`https://sepolia.etherscan.io/address/${RESOLVER}`} target="_blank" rel="noreferrer">Resolver ↗</a>
        </p>
        <a className="ensby" href={ENS_APP} target="_blank" rel="noreferrer"><EnsMark /> Powered by ENSv2 · Sepolia</a>
      </div>
    </div>
  );
}
