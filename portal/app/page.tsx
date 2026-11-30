import { redirect } from "next/navigation";
import { getSessionProfile, homeFor } from "@/lib/auth";
import { ErrorNote } from "@/components/ui";
import { AuthForms } from "./auth-forms";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const profile = await getSessionProfile();
  if (profile) redirect(homeFor(profile));
  const { error } = await searchParams;

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_380px]">
      <div className="max-w-lg">
        <h1 className="mb-3 text-2xl font-semibold tracking-tight">GPU compute grants for student researchers</h1>
        <p className="mb-6 text-muted">
          Apply with a public GitHub repository and a one-page proposal. Approved projects receive credit in three
          tranches, released as you hit milestones.
        </p>
        <dl className="grid grid-cols-3 border border-line text-sm">
          {[
            ["Tranche 1", "$25"],
            ["Tranche 2", "$150"],
            ["Tranche 3", "$500"],
          ].map(([k, v]) => (
            <div key={k} className="border-r border-line px-4 py-3 last:border-r-0">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="num text-lg">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <ErrorNote message={error} />
        <AuthForms />
      </div>
    </div>
  );
}
