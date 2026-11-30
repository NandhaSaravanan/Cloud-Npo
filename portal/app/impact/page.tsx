import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { supabaseAnonKey, supabaseUrl } from "@/lib/env";
import { OUTPUT_TYPES } from "@/lib/types";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Impact", robots: { index: true } };
// Rendered per request (anon key, no cookies) so build never bakes in a missing-env result.
export const dynamic = "force-dynamic";

interface Stats {
  approved_fellows: number;
  total_gpu_hours: number;
  outputs_by_type: Record<string, number>;
}

export default async function ImpactPage() {
  let stats: Stats | null = null;
  try {
    const supabase = createClient(supabaseUrl(), supabaseAnonKey(), { auth: { persistSession: false } });
    // Aggregate-only SECURITY DEFINER function; no table is readable by anon.
    const { data } = await supabase.rpc("impact_stats");
    stats = (data as Stats | null) ?? null;
  } catch {
    stats = null;
  }

  const outputs = stats?.outputs_by_type ?? {};
  const totalOutputs = Object.values(outputs).reduce((s, n) => s + Number(n), 0);

  return (
    <div>
      <PageHeader title="Impact" />
      {!stats ? (
        <p className="text-muted">Stats are unavailable right now.</p>
      ) : (
        <>
          <dl className="mb-8 grid border border-line sm:grid-cols-3">
            <div className="border-b border-line p-5 sm:border-b-0 sm:border-r">
              <dt className="text-xs text-muted">Funded fellows</dt>
              <dd className="num text-3xl">{stats.approved_fellows}</dd>
            </div>
            <div className="border-b border-line p-5 sm:border-b-0 sm:border-r">
              <dt className="text-xs text-muted">GPU hours used</dt>
              <dd className="num text-3xl">{Number(stats.total_gpu_hours).toLocaleString("en-US", { maximumFractionDigits: 1 })}</dd>
            </div>
            <div className="p-5">
              <dt className="text-xs text-muted">Research outputs</dt>
              <dd className="num text-3xl">{totalOutputs}</dd>
            </div>
          </dl>
          <table className="table panel max-w-md">
            <thead><tr><th>Output type</th><th className="text-right">Count</th></tr></thead>
            <tbody>
              {OUTPUT_TYPES.map((t) => (
                <tr key={t}><td>{t}</td><td className="num text-right">{outputs[t] ?? 0}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
