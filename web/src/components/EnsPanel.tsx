"use client";

import { ENS_APP, ENS_PARENT, useEns } from "../data/ens";

export default function EnsPanel() {
  const ens = useEns();
  const registered = ens.agents?.some((a) => a.address || a.spread);
  return (
    <section>
      <h2>
        ENS (Sepolia): <a href={`${ENS_APP}/${ENS_PARENT}`} target="_blank" rel="noreferrer">{ENS_PARENT}</a>
      </h2>
      {!ens.agents ? (
        <p className="muted">Resolving…</p>
      ) : !registered ? (
        <p className="muted">Names not registered yet. Run <code>pnpm --filter @credenza/agents ens:subnames</code> then the keeper.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Name</th><th>Role</th><th>cds.spread</th><th>cds.status</th><th>Updated by keeper</th></tr>
          </thead>
          <tbody>
            {ens.agents.map((a) => (
              <tr key={a.name}>
                <td><a href={`${ENS_APP}/${a.name}`} target="_blank" rel="noreferrer">{a.name}</a></td>
                <td>{a.role ?? "-"}</td>
                <td>{a.spread ? `${(Number(a.spread) / 100).toFixed(2)}%` : "-"}</td>
                <td className={a.status === "pruned" ? "bad" : a.status ? "good" : ""}>{a.status ?? "-"}</td>
                <td className="muted small">{a.updated ? new Date(a.updated).toLocaleTimeString() : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">
        Read live from the ENS resolver, nothing hard-coded. The keeper copies each agent&apos;s spread from Hedera into the
        <code> cds.spread</code> text record. Hiring agents resolve it before they hire.
        {ens.market && <> Market: <code>{ens.market}</code></>}
      </p>
    </section>
  );
}
