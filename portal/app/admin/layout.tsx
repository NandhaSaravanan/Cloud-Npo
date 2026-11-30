import Link from "next/link";
import { requireRole } from "@/lib/auth";

const TABS = [
  ["/admin", "Applications"],
  ["/admin/students", "Users"],
  ["/admin/tranches", "Tranches"],
  ["/admin/usage", "Usage & outputs"],
  ["/admin/sponsors", "Sponsors"],
  ["/admin/cohorts", "Cohorts"],
  ["/admin/audit", "Audit log"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["admin"]);
  return (
    <div>
      <nav className="mb-6 flex flex-wrap gap-x-5 gap-y-2 border-b border-line pb-3 text-sm text-muted" aria-label="Admin sections">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-ink">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
