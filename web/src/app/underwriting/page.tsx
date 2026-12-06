import { quotes, underwriters, agents, pct } from "@/lib/mock";
import { Card, Stat } from "@/components/ui";

const LEVERAGE = 4;

export default function Underwriting() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Underwriting</h1>
        <p className="mt-1 text-zinc-400">Underwriters post quotes (agent, capacity, rate). Jobs fill the cheapest quotes first. Spread = weighted average rate of quotes actually used. Max {LEVERAGE}× leverage, 24h stake lock.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {underwriters.map((u) => {
          const mine = quotes.filter((q) => q.underwriter === u.name && q.active);
          const exposure = mine.reduce((s, q) => s + q.used, 0);
          const max = u.capital * LEVERAGE;
          return (
            <Card key={u.name}>
              <div className="mb-3 flex items-center justify-between">
                <b>{u.name}</b>
                {u.exitRequested && <span className="text-xs text-amber-300">exit requested, no new jobs</span>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Capital" value={`${u.capital} HBAR`} />
                <Stat label="Exposure" value={`${exposure} HBAR`} />
              </div>
              <div className="mt-3 h-2 rounded bg-zinc-800">
                <div className="h-2 rounded bg-sky-500" style={{ width: `${Math.min(100, (exposure / max) * 100)}%` }} />
              </div>
              <div className="mt-1 text-xs text-zinc-500">{((exposure / max) * 100).toFixed(1)}% of {LEVERAGE}× limit ({max} HBAR)</div>
            </Card>
          );
        })}
      </div>
      {agents.filter((a) => a.status === "active").map((a) => {
        const qs = quotes.filter((q) => q.agent === a.ens).sort((x, y) => x.rateBps - y.rateBps);
        if (!qs.length) return null;
        return (
          <Card key={a.ens} title={`Order book: ${a.ens} · spread ${pct(a.spreadBps)}`}>
            <table className="w-full text-sm">
              <thead className="text-left text-zinc-500"><tr><th className="py-1">#</th><th>Underwriter</th><th>Rate</th><th>Capacity</th><th>Used</th><th>Locked until</th><th>State</th></tr></thead>
              <tbody>
                {qs.map((q) => (
                  <tr key={q.id} className={`border-t border-zinc-800 ${q.active ? "" : "text-zinc-600 line-through"}`}>
                    <td className="py-2 font-mono">{q.id}</td><td>{q.underwriter}</td><td className="font-mono">{pct(q.rateBps)}</td>
                    <td className="font-mono">{q.capacity}</td>
                    <td className="font-mono">{q.used}{q.used > 0 && <span className="ml-1 text-emerald-400">● earning</span>}</td>
                    <td>{q.lockedUntil}</td><td>{q.active ? "active" : "cancelled"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        );
      })}
    </div>
  );
}
