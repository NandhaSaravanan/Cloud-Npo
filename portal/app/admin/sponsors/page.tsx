import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { Sponsor } from "@/lib/types";
import { Empty, Money, PageHeader, Section } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { deleteSponsor, saveSponsor } from "../actions";

export const metadata: Metadata = { title: "Sponsors" };

function SponsorFields({ s }: { s?: Sponsor }) {
  const p = s?.id ?? "new";
  return (
    <>
      {s ? <input type="hidden" name="sponsor_id" value={s.id} /> : null}
      <div>
        <label className="label" htmlFor={`${p}-name`}>Name</label>
        <input id={`${p}-name`} name="name" defaultValue={s?.name} required className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-provider`}>Provider</label>
        <input id={`${p}-provider`} name="provider" defaultValue={s?.provider ?? ""} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-donated`}>Credits donated</label>
        <input id={`${p}-donated`} name="credits_donated" type="number" step="0.01" min="0" defaultValue={s?.credits_donated ?? 0} className="field num" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-used`}>Credits used</label>
        <input id={`${p}-used`} name="credits_used" type="number" step="0.01" min="0" defaultValue={s?.credits_used ?? 0} className="field num" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-start`}>Partnership start</label>
        <input id={`${p}-start`} name="partnership_start" type="date" defaultValue={s?.partnership_start ?? ""} className="field num" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-renew`}>Renewal</label>
        <input id={`${p}-renew`} name="renewal_date" type="date" defaultValue={s?.renewal_date ?? ""} className="field num" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-email`}>Contact email</label>
        <input id={`${p}-email`} name="contact_email" type="email" defaultValue={s?.contact_email ?? ""} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`${p}-status`}>Status</label>
        <select id={`${p}-status`} name="status" defaultValue={s?.status ?? "pending"} className="field">
          <option value="active">active</option>
          <option value="pending">pending</option>
          <option value="expired">expired</option>
        </select>
      </div>
    </>
  );
}

export default async function AdminSponsors() {
  const supabase = await createClient();
  const { data } = await supabase.from("sponsors").select("*").order("name");
  const sponsors = (data ?? []) as Sponsor[];

  return (
    <div>
      <PageHeader title="Sponsors" />
      <Section title="Add sponsor">
        <ActionForm action={saveSponsor} className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <SponsorFields />
          <div className="sm:col-span-2 lg:col-span-4"><SubmitButton>Add sponsor</SubmitButton></div>
        </ActionForm>
      </Section>
      <Section title="Sponsors">
        {sponsors.length === 0 ? (
          <Empty>No sponsors yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {sponsors.map((s) => (
              <li key={s.id} className="panel p-4">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold">{s.name}</span>
                  <span className="text-muted">
                    <Money value={s.credits_used} /> of <Money value={s.credits_donated} /> used
                  </span>
                </div>
                <ActionForm action={saveSponsor} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <SponsorFields s={s} />
                  <div className="sm:col-span-2 lg:col-span-4"><SubmitButton variant="default">Save</SubmitButton></div>
                </ActionForm>
                <ActionForm action={deleteSponsor} className="mt-2">
                  <input type="hidden" name="sponsor_id" value={s.id} />
                  <SubmitButton variant="danger">Delete</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
