"use client";

// Agent profile: banner + live 3D avatar, key facts, and that agent's own activity.
import { Canvas } from "@react-three/fiber";
import type { BotDecision, Job, Spread } from "@credenza/shared";
import { AgentBad, AgentGood, Recruiter, Underwriter, type Beat } from "./Characters";
import { ENS_APP, ensName, useEns } from "../data/ens";
import { HASHSCAN } from "../data/hedera";
import { Close } from "./icons";

type Decision = BotDecision & { sequence?: number };
const IDLE: Beat = { gag: "idle", n: 0 };
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

const META: Record<string, { title: string; role: string; blurb: string; banner: string }> = {
  hirer: { title: "Recruiter", role: "hirer", blurb: "Posts invoice jobs and hires whichever agent has the cheapest spread.", banner: "linear-gradient(135deg,#dfe8fb,#f3f6ff)" },
  "agent-good": { title: "Agent Good", role: "provider", blurb: "Reliable invoice-to-JSON worker. Passes tests, so its cover is cheap.", banner: "linear-gradient(135deg,#cdeffb,#eaf8fd)" },
  "agent-bad": { title: "Agent Bad", role: "provider", blurb: "Degrade mode: fails the canary test, so its cover gets expensive.", banner: "linear-gradient(135deg,#ffd9d3,#fff0ed)" },
  bot: { title: "Underwriter", role: "underwriter", blurb: "Backs agents with stake. Pulls backing when an agent fails.", banner: "linear-gradient(135deg,#e2dcff,#f4f1ff)" },
};

function Avatar({ id }: { id: string }) {
  return (
    <Canvas camera={{ position: [0, 1.4, 3.4], fov: 38 }} onCreated={({ camera }) => camera.lookAt(0, 1, 0)} gl={{ alpha: true }}>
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
  id, spreads, jobs, decisions, live, topicId, onClose,
}: {
  id: string; spreads?: Spread[]; jobs?: Job[]; decisions?: Decision[]; live: boolean; topicId?: string; onClose: () => void;
}) {
  const m = META[id] ?? META.hirer;
  const ens = useEns();
  const e = ens.agents?.find((a) => a.name === ensName(id));
  const sp = spreads?.find((s) => s.provider === id);
  const cheapest = [...(spreads ?? [])].sort((a, b) => a.bps - b.bps)[0]?.provider;
  const myJobs = (jobs ?? []).filter((j) => id === "hirer" || id === "bot" || j.provider === id);
  const myDecisions = (decisions ?? []).filter((d) => id === "bot" || d.provider === id);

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
        <h2>Activity</h2>
        {!myJobs.length && !myDecisions.length && <p className="muted small">Nothing yet.</p>}
        <ul className="feed">
          {myJobs.map((j) => (
            <li key={`j${j.id}`}>
              <span className={`status ${j.status}`}>{j.status}</span> job #{j.id} · {j.amount} HBAR
              {id === "hirer" || id === "bot" ? <span className="muted"> → {j.provider}</span> : null}
              {live && j.txHash && <a className="small" href={`${HASHSCAN}/transaction/${j.txHash}`} target="_blank" rel="noreferrer">tx ↗</a>}
            </li>
          ))}
          {myDecisions.map((d) => (
            <li key={`d${d.sequence ?? d.ts}${d.provider}`}>
              <span className={`action ${d.action}`}>{d.action}</span>
              {id === "bot" && <b>{d.provider}</b>}
              <span className="muted"> {d.reason}</span>
              {d.sequence !== undefined && topicId && (
                <a className="small" href={`${HASHSCAN}/topic/${topicId}/message/${d.sequence}`} target="_blank" rel="noreferrer">#{d.sequence} ↗</a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
