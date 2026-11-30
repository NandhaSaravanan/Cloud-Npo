import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { Cohort } from "@/lib/types";
import { Empty, PageHeader, Section } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { saveCohort } from "../actions";

export const metadata: Metadata = { title: "Cohorts" };

function CohortFields({ c }: { c?: Cohort }) {
  const p = c?.id ?? "new";
  return (
    <>
      {c ? <input type="hidden" name="cohort_id" value={c.id} /> : null}
      <div>
        <label className="label" htmlFor={`${p}-name`}>Name</label>
        <input id={`${p}-name`} name="name" required defaultValue={c?.name} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-status`}>Status</label>
        <select id={`${p}-status`} name="status" defaultValue={c?.status ?? "draft"} className="field">
          <option value="draft">draft</option>
          <option value="open">open</option>
          <option value="closed">closed</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${p}-opens`}>Opens</label>
        <input id={`${p}-opens`} name="opens_at" type="date" defaultValue={c?.opens_at?.slice(0, 10) ?? ""} className="field num" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-closes`}>Closes</label>
        <input id={`${p}-closes`} name="closes_at" type="date" defaultValue={c?.closes_at?.slice(0, 10) ?? ""} className="field num" />
      </div>
    </>
  );
}

export default async function AdminCohorts() {
  const supabase = await createClient();
  const { data } = await supabase.from("cohorts").select("id, name, status, opens_at, closes_at").order("created_at", { ascending: false });
  const cohorts = (data ?? []) as Cohort[];
  return (
    <div>
      <PageHeader title="Cohorts" />
      <p className="mb-6 text-sm text-muted">/apply uses the most recently created cohort with status open.</p>
      <Section title="New cohort">
        <ActionForm action={saveCohort} className="panel grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
          <CohortFields />
          <SubmitButton>Create</SubmitButton>
        </ActionForm>
      </Section>
      <Section title="Cohorts">
        {cohorts.length === 0 ? (
          <Empty>No cohorts.</Empty>
        ) : (
          <div className="space-y-3">
            {cohorts.map((c) => (
              <ActionForm key={c.id} action={saveCohort} className="panel grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
                <CohortFields c={c} />
                <SubmitButton variant="default">Save</SubmitButton>
              </ActionForm>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
