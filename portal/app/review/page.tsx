import Link from "next/link";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { APPLICATION_COLUMNS, type Application } from "@/lib/types";
import { DateText, DecisionBadge, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewQueue({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const profile = await requireRole(["reviewer", "admin"]);
  const { all } = await searchParams;
  const showAll = profile.role === "admin" && all === "1";
  const supabase = await createClient();

  let query = supabase.from("applications").select(APPLICATION_COLUMNS).order("created_at", { ascending: true });
  if (!showAll) query = query.eq("reviewer_id", profile.id);
  const { data } = await query;
  const apps = (data ?? []) as Application[];
  const open = apps.filter((a) => a.decision === "pending" || a.decision === "in_review");
  const done = apps.filter((a) => a.decision === "approved" || a.decision === "rejected");

  const table = (rows: Application[]) => (
    <table className="table panel">
      <thead>
        <tr>
          <th>Project</th>
          <th>Repository</th>
          <th>Hours</th>
          <th>Hardware</th>
          <th>Status</th>
          <th>Submitted</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id}>
            <td>
              <Link href={`/review/${a.id}`} className="link">{a.project_title}</Link>
            </td>
            <td className="num text-xs text-muted">{a.repo_full_name}</td>
            <td className="num">{Number(a.estimated_gpu_hours)}</td>
            <td>{a.target_hardware}</td>
            <td><DecisionBadge decision={a.decision} /></td>
            <td><DateText value={a.created_at} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div>
      <PageHeader title={showAll ? "All applications" : "Review queue"}>
        {profile.role === "admin" ? (
          <Link href={showAll ? "/review" : "/review?all=1"} className="text-sm text-muted hover:text-ink">
            {showAll ? "Show assigned to me" : "Show all"}
          </Link>
        ) : null}
      </PageHeader>
      <h2 className="mb-3 text-sm font-semibold">Open <span className="num text-muted">{open.length}</span></h2>
      <div className="mb-8">{open.length ? table(open) : <Empty>Nothing waiting for review.</Empty>}</div>
      <h2 className="mb-3 text-sm font-semibold">Decided <span className="num text-muted">{done.length}</span></h2>
      {done.length ? table(done) : <Empty>No decided applications yet.</Empty>}
    </div>
  );
}
