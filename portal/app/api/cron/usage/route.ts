import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { providerFor, NotImplementedError } from "@/lib/providers";
import { sendUsageWarning } from "@/lib/email";
import { hasBearer } from "@/lib/secrets";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

interface ActiveTranche {
  id: string;
  application_id: string;
  tranche_number: number;
  provider: string;
  provider_account_ref: string | null;
  amount_allocated: number;
  amount_used: number;
  warned_80_at: string | null;
}

interface TrancheResult {
  tranche_id: string;
  provider: string;
  polled: number;
  error?: string;
  warned?: boolean;
  exhausted?: boolean;
}

// Vercel Cron calls this every 15 minutes with "Authorization: Bearer $CRON_SECRET".
// Uses the service role, so the secret check is the only gate.
export async function GET(request: NextRequest) {
  if (!hasBearer(request, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("tranches")
    .select("id, application_id, tranche_number, provider, provider_account_ref, amount_allocated, amount_used, warned_80_at")
    .eq("status", "active");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results: TrancheResult[] = [];

  for (const t of (data ?? []) as ActiveTranche[]) {
    const result: TrancheResult = { tranche_id: t.id, provider: t.provider, polled: 0 };
    results.push(result);
    let used = Number(t.amount_used);
    const allocated = Number(t.amount_allocated);

    // 1. Poll the provider. Errors are per tranche; the loop keeps going.
    try {
      const provider = providerFor(t.provider);
      if (!provider) throw new NotImplementedError(`No usage adapter for provider "${t.provider}"`);
      if (!t.provider_account_ref) throw new Error("tranche has no provider_account_ref");

      const { data: last } = await admin
        .from("usage_logs")
        .select("polled_at")
        .eq("tranche_id", t.id)
        .order("polled_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const since = last?.polled_at ? new Date(last.polled_at as string) : null;

      const samples = await provider.pollUsage(t.provider_account_ref, since);
      for (const s of samples) {
        const { data: row, error: rpcErr } = await admin.rpc("record_tranche_usage", {
          p_tranche_id: t.id,
          p_gpu_hours: s.gpuHours,
          p_dollars: s.dollarsSpent,
          p_utilization: s.utilizationPct,
          p_polled_at: s.polledAt.toISOString(),
        });
        if (rpcErr) throw rpcErr;
        const updated = (row as { amount_used: number }[] | null)?.[0];
        if (updated) used = Number(updated.amount_used);
        result.polled++;
      }
    } catch (e) {
      result.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }

    // 2. Thresholds, evaluated even when polling failed (amounts may have been edited by an admin).
    if (allocated <= 0) continue;
    const ratio = used / allocated;

    if (ratio >= 0.8 && !t.warned_80_at) {
      // Claim the warning first so overlapping runs cannot both send it.
      const { data: claimed } = await admin
        .from("tranches")
        .update({ warned_80_at: new Date().toISOString() })
        .eq("id", t.id)
        .is("warned_80_at", null)
        .select("id");
      if (claimed && claimed.length > 0) {
        try {
          const { data: app } = await admin
            .from("applications")
            .select("student:profiles!applications_student_id_fkey(email, full_name)")
            .eq("id", t.application_id)
            .single();
          const student = (app?.student ?? null) as unknown as { email: string; full_name: string } | null;
          if (!student?.email) throw new Error("student email not found");
          await sendUsageWarning({
            to: student.email,
            name: student.full_name,
            trancheNumber: t.tranche_number,
            used,
            allocated,
          });
          result.warned = true;
        } catch (e) {
          // Release the claim so the next run retries.
          await admin.from("tranches").update({ warned_80_at: null }).eq("id", t.id);
          result.error = `${result.error ? result.error + "; " : ""}warning email failed: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
    }

    if (ratio >= 1) {
      const { error: exErr } = await admin
        .from("tranches")
        .update({ status: "exhausted" })
        .eq("id", t.id)
        .eq("status", "active");
      if (!exErr) result.exhausted = true;
    }
  }

  return NextResponse.json({ ran_at: new Date().toISOString(), tranches: results });
}
