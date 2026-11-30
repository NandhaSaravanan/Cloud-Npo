import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { evaluateApplication } from "@/lib/eval";
import { hasBearer } from "@/lib/secrets";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

const Body = z.object({ applicationId: z.uuid() });

// Starts (or re-runs) an LLM evaluation. The work runs with the service role,
// so authorisation is checked here explicitly:
//   * Authorization: Bearer $INTERNAL_JOB_SECRET  -> always allowed
//   * signed-in admin                               -> always allowed
//   * signed-in owner of the application            -> only if never evaluated
export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "applicationId (uuid) required" }, { status: 400 });
  const { applicationId } = parsed.data;

  let allowed = hasBearer(request, process.env.INTERNAL_JOB_SECRET);

  if (!allowed) {
    const supabase = await createClient();
    const { data: claims } = await supabase.auth.getClaims();
    const uid = claims?.claims?.sub;
    if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    const [{ data: isAdmin }, { data: app }] = await Promise.all([
      supabase.rpc("is_admin"),
      // RLS returns the row only to its owner, assigned reviewer or an admin.
      supabase.from("applications").select("id, student_id").eq("id", applicationId).maybeSingle(),
    ]);
    if (!app) return NextResponse.json({ error: "not found" }, { status: 404 });

    if (isAdmin === true) {
      allowed = true;
    } else if (app.student_id === uid) {
      const admin = createAdminClient();
      const { data: state } = await admin
        .from("applications")
        .select("evaluated_at")
        .eq("id", applicationId)
        .single();
      if (state?.evaluated_at) {
        return NextResponse.json({ error: "already evaluated" }, { status: 409 });
      }
      allowed = true;
    }
  }

  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  after(() => evaluateApplication(applicationId));
  return NextResponse.json({ queued: true }, { status: 202 });
}
