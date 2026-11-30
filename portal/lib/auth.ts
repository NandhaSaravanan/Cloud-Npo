import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Role } from "@/lib/types";

// Verified user id (getClaims validates the JWT) + profile row via RLS.
export const getSessionProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, school, country, role, github_username, github_linked_at, created_at")
    .eq("id", uid)
    .maybeSingle();
  return (profile as Profile | null) ?? null;
});

export async function requireProfile(): Promise<Profile> {
  const profile = await getSessionProfile();
  if (!profile) redirect("/");
  return profile;
}

// UX gate only. Authorisation is enforced by RLS and triggers in the database.
export async function requireRole(roles: Role[]): Promise<Profile> {
  const profile = await requireProfile();
  if (!roles.includes(profile.role)) redirect(homeFor(profile));
  return profile;
}

export function homeFor(profile: Pick<Profile, "role" | "github_username">): string {
  if (profile.role === "admin") return "/admin";
  if (profile.role === "reviewer") return "/review";
  if (!profile.github_username) return "/onboard";
  return "/dashboard";
}
