"use client";
import DecisionMeta from "./DecisionMeta";
import BackAgent from "./BackAgent";
import { hcsLink, type Decision as HDecision } from "../data/hedera";

// Agent profile: banner + live 3D avatar, key facts, and that agent's own activity.
import { Canvas } from "@react-three/fiber";
import type { BotDecision, Job, Spread } from "@credenza/shared";
import { AgentBad, AgentGood, Recruiter, Underwriter, type Beat } from "./Characters";
import { ENS_APP, ensName, useEns } from "../data/ens";
import { HASHSCAN } from "../data/hedera";
import { Close } from "./icons";
import { ago, stamp } from "../data/time";

type Decision = BotDecision & Partial<Pick<HDecision, "sequence" | "consensusAt" | "rule" | "by" | "model" | "confidence" | "amount" | "inputs">>;
const IDLE: Beat = { gag: "idle", n: 0 };
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

export const META: Record<string, { title: string; role: string; blurb: string; banner: string }> = {
  hirer: { title: "Recruiter", role: "hirer", blurb: "Posts invoice jobs and hires whichever agent has the cheapest spread.", banner: "linear-gradient(135deg,#dfe8fb,#f3f6ff)" },
  "agent-good": { title: "Agent Good", role: "provider", blurb: "Reliable invoice-to-JSON worker. Passes tests, so its cover is cheap.", banner: "linear-gradient(135deg,#cdeffb,#eaf8fd)" },
  "agent-bad": { title: "Agent Bad", role: "provider", blurb: "Degrade mode: fails the canary test, so its cover gets expensive.", banner: "linear-gradient(135deg,#ffd9d3,#fff0ed)" },
  bot: { title: "Underwriter", role: "underwriter", blurb: "Backs agents with stake. Pulls backing when an agent fails.", banner: "linear-gradient(135deg,#e2dcff,#f4f1ff)" },
};

export function Avatar({ id, close = false }: { id: string; close?: boolean }) {
  return (
    <Canvas camera={{ position: [0, 1.3, close ? 2.3 : 3.4], fov: 38 }} onCreated={({ camera }) => camera.lookAt(0, 1, 0)} gl={{ alpha: true }}>
      <hemisphereLight args={["#ffffff", "#c9d2ea", 1.3]} />
      <directionalLight position={[2, 4, 3]} intensity={1.8} />
      <group rotation={[0, id === "bot" ? -0.5 : 0, 0]}>
        {id === "hirer" && <Recruiter beat={IDLE} />}
        {id === "agent-good" && <AgentGood beat={IDLE} />}
        {id === "agent-bad" && <AgentBad beat={IDLE} fails={1} />}
        {id === "bot" && <Underwriter beat={IDLE} />}
      </group>
    </Canvas>
  );
}

export default function AgentProfile({
  id, spreads, jobs, decisions, live, topicId, market, actors, onClose,
}: {
  id: string; spreads?: Spread[]; jobs?: Job[]; decisions?: Decision[]; live: boolean; topicId?: string; market?: string; actors?: Record<string, string>; onClose: () => void;
}) {
  const m = META[id] ?? META.hirer;
  const ens = useEns();
  const e = ens.agents?.find((a) => a.name === ensName(id));
  const sp = spreads?.find((s) => s.provider === id);
  const cheapest = [...(spreads ?? [])].sort((a, b) => a.bps - b.bps)[0]?.provider;
  const myJobs = (jobs ?? []).filter((j) => id === "hirer" || id === "bot" || j.provider === id);
  const myDecisions = (decisions ?? []).filter((d) => id === "bot" || d.provider === id);

  type Item = { kind: "job"; j: Job; ts: number } | { kind: "dec"; d: Decision; ts: number };
  const timeline: Item[] = [
    ...myJobs.map((j) => ({ kind: "job" as const, j, ts: (j as Job & { ts?: number }).ts ?? 0 })),
    ...myDecisions.map((d) => ({ kind: "dec" as const, d, ts: d.ts })),
  ].sort((x, y) => y.ts - x.ts);

  const facts: [string, React.ReactNode][] = sp
    ? [
        ["Spread", <b key="s" className={sp.bps > 500 ? "bad" : "good"}>{pct(sp.bps)}{cheapest === id ? " · hired next" : ""}</b>],
        ["First-loss stake", `${sp.firstLoss} HBAR`],
        ["Underwriter backing", `${sp.underwriterStake} HBAR`],
        ["Recent fails", sp.recentFails],
        ["ENS cds.spread", e?.spread ? `${pct(Number(e.spread))}${Number(e.spread) === sp.bps ? " ✓ synced" : ""}` : "–"],
        ["Status", e?.status ?? "–"],
      ]
    : id === "hirer"
      ? [["Jobs posted", jobs?.length ?? 0], ["Payouts received", jobs?.filter((j) => j.status === "failed").length ?? 0], ["Hires", cheapest ? `cheapest spread (${cheapest})` : "–"]]
      : [["Decisions logged", decisions?.length ?? 0], ["Withdrawals", decisions?.filter((d) => d.action === "withdraw").length ?? 0], ["Log", "Hedera HCS"]];

  return (
    <aside className="panel profile" key={id}>
      <button className="close" onClick={onClose} aria-label="Close"><Close /></button>
      <div className="pbanner" style={{ background: m.banner }} />
      <div className="pavatar"><Avatar id={id} /></div>
      <div className="pbody">
        <div className="pname">{m.title}</div>
        <div className="prole">
          <span className="pick">{e?.role ?? m.role}</span>
          <a href={`${ENS_APP}/${ensName(id)}`} target="_blank" rel="noreferrer">{ensName(id)} ↗</a>
        </div>
        <p className="lead">{m.blurb}</p>
        <dl className="pfacts">
          {facts.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {live && (id === "agent-good" || id === "agent-bad") && <BackAgent market={market} provider={actors?.[id]} name={m.title} />}
        <h2>Activity <span className="muted small">· {timeline.length}</span></h2>
        {!myJobs.length && !myDecisions.length && <p className="muted small">Nothing yet.</p>}
        <ul className="feed pscroll">
          {timeline.map((it) =>
            it.kind === "job" ? (
              <li key={`j${it.j.id}`}>
                <time title={stamp(it.ts)}>{ago(it.ts) || "–"}</time>
                <span className={`status ${it.j.status}`}>{it.j.status}</span> job #{it.j.id} · {it.j.amount} HBAR
                {id === "hirer" || id === "bot" ? <span className="muted"> → {it.j.provider}</span> : null}
                {live && it.j.txHash && <a className="small" href={`${HASHSCAN}/transaction/${it.j.txHash}`} target="_blank" rel="noreferrer">tx ↗</a>}
              </li>
            ) : (
              <li key={`d${it.d.sequence ?? it.d.ts}${it.d.provider}`}>
                <time title={stamp(it.ts)}>{ago(it.ts)}</time>
                <span className={`action ${it.d.action}`}>{it.d.action}</span>
                {id === "bot" && <b>{it.d.provider}</b>}
                <DecisionMeta d={it.d} />
                <span className="muted"> {it.d.reason}</span>
                {it.d.sequence !== undefined && topicId && (
                  <a className="small" href={hcsLink(topicId, it.d)} target="_blank" rel="noreferrer">#{it.d.sequence} ↗</a>
                )}
              </li>
            ),
          )}
        </ul>
      </div>
    </aside>
  );
}
