import Link from "next/link";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  APPLICATION_COLUMNS,
  OUTPUT_TYPES,
  type Application,
  type Milestone,
  type Output,
  type Tranche,
  type UsageLog,
} from "@/lib/types";
import { DateText, DecisionBadge, Empty, Meter, Money, PageHeader, Section, TrancheBadge } from "@/components/ui";
import { UsageChart } from "@/components/usage-chart";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { submitMilestone, submitOutput, updateProfile } from "./actions";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const profile = await requireRole(["student"]);
  const { submitted } = await searchParams;
  const supabase = await createClient();

  const { data: apps } = await supabase
    .from("applications")
    .select(APPLICATION_COLUMNS)
    .eq("student_id", profile.id)
    .order("created_at", { ascending: false });
  const applications = (apps ?? []) as Application[];
  const app = applications[0];

  const profileForm = (
    <Section title="Profile">
      <ActionForm action={updateProfile} className="grid max-w-3xl gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="full_name">Full name</label>
          <input id="full_name" name="full_name" defaultValue={profile.full_name} required className="field" />
        </div>
        <div>
          <label className="label" htmlFor="school">School</label>
          <input id="school" name="school" defaultValue={profile.school ?? ""} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="country">Country</label>
          <input id="country" name="country" defaultValue={profile.country ?? ""} className="field" />
        </div>
        <SubmitButton variant="default">Save</SubmitButton>
      </ActionForm>
    </Section>
  );

  if (!app) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <Section title="Application">
          <Empty>
            You have not applied yet.{" "}
            <Link href="/onboard" className="link text-ink">
              {profile.github_username ? "Choose a repository and apply" : "Link GitHub to start"}
            </Link>
            .
          </Empty>
        </Section>
        {profileForm}
      </div>
    );
  }

  const [{ data: tr }, { data: usage }, { data: ms }, { data: outs }] = await Promise.all([
    supabase.from("tranches").select("*").eq("application_id", app.id).order("tranche_number"),
    supabase
      .from("usage_logs")
      .select("polled_at, dollars_spent, gpu_hours")
      .eq("application_id", app.id)
      .gte("polled_at", new Date(Date.now() - 31 * 86400_000).toISOString()),
    supabase.from("milestones").select("*").eq("application_id", app.id).order("created_at", { ascending: false }),
    supabase.from("outputs").select("*").eq("application_id", app.id).order("created_at", { ascending: false }),
  ]);
  const tranches = (tr ?? []) as Tranche[];
  const milestones = (ms ?? []) as Milestone[];
  const outputs = (outs ?? []) as Output[];
  const totalAllocated = tranches.filter((t) => t.status !== "pending" && t.status !== "revoked").reduce((s, t) => s + Number(t.amount_allocated), 0);
  const totalUsed = tranches.reduce((s, t) => s + Number(t.amount_used), 0);
  const decided = app.decision === "approved" || app.decision === "rejected";

  return (
    <div>
      <PageHeader title="Dashboard" />
      {submitted ? (
        <p className="mb-6 border border-accent/50 px-3 py-2 text-sm text-accent">Application submitted. A reviewer will look at it.</p>
      ) : null}

      <Section title="Application">
        <div className="panel grid gap-4 p-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <div className="text-xs text-muted">Project</div>
            <div>{app.project_title}</div>
            <a href={app.repo_url} className="link num text-xs text-muted" target="_blank" rel="noreferrer">
              {app.repo_full_name}
            </a>
          </div>
          <div>
            <div className="text-xs text-muted">Status</div>
            <DecisionBadge decision={app.decision} />
          </div>
          <div>
            <div className="text-xs text-muted">Submitted</div>
            <DateText value={app.created_at} />
          </div>
          <div>
            <div className="text-xs text-muted">Requested</div>
            <span className="num">{Number(app.estimated_gpu_hours)} h</span> <span className="text-muted">on {app.target_hardware}</span>
          </div>
          <div>
            <div className="text-xs text-muted">Preferred provider</div>
            {app.preferred_provider}
          </div>
          {decided && app.reviewer_notes ? (
            <div className="sm:col-span-4">
              <div className="text-xs text-muted">Reviewer feedback</div>
              <p className="whitespace-pre-wrap">{app.reviewer_notes}</p>
            </div>
          ) : null}
        </div>
      </Section>

      <Section
        title="Credit"
        aside={
          <span className="text-sm text-muted">
            balance <Money value={Math.max(0, totalAllocated - totalUsed)} /> of <Money value={totalAllocated} />
          </span>
        }
      >
        {tranches.length === 0 ? (
          <Empty>No tranches yet. Tranches are created after approval.</Empty>
        ) : (
          <table className="table panel">
            <thead>
              <tr>
                <th>Tranche</th>
                <th>Provider</th>
                <th>Status</th>
                <th className="w-1/3">Used</th>
                <th>Approved</th>
              </tr>
            </thead>
            <tbody>
              {tranches.map((t) => (
                <tr key={t.id}>
                  <td className="num">{t.tranche_number}</td>
                  <td>{t.provider}</td>
                  <td><TrancheBadge status={t.status} /></td>
                  <td>
                    <div className="mb-1 text-xs">
                      <Money value={t.amount_used} /> / <Money value={t.amount_allocated} />
                    </div>
                    <Meter used={Number(t.amount_used)} allocated={Number(t.amount_allocated)} />
                  </td>
                  <td><DateText value={t.approved_at} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="Usage">
        <UsageChart logs={(usage ?? []) as Pick<UsageLog, "polled_at" | "dollars_spent" | "gpu_hours">[]} />
      </Section>

      {app.decision === "approved" ? (
        <>
          <Section title="Milestones">
            <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
              <ActionForm action={submitMilestone} className="panel space-y-3 p-4">
                <input type="hidden" name="application_id" value={app.id} />
                <div>
                  <label className="label" htmlFor="tranche_id">For tranche</label>
                  <select id="tranche_id" name="tranche_id" className="field">
                    <option value="">Not tied to a tranche</option>
                    {tranches.map((t) => (
                      <option key={t.id} value={t.id}>Tranche {t.tranche_number} ({t.status})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="submission_url">Submission URL (commit, report, results)</label>
                  <input id="submission_url" name="submission_url" type="url" required className="field" />
                </div>
                <div>
                  <label className="label" htmlFor="logs_url">Training logs URL (optional)</label>
                  <input id="logs_url" name="logs_url" type="url" className="field" />
                </div>
                <div>
                  <label className="label" htmlFor="description">What you did</label>
                  <textarea id="description" name="description" required rows={4} maxLength={5000} className="field" />
                </div>
                <SubmitButton>Submit milestone</SubmitButton>
              </ActionForm>
              <div>
                {milestones.length === 0 ? (
                  <Empty>No milestones submitted yet.</Empty>
                ) : (
                  <ul className="space-y-2">
                    {milestones.map((m) => (
                      <li key={m.id} className="panel p-3 text-sm">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <a href={m.submission_url} className="link truncate" target="_blank" rel="noreferrer">{m.submission_url}</a>
                          <span className={`font-mono text-xs ${m.approved ? "text-accent" : "text-muted"}`}>
                            {m.approved ? "approved" : m.reviewed_at ? "reviewed" : "awaiting review"}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-muted">{m.description}</p>
                        {m.reviewer_notes ? <p className="mt-2 border-t border-line pt-2">Reviewer: {m.reviewer_notes}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Section>

          <Section title="Research outputs">
            <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
              <ActionForm action={submitOutput} className="panel space-y-3 p-4">
                <input type="hidden" name="application_id" value={app.id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="output_type">Type</label>
                    <select id="output_type" name="output_type" className="field">
                      {OUTPUT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="venue">Venue (optional)</label>
                    <input id="venue" name="venue" className="field" />
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="url">URL</label>
                  <input id="url" name="url" type="url" required className="field" />
                </div>
                <SubmitButton variant="default">Add output</SubmitButton>
              </ActionForm>
              {outputs.length === 0 ? (
                <Empty>No outputs yet.</Empty>
              ) : (
                <ul className="space-y-2 text-sm">
                  {outputs.map((o) => (
                    <li key={o.id} className="panel flex items-center justify-between gap-3 p-3">
                      <span className="font-mono text-xs text-muted">{o.output_type}</span>
                      <a href={o.url} className="link flex-1 truncate" target="_blank" rel="noreferrer">{o.url}</a>
                      <span className="text-xs text-muted">{o.acknowledgment_verified ? "acknowledged" : "unverified"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>
        </>
      ) : null}

      {profileForm}
    </div>
  );
}
