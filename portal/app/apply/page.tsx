import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, PageHeader } from "@/components/ui";
import { RepoPicker } from "@/components/repo-picker";
import { ApplyForm } from "./apply-form";

export const metadata: Metadata = { title: "Apply" };
// The submit action schedules the repo evaluation with after(); give it room.
export const maxDuration = 300;

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ repo?: string }> }) {
  const profile = await requireRole(["student"]);
  if (!profile.github_username) redirect("/onboard");
  const { repo } = await searchParams;

  const supabase = await createClient();
  const { data: cohort } = await supabase
    .from("cohorts")
    .select("id, name, closes_at")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!cohort) {
    return (
      <div className="max-w-xl">
        <PageHeader title="Apply" />
        <Empty>Applications are closed. There is no open cohort right now.</Empty>
      </div>
    );
  }

  const { data: existing } = await supabase
    .from("applications")
    .select("id")
    .eq("student_id", profile.id)
    .eq("cohort_id", cohort.id)
    .maybeSingle();
  if (existing) redirect("/dashboard");

  if (!repo) {
    return (
      <div className="max-w-2xl">
        <PageHeader title="Apply" />
        <RepoPicker userId={profile.id} username={profile.github_username} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Apply">
        <span className="text-sm text-muted">
          {cohort.name}
          {cohort.closes_at ? <> / closes <span className="num">{String(cohort.closes_at).slice(0, 10)}</span></> : null}
        </span>
      </PageHeader>
      <ApplyForm
        userId={profile.id}
        repo={repo}
        defaults={{
          full_name: profile.full_name,
          email: profile.email,
          github_username: profile.github_username,
          school: profile.school ?? "",
          location: profile.country ?? "",
        }}
      />
      <p className="mt-6 text-sm text-muted">
        Wrong repository? <Link href="/apply" className="link">Choose another</Link>.
      </p>
    </div>
  );
}
