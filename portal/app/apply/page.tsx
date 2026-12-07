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

function Intro({ children }: { children?: React.ReactNode }) {
  return (
    <div className="lg:sticky lg:top-28 lg:self-start">
      <p className="mb-6 text-[11px] uppercase tracking-[0.2em] text-muted">apply · cohort 1</p>
      <h1 className="mb-6 text-6xl font-medium lowercase leading-[1.02] tracking-[-0.04em]">get your<br />compute.</h1>
      <p className="mb-4 text-muted">show us the code you already have running.</p>
      {children}
    </div>
  );
}

function Split({ left, children }: { left: React.ReactNode; children: React.ReactNode }) {
  return <div className="grid gap-14 lg:grid-cols-[2fr_3fr]">{left}<div>{children}</div></div>;
}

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
      <Split left={<Intro><p className="text-sm text-muted">step 1 of 2: pick a repository.</p></Intro>}>
        <RepoPicker userId={profile.id} username={profile.github_username} />
      </Split>
    );
  }

  return (
    <Split
      left={
        <Intro>
          <p className="text-sm text-muted">
            {cohort.name}
            {cohort.closes_at ? <> · closes <span className="num text-ink">{String(cohort.closes_at).slice(0, 10)}</span></> : null}
          </p>
        </Intro>
      }
    >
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
    </Split>
  );
}
