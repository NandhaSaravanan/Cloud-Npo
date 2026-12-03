import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  APPLICATION_COLUMNS,
  DECISIONS,
  type Application,
  type Milestone,
  type Output,
  type RepoEvaluation,
  type Tranche,
  type UsageLog,
} from "@/lib/types";
import { DateText, DecisionBadge, Empty, Meter, Money, PageHeader, Section, TrancheBadge } from "@/components/ui";
import { UsageChart } from "@/components/usage-chart";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { FINAL_FIELD, SECTIONS } from "@/lib/application-form";
import { reviewMilestone, updateDecision } from "../actions";

export const metadata: Metadata = { title: "Application" };

function Flag({ label, value }: { label: string; value: boolean | null }) {
  const text = value === null ? "unknown" : value ? "yes" : "no";
  const tone = value === null ? "text-muted" : value ? "text-accent" : "text-danger";
  return (
    <div className="flex justify-between gap-4 border-b border-line py-1.5 text-sm last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className={`font-mono text-xs ${tone}`}>{text}</span>
    </div>
  );
}

function EvaluationPanel({ evaluation, evaluatedAt, error }: { evaluation: RepoEvaluation | null; evaluatedAt: string | null; error: string | null }) {
  return (
    <div className="panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
        <span className="text-sm font-semibold">Automated repository check</span>
        <span className="text-xs text-warn">Automated and advisory. Not a decision. Verify before relying on it.</span>
      </div>
      <div className="p-4">
        {error ? (
          <p className="text-sm text-danger">Evaluation failed: {error}</p>
        ) : !evaluation ? (
          <p className="text-sm text-muted">{evaluatedAt ? "No result recorded." : "Evaluation pending. Reload in a minute."}</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-[220px_1fr]">
            <div>
              <div className="mb-3">
                <div className="text-xs text-muted">Readiness</div>
                <div className="num text-3xl">{evaluation.readiness}<span className="text-base text-muted">/5</span></div>
              </div>
              <Flag label="Training loop" value={evaluation.has_training_loop} />
              <Flag label="Data loader" value={evaluation.has_data_loader} />
              <Flag label="Hyperparameters reasonable" value={evaluation.hyperparameters_reasonable} />
              <Flag label="Mixed precision" value={evaluation.uses_mixed_precision} />
              <Flag label="Clear research question" value={evaluation.research_question_clear} />
            </div>
            <div className="space-y-4 text-sm">
              <p className="whitespace-pre-wrap">{evaluation.summary}</p>
              {evaluation.issues.length ? (
                <div>
                  <div className="mb-1 text-xs text-muted">Issues</div>
                  <ul className="list-disc space-y-1 pl-5">{evaluation.issues.map((i, n) => <li key={n}>{i}</li>)}</ul>
                </div>
              ) : null}
              {evaluation.inefficiencies.length ? (
                <div>
                  <div className="mb-1 text-xs text-muted">Inefficiencies</div>
                  <ul className="list-disc space-y-1 pl-5">{evaluation.inefficiencies.map((i, n) => <li key={n}>{i}</li>)}</ul>
                </div>
              ) : null}
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">
                  {evaluation.files_reviewed.length} files reviewed{evaluation.truncated?.length ? `, ${evaluation.truncated.length} truncated or omitted` : ""}
                  {evaluation.model ? ` / ${evaluation.model}` : ""} / <DateText value={evaluatedAt} />
                </summary>
                <ul className="num mt-2 space-y-0.5">{evaluation.files_reviewed.map((f) => <li key={f}>{f}</li>)}</ul>
              </details>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default async function ReviewDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["reviewer", "admin"]);
  const { id } = await params;
  const supabase = await createClient();

  const { data: appRow } = await supabase.from("applications").select(APPLICATION_COLUMNS).eq("id", id).maybeSingle();
  if (!appRow) notFound();
  const app = appRow as Application;

  const [{ data: applicant }, { data: evalRows }, { data: tr }, { data: usage }, { data: ms }, { data: outs }] = await Promise.all([
    supabase.rpc("reviewer_applicant", { app_id: id }),
    supabase.rpc("get_application_evaluation", { app_id: id }),
    supabase.from("tranches").select("*").eq("application_id", id).order("tranche_number"),
    supabase.from("usage_logs").select("polled_at, dollars_spent, gpu_hours").eq("application_id", id),
    supabase.from("milestones").select("*").eq("application_id", id).order("created_at", { ascending: false }),
    supabase.from("outputs").select("*").eq("application_id", id),
  ]);
  const person = (applicant as { full_name: string; school: string | null; country: string | null; github_username: string | null }[] | null)?.[0];
  const ev = (evalRows as { llm_evaluation: RepoEvaluation | null; evaluated_at: string | null; eval_error: string | null }[] | null)?.[0];
  const tranches = (tr ?? []) as Tranche[];
  const milestones = (ms ?? []) as Milestone[];
  const outputs = (outs ?? []) as Output[];

  return (
    <div>
      <PageHeader title={app.project_title}>
        <DecisionBadge decision={app.decision} />
      </PageHeader>

      <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="panel grid gap-4 p-4 sm:grid-cols-3">
          <div>
            <div className="text-xs text-muted">Applicant</div>
            <div>{person?.full_name ?? "-"}</div>
            <div className="text-xs text-muted">{[person?.school, person?.country].filter(Boolean).join(", ") || "-"}</div>
          </div>
          <div>
            <div className="text-xs text-muted">Repository</div>
            <a href={app.repo_url} target="_blank" rel="noreferrer" className="link num text-sm">{app.repo_full_name}</a>
            {person?.github_username ? <div className="num text-xs text-muted">@{person.github_username}</div> : null}
          </div>
          <div>
            <div className="text-xs text-muted">Proposal</div>
            <a href={`/proposal/${app.id}`} target="_blank" rel="noreferrer" className="link text-sm">Open PDF</a>
            <div className="text-xs text-muted">link valid 60 s</div>
          </div>
          <div>
            <div className="text-xs text-muted">Requested</div>
            <span className="num">{Number(app.estimated_gpu_hours)} h</span>
          </div>
          <div>
            <div className="text-xs text-muted">Hardware</div>
            {app.target_hardware}
          </div>
          <div>
            <div className="text-xs text-muted">Provider</div>
            {app.preferred_provider}
          </div>
          <div>
            <div className="text-xs text-muted">Submitted</div>
            <DateText value={app.created_at} />
          </div>
          <div>
            <div className="text-xs text-muted">Decided</div>
            <DateText value={app.decision_date} />
          </div>
        </div>

        <ActionForm action={updateDecision} className="panel space-y-3 p-4">
          <input type="hidden" name="application_id" value={app.id} />
          <div>
            <label className="label" htmlFor="decision">Decision</label>
            <select id="decision" name="decision" defaultValue={app.decision} className="field">
              {DECISIONS.map((d) => <option key={d} value={d}>{d.replace("_", " ")}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="reviewer_notes">Notes (shown to the student once decided)</label>
            <textarea id="reviewer_notes" name="reviewer_notes" rows={5} defaultValue={app.reviewer_notes ?? ""} className="field" />
          </div>
          <SubmitButton>Save decision</SubmitButton>
        </ActionForm>
      </div>

      <Section title="Application answers">
        <div className="space-y-6">
          {[...SECTIONS, { id: "extra", title: "Other", fields: [FINAL_FIELD] }].map((sec) => {
            const rows = sec.fields.filter((f) => app.answers?.[f.name] !== undefined);
            if (rows.length === 0) return null;
            return (
              <div key={sec.id} className="panel">
                <div className="border-b border-line px-4 py-2 text-sm font-semibold">{sec.title}</div>
                <dl className="divide-y divide-line">
                  {rows.map((f) => (
                    <div key={f.name} className="grid gap-1 px-4 py-2.5 text-sm md:grid-cols-[260px_1fr] md:gap-4">
                      <dt className="text-muted">{f.label}</dt>
                      <dd className="whitespace-pre-wrap break-words">
                        {f.kind === "url" ? (
                          <a href={String(app.answers[f.name])} target="_blank" rel="noreferrer" className="link">{String(app.answers[f.name])}</a>
                        ) : (
                          String(app.answers[f.name])
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Repository evaluation">
        <EvaluationPanel evaluation={ev?.llm_evaluation ?? null} evaluatedAt={ev?.evaluated_at ?? null} error={ev?.eval_error ?? null} />
      </Section>

      <Section title="Milestones">
        {milestones.length === 0 ? (
          <Empty>No milestones submitted.</Empty>
        ) : (
          <ul className="space-y-3">
            {milestones.map((m) => {
              const tranche = tranches.find((t) => t.id === m.tranche_id);
              return (
                <li key={m.id} className="panel grid gap-4 p-4 md:grid-cols-[1fr_320px]">
                  <div className="text-sm">
                    <div className="mb-1 flex flex-wrap gap-3 text-xs text-muted">
                      <DateText value={m.created_at} />
                      <span>{tranche ? `tranche ${tranche.tranche_number}` : "no tranche"}</span>
                      <span className={m.approved ? "text-accent" : ""}>{m.approved ? "approved" : "not approved"}</span>
                    </div>
                    <p className="mb-2 whitespace-pre-wrap">{m.description}</p>
                    <div className="flex flex-wrap gap-4">
                      <a href={m.submission_url} target="_blank" rel="noreferrer" className="link">Submission</a>
                      {m.logs_url ? <a href={m.logs_url} target="_blank" rel="noreferrer" className="link">Logs</a> : null}
                    </div>
                  </div>
                  <ActionForm action={reviewMilestone} className="space-y-2">
                    <input type="hidden" name="milestone_id" value={m.id} />
                    <input type="hidden" name="application_id" value={app.id} />
                    <textarea name="reviewer_notes" rows={3} defaultValue={m.reviewer_notes ?? ""} placeholder="Notes" aria-label="Milestone notes" className="field" />
                    <div className="flex gap-2">
                      <SubmitButton name="approved" value="true">Approve</SubmitButton>
                      <SubmitButton name="approved" value="false" variant="default">{m.approved ? "Unapprove" : "Save notes"}</SubmitButton>
                    </div>
                  </ActionForm>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="Tranches">
        {tranches.length === 0 ? (
          <Empty>No tranches.</Empty>
        ) : (
          <table className="table panel">
            <thead><tr><th>#</th><th>Provider</th><th>Status</th><th className="w-1/3">Used</th></tr></thead>
            <tbody>
              {tranches.map((t) => (
                <tr key={t.id}>
                  <td className="num">{t.tranche_number}</td>
                  <td>{t.provider}</td>
                  <td><TrancheBadge status={t.status} /></td>
                  <td>
                    <div className="mb-1 text-xs"><Money value={t.amount_used} /> / <Money value={t.amount_allocated} /></div>
                    <Meter used={Number(t.amount_used)} allocated={Number(t.amount_allocated)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="Usage">
        <UsageChart logs={(usage ?? []) as Pick<UsageLog, "polled_at" | "dollars_spent" | "gpu_hours">[]} />
      </Section>

      <Section title="Outputs">
        {outputs.length === 0 ? (
          <Empty>No outputs.</Empty>
        ) : (
          <ul className="space-y-1 text-sm">
            {outputs.map((o) => (
              <li key={o.id} className="flex gap-3">
                <span className="w-24 font-mono text-xs text-muted">{o.output_type}</span>
                <a href={o.url} target="_blank" rel="noreferrer" className="link truncate">{o.url}</a>
                {o.venue ? <span className="text-muted">{o.venue}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="text-sm"><Link href="/review" className="link text-muted">Back to queue</Link></p>
    </div>
  );
}
