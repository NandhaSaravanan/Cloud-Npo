import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ErrorNote, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/action-form";
import { linkGithub } from "./actions";

export const metadata: Metadata = { title: "GitHub" };

export default async function OnboardPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const profile = await requireRole(["student"]);
  const { error } = await searchParams;

  if (!profile.github_username) {
    return (
      <div className="max-w-xl">
        <PageHeader title="Link GitHub" />
        <ErrorNote message={error} />
        <p className="mb-3">noedu needs to read your GitHub to verify your repo.</p>
        <p className="mb-6 text-muted">
          We request the <code className="num text-ink">read:user</code> scope only. That lets us see your public
          profile and public repositories. It gives no access to private repositories and no write access.
        </p>
        <form action={linkGithub}>
          <SubmitButton pendingLabel="Redirecting to GitHub...">Link GitHub account</SubmitButton>
        </form>
      </div>
    );
  }

  redirect("/apply");
}
