"use client";

import { ENS_APP, useEns } from "../data/ens";
import { Ens, Lock } from "./icons";

const RESOLVER = "0x67a68903f7969FeFe5088EA83464b8afbdD9085c";

export default function EnsPanel() {
  const ens = useEns();
  const registered = ens.agents?.some((a) => a.address || a.spread);
  return (
    <section>
      <h2><Ens /> ENSv2 · Sepolia</h2>
      {!ens.agents ? (
        <p className="muted">Resolving…</p>
      ) : !registered ? (
        <p className="muted">Names not resolving yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Name</th><th>Role</th><th>cds.spread</th><th>Status</th></tr>
          </thead>
          <tbody>
            {ens.agents.map((a) => (
              <tr key={a.name}>
                <td><a href={`${ENS_APP}/${a.name}`} target="_blank" rel="noreferrer">{a.name}</a></td>
                <td>{a.role ?? "-"}</td>
                <td className={a.status === "pruned" ? "bad" : a.spread ? "good" : ""}>
                  {a.spread ? `${(Number(a.spread) / 100).toFixed(2)}%` : "-"}
                </td>
                <td>{a.status ? <span className={`status ${a.status === "pruned" ? "failed" : "passed"}`}>{a.status}</span> : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="eac">
        <b><Lock /> Enhanced Access Control</b>
        <p>
          The keeper key can write <code>cds.spread</code> and nothing else. Role, payment, agent-context and addr stay
          owner-only, so a compromised keeper cannot redirect payments or rewrite identity.
        </p>
        <p className="small">
          Resolver{" "}
          <a href={`https://sepolia.etherscan.io/address/${RESOLVER}`} target="_blank" rel="noreferrer">
            {RESOLVER.slice(0, 8)}…{RESOLVER.slice(-6)} ↗
          </a>
          {" · "}status derived: spread ≥ 10% or empty = pruned
        </p>
      </div>
      <p className="muted small">
        Read live from ENS, nothing hard-coded. Hiring agents resolve <code>cds.spread</code> before they hire.
        {ens.market && <> Market: <code>{ens.market}</code></>}
      </p>
    </section>
  );
}
