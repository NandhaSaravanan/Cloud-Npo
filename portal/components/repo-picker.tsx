import Link from "next/link";
import { getGithubToken, listPublicRepos, type GithubRepo } from "@/lib/github";
import { Empty, ErrorNote } from "@/components/ui";

// Vercel-style "pick the repo to connect" grid. Server component: reads the
// student's public repos with their stored read:user token (or unauthenticated).
export async function RepoPicker({ userId, username }: { userId: string; username: string }) {
  let repos: GithubRepo[] = [];
  let loadError: string | null = null;
  try {
    const token = await getGithubToken(userId);
    repos = await listPublicRepos(username, token);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not load repositories";
  }

  return (
    <div>
      <p className="mb-1 text-base">
        Connected as <span className="num">@{username}</span>. Pick the repository this application is about.
      </p>
      <p className="mb-6 text-sm text-muted">
        noedu can only read public repositories. It has no write access and cannot see private code.
      </p>
      <ErrorNote message={loadError} />
      {repos.length === 0 && !loadError ? (
        <Empty>No public repositories found for @{username}. Make the project repository public and reload.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {repos.map((r) => (
            <li key={r.full_name}>
              <Link
                href={`/apply?repo=${encodeURIComponent(r.full_name)}`}
                className="panel flex h-full flex-col gap-3 p-5 transition hover:border-accent/50 hover:bg-raised"
              >
                <span className="num text-sm text-ink">{r.full_name}</span>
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
