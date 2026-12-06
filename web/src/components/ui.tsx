import Link from "next/link";

export function Spark({ data, w = 120, h = 32 }: { data: number[]; w?: number; h?: number }) {
  const max = Math.max(...data), min = Math.min(...data), r = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / r) * (h - 4) - 2}`).join(" ");
  const up = data[data.length - 1] > data[0];
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline points={pts} fill="none" strokeWidth={2} className={up ? "stroke-red-400" : "stroke-emerald-400"} />
    </svg>
  );
}

const colors: Record<string, string> = {
  passed: "bg-emerald-500/15 text-emerald-300", failed: "bg-red-500/15 text-red-300",
  submitted: "bg-amber-500/15 text-amber-300", open: "bg-sky-500/15 text-sky-300",
  active: "bg-emerald-500/15 text-emerald-300", pruned: "bg-zinc-500/20 text-zinc-400",
};
export function Badge({ s }: { s: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${colors[s] ?? "bg-zinc-700"}`}>{s}</span>;
}

export function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="font-mono text-lg">{value}</div>
    </div>
  );
}

export function Nav() {
  return (
    <header className="border-b border-zinc-800">
      <nav className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-4">
        <Link href="/" className="font-bold">Credenza <span className="text-zinc-500 font-normal">Agent CDS</span></Link>
        <Link href="/" className="text-sm text-zinc-400 hover:text-white">Agent Market</Link>
        <Link href="/jobs/7" className="text-sm text-zinc-400 hover:text-white">Jobs</Link>
        <Link href="/underwriting" className="text-sm text-zinc-400 hover:text-white">Underwriting</Link>
      </nav>
    </header>
  );
}
