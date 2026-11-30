import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: { default: "noedu portal", template: "%s / noedu portal" },
  description: "Apply for and manage noedu GPU compute grants.",
  robots: { index: false },
};

async function Nav() {
  const profile = await getSessionProfile().catch(() => null);
  const links: { href: string; label: string }[] = [];
  if (profile?.role === "student") {
    links.push({ href: "/dashboard", label: "Dashboard" }, { href: "/apply", label: "Apply" }, { href: "/onboard", label: "GitHub" });
  }
  if (profile?.role === "reviewer" || profile?.role === "admin") links.push({ href: "/review", label: "Review" });
  if (profile?.role === "admin") links.push({ href: "/admin", label: "Admin" });
  links.push({ href: "/impact", label: "Impact" });

  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link href="/" className="font-mono text-sm font-semibold tracking-tight">
          noedu<span className="text-muted">/portal</span>
        </Link>
        <nav className="flex flex-1 flex-wrap gap-4 text-sm text-muted">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>
        {profile ? (
          <form action="/auth/signout" method="post" className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">
              {profile.full_name} <span className="font-mono text-xs">[{profile.role}]</span>
            </span>
            <button className="text-muted hover:text-ink">Sign out</button>
          </form>
        ) : null}
      </div>
    </header>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <Nav />
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
