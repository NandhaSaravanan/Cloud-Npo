import { requireRole } from "@/lib/auth";

export default async function ReviewLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["reviewer", "admin"]);
  return children;
}
