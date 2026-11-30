import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptSecret } from "@/lib/crypto";
import { safeNext } from "@/lib/secrets";

// Handles both the email-confirmation redirect and the GitHub linkIdentity
// redirect. GitHub's provider_token is only available here, right after the
// code exchange, so it is encrypted and stored now.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const origin = url.origin;
  const next = safeNext(url.searchParams.get("next"), "/onboard");

  const oauthError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (oauthError) {
    return NextResponse.redirect(`${origin}/onboard?error=${encodeURIComponent(oauthError)}`);
  }

  const code = url.searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    return NextResponse.redirect(`${origin}/?error=${encodeURIComponent(error?.message ?? "Sign-in failed")}`);
  }

  const { session, user } = data;
  const github = user.identities?.find((i) => i.provider === "github");

  if (session.provider_token && github) {
    const login =
      (github.identity_data?.user_name as string | undefined) ??
      (github.identity_data?.preferred_username as string | undefined) ??
      null;

    try {
      const admin = createAdminClient();
      const { ciphertext, iv } = encryptSecret(session.provider_token);
      const { error: tokenErr } = await admin.rpc("store_github_token", {
        p_user_id: user.id,
        p_ciphertext: ciphertext,
        p_iv: iv,
      });
      if (tokenErr) throw tokenErr;
      if (login) {
        const { error: profErr } = await admin
          .from("profiles")
          .update({ github_username: login, github_linked_at: new Date().toISOString() })
          .eq("id", user.id);
        if (profErr) throw profErr;
      }
    } catch (e) {
      console.error("storing GitHub link failed", e);
      return NextResponse.redirect(`${origin}/onboard?error=${encodeURIComponent("Could not save the GitHub link. Try again.")}`);
    }
    return NextResponse.redirect(`${origin}/onboard`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
