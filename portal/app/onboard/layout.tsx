import { requireRole } from "@/lib/auth";

// UX gate: redirect instead of rendering an empty page. RLS is the real check.
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["student"]);
  return children;
}
