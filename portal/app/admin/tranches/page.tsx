import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TRANCHE_AMOUNTS, TRANCHE_PROVIDERS, type Tranche } from "@/lib/types";
import { DateText, Empty, Meter, Money, PageHeader, Section, TrancheBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { createTranche, setTrancheStatus, updateTrancheRef } from "../actions";

export const metadata: Metadata = { title: "Tranches" };

type Row = Tranche & { application: { project_title: string; repo_full_name: string } | null };

export default async function AdminTranches() {
  const supabase = await createClient();
  const [{ data }, { data: approved }] = await Promise.all([
    supabase
      .from("tranches")
      .select("*, application:applications(project_title, repo_full_name)")
      .order("created_at", { ascending: false }),
    supabase.from("applications").select("id, project_title, preferred_provider").eq("decision", "approved").order("project_title"),
  ]);
  const tranches = (data ?? []) as unknown as Row[];
  const apps = (approved ?? []) as { id: string; project_title: string; preferred_provider: string }[];

  return (
    <div>
      <PageHeader title="Tranches" />
      <Section title="Create tranche">
        {apps.length === 0 ? (
          <Empty>No approved applications yet.</Empty>
        ) : (
          <ActionForm action={createTranche} className="panel grid gap-3 p-4 md:grid-cols-[2fr_80px_1fr_1fr_120px_auto] md:items-end">
            <div>
              <label className="label" htmlFor="t-app">Application</label>
              <select id="t-app" name="application_id" className="field" required>
                {apps.map((a) => <option key={a.id} value={a.id}>{a.project_title} ({a.preferred_provider})</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-num">#</label>
              <select id="t-num" name="tranche_number" className="field">
                <option value="1">1</option><option value="2">2</option><option value="3">3</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-provider">Provider</label>
              <select id="t-provider" name="provider" className="field">
                {TRANCHE_PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-ref">Provider account ref</label>
              <input id="t-ref" name="provider_account_ref" className="field num" placeholder="workspace / project id" />
            </div>
            <div>
              <label className="label" htmlFor="t-amt">Amount (USD)</label>
              <input id="t-amt" name="amount_allocated" type="number" min="0" step="0.01" className="field num"
                placeholder={`${DEFAULT_TRANCHE_AMOUNTS[1]}/${DEFAULT_TRANCHE_AMOUNTS[2]}/${DEFAULT_TRANCHE_AMOUNTS[3]}`} />
            </div>
            <SubmitButton>Create</SubmitButton>
          </ActionForm>
        )}
        <p className="mt-2 text-xs text-muted">Leave the amount empty to use the default for the tranche number. New tranches start as pending; approving makes them active.</p>
      </Section>

      <Section title="All tranches">
        {tranches.length === 0 ? (
          <Empty>No tranches.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table panel min-w-[1000px]">
              <thead>
                <tr><th>Application</th><th>#</th><th>Provider / ref</th><th>Status</th><th className="w-56">Used</th><th>Approved</th><th>80% warning</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {tranches.map((t) => (
                  <tr key={t.id}>
                    <td>{t.application?.project_title}<div className="num text-xs text-muted">{t.application?.repo_full_name}</div></td>
                    <td className="num">{t.tranche_number}</td>
                    <td>
                      {t.provider}
                      <ActionForm action={updateTrancheRef} className="mt-1 flex gap-1">
                        <input type="hidden" name="tranche_id" value={t.id} />
                        <input name="provider_account_ref" defaultValue={t.provider_account_ref ?? ""} aria-label="Provider account ref" className="field num py-0.5 text-xs" />
                        <SubmitButton variant="default">Save</SubmitButton>
                      </ActionForm>
                    </td>
                    <td><TrancheBadge status={t.status} /></td>
                    <td>
                      <div className="mb-1 text-xs"><Money value={t.amount_used} /> / <Money value={t.amount_allocated} /></div>
                      <Meter used={Number(t.amount_used)} allocated={Number(t.amount_allocated)} />
                    </td>
                    <td><DateText value={t.approved_at} /></td>
                    <td><DateText value={t.warned_80_at} /></td>
                    <td>
                      <div className="flex flex-col gap-1">
                        {t.status === "pending" ? (
                          <ActionForm action={setTrancheStatus}>
                            <input type="hidden" name="tranche_id" value={t.id} />
                            <input type="hidden" name="status" value="active" />
                            <SubmitButton>Approve</SubmitButton>
                          </ActionForm>
                        ) : null}
                        {t.status !== "revoked" ? (
                          <ActionForm action={setTrancheStatus}>
                            <input type="hidden" name="tranche_id" value={t.id} />
                            <input type="hidden" name="status" value="revoked" />
                            <SubmitButton variant="danger">Revoke</SubmitButton>
                          </ActionForm>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
