"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/env";

// Links GitHub to the existing (email/password) account. linkIdentity, not
// signInWithOAuth, so no second user is created. Requires "Manual linking"
// to be enabled in Supabase Auth settings.
export async function linkGithub() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.linkIdentity({
    provider: "github",
    options: {
      redirectTo: `${siteUrl()}/auth/callback`,
      // Public repo listing and public file reads need no `repo` scope.
      scopes: "read:user",
      skipBrowserRedirect: true,
    },
  });
  if (error || !data?.url) {
    redirect(`/onboard?error=${encodeURIComponent(error?.message ?? "Could not start GitHub linking")}`);
  }
  redirect(data.url);
}
