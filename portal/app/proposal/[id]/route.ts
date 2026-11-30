import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Short-lived (60 s) signed URL, minted with the caller's session so the
// storage policy (owner / assigned reviewer / admin) decides access.
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: app } = await supabase.from("applications").select("proposal_path").eq("id", id).maybeSingle();
  if (!app) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { data, error } = await supabase.storage.from("proposals").createSignedUrl(app.proposal_path as string, 60);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "not allowed" }, { status: 403 });
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
}
