import type { Decision, TrancheStatus } from "@/lib/types";

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-14 flex flex-wrap items-end justify-between gap-4">
      <h1 className="text-5xl font-medium lowercase leading-[1.05] tracking-[-0.04em]">{title}</h1>
      {children}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="mb-14">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-[11px] uppercase tracking-[0.14em] text-muted">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const decisionTone: Record<Decision, string> = {
  pending: "text-muted border-line",
  in_review: "text-warn border-warn/40",
  approved: "text-accent border-accent/50",
  rejected: "text-danger border-danger/50",
};

export function DecisionBadge({ decision }: { decision: Decision }) {
  return (
    <span className={`inline-block border px-1.5 py-0.5 font-mono text-xs ${decisionTone[decision]}`}>
      {decision.replace("_", " ")}
    </span>
  );
}

const trancheTone: Record<TrancheStatus, string> = {
  pending: "text-muted border-line",
  active: "text-accent border-accent/50",
  exhausted: "text-warn border-warn/40",
  revoked: "text-danger border-danger/50",
};

export function TrancheBadge({ status }: { status: TrancheStatus }) {
  return <span className={`inline-block border px-1.5 py-0.5 font-mono text-xs ${trancheTone[status]}`}>{status}</span>;
}

export function Money({ value }: { value: number | string | null | undefined }) {
  const n = Number(value ?? 0);
  return <span className="num">${n.toFixed(2)}</span>;
}

export function DateText({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted">-</span>;
  return <span className="num text-xs">{new Date(value).toISOString().slice(0, 16).replace("T", " ")}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border border-dashed border-line-strong px-5 py-8 text-sm text-muted">{children}</p>;
}

export function Meter({ used, allocated }: { used: number; allocated: number }) {
  const pct = allocated > 0 ? Math.min(100, (used / allocated) * 100) : 0;
  const tone = pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-accent";
  return (
    <div className="h-1.5 w-full rounded-full bg-line" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="mb-4 rounded-[4px] border border-danger/50 bg-danger/5 px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}
