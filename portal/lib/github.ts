import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto";

const API = "https://api.github.com";

export interface GithubRepo {
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  pushed_at: string | null;
  stargazers_count: number;
  fork: boolean;
  private: boolean;
  default_branch: string;
  owner: { login: string };
}

export class GithubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function gh(path: string, token: string | null, accept = "application/vnd.github+json"): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "noedu-portal",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { headers, cache: "no-store" });
  if (!res.ok) {
    throw new GithubError(`GitHub ${path} -> ${res.status}`, res.status);
  }
  return res;
}

// Decrypted token for a user, or null. Service role only.
export async function getGithubToken(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("get_github_token", { p_user_id: userId });
  if (error) throw error;
  const row = (data as { ciphertext: string; iv: string }[] | null)?.[0];
  if (!row) return null;
  try {
    return decryptSecret(row.ciphertext, row.iv);
  } catch {
    return null;
  }
}

export async function listPublicRepos(username: string, token: string | null): Promise<GithubRepo[]> {
  const res = await gh(
    `/users/${encodeURIComponent(username)}/repos?type=owner&sort=pushed&direction=desc&per_page=100`,
    token,
  );
  const repos = (await res.json()) as GithubRepo[];
  return repos
    .filter((r) => !r.private)
    .sort((a, b) => (b.pushed_at ?? "").localeCompare(a.pushed_at ?? ""));
}

export async function getRepo(fullName: string, token: string | null): Promise<GithubRepo> {
  const [owner, repo] = fullName.split("/");
  const res = await gh(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, token);
  return (await res.json()) as GithubRepo;
}

// ---------------------------------------------------------------------------
// Repo snapshot for the LLM evaluation (GitHub API only, no git clone)
// ---------------------------------------------------------------------------

export const MAX_TOTAL_BYTES = 150_000;
const MAX_FILE_BYTES = 30_000;
const MAX_FILES = 30;
const MAX_TREE_LINES = 1_500;

const DOC_FILES = [
  /^readme(\.[a-z]+)?$/i,
  /^requirements[\w.-]*\.txt$/i,
  /^pyproject\.toml$/i,
  /^setup\.(py|cfg)$/i,
  /^environment\.ya?ml$/i,
  /^pipfile$/i,
];
const SKIP_DIRS = /(^|\/)(\.git|\.github|node_modules|venv|\.venv|env|site-packages|__pycache__|build|dist|\.tox|wandb|outputs?|checkpoints?)\//i;
const PRIORITY_NAMES = /^(train|model|data|dataset|config)/i;
const SECONDARY_NAMES = /^(main|run|trainer|engine|loss|eval|utils?|modules?|networks?)/i;

interface TreeEntry {
  path: string;
  type: "blob" | "tree" | "commit";
  size?: number;
}

export interface RepoSnapshot {
  fullName: string;
  defaultBranch: string;
  tree: string[];
  treeTruncated: boolean;
  files: { path: string; content: string; truncated: boolean }[];
  omitted: string[];
}

function basename(p: string) {
  return p.split("/").pop() ?? p;
}

function pyScore(path: string): number {
  const name = basename(path);
  const depth = path.split("/").length - 1;
  let score = depth;
  if (PRIORITY_NAMES.test(name)) score -= 100;
  else if (SECONDARY_NAMES.test(name)) score -= 50;
  if (/(^|\/)tests?\//i.test(path) || /^test_/i.test(name)) score += 200;
  return score;
}

async function fetchFile(fullName: string, ref: string, path: string, token: string | null): Promise<string> {
  const [owner, repo] = fullName.split("/");
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const res = await gh(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    token,
    "application/vnd.github.raw+json",
  );
  return await res.text();
}

export async function snapshotRepo(fullName: string, token: string | null): Promise<RepoSnapshot> {
  const repo = await getRepo(fullName, token);
  if (repo.private) throw new Error("Repository is private");
  const [owner, name] = fullName.split("/");
  const treeRes = await gh(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`,
    token,
  );
  const treeJson = (await treeRes.json()) as { tree: TreeEntry[]; truncated: boolean };
  const blobs = treeJson.tree.filter((e) => e.type === "blob");

  const docs = blobs
    .filter((b) => !b.path.includes("/") && DOC_FILES.some((re) => re.test(b.path)))
    .sort((a, b) => (/^readme/i.test(a.path) ? -1 : /^readme/i.test(b.path) ? 1 : 0));
  const py = blobs
    .filter((b) => b.path.endsWith(".py") && !SKIP_DIRS.test(b.path))
    .sort((a, b) => pyScore(a.path) - pyScore(b.path) || (a.size ?? 0) - (b.size ?? 0));

  const candidates = [...docs, ...py];
  const files: RepoSnapshot["files"] = [];
  const omitted: string[] = [];
  let total = 0;

  for (const entry of candidates) {
    if (files.length >= MAX_FILES || total >= MAX_TOTAL_BYTES) {
      omitted.push(entry.path);
      continue;
    }
    let content: string;
    try {
      content = await fetchFile(fullName, repo.default_branch, entry.path, token);
    } catch {
      omitted.push(`${entry.path} (fetch failed)`);
      continue;
    }
    const budget = Math.min(MAX_FILE_BYTES, MAX_TOTAL_BYTES - total);
    const truncated = content.length > budget;
    if (truncated) content = content.slice(0, budget);
    total += content.length;
    files.push({ path: entry.path, content, truncated });
  }

  const allPaths = blobs.map((b) => b.path).filter((p) => !SKIP_DIRS.test(p));
  return {
    fullName,
    defaultBranch: repo.default_branch,
    tree: allPaths.slice(0, MAX_TREE_LINES),
    treeTruncated: treeJson.truncated || allPaths.length > MAX_TREE_LINES,
    files,
    omitted,
  };
}
