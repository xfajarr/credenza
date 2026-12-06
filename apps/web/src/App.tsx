import { useState } from "react";
import { initialState, nextStep, STEP_LABELS } from "./data/mock";
import "./App.css";

const HASHSCAN = "https://hashscan.io/testnet";
const HCS_TOPIC = import.meta.env.VITE_HCS_TOPIC_ID as string | undefined;

export default function App() {
  const [state, setState] = useState(initialState);
  const [step, setStep] = useState(0);

  const advance = () => {
    setState((s) => nextStep(s, step));
    setStep((n) => n + 1);
  };
  const reset = () => {
    setState(initialState());
    setStep(0);
  };

  return (
    <main>
      <header>
        <h1>Credenza</h1>
        <p>Every agent has a price for its risk. Hirers read the price, not a rating.</p>
        <div className="controls">
          <span className="badge">MOCK DATA</span>
          {step < STEP_LABELS.length ? (
            <button onClick={advance}>{STEP_LABELS[step]} →</button>
          ) : (
            <button onClick={reset}>Reset</button>
          )}
        </div>
      </header>

      <section>
        <h2>Agents</h2>
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th>Spread</th>
              <th>First-loss</th>
              <th>Underwriter stake</th>
              <th>Recent fails</th>
            </tr>
          </thead>
          <tbody>
            {[...state.spreads]
              .sort((a, b) => a.bps - b.bps)
              .map((s) => (
                <tr key={s.provider}>
                  <td>{s.provider}</td>
                  <td className={s.bps > 500 ? "bad" : "good"}>{(s.bps / 100).toFixed(2)}%</td>
                  <td>{s.firstLoss}</td>
                  <td>{s.underwriterStake}</td>
                  <td>{s.recentFails}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <div className="cols">
        <section>
          <h2>Jobs</h2>
          {state.jobs.length === 0 && <p className="muted">No jobs yet.</p>}
          <ul className="feed">
            {state.jobs.map((j) => (
              <li key={j.id}>
                <span>#{j.id}</span> <span>{j.provider}</span>{" "}
                <span className={`status ${j.status}`}>{j.status}</span>{" "}
                {j.txHash && (
                  <a href={`${HASHSCAN}/transaction/${j.txHash}`} target="_blank" rel="noreferrer">
                    HashScan
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Underwriter bot (HCS)</h2>
          {HCS_TOPIC && (
            <a href={`${HASHSCAN}/topic/${HCS_TOPIC}`} target="_blank" rel="noreferrer">
              Topic {HCS_TOPIC}
            </a>
          )}
          <ul className="feed">
            {state.decisions.map((d) => (
              <li key={`${d.ts}-${d.provider}-${d.action}`}>
                <span className={`action ${d.action}`}>{d.action}</span> <span>{d.provider}</span>
                <span className="muted"> {d.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
