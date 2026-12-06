/** "12s ago" / "4m ago" / "3h ago", plus absolute time for the tooltip. */
export function ago(ts?: number): string {
  if (!ts) return "";
  const d = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86400)}d ago`;
}
export const stamp = (ts?: number) => (ts ? new Date(ts * 1000).toLocaleString() : "");
export const tsOf = (x: { ts?: number }) => x.ts ?? 0;
