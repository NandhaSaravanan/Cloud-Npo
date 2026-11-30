import Link from "next/link";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { getGithubToken, listPublicRepos, type GithubRepo } from "@/lib/github";
import { Empty, ErrorNote, PageHeader } from "@/components/ui";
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

  let repos: GithubRepo[] = [];
  let loadError: string | null = null;
  try {
    const token = await getGithubToken(profile.id);
    repos = await listPublicRepos(profile.github_username, token);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not load repositories";
  }

  return (
    <div>
      <PageHeader title="Choose a repository">
        <span className="text-sm text-muted">
          Linked as <span className="num text-ink">@{profile.github_username}</span>
        </span>
      </PageHeader>
      <ErrorNote message={error ?? loadError} />
      <p className="mb-4 text-muted">Public repositories, most recently pushed first. Pick the one your proposal is about.</p>
      {repos.length === 0 && !loadError ? (
        <Empty>No public repositories found for @{profile.github_username}. Make the project repository public and reload.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {repos.map((r) => (
            <li key={r.full_name}>
              <Link
                href={`/apply?repo=${encodeURIComponent(r.full_name)}`}
                className="panel flex h-full flex-col gap-2 p-4 hover:border-muted"
              >
                <span className="num text-sm">{r.full_name}</span>
                <span className="line-clamp-2 flex-1 text-sm text-muted">{r.description ?? "No description"}</span>
                <span className="flex gap-3 text-xs text-muted">
                  {r.language ? <span>{r.language}</span> : null}
                  {r.fork ? <span>fork</span> : null}
                  <span className="num">pushed {r.pushed_at?.slice(0, 10) ?? "-"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
