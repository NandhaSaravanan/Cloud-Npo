import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { AuditEntry } from "@/lib/types";
import { DateText, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Audit log" };

export default async function AdminAudit() {
  const supabase = await createClient();
  const [{ data }, { data: people }] = await Promise.all([
    supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(300),
    supabase.from("profiles").select("id, full_name"),
  ]);
  const rows = (data ?? []) as AuditEntry[];
  const names = new Map(((people ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));

  return (
    <div>
      <PageHeader title="Audit log">
        <span className="text-sm text-muted">latest 300</span>
      </PageHeader>
      {rows.length === 0 ? (
        <Empty>No audit entries.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="table panel min-w-[800px]">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><DateText value={r.created_at} /></td>
                  <td>{r.actor_id ? names.get(r.actor_id) ?? <span className="num text-xs">{r.actor_id.slice(0, 8)}</span> : <span className="text-muted">system</span>}</td>
                  <td className="font-mono text-xs">{r.action}</td>
                  <td className="num text-xs text-muted">{r.target_type} {r.target_id?.slice(0, 8)}</td>
                  <td className="num max-w-md break-all text-xs text-muted">{JSON.stringify(r.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
