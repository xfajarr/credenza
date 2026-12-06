"use client";

import { useState } from "react";
import type { BotDecision, Job, Spread } from "@credenza/shared";
import { initialState, nextStep, STEP_LABELS } from "../data/mock";
import { HASHSCAN } from "../data/hedera";
import { MODE, useLiveMarket, type LiveState } from "../data/source";
import EnsPanel from "./EnsPanel";
import "./App.css";

type Decision = BotDecision & { sequence?: number };

export default function App() {
  const live = useLiveMarket(MODE === "hedera");
  const [mock, setMock] = useState(initialState);
  const [step, setStep] = useState(0);

  const isLive = MODE === "hedera";
  const spreads = isLive ? live.data?.spreads : mock.spreads;
  const jobs = isLive ? live.data?.jobs : mock.jobs;
  const decisions: Decision[] | undefined = isLive ? live.data?.decisions : [...mock.decisions].reverse();
  const loading = isLive && !live.data;

  return (
    <main>
      <header>
        <h1>Credenza</h1>
        <p>Every agent has a price for its risk. Hirers read the price, not a rating.</p>
        <div className="controls">
          {isLive ? (
            <LiveBar live={live} />
          ) : (
            <>
              <span className="badge">MOCK DATA</span>
              {step < STEP_LABELS.length ? (
                <button onClick={() => { setMock((s) => nextStep(s, step)); setStep((n) => n + 1); }}>
                  {STEP_LABELS[step]} →
                </button>
              ) : (
                <button onClick={() => { setMock(initialState()); setStep(0); }}>Reset</button>
              )}
            </>
          )}
        </div>
      </header>

      <section>
        <h2>Agents: price of cover (spread)</h2>
        <SpreadTable spreads={spreads} delta={isLive ? live.delta : {}} loading={loading} />
        <p className="muted small">
          spread = 3% − first-loss discount (0.05% per HBAR, max 2%) + 4% per failure in the last 3 jobs + 5% if no
          underwriter backs the agent. The hirer hires the cheapest.
        </p>
      </section>

      <EnsPanel />

      <div className="cols">
        <section>
          <h2>Jobs</h2>
          {loading ? <p className="muted">Loading…</p> : !jobs?.length && <p className="muted">No jobs yet.</p>}
          <ul className="feed">
            {jobs?.map((j) => <JobRow key={j.id} job={j} live={isLive} />)}
          </ul>
        </section>

        <section>
          <h2>Underwriter bot (HCS)</h2>
          {loading ? (
            <p className="muted">Loading…</p>
          ) : (
            !decisions?.length && <p className="muted">No decisions yet.</p>
          )}
          <ul className="feed">
            {decisions?.map((d) => (
              <li key={d.sequence ?? `${d.ts}-${d.provider}-${d.action}`}>
                <span className={`action ${d.action}`}>{d.action}</span> <span>{d.provider}</span>
                <span className="muted"> {d.reason}</span>
                {d.sequence !== undefined && live.config && (
                  <a
                    className="muted"
                    href={`${HASHSCAN}/topic/${live.config.topicId}/message/${d.sequence}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    #{d.sequence}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

function LiveBar({ live }: { live: LiveState }) {
  const when = live.updatedAt ? new Date(live.updatedAt).toLocaleTimeString() : undefined;
  return (
    <>
      <span className={`badge ${live.stale ? "stale" : "live"}`}>{live.stale ? "STALE, RETRYING" : "LIVE · HEDERA TESTNET"}</span>
      {live.config && (
        <>
          <a href={`${HASHSCAN}/contract/${live.config.market}`} target="_blank" rel="noreferrer">
            Contract
          </a>
          <a href={`${HASHSCAN}/topic/${live.config.topicId}`} target="_blank" rel="noreferrer">
            Topic {live.config.topicId}
          </a>
        </>
      )}
      {when && <span className="muted small">updated {when}</span>}
      {live.stale && live.error && <span className="muted small">({live.error})</span>}
    </>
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
  return (
    <li>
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
