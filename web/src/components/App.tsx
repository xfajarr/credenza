"use client";
import DecisionMeta from "./DecisionMeta";
import { hcsLink, type Decision as HDecision } from "../data/hedera";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BotDecision, Job, Spread } from "@credenza/shared";
import { initialState, nextStep, STEP_LABELS } from "../data/mock";
import { HASHSCAN } from "../data/hedera";
import { MODE, useLiveMarket, type LiveState } from "../data/source";
import AgentsPanel from "./AgentsPanel";
import AgentProfile from "./AgentProfile";
import { ago, stamp } from "../data/time";
import { ENS_APP, ensName } from "../data/ens";
import FactoryView, { C } from "./Scene";
import * as I from "./icons";
import "./App.css";

type Decision = BotDecision & Partial<Pick<HDecision, "sequence" | "consensusAt" | "by" | "model" | "confidence" | "amount" | "inputs">>;
type Tab = "agents" | "activity";
const STORY_CAPTIONS = [
  "Recruiter picks the cheapest spread and throws the job. The agent catches it.",
  "The agent finishes and shoves its output into the glass test core.",
  "Test FAILED. The agent pancakes; the recruiter is paid from its first-loss stake.",
  "Underwriter yanks its backing. The failed agent's spread shoots up.",
  "Next job goes to the cheaper agent. Tests pass, it celebrates.",
];

