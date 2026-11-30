import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { Output, UsageLog } from "@/lib/types";
import { Empty, Money, PageHeader, Section } from "@/components/ui";
import { UsageChart } from "@/components/usage-chart";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { verifyOutput } from "../actions";

export const metadata: Metadata = { title: "Usage" };

export default async function AdminUsage() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 31 * 86400_000).toISOString();
  const [{ data: recent }, { data: tr }, { data: outs }] = await Promise.all([
    supabase.from("usage_logs").select("polled_at, dollars_spent, gpu_hours, provider").gte("polled_at", since),
    supabase.from("tranches").select("provider, amount_allocated, amount_used, status"),
    supabase
      .from("outputs")
      .select("*, application:applications(project_title)")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const logs = (recent ?? []) as Pick<UsageLog, "polled_at" | "dollars_spent" | "gpu_hours" | "provider">[];
  const tranches = (tr ?? []) as { provider: string; amount_allocated: number; amount_used: number; status: string }[];
  const outputs = (outs ?? []) as unknown as (Output & { application: { project_title: string } | null })[];

  const byProvider = new Map<string, { allocated: number; used: number; active: number }>();
  for (const t of tranches) {
    const row = byProvider.get(t.provider) ?? { allocated: 0, used: 0, active: 0 };
    if (t.status !== "pending" && t.status !== "revoked") row.allocated += Number(t.amount_allocated);
    row.used += Number(t.amount_used);
    if (t.status === "active") row.active++;
    byProvider.set(t.provider, row);
  }
  const totals = [...byProvider.values()].reduce((s, r) => ({ allocated: s.allocated + r.allocated, used: s.used + r.used }), { allocated: 0, used: 0 });

  return (
    <div>
      <PageHeader title="Usage & outputs" />
      <Section title="Spend, all applications">
        <UsageChart logs={logs} />
      </Section>
      <Section title="By provider">
        {byProvider.size === 0 ? (
          <Empty>No tranches yet.</Empty>
        ) : (
          <table className="table panel">
            <thead><tr><th>Provider</th><th>Active tranches</th><th>Allocated</th><th>Used</th></tr></thead>
            <tbody>
              {[...byProvider.entries()].map(([p, r]) => (
                <tr key={p}><td>{p}</td><td className="num">{r.active}</td><td><Money value={r.allocated} /></td><td><Money value={r.used} /></td></tr>
              ))}
              <tr><td className="text-muted">Total</td><td /><td><Money value={totals.allocated} /></td><td><Money value={totals.used} /></td></tr>
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Research outputs">
        {outputs.length === 0 ? (
          <Empty>No outputs reported.</Empty>
        ) : (
          <table className="table panel">
            <thead><tr><th>Type</th><th>Project</th><th>URL</th><th>Acknowledgment</th></tr></thead>
            <tbody>
              {outputs.map((o) => (
                <tr key={o.id}>
                  <td className="font-mono text-xs">{o.output_type}</td>
                  <td>{o.application?.project_title}</td>
                  <td><a href={o.url} target="_blank" rel="noreferrer" className="link break-all">{o.url}</a>{o.venue ? <div className="text-xs text-muted">{o.venue}</div> : null}</td>
                  <td>
                    <ActionForm action={verifyOutput} className="flex items-center gap-2">
                      <input type="hidden" name="output_id" value={o.id} />
                      <input type="hidden" name="verified" value={o.acknowledgment_verified ? "false" : "true"} />
                      <span className={`text-xs ${o.acknowledgment_verified ? "text-accent" : "text-muted"}`}>{o.acknowledgment_verified ? "verified" : "unverified"}</span>
                      <SubmitButton variant="default">{o.acknowledgment_verified ? "Unverify" : "Verify"}</SubmitButton>
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}
