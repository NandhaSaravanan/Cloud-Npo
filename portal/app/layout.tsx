import type { Metadata } from "next";
import { Google_Sans_Flex, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import "./globals.css";

const sans = Google_Sans_Flex({ subsets: ["latin"], variable: "--font-inter" });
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
    <header className="sticky top-0 z-20 border-b border-line bg-ground/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-8 px-5 py-5">
        <Link href="/" className="text-base font-medium tracking-tight">
          noedu<span className="text-accent">.</span><span className="ml-2 font-mono text-xs font-normal text-muted">portal</span>
        </Link>
        <nav className="flex flex-1 flex-wrap gap-5 text-sm lowercase tracking-[0.06em] text-muted">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="py-1 transition-colors hover:text-ink">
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
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <Nav />
        <main className="mx-auto max-w-5xl px-5 py-16">{children}</main>
      </body>
    </html>
  );
}