export default function App() {
  const live = useLiveMarket(MODE === "hedera");
  const [mock, setMock] = useState(initialState);
  const [step, setStep] = useState(0);

  // Story mode: replays the 5 demo beats on mock data (even in live mode) so every action can be seen.
  // ?story=1 autoplays (handy for the demo video)
  const [story, setStory] = useState<number | null>(null);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("story")) setStory(0); }, []);
  useEffect(() => {
    if (story === null) return;
    if (story >= STEP_LABELS.length) {
      const t = setTimeout(() => setStory(null), 3500);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setMock((m) => nextStep(m, story));
      setStory((n) => (n === null ? null : n + 1));
    }, story === 0 ? 600 : 6500);
    return () => clearTimeout(t);
  }, [story]);
  const playStory = () => { setMock(initialState()); setStory(0); };

  const isLive = MODE === "hedera" && story === null;
  const spreads = isLive ? live.data?.spreads : mock.spreads;
  const jobs = isLive ? live.data?.jobs : mock.jobs;
  const decisions: Decision[] | undefined = isLive ? live.data?.decisions : [...mock.decisions].reverse();
  const loading = isLive && !live.data;

  const latest = jobs?.[0];
  const payouts = jobs?.filter((j) => j.status === "failed").length ?? 0;
  const sorted = [...(spreads ?? [])].sort((a, b) => a.bps - b.bps || a.provider.localeCompare(b.provider));

  // phones/tablets in portrait: panel becomes a bottom sheet, scene stays centred
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)");
    const on = () => setNarrow(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [tab, setTab] = useState<Tab | null>(() => (new URLSearchParams(window.location.search).get("agent") ? null : "agents"));
  // ?agent=agent-bad deep-links straight to a profile
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get("agent"));
  const pick = (id: string) => { setSelected((cur) => (cur === id ? null : id)); setTab(null); };
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "agents", label: "Agents", icon: <I.Agent /> },
    { id: "activity", label: `Activity${jobs?.length ? ` · ${jobs.length}` : ""}`, icon: <I.HcsLog /> },
  ];

  return (
    <main className={`hud${tab || selected ? " sheet" : ""}`}>
      <FactoryView spreads={spreads ?? []} job={latest} jobs={jobs ?? []} payouts={payouts} shift={(tab || selected) && !narrow ? -3.4 : 0} onSelect={pick} selected={selected} />

      <header className="topbar">
        <div className="brand">
          <I.Logo className="logo" /> <span className="word">Credenza</span> <span className="dim">Glass Core Exchange</span>
        </div>
        <div className="controls">
          <button className="story-btn" onClick={playStory} disabled={story !== null}>
            {story === null ? "▶ Play story" : `${Math.min(story, STEP_LABELS.length)}/${STEP_LABELS.length}`}
          </button>
          {MODE === "hedera" ? (
            <LiveBar live={live} />
          ) : (
            <>
              <span className="badge">MOCK DATA</span>
              {step < STEP_LABELS.length ? (
                <button onClick={() => { setMock((s) => nextStep(s, step)); setStep((n) => n + 1); }}>
                  {step + 1}/{STEP_LABELS.length} · {STEP_LABELS[step]} →
                </button>
              ) : (
                <button onClick={() => { setMock(initialState()); setStep(0); }}>Replay</button>
              )}
            </>
          )}
        </div>
      </header>

      <div className="hero">
        {loading && <div className="hero-card dim">Loading Hedera…</div>}
        {sorted.map((s, i) => {
          const d = isLive ? live.delta[s.provider] : undefined;
          return (
            <div key={s.provider} className={`hero-card ${s.bps > 500 ? "risky" : "safe"}`}>
              <div className="hero-name">
                {s.provider} {i === 0 && <span className="pick">hired next</span>}
              </div>
              <div className="hero-label">spread</div>
              <div className="hero-num">{(s.bps / 100).toFixed(2)}%</div>
              <div className="hero-sub">
                {d ? (
                  <span className="delta">{(d.from / 100).toFixed(2)}% → {(d.to / 100).toFixed(2)}%</span>
                ) : (
                  <a href={`${ENS_APP}/${ensName(s.provider)}`} target="_blank" rel="noreferrer">{ensName(s.provider)} ↗</a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {story !== null && story > 0 && (
        <div className="caption" key={story}>
          <b>{Math.min(story, STEP_LABELS.length)}. {STEP_LABELS[Math.min(story, STEP_LABELS.length) - 1]}</b>
          <span>{STORY_CAPTIONS[Math.min(story, STEP_LABELS.length) - 1]}</span>
          <em>replay · demo data</em>
        </div>
      )}
      <Dock tabs={tabs} tab={tab} onPick={(id) => { setSelected(null); setTab(tab === id ? null : id); }} />

      {selected && (
        <AgentProfile id={selected} spreads={spreads} jobs={jobs} decisions={decisions} live={isLive} topicId={live.config?.topicId} onClose={() => setSelected(null)} />
      )}

      {tab && (
        <aside className="panel" key={tab}>
          <button className="close" onClick={() => setTab(null)} aria-label="Close panel"><I.Close /></button>
          {tab === "agents" && <AgentsPanel spreads={spreads} delta={isLive ? live.delta : {}} loading={loading} />}
          {tab === "activity" && (
            <>
            <section>
              <h2><I.Job /> Jobs</h2>
              {loading ? <p className="muted">Loading…</p> : !jobs?.length && <p className="muted">No jobs yet.</p>}
              <ul className="feed">
                {jobs?.map((j) => <JobRow key={j.id} job={j} live={isLive} />)}
              </ul>
            </section>
          
            <section>
              <h2><I.HcsLog /> Underwriter bot · Hedera HCS</h2>
              <p className="howto">observe on-chain → model proposes → guardrails check → act on-chain → reason on HCS</p>
              {loading ? <p className="muted">Loading…</p> : !decisions?.length && <p className="muted">No decisions yet.</p>}
              <ul className="feed">
                {decisions?.map((d) => (
                  <li key={d.sequence ?? `${d.ts}-${d.provider}-${d.action}`}>
                    <time title={stamp(d.ts)}>{ago(d.ts)}</time>
                    <span className={`action ${d.action}`}>{d.action}</span> <b>{d.provider}</b>
                    <DecisionMeta d={d} />
                    <span className="muted"> {d.reason}</span>
                    {d.sequence !== undefined && live.config && (
                      <a className="small" href={hcsLink(live.config.topicId, d)} target="_blank" rel="noreferrer">
                        #{d.sequence} ↗
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          
            </>
          )}
        </aside>
      )}

      {!selected && !tab && <div className="hint">tip: click a character to open its profile</div>}
      <div className="legend">
        <span><i style={{ background: C.cyan }} /> trusted · first-loss</span>
        <span><i style={{ background: C.coral }} /> risky · payout</span>
        <span><i style={{ background: C.violet }} /> underwriter backing</span>
        <span>column height = spread</span>
      </div>
    </main>
  );
}

/** Tab dock with a sliding indicator that springs between tabs. */
function Dock({ tabs, tab, onPick }: { tabs: { id: Tab; label: string; icon: React.ReactNode }[]; tab: Tab | null; onPick: (id: Tab) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = tab ? refs.current[tab] : null;
    setBox(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [tab, tabs.map((t) => t.label).join()]);
  return (
    <nav className="dock">
      <span className={`dock-ind ${box ? "" : "off"}`} style={box ? { transform: `translateX(${box.left}px)`, width: box.width } : undefined} />
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} className={tab === t.id ? "on" : ""} onClick={() => onPick(t.id)}>
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Hedera mark: dark disc with the two-crossbar H. */
function HederaLogo() {
  return (
    <svg className="hbar" viewBox="0 0 32 32" width="16" height="16" aria-label="Hedera">
      <circle cx="16" cy="16" r="16" fill="#222222" />
      <path d="M10 8.5h2.4v4.2h7.2V8.5H22v15h-2.4v-4.3h-7.2v4.3H10zm2.4 6.2v2.6h7.2v-2.6z" fill="#fff" />
    </svg>
  );
}

/** Compact live badge; hover or click reveals contract, topic and last update. */
function LiveBar({ live }: { live: LiveState }) {
  const [open, setOpen] = useState(false);
  const closeT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = () => { clearTimeout(closeT.current); setOpen(true); };
  const hide = () => { closeT.current = setTimeout(() => setOpen(false), 250); };
  const when = live.updatedAt ? new Date(live.updatedAt).toLocaleTimeString() : undefined;
  return (
    <div className={`livebar ${open ? "open" : ""}`} onMouseEnter={show} onMouseLeave={hide}>
      <button className={`badge ${live.stale ? "stale" : "live"}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="hpulse"><HederaLogo /></span> {live.stale ? "STALE" : "LIVE · HEDERA"}
      </button>
      <div className="livepop" role="dialog">
        {live.config && (
          <>
            <a href={`${HASHSCAN}/contract/${live.config.market}`} target="_blank" rel="noreferrer">
              <span>Contract</span> {live.config.market.slice(0, 8)}…{live.config.market.slice(-4)} ↗
            </a>
            <a href={`${HASHSCAN}/topic/${live.config.topicId}`} target="_blank" rel="noreferrer">
              <span>HCS topic</span> {live.config.topicId} ↗
            </a>
          </>
        )}
        {when && <div><span>Updated</span> {when}</div>}
        {live.stale && live.error && <div className="bad small">{live.error}</div>}
      </div>
    </div>
  );
}

function SpreadTable({
  spreads,
  delta,
  loading,
}: {
  spreads?: Spread[];
  delta: Record<string, { from: number; to: number }>;
  loading: boolean;
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Agent</th>
          <th>Spread</th>
          <th>First-loss (HBAR)</th>
          <th>Underwriter stake (HBAR)</th>
          <th>Recent fails</th>
        </tr>
      </thead>
      <tbody>
        {loading && (
          <tr>
            <td colSpan={5} className="muted">Loading…</td>
          </tr>
        )}
        {[...(spreads ?? [])]
          .sort((a, b) => a.bps - b.bps || a.provider.localeCompare(b.provider))
          .map((s, i) => {
            const d = delta[s.provider];
            return (
              <tr key={s.provider}>
                <td>
                  {s.provider} {i === 0 && <span className="pick">cheapest</span>}
                </td>
                <td className={s.bps > 500 ? "bad" : "good"}>
                  {(s.bps / 100).toFixed(2)}%
                  {d && (
                    <span className="delta">
                      {" "}
                      {(d.from / 100).toFixed(2)}% → {(d.to / 100).toFixed(2)}% ({d.to > d.from ? "+" : ""}
                      {d.to - d.from} bps)
                    </span>
                  )}
                </td>
                <td>{s.firstLoss}</td>
                <td>{s.underwriterStake}</td>
                <td>{s.recentFails}</td>
              </tr>
            );
          })}
      </tbody>
    </table>
  );
}

function JobRow({ job, live }: { job: Job; live: boolean }) {
  const ts = (job as Job & { ts?: number }).ts;
  return (
    <li>
      <time title={stamp(ts)}>{ago(ts) || "–"}</time>
      <span>#{job.id}</span> <span>{job.provider}</span> <span className="muted">{job.amount} HBAR</span>
      <span className={`status ${job.status}`}>{job.status}</span>
      {live &&
        (job.txHash ? (
          <a href={`${HASHSCAN}/transaction/${job.txHash}`} target="_blank" rel="noreferrer">
            HashScan
          </a>
        ) : (
          <span className="muted small">pending</span>
        ))}
    </li>
  );
}
