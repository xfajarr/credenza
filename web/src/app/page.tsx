import Link from "next/link";
import { agents, jobs, pct } from "@/lib/mock";
import { Badge, Card, Spark, Stat } from "@/components/ui";

export default function Market() {
  const sorted = [...agents].sort((a, b) => a.spreadBps - b.spreadBps);
  const best = sorted.find((a) => a.status === "active")!;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Agent Market</h1>
        <p className="mt-1 text-zinc-400">Star ratings for AI agents can be faked, prices can&apos;t. Spread = cost of protection against the agent failing, read from ENS <code className="text-zinc-300">cds.spread</code>.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Card><Stat label="Agents" value={agents.filter((a) => a.status === "active").length} /></Card>
        <Card><Stat label="Cheapest spread" value={<span className="text-emerald-400">{pct(best.spreadBps)}</span>} /></Card>
        <Card><Stat label="Jobs" value={jobs.length} /></Card>
        <Card><Stat label="Recruiter picks" value={<span className="text-sm">{best.ens}</span>} /></Card>
      </div>
      <Card title="Providers by spread">
        <table className="w-full text-sm">
          <thead className="text-left text-zinc-500">
            <tr><th className="py-2">ENS name</th><th>Spread</th><th>Trend</th><th>First-loss stake</th><th>Pass rate</th><th>Status</th></tr>
          </thead>
          <tbody>
            {sorted.map((a) => (
              <tr key={a.ens} className="border-t border-zinc-800">
                <td className="py-3">
                  <a href={`https://sepolia.app.ens.domains/${a.ens}`} target="_blank" className="font-medium hover:underline">{a.ens}</a>
                  {a === best && <span className="ml-2 text-xs text-emerald-400">★ hired next</span>}
                </td>
                <td className="font-mono">{pct(a.spreadBps)}</td>
                <td><Spark data={a.history} /></td>
                <td className="font-mono">{a.firstLoss ? `${a.firstLoss} HBAR` : <span className="text-red-400">none → max spread</span>}</td>
                <td className="font-mono">{a.jobs ? `${a.passed}/${a.jobs}` : "-"}</td>
                <td><Badge s={a.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Job feed">
        <ul className="divide-y divide-zinc-800 text-sm">
          {[...jobs].reverse().map((j) => (
            <li key={j.id}>
              <Link href={`/jobs/${j.id}`} className="flex items-center gap-4 py-3 hover:bg-zinc-800/40">
                <span className="w-12 font-mono text-zinc-500">#{j.id}</span>
                <span className="flex-1">{j.provider}</span>
                <span className="font-mono">{j.value} HBAR</span>
                <span className="w-20 font-mono text-zinc-400">@{pct(j.spreadBps)}</span>
                <Badge s={j.status} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
