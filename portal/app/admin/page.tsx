import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { APPLICATION_COLUMNS, type Application } from "@/lib/types";
import { DateText, DecisionBadge, Empty, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { assignReviewer, rerunEvaluation } from "./actions";

export const metadata: Metadata = { title: "Admin" };
export const maxDuration = 300;

type Row = Application & { student: { full_name: string; email: string } | null };

export default async function AdminApplications({ searchParams }: { searchParams: Promise<{ decision?: string }> }) {
  const { decision } = await searchParams;
  const supabase = await createClient();
  let q = supabase
    .from("applications")
    .select(`${APPLICATION_COLUMNS}, student:profiles!applications_student_id_fkey(full_name, email)`)
    .order("created_at", { ascending: false });
  if (decision) q = q.eq("decision", decision);
  const [{ data }, { data: reviewers }] = await Promise.all([
    q,
    supabase.from("profiles").select("id, full_name, role").in("role", ["reviewer", "admin"]).order("full_name"),
  ]);
  const apps = (data ?? []) as unknown as Row[];
  const staff = (reviewers ?? []) as { id: string; full_name: string; role: string }[];

  return (
    <div>
      <PageHeader title="Applications">
        <div className="flex gap-3 text-sm text-muted">
          {["", "pending", "in_review", "approved", "rejected"].map((d) => (
            <Link key={d || "all"} href={d ? `/admin?decision=${d}` : "/admin"} className={`hover:text-ink ${decision === d || (!decision && !d) ? "text-ink" : ""}`}>
              {d ? d.replace("_", " ") : "all"}
            </Link>
          ))}
        </div>
      </PageHeader>
      {apps.length === 0 ? (
        <Empty>No applications.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="table panel min-w-[900px]">
            <thead>
              <tr>
                <th>Project</th>
                <th>Student</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Reviewer</th>
                <th>Evaluation</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/review/${a.id}`} className="link">{a.project_title}</Link>
                    <div className="num text-xs text-muted">{a.repo_full_name}</div>
                  </td>
                  <td>
                    {a.student?.full_name}
                    <div className="text-xs text-muted">{a.student?.email}</div>
                  </td>
                  <td><DecisionBadge decision={a.decision} /></td>
                  <td><DateText value={a.created_at} /></td>
                  <td>
                    <ActionForm action={assignReviewer} className="flex items-center gap-2">
                      <input type="hidden" name="application_id" value={a.id} />
                      <select name="reviewer_id" defaultValue={a.reviewer_id ?? ""} aria-label="Reviewer" className="field py-1 text-xs">
                        <option value="">Unassigned</option>
                        {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
                      </select>
                      <SubmitButton variant="default">Set</SubmitButton>
                    </ActionForm>
                  </td>
                  <td>
                    <ActionForm action={rerunEvaluation}>
                      <input type="hidden" name="application_id" value={a.id} />
                      <SubmitButton variant="default" pendingLabel="Queueing...">Re-run</SubmitButton>
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
