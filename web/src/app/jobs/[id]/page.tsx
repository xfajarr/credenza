import Link from "next/link";
import { notFound } from "next/navigation";
import { jobs, pct, short } from "@/lib/mock";
import { txUrl } from "@/lib/chains";
import { Badge, Card, Stat } from "@/components/ui";

export function generateStaticParams() {
  return jobs.map((j) => ({ id: String(j.id) }));
}

export default async function JobDetail({ params }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const j = jobs.find((x) => x.id === Number(id));
  if (!j) notFound();
  const steps = ["open", "submitted", "resolved"];
  const at = j.status === "open" ? 0 : j.status === "submitted" ? 1 : 2;
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-3xl font-bold">Job #{j.id}</h1>
        <Badge s={j.status} />
        <div className="ml-auto flex gap-2 text-sm">
          {jobs.map((x) => (
            <Link key={x.id} href={`/jobs/${x.id}`} className={`rounded px-2 py-1 ${x.id === j.id ? "bg-zinc-700" : "text-zinc-400 hover:bg-zinc-800"}`}>#{x.id}</Link>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        {steps.map((s, i) => (
          <div key={s} className={`flex-1 rounded py-2 text-center text-xs ${i <= at ? "bg-sky-500/20 text-sky-200" : "bg-zinc-900 text-zinc-600"}`}>{s}</div>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Terms">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Recruiter" value={<span className="text-sm">{j.recruiter}</span>} />
            <Stat label="Provider" value={<span className="text-sm">{j.provider}</span>} />
            <Stat label="Escrow value" value={`${j.value} HBAR`} />
            <Stat label="Protection" value={`${j.protection} HBAR`} />
            <Stat label="Spread at hire" value={pct(j.spreadBps)} />
            <Stat label="Premium (x402)" value={`${j.premium} HBAR`} />
            <Stat label="Deadline" value={<span className="text-sm">{j.deadline}</span>} />
            <Stat label="Test suite hash (locked)" value={<span className="text-sm">{short(j.testSuiteHash)}</span>} />
          </div>
        </Card>
        <Card title="Outcome">
          {j.layers ? (
            <ul className="space-y-2 text-sm">
              {j.layers.map((l, i) => (
                <li key={l.name} className="flex justify-between">
                  <span>{i + 1}. {l.name}</span>
                  <span className={l.ok ? "text-emerald-400" : "text-red-400"}>{l.ok ? "pass" : "fail"}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-zinc-500">{j.status === "open" ? "Awaiting provider output." : "Runner verifying, 10 min dispute window."}</p>}
          {j.outputURI && <p className="mt-4 text-xs text-zinc-500">Output: {j.outputURI} ({short(j.outputHash!)})</p>}
          {j.claimPaid != null && (
            <div className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm">
              Claim paid to recruiter: <b>{j.claimPaid} HBAR</b>
              <div className="text-xs text-zinc-400">{j.claimFromStake} from provider first-loss stake, {j.claimFromUnderwriters} from underwriters</div>
            </div>
          )}
        </Card>
      </div>
      <Card title="Protection fills (cheapest quotes first)">
        <table className="w-full text-sm">
          <thead className="text-left text-zinc-500"><tr><th className="py-1">Underwriter</th><th>Amount</th><th>Rate</th></tr></thead>
          <tbody>
            {j.fills.map((f) => (
              <tr key={f.underwriter} className="border-t border-zinc-800"><td className="py-2">{f.underwriter}</td><td className="font-mono">{f.amount} HBAR</td><td className="font-mono">{pct(f.rateBps)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="On-chain trail (HashScan)">
        <ul className="space-y-1 font-mono text-sm">
          {j.txs.map((t) => (
            <li key={t.hash}><span className="inline-block w-36 text-zinc-400">{t.label}</span><a href={txUrl(t.hash)} target="_blank" className="text-sky-400 hover:underline">{short(t.hash)}</a></li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
