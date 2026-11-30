import type { UsageLog } from "@/lib/types";

// Daily spend as plain SVG bars. Server-rendered, no chart library.
export function UsageChart({ logs, days = 30 }: { logs: Pick<UsageLog, "polled_at" | "dollars_spent" | "gpu_hours">[]; days?: number }) {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const buckets: { day: string; dollars: number; hours: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - i);
    buckets.push({ day: d.toISOString().slice(0, 10), dollars: 0, hours: 0 });
  }
  const index = new Map(buckets.map((b, i) => [b.day, i]));
  for (const l of logs) {
    const i = index.get(l.polled_at.slice(0, 10));
    if (i === undefined) continue;
    buckets[i].dollars += Number(l.dollars_spent);
    buckets[i].hours += Number(l.gpu_hours);
  }

  const max = Math.max(1, ...buckets.map((b) => b.dollars));
  const total = buckets.reduce((s, b) => s + b.dollars, 0);
  const hours = buckets.reduce((s, b) => s + b.hours, 0);
  const W = 600;
  const H = 120;
  const bw = W / buckets.length;

  return (
    <figure className="panel p-4">
      <figcaption className="mb-3 flex flex-wrap gap-6 text-xs text-muted">
        <span>Last {days} days</span>
        <span>
          spend <span className="num text-ink">${total.toFixed(2)}</span>
        </span>
        <span>
          gpu hours <span className="num text-ink">{hours.toFixed(1)}</span>
        </span>
        <span>
          peak day <span className="num text-ink">${max === 1 && total === 0 ? "0.00" : max.toFixed(2)}</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 16}`} className="h-36 w-full" role="img" aria-label={`Daily GPU spend over the last ${days} days, total $${total.toFixed(2)}`}>
        <line x1={0} y1={H} x2={W} y2={H} stroke="#2a2e27" />
        {buckets.map((b, i) => {
          const h = (b.dollars / max) * (H - 4);
          return (
            <rect key={b.day} x={i * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={h} fill="#62d98a">
              <title>{`${b.day}: $${b.dollars.toFixed(2)}, ${b.hours.toFixed(2)} GPU h`}</title>
            </rect>
          );
        })}
        <text x={0} y={H + 13} fill="#a8ac9e" fontSize={10} fontFamily="monospace">
          {buckets[0].day}
        </text>
        <text x={W} y={H + 13} fill="#a8ac9e" fontSize={10} fontFamily="monospace" textAnchor="end">
          {buckets[buckets.length - 1].day}
        </text>
      </svg>
    </figure>
  );
}
